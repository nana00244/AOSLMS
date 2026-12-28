import { expect, test, vi } from 'vitest';
import { scopedSave } from '../supabase/functions/workspace/scopedSave';
import { seed } from './data';
import { mergeRegisterRefresh, mergeSaveResult } from './saveAcknowledgement';

test('only merges a register refresh into its exact base and preserves unrelated entries', () => {
  const current = { revision: 7, state: seed() };
  const attendance = { '2026-01-05|1|new': 'Late' as const };
  const refresh = {
    baseRevision: 7,
    revision: 9,
    registerDelta: { attendance, conduct: {}, logs: [] },
  };
  const next = mergeRegisterRefresh(current, refresh)!;
  expect(next.revision).toBe(9);
  expect(next.state.attendance).toEqual({ ...current.state.attendance, ...attendance });
  expect(next.state.students).toBe(current.state.students);
  expect(next.state.logs).toEqual([]);
  expect(current.state.attendance['2026-01-05|1|new']).toBeUndefined();
  expect(mergeRegisterRefresh(next, refresh)).toBeUndefined();
  expect(mergeRegisterRefresh(undefined, refresh)).toBeUndefined();
});
const operationId = '00000000-0000-4000-8000-000000000001';
test('scoped save validates attitudes and preserves blanks in compact acknowledgements', async () => {
  for (const [attitudes, valid] of [
    [{ conduct: '', neatness: 'NEAT & ORDERLY' }, true],
    [{ unknown: 'EXEMPLARY' }, false],
    [{ conduct: 'INVALID' }, false],
  ] as const) {
    const { client, profile, state, id, input, rpc } = setup();
    const request = {
      ...input,
      changes: [{ collection: 'conduct', id, before: state.conduct[id], after: { attitudes } }],
    };
    if (valid) {
      const result = await scopedSave(client, profile, request);
      expect(result.changes[0].after.attitudes).toEqual(attitudes);
    } else {
      await expect(scopedSave(client, profile, request)).rejects.toThrow();
      expect(rpc.mock.calls.some(([name]) => name.startsWith('commit_'))).toBe(false);
    }
  }
});
function setup(role = 'Administrator', completed = false) {
  const state = seed();
  const profile = {
    id: 'staff',
    full_name: 'Staff',
    email: 'staff@example.test',
    role,
    active: true,
    student_id: null,
    username: null,
    class_allowed_subjects: null,
    classes: [],
  };
  const rpc = vi.fn(async (name: string) => ({
    data:
      name === 'read_workspace_save_context'
        ? { document: state, profiles: [profile], revision: 3 }
        : { revision: 4, alreadyApplied: false },
  }));
  const client = {
    rpc,
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          in: async () => ({ data: completed ? [{ operation_id: operationId, revision: 3 }] : [] }),
        }),
      }),
    })),
  };
  const id = state.students[0].id + '|1';
  const input = {
    action: 'save-pending',
    operationId,
    changes: [{ collection: 'remarks', id, before: state.remarks[id], after: 'New' }],
  };
  return { state, profile, client, rpc, id, input };
}
test('scoped save returns confirmed record only, no full snapshot read', async () => {
  const { client, profile, input, rpc, id } = setup();
  const result = await scopedSave(client, profile, input);
  expect(result).toEqual({
    confirmed: true,
    revision: 4,
    baseRevision: 3,
    changes: [{ collection: 'remarks', id, after: 'New' }],
  });
  expect(rpc.mock.calls.map(([name]) => name)).toEqual([
    'read_workspace_save_context',
    'commit_workspace_maps_once',
  ]);
  expect(result).not.toHaveProperty('state');
});
test('unassigned teacher cannot write; confirmed receipt retry does not write again', async () => {
  const denied = setup('Teacher');
  await expect(scopedSave(denied.client, denied.profile, denied.input)).rejects.toThrow(
    'Class or subject',
  );
  expect(denied.rpc).toHaveBeenCalledTimes(1);
  const retry = setup('Administrator', true);
  const result = await scopedSave(retry.client, retry.profile, retry.input);
  expect(result.revision).toBe(3);
  expect(retry.rpc).toHaveBeenCalledTimes(1);
  expect(result.changes[0].after).toBe(retry.state.remarks[retry.id]);
});

function teacherRegister(reportRevision = 4) {
  const { client, profile, state } = setup('Teacher');
  const [first, other, , , classmate] = state.students;
  const teacher = { ...profile, classes: [first.classId] };
  const mark = '2026-01-06|1|' + first.id;
  const input = {
    action: 'save-pending',
    operationId,
    changes: [{ collection: 'attendance', id: mark, after: 'Present' }],
  };
  let revision = 3;
  const rpc = vi.fn(async (name: string, args: any) => {
    if (name === 'commit_workspace_maps_once') {
      expect(args.expected_revision).toBe(3);
      revision = reportRevision;
      return { data: { revision: 4, alreadyApplied: false } };
    }
    expect(name).toBe('read_workspace_save_context');
    if (revision === 3) return { data: { document: state, profiles: [teacher], revision } };
    expect(args.changes).toContainEqual({ collection: 'conduct', id: classmate.id + '|1' });
    expect(args.changes).not.toContainEqual({ collection: 'conduct', id: other.id + '|1' });
    const conduct = {
      [first.id + '|1']: { attendanceTotal: '1', attendanceAttended: '1' },
      [classmate.id + '|1']: { attendanceTotal: '1', attendanceAttended: '0' },
      [other.id + '|1']: { attendanceTotal: '9' },
    };
    return { data: { revision, document: { conduct } } };
  });
  return { client: { ...client, rpc }, teacher, input, state, mark, classmate, other };
}

test('a teacher mark confirms class totals without exposing another class or changing old state', async () => {
  const { client, teacher, input, state, mark, classmate, other } = teacherRegister();
  const result = await scopedSave(client, teacher, input);
  if ('reload' in result) throw Error('Expected a compact confirmation');
  expect(result.changes).toHaveLength(3);
  expect(result.changes.some((c) => c.id === other.id + '|1')).toBe(false);
  const original = structuredClone(state);
  const ack = { ...result, confirmed: true as const };
  const merged = mergeSaveResult({ revision: 3, state }, ack);
  expect(merged.revision).toBe(4);
  expect(merged.state.attendance[mark]).toBe('Present');
  expect(merged.state.conduct[classmate.id + '|1'].attendanceTotal).toBe('1');
  expect(state).toEqual(original);
  const newer = { revision: 5, state };
  expect(mergeSaveResult(newer, ack)).toBe(newer);
});

test('a concurrent save during report calculation requires a fresh snapshot', async () => {
  const { client, teacher, input } = teacherRegister(5);
  const result = await scopedSave(client, teacher, input);
  expect(result).toMatchObject({ reload: true, changes: [] });
  expect(
    client.rpc.mock.calls.filter(([name]) => name === 'commit_workspace_maps_once'),
  ).toHaveLength(1);
});

test('teacher attendance still rejects another class and weekend dates before commit', async () => {
  const { client, teacher, input, other, mark } = teacherRegister();
  for (const id of ['2026-01-06|1|' + other.id, mark.replace('01-06', '01-10')]) {
    await expect(
      scopedSave(client, teacher, {
        ...input,
        changes: [{ ...input.changes[0], id }],
      }),
    ).rejects.toThrow();
  }
  expect(client.rpc.mock.calls.every(([name]) => name === 'read_workspace_save_context')).toBe(
    true,
  );
});
