// Operator-only, never bundled into the web application. No default live project.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const format = 'aos-school-v1';
const keys = {
  profiles: ['id'],
  workspace_entries: ['section', 'entry_key'],
  workspace_save_receipts: ['actor', 'operation_id'],
  academic_year_archives: ['year'],
  ghana_reporting_drafts: ['school_year'],
  ghana_reporting_history: ['id'],
  learning_hub_lessons: ['id'],
  learning_hub_assignments: ['id'],
  learning_hub_attempts: ['id'],
  learning_hub_readings: ['id'],
  learning_support_plans: ['id'],
  learner_family_entries: ['id'],
  teaching_plans: ['id'],
  bece_attempts: ['id'],
  audit_log: ['id'],
  workspace_head: ['id'],
};
export const tables = Object.keys(keys);
const buckets = ['student-photos', 'learning-files', 'school-website-assets'];
const pageSize = 200;
const json = (value) => Buffer.from(JSON.stringify(value));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const utf8 = (bytes) => JSON.parse(bytes.toString('utf8'));
const exclusive = { flag: 'wx', mode: 0o600 };

function encryptedBlocks(directory, passphrase, salt) {
  if (!passphrase || passphrase.length < 16 || salt.length !== 32)
    throw Error('A strong AOS_BACKUP_PASSPHRASE of at least 16 characters is required.');
  const key = scryptSync(passphrase, salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  // The sequence number is authenticated. An object name from Storage never becomes a disk path.
  const aad = (id) => Buffer.from(format + '/' + id);
  const path = (id) => join(directory, id + '.sealed');
  return {
    async put(id, bytes) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(aad(id));
      const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
      await writeFile(path(id), Buffer.concat([iv, cipher.getAuthTag(), body]), exclusive);
    },
    async get(id) {
      const bytes = await readFile(path(id));
      const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      decipher.setAAD(aad(id));
      decipher.setAuthTag(bytes.subarray(12, 28));
      try {
        return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
      } catch {
        throw Error('Wrong passphrase or damaged school backup.');
      }
    },
  };
}

function checked(result, operation) {
  if (result.error)
    throw Error(operation + ' failed. Check the migrated schema, access and network.');
  return result.data;
}
function safePath(path) {
  if (
    !path ||
    path.split('/').some((s) => !s || s === '.' || s === '..' || /[\\?#%\u0000-\u001f]/.test(s))
  )
    throw Error('Invalid object path in school backup.');
  return path;
}
export function supabaseSchool(url, key) {
  const origin = new URL(url);
  if (!key || (origin.protocol !== 'https:' && !isLocal(origin)) || origin.origin !== url)
    throw Error(
      'Provide a Supabase origin without a trailing slash and a server-only service key.',
    );
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }) },
  });
  async function* pages(table) {
    let total;
    for (let offset = 0; offset === 0 || offset < total;) {
      let query = client.from(table).select('*', offset === 0 ? { count: 'exact' } : {});
      for (const column of keys[table]) query = query.order(column);
      const result = await query.range(offset, offset + pageSize - 1);
      const rows = checked(result, 'Read ' + table);
      if (offset === 0) total = result.count;
      if (
        !Number.isSafeInteger(total) ||
        (!rows.length && offset < total) ||
        offset + rows.length > total
      )
        throw Error('Incomplete data page. Retry with school writes paused.');
      offset += rows.length;
      if (rows.length) yield rows;
    }
  }
  async function inventory() {
    const objects = [];
    async function list(bucket, prefix) {
      for (let offset = 0; ;) {
        const entries = checked(
          await client.storage.from(bucket).list(prefix, {
            limit: 100,
            offset,
            sortBy: { column: 'name', order: 'asc' },
          }),
          'List ' + bucket,
        );
        if (!entries.length) return;
        for (const entry of entries) {
          const path = safePath(prefix ? prefix + '/' + entry.name : entry.name);
          if (!entry.id) await list(bucket, path);
          else
            objects.push({
              bucket,
              path,
              version: entry.updated_at,
              bytes: entry.metadata?.size,
              mime: entry.metadata?.mimetype,
            });
        }
        offset += entries.length;
      }
    }
    for (const bucket of buckets) {
      checked(await client.storage.getBucket(bucket), 'Check ' + bucket);
      await list(bucket, '');
    }
    return objects;
  }
  return {
    url,
    pages,
    inventory,
    async download({ bucket, path }) {
      const blob = checked(await client.storage.from(bucket).download(path), 'Download ' + bucket);
      return Buffer.from(await blob.arrayBuffer());
    },
    async upload({ bucket, path, mime }, bytes) {
      checked(
        await client.storage.from(bucket).upload(path, bytes, { contentType: mime, upsert: false }),
        'Restore ' + bucket,
      );
    },
    async insert(table, rows) {
      if (table === 'profiles') {
        // Use non-login accounts only for FK relationships in this isolated drill.
        for (const { id } of rows) {
          const result = checked(
            await client.auth.admin.createUser({
              id,
              email: id + '@recovery.invalid',
              password: randomBytes(32).toString('hex'),
              ban_duration: '876000h',
            }),
            'Provision isolated account',
          );
          if (result.user.id !== id)
            throw Error('Local Auth did not preserve the expected profile identifier.');
        }
        checked(await client.from(table).upsert(rows), 'Restore ' + table);
      } else if (table === 'workspace_head') {
        checked(await client.from(table).update(rows[0]).eq('id', true), 'Restore workspace head');
      } else if (table === 'workspace_entries') {
        checked(await client.from(table).upsert(rows), 'Restore workspace entries');
      } else if (table === 'audit_log') {
        checked(
          await client.from(table).insert(rows.map(({ id, ...row }) => row)),
          'Restore audit log',
        );
      } else {
        checked(await client.from(table).insert(rows), 'Restore ' + table);
      }
    },
  };
}

