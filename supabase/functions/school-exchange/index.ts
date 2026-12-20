import { z } from 'zod';
import {
  authenticate,
  serviceClient,
  serveApi,
  json,
  readJson,
  errorResponse,
} from '../_shared/http.ts';
import { HttpError } from '../_shared/security.ts';
import { emptyState } from '../../../src/emptyState.ts';
import { envelope, ref, period, kinds } from '../../../src/exchange/model.ts';
import config from '../../../src/school-site.json' with { type: 'json' };
import { census, digest, schoolReport, tokenPattern, newKey } from './reports.ts';

const { project, site } = config;
const installation = { project, site };
const scope = z.enum(kinds);
const review = z.string().regex(/^[a-f0-9]{64}$/);
const input = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('overview') }),
  z.strictObject({
    action: z.literal('prepare'),
    scope,
    period: period.optional(),
    archive: z.uuid().optional(),
    approval: z
      .strictObject({
        digest: review,
        recipient: z.string().trim().min(2).max(100),
        days: z.number().int().min(1).max(30),
        authorised: z.literal(true),
      })
      .optional(),
  }),
  z.strictObject({
    action: z.literal('connect'),
    key: z.string().regex(tokenPattern),
    approval: review.optional(),
  }),
  z.strictObject({ action: z.literal('revoke'), id: z.uuid() }),
  z.strictObject({ action: z.literal('toggle'), project: ref, active: z.boolean() }),
  z.strictObject({ action: z.literal('download'), id: z.uuid() }),
]);
const forbidden = () => json({ error: 'Access unavailable or expired.' }, 403);
const changed = () =>
  json({ error: 'The report changed. Preview and review the latest figures.' }, 409);
