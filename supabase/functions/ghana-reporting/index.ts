import { z } from 'zod';
import { authenticate, json, serveApi, readJson, errorResponse } from '../_shared/http.ts';
import { emptyState } from '../../../src/emptyState.ts';
import { schema } from '../../../src/educationReporting/inputs.ts';
import { packages } from '../../../src/educationReporting/sections.ts';
import { freezeReport } from '../../../src/educationReporting/snapshot.ts';

const year = z.string().min(1).max(80);
const revision = z.number().int().nonnegative();
const requestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('draft'), year }),
  z.strictObject({ action: z.literal('save'), year, version: revision, inputs: schema }),
  z.strictObject({
    action: z.literal('archive'),
    year,
    revision,
    inputs: schema,
    pack: z.enum(Object.keys(packages) as (keyof typeof packages)[]),
    reviewed: z.boolean(),
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  z.strictObject({ action: z.literal('history'), offset: z.number().int().min(0).max(1000000) }),
  z.strictObject({ action: z.literal('open'), id: z.uuid() }),
]);

serveApi(async (request) => {
  if (request.method === 'OPTIONS') return json({});
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    // Share the existing workspace rate limit, session verification and MFA policy.
    const { client, profile } = await authenticate(request, 'workspace');
    if (!profile.active || profile.role !== 'Administrator')
      return json({ error: 'Administrator access required.' }, 403);
    const input = requestSchema.parse(await readJson(request, 2000000));
    if (input.action === 'draft') {
      const { data, error } = await client
        .from('ghana_reporting_drafts')
        .select('version,changedAt:changed_at,inputs')
        .eq('school_year', input.year)
        .maybeSingle();
      if (error) throw error;
      return json(data ?? { version: 0, inputs: null, changedAt: null });
    }
    if (input.action === 'history') {
      const { data, error } = await client
        .from('ghana_reporting_history')
        .select('id,year:school_year,term,pack,asOf:as_of,reviewed,createdAt:created_at')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(input.offset, input.offset + 19);
      if (error) throw error;
      return json(data);
    }
    if (input.action === 'open') {
      const { data, error } = await client
        .from('ghana_reporting_history')
        .select('snapshot')
        .eq('id', input.id)
        .maybeSingle();
      if (error) throw error;
      return data ? json(data.snapshot) : json({ error: 'Report unavailable.' }, 404);
    }
    const actor = profile.id;
    if (input.action === 'save') {
      const { data, error } = await client.rpc('save_ghana_report', {
        actor,
        active_year: input.year,
        expected: input.version,
        payload: input.inputs,
      });
      if (error) throw error;
      return json(data);
    }
    // Derive frozen reports from the school records. Clients never supply worksheet content.
    const { data: stored, error: readError } = await client.rpc('read_workspace_snapshot_json', {
      known_revision: null,
    });
    if (readError) throw readError;
    const state = {
      ...emptyState(),
      ...stored.document,
      users: stored.profiles.map((p: any) => ({
        id: p.id,
        active: p.active,
        role: p.role,
        classes: p.classes ?? [],
        classAllowedSubjects: p.class_allowed_subjects,
      })),
    };
    const snapshot = await freezeReport(state, stored.revision, input);
    const { data, error } = await client.rpc('save_ghana_report', {
      actor,
      active_year: input.year,
      expected: input.revision,
      payload: snapshot,
      digest_key: input.fingerprint,
      is_reviewed: input.reviewed,
    });
    if (error) throw error;
    return json(data);
  } catch (e) {
    return errorResponse(e, 'Unable to access school reports.');
  }
});
