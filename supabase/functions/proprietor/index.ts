import { z } from 'zod';
import { campusEmail } from '../../../src/accountRules.ts';
import { serviceClient, serveApi, json, readJson, errorResponse } from '../_shared/http.ts';
import { HttpError } from '../_shared/security.ts';
import { requireMfa } from '../_shared/mfa.ts';
import { newKey, digest, tokenPattern } from '../school-exchange/reports.ts';
import { fetchSchool } from '../school-exchange/peer.ts';
import { envelope, period } from '../../../src/exchange/model.ts';
import config from '../../../src/school-site.json' with { type: 'json' };
import {
  username,
  address,
  setup,
  name,
  records,
  verifyRecords,
  summary,
  type Workspace,
} from '../../../src/groups/model.ts';

import { registerPatch } from '../../../src/groups/patch.ts';
const activation = z.strictObject({
  action: z.literal('activate'),
  code: z.string().regex(/^grp_[0-9a-f]{64}$/),
  username,
  password: z.string().min(12).max(128),
});
const campus = z.uuid(),
  revision = z.number().int().positive(),
  approval = z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional();
const input = z.discriminatedUnion('action', [
  registerPatch,
  z.strictObject({ action: z.literal('home') }),
  z.strictObject({
    action: z.literal('school-admin'),
    campus,
    username,
    name,
    password: z.string().min(12).max(128),
  }),
  z.strictObject({ action: z.literal('years'), campus }),
  z.strictObject({ action: z.literal('backup-status'), campus }),
  z.strictObject({ action: z.literal('primary-backup-status') }),
  z.strictObject({ action: z.literal('create'), name }),
  z.strictObject({ action: z.literal('register'), setup, campus }),
  z.strictObject({ action: z.literal('edit'), setup, campus, revision }),
  z.strictObject({ action: z.literal('toggle'), active: z.boolean(), campus, revision }),
  z.strictObject({
    action: z.literal('delete-school'),
    campus,
    revision,
    kind: z.enum(['linked', 'hosted']),
    confirm: z.string().min(1).max(300),
  }),
  z.strictObject({ action: z.literal('open'), campus }),
  z.strictObject({ action: z.literal('save'), campus, revision, records }),
  z.strictObject({
    action: z.literal('invite'),
    campus: campus.optional(),
    label: name,
    independent: z.boolean().optional(),
  }),
  z.strictObject({ action: z.literal('revoke'), id: z.uuid() }),
  z.strictObject({ action: z.literal('publish'), campus, revision, period, approval }),
  z.strictObject({ action: z.literal('link'), key: z.string().regex(tokenPattern), approval }),
]);
const denied = () =>
  new HttpError(403, 'Access unavailable. Check your account and school with the group owner.');
