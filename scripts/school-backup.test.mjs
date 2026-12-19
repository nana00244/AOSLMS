import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, dirname, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import {
  createBackup,
  restoreLocal,
  verifyBackup,
  tables,
  supabaseSchool,
} from './school-backup.mjs';

const key = 'synthetic-passphrase-for-tests';
const local = 'http://127.0.0.1:54321';
function school(source = false) {
  const db = Object.fromEntries(tables.map((t) => [t, []]));
  const objects = new Map();
  db.workspace_head = [
    { id: true, revision: source ? 51 : 3, document: { students: [], settings: {}, grades: {} } },
  ];
  if (source) {
    db.profiles = [{ id: 'staff', role: 'Teacher' }];
    db.workspace_entries = [
      {
        section: 'students',
        entry_key: 'i:a:1',
        ordinal: 1,
        value: { id: 'a', photo: 'photo:one.jpg' },
      },
      { section: 'settings', entry_key: 'o:name', value: 'Synthetic school' },
      { section: 'submissions', entry_key: 'i:1:1', value: { storagePath: 'user/files/item.pdf' } },
      { section: 'grades', entry_key: 'o:a|1|English', value: { sba: 42, exam: 44 } },
      { section: 'payments', entry_key: 'i:rec:1', value: { amount: 64 } },
    ];
    db.workspace_save_receipts = [{ actor: 'staff', operation_id: 'receipt', revision: 51 }];
    db.academic_year_archives = [{ year: '2025/2026', document: { grades: {} } }];
    db.learner_family_entries = [
      { id: 'note', document: { kind: 'Activity', subject: 'Science' } },
    ];
    db.ghana_reporting_drafts = [{ school_year: '2026/2027', version: 2, inputs: { books: [] } }];
    db.ghana_reporting_history = [
      { id: 'report-1', snapshot: { sheets: [{ name: 'Enrolment' }] } },
    ];
    db.learning_support_plans = [{ id: 'plan', student_id: 'a', document: { kind: 'check' } }];
    db.teaching_plans = [{ id: 'week', document: { week: 2 } }];
    db.bece_attempts = [{ id: 'paper', student_id: 'a', document: { answers: [1, 0, null] } }];
    db.learning_hub_assignments = [{ id: 'assignment', student_ids: ['a'] }];
    db.learning_hub_lessons = [{ id: 'fractions' }];
    db.learning_hub_attempts = Array.from({ length: 403 }, (_, n) => ({
      id: String(n),
      student_id: 'a',
      score: 80,
      assignment_id: 'assignment',
    }));
    db.learning_hub_readings = [{ id: 'reading', student_id: 'a' }];
    db.audit_log = [{ id: 1, action: 'school opened' }];
    objects.set('student-photos/one.jpg', Buffer.from([1, 2, 3, 5, 8]));
    objects.set('learning-files/user/files/item.pdf', Buffer.from('Private submission'));
    objects.set('school-website-assets/user/hero.webp', Buffer.from([0, 255, 42]));
  }
  return {
    url: source ? 'https://synthetic.invalid' : local,
    db,
    objects,
    async *pages(t) {
      for (let offset = 0; offset < db[t].length; offset += 200)
        yield structuredClone(db[t].slice(offset, offset + 200));
    },
    async inventory() {
      return [...objects.entries()].map(([name, bytes]) => {
        const [bucket, ...path] = name.split('/');
        return {
          bucket,
          path: path.join('/'),
          bytes: bytes.length,
          mime: 'application/octet-stream',
        };
      });
    },
    async download({ bucket, path }) {
      return objects.get(bucket + '/' + path);
    },
    async upload({ bucket, path }, bytes) {
      objects.set(bucket + '/' + path, bytes);
    },
    async insert(table, rows) {
      if (table === 'workspace_head') db[table] = rows;
      else db[table].push(...rows);
    },
  };
}
async function folder(t) {
  const parent = await mkdtemp(join(tmpdir(), 'aos-test-'));
  t.after(async () => {
    assert.equal(dirname(resolve(parent)), resolve(tmpdir()));
    assert.match(basename(parent), /^aos-test-[a-zA-Z0-9]{6}$/);
    await rm(parent, { recursive: true, force: true });
  });
  return join(parent, 'archive');
}
test('encrypted school recovery retains records, multi-page history and every file byte', async (t) => {
  const dir = await folder(t),
    src = school(true),
    dst = school();
  const report = await createBackup(src, dir, key);
  assert.equal(report.counts.learning_hub_attempts, 403);
  assert.equal(report.counts.learning_support_plans, 1);
  assert.equal(report.counts.teaching_plans, 1);
  assert.equal(report.counts.learner_family_entries, 1);
  assert.equal(report.counts.ghana_reporting_drafts, 1);
  assert.equal(report.counts.ghana_reporting_history, 1);
  assert.equal(report.counts.bece_attempts, 1);
  assert.equal(report.files, 3);
  assert.equal((await readFile(join(dir, '1.sealed'))).includes('Synthetic school'), false);
  assert.deepEqual(await restoreLocal(dst, dir, key), report);
  assert.deepEqual(dst.db, src.db);
  assert.deepEqual(dst.objects, src.objects);
  await assert.rejects(restoreLocal(dst, dir, key), /empty local/);
  await assert.rejects(restoreLocal(src, dir, key), /loopback/);
  await assert.rejects(createBackup(src, dir, key), /EEXIST/);
});
test('wrong key or corruption guarantees no restore writes', async (t) => {
  const dir = await folder(t),
    dst = school();
  await createBackup(school(true), dir, key);
  await assert.rejects(verifyBackup(dir, key + 'invalid'), /passphrase/);
  const last = join(dir, '14.sealed');
  const bytes = await readFile(last);
  bytes[bytes.length - 1] ^= 1;
  await writeFile(last, bytes);
  await assert.rejects(restoreLocal(dst, dir, key), /damaged/);
  assert.deepEqual(dst.db, school().db);
  assert.equal(dst.objects.size, 0);
});
test('a missing attachment or concurrent edit cannot produce a completed backup', async (t) => {
  const missing = school(true);
  missing.objects.delete('student-photos/one.jpg');
  await assert.rejects(createBackup(missing, await folder(t), key), /missing/);
  const source = school(true),
    dir = await folder(t);
  const read = source.download;
  source.download = async (ref) => {
    source.db.learning_hub_attempts[0].score = 100;
    return read(ref);
  };
  await assert.rejects(createBackup(source, dir, key), /Data changed/);
  await assert.rejects(verifyBackup(dir, key), /ENOENT/);
});

