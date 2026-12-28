import type { SupabaseClient } from '@supabase/supabase-js';
import { HttpError } from './security.ts';

export type BoundClient = SupabaseClient & { campusId?: string; baseClient?: SupabaseClient };
type Row = Record<string, any>;
// Implement the small PostgREST surface used by AOS inside the private school schema.
// Only server code builds commands. No query from a browser is forwarded to this bridge.
export function campusClient(
  base: SupabaseClient,
  school_id: string,
  actor_id: string,
): BoundClient {
  const send = async (cmd: Row) => {
    const direct =
      cmd.op === 'rpc' && (cmd.fn === 'campus_attendance' || cmd.fn === 'campus_snapshot');
    const result = await base.rpc(direct ? cmd.fn : 'campus_query', {
      school_id,
      actor_id,
      cmd: direct ? cmd.args : cmd,
    });
    if (result.error?.code === '42501')
      throw new HttpError(403, 'School access is paused or unavailable.');
    return result;
  };
  function from(table_name: string) {
    const filters: Row[] = [],
      orders: Row[] = [];
    const cmd: Row = { table_name, op: 'select', filters, orders };
    let projection = '*',
      single = false,
      optional = false;
    const execute = async () => {
      const result = await send(cmd);
      if (result.error) return result;
      const rows = (result.data as Row[]).map((row) => {
        if (projection === '*') return row;
        return Object.fromEntries(
          projection.split(',').map((raw) => {
            const [alias, source = alias] = raw.trim().split(':');
            const [column, key] = source.split('->>');
            return [alias, key ? row[column]?.[key] : row[column]];
          }),
        );
      });
      if (single && (rows.length > 1 || (!optional && !rows.length)))
        return { data: null, error: new Error('The selected record is unavailable.') };
      return { data: single ? (rows[0] ?? null) : rows, error: null };
    };
    const query = {
      select(fields = '*') {
        projection = fields;
        return query;
      },
      insert(values: Row) {
        Object.assign(cmd, { op: 'insert', values });
        return query;
      },
      update(values: Row) {
        Object.assign(cmd, { op: 'update', values });
        return query;
      },
      upsert(values: Row, options: { ignoreDuplicates?: boolean }) {
        if (!options.ignoreDuplicates) throw Error('Unsupported update');
        Object.assign(cmd, { op: 'upsert', values });
        return query;
      },
      delete() {
        cmd.op = 'delete';
        return query;
      },
      eq(key: string, val: unknown) {
        if (val === undefined) throw Error('Missing filter');
        filters.push({ key, val });
        return query;
      },
      in(key: string, val: unknown[]) {
        filters.push({ key, val, type: 'in' });
        return query;
      },
      is(key: string, val: null) {
        return query.eq(key, val);
      },
      or(condition: string) {
        if (condition !== 'owner_id.eq.' + actor_id + ',shared.eq.true')
          throw Error('Unsupported scope');
        filters.push({ key: 'owner_id', type: 'shared' });
        return query;
      },
      order(key: string, options?: { ascending?: boolean }) {
        orders.push({ key, desc: options?.ascending === false });
        return query;
      },
      range(start: number, end: number) {
        Object.assign(cmd, { start, count: end - start + 1 });
        return query;
      },
      limit(count: number) {
        cmd.count = count;
        return query;
      },
      single() {
        single = true;
        return query;
      },
      maybeSingle() {
        single = optional = true;
        return query;
      },
      then(resolve: (r: unknown) => void, reject: (e: unknown) => void) {
        return execute().then(resolve, reject);
      },
    };
    return query;
  }
  return {
    campusId: school_id,
    baseClient: base,
    auth: base.auth,
    storage: base.storage,
    from,
    rpc: (fn: string, args: Row) => send({ op: 'rpc', fn, args }),
  } as unknown as BoundClient;
}