serveApi(async (request) => {
  try {
    if (new URL(request.url).searchParams.has('school')) throw denied();
    if (new URL(Deno.env.get('SUPABASE_URL')!).hostname !== config.project + '.supabase.co')
      throw new HttpError(503, 'Check the configured school project.');
    const token = request.headers.get('authorization')?.match(/^Bearer (.{1,8192})$/i)?.[1];
    const client = serviceClient();
    const raw = await readJson(request, token ? 6000000 : 2048);
    if ((raw as { action?: string })?.action === 'activate') {
      const cmd = activation.parse(raw);
      const hash = await digest(cmd.code);
      const invite = await client
        .from('aos_group_access')
        .select('id')
        .eq('secret_hash', hash)
        .is('revoked_at', null)
        .is('account_id', null)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (invite.error) throw invite.error;
      if (!invite.data)
        throw new HttpError(400, 'This invitation is invalid, expired or already used.');
      const created = await client.auth.admin.createUser({
        email: address(cmd.username),
        password: cmd.password,
        email_confirm: true,
        app_metadata: { aos_portal: 'groups-v1' },
      });
      if (created.error || !created.data.user)
        throw new HttpError(
          400,
          'Account creation failed. Try another username and a strong password.',
        );
      const actor = created.data.user.id;
      const { error } = await client.rpc('manage_aos_group', {
        actor,
        cmd: { action: 'claim', hash },
      });
      if (error) {
        // A concurrent activation or revocation won. Only remove our unclaimed account.
        if (error.code === '42501') await client.auth.admin.deleteUser(actor);
        throw error;
      }
      return json({ success: true });
    }
    if (!token) throw new HttpError(401, 'Sign in first.');
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user)
      throw new HttpError(
        error?.status && error.status >= 500 ? 503 : 401,
        'Unable to verify sign-in.',
      );
    const actor = data.user.id;
    if (data.user.app_metadata?.aos_school || data.user.app_metadata?.aos_portal === 'school-v1')
      throw denied();
    const dedicated = data.user.app_metadata?.aos_portal === 'groups-v1';
    if (!dedicated) {
      const profile = await client
        .from('profiles')
        .select('role,active')
        .eq('id', actor)
        .maybeSingle();
      if (profile.error) throw profile.error;
      if (!profile.data?.active || profile.data.role !== 'Administrator') throw denied();
    }
    await requireMfa(client, token, { id: actor, role: 'Administrator' }, data.user);
    const cmd = input.parse(raw);
    if (cmd.action === 'delete-school') {
      // Recheck ownership, revision and remaining files on each batch, including retries.
      for (let i = 0; i < 25; i++) {
        const result = await client.rpc('delete_group_school', {
          actor,
          cid: cmd.campus,
          expected_revision: cmd.revision,
          expected_kind: cmd.kind,
          confirmed_name: cmd.confirm,
        });
        if (result.error) throw result.error;
        if (result.data?.deleted) return json({ deleted: true });
        const files: { bucket_id: string; name: string }[] = result.data.files;
        for (const bucket of new Set(files.map((file) => file.bucket_id))) {
          const paths = files.filter((file) => file.bucket_id === bucket).map((file) => file.name);
          const removal = await client.storage.from(bucket).remove(paths);
          if (removal.error)
            throw new HttpError(503, 'School paused. Retry deletion to finish removing files.');
        }
      }
      return json({ error: 'School paused. Retry deletion to finish removing files.' }, 503);
    }
    if (cmd.action === 'patch') {
      const result = await client.rpc('patch_campus_register', { actor, cmd });
      if (result.error) throw result.error;
      return json(result.data);
    }
    const run = async (command: unknown) => {
      const result = await client.rpc('manage_aos_group', { actor, cmd: command });
      if (result.error) throw result.error;
      return result.data;
    };
    if (cmd.action === 'home') {
      const home = await run(cmd);
      if (!home.setup) {
        const ids = home.campuses.filter((c: any) => c.kind === 'hosted').map((c: any) => c.id);
        if (ids.length) {
          const list = await client
            .from('aos_school_accounts')
            .select('school')
            .eq('founder', true)
            .in('school', ids);
          if (list.error) throw list.error;
          if (['Owner', 'Proprietor'].includes(home.role)) {
            const active = home.campuses
              .filter((c: any) => c.kind === 'hosted' && c.active)
              .map((c: any) => c.id);
            if (active.length) {
              const reports = await client
                .from('aos_learning_outcomes')
                .select('school,year,term,published_at,metrics')
                .in('school', active)
                .eq('shared', true)
                .order('published_at', { ascending: false })
                .limit(500);
              if (reports.error) throw reports.error;
              home.outcomes = reports.data.filter((r) => r.metrics.learners >= 10);
            }
          }
          const ready = new Set(list.data.map((row) => row.school));
          for (const c of home.campuses) if (c.kind === 'hosted') c.adminReady = ready.has(c.id);
        }
      }
      return json(home);
    }
    if (cmd.action === 'primary-backup-status') {
      if (dedicated) throw denied();
      const status = await client.rpc('school_backup_health', {
        cid: '00000000-0000-0000-0000-000000000000',
      });
      if (status.error) throw status.error;
      return json(status.data);
    }
    if (cmd.action === 'backup-status') {
      const home = await run({ action: 'home' });
      if (!home.campuses?.some((c: any) => c.id === cmd.campus && c.kind === 'hosted' && c.active))
        throw denied();
      const status = await client.rpc('school_backup_health', { cid: cmd.campus });
      if (status.error) throw status.error;
      return json(status.data);
    }
    if (cmd.action === 'years') {
      await run({ action: 'open', campus: cmd.campus });
      const history = await client
        .from('aos_school_years')
        .select('year,archived_at,records')
        .eq('school', cmd.campus)
        .order('archived_at', { ascending: false });
      if (history.error) throw history.error;
      return json(history.data);
    }
    if (cmd.action === 'school-admin') {
      const home = await run({ action: 'home' });
      if (
        !['Owner', 'Proprietor'].includes(home.role) ||
        !home.campuses.some(
          (c: any) => c.id === cmd.campus && c.active && c.kind === 'hosted' && !c.adminReady,
        )
      )
        throw denied();
      const existing = await client
        .from('aos_school_accounts')
        .select('school')
        .eq('school', cmd.campus)
        .eq('founder', true)
        .maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) throw new HttpError(409, 'School administrator already activated.');
      const email = campusEmail(cmd.campus, cmd.username);
      const created = await client.auth.admin.createUser({
        email,
        password: cmd.password,
        email_confirm: true,
        app_metadata: { aos_portal: 'school-v1', aos_school: cmd.campus },
      });
      if (created.error || !created.data.user)
        throw new HttpError(400, 'Check your username and password and try again.');
      const uid = created.data.user.id;
      const bound = await client.rpc('campus_account', {
        actor,
        uid,
        school_id: cmd.campus,
        details: {
          full_name: cmd.name,
          email,
          username: cmd.username,
          role: 'Administrator',
          active: true,
        },
        first_admin: true,
      });
      if (bound.error) {
        if (['23505', '42501', '23514', 'P0002'].includes(bound.error.code))
          await client.auth.admin.deleteUser(uid);
        throw bound.error;
      }
      return json({ success: true });
    }
    if (cmd.action === 'invite') {
      const code = 'grp_' + newKey(config.project).slice(-64);
      return json({ ...(await run({ ...cmd, hash: await digest(code) })), code });
    }
    if (cmd.action === 'register') {
      const project = cmd.campus
        .replaceAll('-', '')
        .slice(0, 20)
        .replace(/[0-9]/g, (n) => String.fromCharCode(103 + Number(n)));
      return json(await run({ ...cmd, project }));
    }
    if (cmd.action === 'link') {
      const home = await run({ action: 'home' });
      if (!['Owner', 'Proprietor'].includes(home.role)) throw denied();
      let entry;
      if (cmd.key.match(tokenPattern)?.[1] === config.project) {
        let result = await client.rpc('read_school_exchange', {
          digest_key: await digest(cmd.key),
          requested_scope: 'network',
        });
        if (result.error) throw result.error;
        if (!result.data)
          result = await client.rpc('read_campus_exchange', {
            digest_key: await digest(cmd.key),
            requested_scope: 'network',
          });
        if (result.error) throw result.error;
        if (!result.data) throw new HttpError(400, 'Check the school network key and expiry.');
        entry = envelope.parse(result.data);
      } else entry = await fetchSchool(cmd.key);
      const key = await digest(JSON.stringify(entry));
      if (!cmd.approval) return json({ report: entry.report, approval: key });
      if (cmd.approval !== key)
        throw new HttpError(409, 'Preview the updated school report again.');
      return json(await run({ action: 'link', entry }));
    }
    if (cmd.action === 'save' || cmd.action === 'edit' || cmd.action === 'publish') {
      const w: Workspace = await run({ action: 'open', campus: cmd.campus });
      if (w.revision !== cmd.revision)
        throw new HttpError(409, 'The school changed. Reopen it before saving.');
      if (cmd.action === 'save') verifyRecords(cmd.records, w.setup, w.records);
      if (cmd.action === 'edit') {
        if (w.records.pupils.length && cmd.setup.year !== w.setup.year)
          throw new HttpError(400, 'The academic year is locked after enrolment.');
        verifyRecords(w.records, cmd.setup);
      }
      if (cmd.action === 'publish') {
        const report = summary(w, cmd.period);
        const key = await digest(JSON.stringify(report));
        if (!cmd.approval) return json({ report, approval: key });
        if (cmd.approval !== key) throw new HttpError(409, 'Review the latest figures again.');
        return json(
          await run({
            action: 'publish',
            campus: cmd.campus,
            revision: cmd.revision,
            entry: { id: crypto.randomUUID(), issuedAt: new Date().toISOString(), report },
          }),
        );
      }
    }
    return json(await run(cmd));
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === '42501') return errorResponse(denied());
    if (code === 'PT429')
      return json({ error: 'Request limit reached. Try again in a minute.' }, 429);
    if (code === '23505')
      return json(
        { error: 'Already registered. Refresh the directory or choose a different school name.' },
        409,
      );
    return errorResponse(error);
  }
});