test('the Supabase adapter paginates past server caps and lists nested objects', async (t) => {
  const offsets = [];
  t.mock.method(globalThis, 'fetch', async (input, opts) => {
    const url = new URL(input);
    if (url.pathname === '/rest/v1/workspace_entries') {
      assert.equal(url.searchParams.get('order'), 'section.asc,entry_key.asc');
      const offset = Number(url.searchParams.get('offset'));
      offsets.push(offset);
      return Response.json([{ section: 'grades', entry_key: 'o:' + offset }], {
        headers: { 'content-range': offset + '-' + offset + '/3' },
      });
    }
    if (url.pathname.startsWith('/storage/v1/bucket/')) return Response.json({ id: 'test' });
    if (url.pathname === '/storage/v1/object/list/learning-files') {
      const { prefix, offset } = JSON.parse(opts.body);
      if (offset) return Response.json([]);
      if (!prefix) return Response.json([{ name: 'user', id: null }]);
      return Response.json([
        { name: 'work.pdf', id: 'object-1', metadata: { size: 21, mimetype: 'application/pdf' } },
      ]);
    }
    if (url.pathname.startsWith('/storage/v1/object/list/')) return Response.json([]);
    throw Error('Unexpected request in local test');
  });
  const adapter = supabaseSchool('https://synthetic.invalid', 'fake-service-key');
  const rows = [];
  for await (const page of adapter.pages('workspace_entries')) rows.push(...page);
  assert.equal(rows.length, 3);
  assert.deepEqual(offsets, [0, 1, 2]);
  const objects = await adapter.inventory();
  assert.equal(objects.length, 1);
  assert.equal(objects[0].path, 'user/work.pdf');
});