function isLocal(origin) {
  return origin.protocol === 'http:' && origin.hostname === '127.0.0.1' && !!origin.port;
}

function digestRow(digest, table, row) {
  // Local profile triggers maintain updated_at. Audit identifiers are generated by Postgres.
  if (table === 'profiles') row = { ...row, updated_at: undefined };
  if (table === 'audit_log') row = { ...row, id: undefined };
  digest.update(json(row)).update('\n');
}
async function scan(source, onPage, skipSeed = false) {
  const summary = {};
  for (const table of tables) {
    const digest = createHash('sha256');
    let count = 0,
      skipped = false;
    for await (const rows of source.pages(table)) {
      for (const row of rows) {
        if (skipSeed && table === 'audit_log' && !skipped) {
          if (!seedEvent(row)) throw Error('Unexpected local audit history.');
          skipped = true;
          continue;
        }
        digestRow(digest, table, row);
        count++;
      }
      if (onPage) await onPage(table, rows);
    }
    summary[table] = { count, digest: digest.digest('hex') };
  }
  if (summary.workspace_head.count !== 1) throw Error('Expected one workspace head.');
  return summary;
}
function seedEvent(row) {
  return (
    row.actor_id === null &&
    row.action ===
      'Recalculated report attendance from full-term register and recorded school session days'
  );
}

function collectReferences(refs, table, rows) {
  for (const row of rows) {
    if (table === 'workspace_entries') {
      if (row.section === 'students' && row.value?.photo?.startsWith('photo:'))
        refs.add('student-photos/' + row.value.photo.slice(6));
      if (['submissions', 'resources'].includes(row.section) && row.value?.storagePath)
        refs.add('learning-files/' + row.value.storagePath);
    }
    if (table === 'academic_year_archives') {
      for (const student of row.document.students ?? []) {
        if (student.photo?.startsWith('photo:'))
          refs.add('student-photos/' + student.photo.slice(6));
      }
      for (const r of [...(row.document.resources ?? []), ...(row.document.submissions ?? [])]) {
        if (r.storagePath) refs.add('learning-files/' + r.storagePath);
      }
    }
  }
}

export async function createBackup(source, directory, passphrase) {
  const salt = randomBytes(32);
  const blocks = encryptedBlocks(directory, passphrase, salt);
  await mkdir(directory, { mode: 0o700 });
  await writeFile(join(directory, 'salt'), salt, exclusive);
  const parts = [];
  const refs = new Set();
  const summary = await scan(source, async (table, rows) => {
    collectReferences(refs, table, rows);
    await blocks.put(parts.length, json(rows));
    parts.push({ table, count: rows.length });
  });
  const objects = await source.inventory();
  for (const object of objects) {
    const data = await source.download(object);
    if (object.bytes != null && object.bytes !== data.length)
      throw Error('Incomplete file download.');
    await blocks.put(parts.length, data);
    parts.push({ ...object, bytes: data.length, sha256: hash(data) });
    refs.delete(object.bucket + '/' + object.path);
  }
  if (refs.size)
    throw Error('Referenced school files are missing. Repair the source before backing up.');
  if (
    JSON.stringify(objects) !== JSON.stringify(await source.inventory()) ||
    JSON.stringify(summary) !== JSON.stringify(await scan(source))
  )
    throw Error('Data changed during export. Pause writes and use a new directory.');
  // A partial export has no final authenticated manifest and can never be restored.
  await blocks.put(
    'manifest',
    json({ format, source: source.url, createdAt: new Date().toISOString(), summary, parts }),
  );
  return verifyBackup(directory, passphrase);
}