function unwrap<T>({ data, error }: { data: T; error: unknown }) {
  if (error) throw error;
  return data;
}
async function fetchSchool(key: string) {
  const other = key.match(tokenPattern)![1];
  if (other === project) throw new HttpError(400, 'Your own network reports are already included.');
  // No user-provided URL or redirects. Only the temporary read grant leaves this server.
  const response = await fetch('https://' + other + '.supabase.co/functions/v1/school-exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ action: 'read', scope: 'network' }),
  }).catch(() => null);
  if (!response?.ok || !response.body)
    throw new HttpError(400, 'Check the network key, its expiry and the school connection.');
  const value = await readJson(
    new Request('https://localhost/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: response.body,
      duplex: 'half',
    } as RequestInit),
    8192,
  );
  const entry = envelope.parse(value);
  if (
    entry.report.project !== other ||
    entry.report.site === site ||
    Date.parse(entry.issuedAt) > Date.now() + 60000 ||
    entry.report.period.asOf > new Date().toISOString().slice(0, 10)
  )
    throw new HttpError(400, 'The school or report period could not be verified.');
  return entry;
}
serveApi(async (request) => {
  try {
    if (new URL(Deno.env.get('SUPABASE_URL')!).hostname !== project + '.supabase.co')
      throw new HttpError(503, 'Check the configured school project.');
    const token = request.headers.get('authorization')?.match(/^Bearer (aos1_\S+)$/i)?.[1];
    if (token) {
      if (token.match(tokenPattern)?.[1] !== project) return forbidden();
      const read = z
        .strictObject({ action: z.literal('read'), scope })
        .parse(await readJson(request, 1024));
      const result = unwrap(
        await serviceClient().rpc('read_school_exchange', {
          digest_key: await digest(token),
          requested_scope: read.scope,
        }),
      );
      return result ? json(result) : forbidden();
    }
    const { client, profile } = await authenticate(request, 'workspace');
    if (!profile.active || profile.role !== 'Administrator') return forbidden();
    const actor = profile.id;
    const cmd = input.parse(await readJson(request, 4096));
    const grants = () => client.from('school_exchange_grants');
    const links = () => client.from('school_links');
    const history = () =>
      client
        .from('ghana_reporting_history')
        .select('id,school_year,term,as_of,pack')
        .eq('reviewed', true)
        .in('pack', ['Census & EMIS', 'All reports']);
    if (cmd.action === 'overview') {
      const [directory, archives] = await Promise.all([
        links().select('project,site,school_name,active').order('school_name'),
        history().order('created_at', { ascending: false }).limit(100),
      ]);
      const issued = [];
      for (let start = 0; ; start += 500) {
        const page =
          unwrap(
            await grants()
              .select(
                'id,scope,recipient,issued_at,issued_by,expires_at,revoked_at,revoked_by,last_read,read_count',
              )
              .order('issued_at', { ascending: false })
              .order('id')
              .range(start, start + 499),
          ) ?? [];
        issued.push(...page);
        if (page.length < 500) break;
      }
      const members = unwrap(directory) ?? [];
      const reports = [];
      for (const remote of [true, false]) {
        for (let start = 0; ; start += 500) {
          const read = remote
            ? client
                .from('school_network_reports')
                .select('id:source_id,issuedAt:issued_at,report:snapshot')
                .order('source_id')
            : grants()
                .select('id,issuedAt:issued_at,report:snapshot')
                .eq('scope', 'network')
                .order('id');
          const page = unwrap(await read.range(start, start + 499)) ?? [];
          for (const r of page) {
            const item = envelope.parse(r);
            if (
              remote
                ? members.some((m) => m.active && m.project === item.report.project)
                : item.report.project === project
            )
              reports.push(item);
          }
          if (page.length < 500) break;
        }
      }
      return json({
        project,
        members,
        reports,
        grants: issued,
        archives: unwrap(archives),
      });
    }
    if (cmd.action === 'download') {
      const row = unwrap(await grants().select('snapshot').eq('id', cmd.id).maybeSingle());
      return row ? json(row.snapshot) : forbidden();
    }
    if (cmd.action === 'revoke') {
      const result = unwrap(
        await grants()
          .update({ revoked_by: actor, revoked_at: new Date().toISOString() })
          .eq('id', cmd.id)
          .is('revoked_at', null)
          .select('id')
          .maybeSingle(),
      );
      return result ? json(result) : changed();
    }
    if (cmd.action === 'toggle') {
      const result = unwrap(
        await links()
          .update({ active: cmd.active, changed_by: actor, changed_at: new Date().toISOString() })
          .eq('project', cmd.project)
          .eq('active', !cmd.active)
          .select('project')
          .maybeSingle(),
      );
      return result ? json(result) : changed();
    }
    if (cmd.action === 'connect') {
      const data = await fetchSchool(cmd.key);
      const hash = await digest(JSON.stringify(data));
      if (!cmd.approval) return json({ report: data.report, digest: hash });
      if (cmd.approval !== hash) return changed();
      const imported = unwrap(await client.rpc('import_school_report', { actor, envelope: data }));
      return json({ imported });
    }
    let report;
    if (cmd.scope === 'emis') {
      if (!cmd.archive) throw new HttpError(400, 'Choose a reviewed Census & EMIS archive.');
      const record = unwrap(
        await client
          .from('ghana_reporting_history')
          .select('snapshot')
          .eq('id', cmd.archive)
          .eq('reviewed', true)
          .in('pack', ['Census & EMIS', 'All reports'])
          .maybeSingle(),
      );
      if (!record) return forbidden();
      report = census(record.snapshot, installation);
    } else {
      if (!cmd.period) throw new HttpError(400, 'Choose a reporting period.');
      const snapshot = unwrap(
        await client.rpc('read_workspace_snapshot_json', { known_revision: null }),
      );
      report = schoolReport(
        { ...emptyState(), ...snapshot.document },
        cmd.scope,
        cmd.period,
        installation,
      );
    }
    const hash = await digest(JSON.stringify(report));
    if (!cmd.approval) return json({ report, digest: hash });
    if (cmd.approval.digest !== hash) return changed();
    const key = newKey(project);
    const expires = new Date(Date.now() + cmd.approval.days * 86400000).toISOString();
    const saved = unwrap(
      await grants()
        .insert({
          scope: cmd.scope,
          recipient: cmd.approval.recipient,
          snapshot: report,
          issued_by: actor,
          secret_hash: await digest(key),
          expires_at: expires,
        })
        .select('id')
        .single(),
    );
    return json({ id: saved?.id, key, expires });
  } catch (error) {
    return errorResponse(error, 'School exchange temporarily unavailable.');
  }
});