function readManifest(bytes) {
  const manifest = utf8(bytes);
  if (manifest.format !== format) throw Error('Unsupported backup.');
  // Authenticated v1 archives from before Ghana reporting have neither table.
  const reporting = ['ghana_reporting_drafts', 'ghana_reporting_history'];
  if (!Object.hasOwn(manifest.summary, 'learner_family_entries'))
    manifest.summary.learner_family_entries = { count: 0, digest: hash(Buffer.alloc(0)) };
  if (reporting.every((name) => !Object.hasOwn(manifest.summary, name))) {
    for (const name of reporting)
      manifest.summary[name] = { count: 0, digest: hash(Buffer.alloc(0)) };
  }
  return manifest;
}

export async function verifyBackup(directory, passphrase) {
  const blocks = encryptedBlocks(directory, passphrase, await readFile(join(directory, 'salt')));
  const manifest = readManifest(await blocks.get('manifest'));
  const counts = Object.fromEntries(tables.map((t) => [t, 0]));
  let files = 0;
  for (const [index, part] of manifest.parts.entries()) {
    const data = await blocks.get(index);
    if (part.table) {
      const rows = utf8(data);
      if (!tables.includes(part.table) || !Array.isArray(rows) || rows.length !== part.count)
        throw Error('Invalid backup page.');
      counts[part.table] += rows.length;
    } else {
      if (
        !buckets.includes(part.bucket) ||
        !safePath(part.path) ||
        data.length !== part.bytes ||
        hash(data) !== part.sha256
      )
        throw Error('Invalid backup file.');
      files++;
    }
  }
  for (const table of tables) {
    if (counts[table] !== manifest.summary[table].count) throw Error('Missing data page.');
  }
  return { createdAt: manifest.createdAt, counts, files };
}

export async function restoreLocal(target, directory, passphrase) {
  if (!isLocal(new URL(target.url)))
    throw Error('Restore is restricted to a disposable loopback Supabase instance.');
  const report = await verifyBackup(directory, passphrase);
  const blocks = encryptedBlocks(directory, passphrase, await readFile(join(directory, 'salt')));
  const manifest = readManifest(await blocks.get('manifest'));
  if (manifest.source === target.url) throw Error('Source and restore origins must differ.');
  let hasSeed = false;
  for (const table of tables) {
    for await (const rows of target.pages(table)) {
      for (const row of rows) {
        if (table === 'workspace_head' && row.id === true) continue;
        if (table === 'workspace_entries' && row.section === 'settings' && defaultSetting(row))
          continue;
        if (table === 'audit_log' && !hasSeed && seedEvent(row)) {
          hasSeed = true;
          continue;
        }
        throw Error('Restore requires a freshly migrated, empty local school.');
      }
    }
  }
  if ((await target.inventory()).length) throw Error('Restore requires empty storage buckets.');
  for (const [index, part] of manifest.parts.entries()) {
    const bytes = await blocks.get(index);
    if (part.table) await target.insert(part.table, utf8(bytes));
    else {
      await target.upload(part, bytes);
      if (hash(await target.download(part)) !== part.sha256)
        throw Error('Restored file differs from backup.');
    }
  }
  const check = await scan(target, undefined, hasSeed);
  for (const table of tables) {
    if (JSON.stringify(check[table]) !== JSON.stringify(manifest.summary[table]))
      throw Error('Restored rows differ in ' + table + '. Discard this isolated target.');
  }
  if ((await target.inventory()).length !== report.files)
    throw Error('Restored file inventory differs.');
  return report;
}

function defaultSetting(row) {
  const initial = {
    name: 'Ayisatu Owen Schools',
    motto: '',
    address: '',
    phone: '',
    email: '',
    year: '2026/2027',
    term: 1,
    vacation: '',
    reopening: '',
  };
  const name = row.entry_key.slice(2);
  return (
    row.entry_key.startsWith('o:') && Object.hasOwn(initial, name) && initial[name] === row.value
  );
}
async function run() {
  const [command, folder, ...extra] = process.argv.slice(2);
  if (!folder || extra.length || !['create', 'verify', 'restore-local'].includes(command))
    throw Error('Usage: npm run school:backup -- create|verify|restore-local <directory>');
  const directory = resolve(folder);
  const password = process.env.AOS_BACKUP_PASSPHRASE;
  if (command === 'verify') return verifyBackup(directory, password);
  if (command === 'create')
    return createBackup(
      supabaseSchool(process.env.AOS_BACKUP_URL, process.env.AOS_BACKUP_SERVICE_KEY),
      directory,
      password,
    );
  return restoreLocal(
    supabaseSchool(process.env.AOS_RESTORE_URL, process.env.AOS_RESTORE_SERVICE_KEY),
    directory,
    password,
  );
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  run()
    .then((report) => console.log(JSON.stringify(report, null, 2)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
