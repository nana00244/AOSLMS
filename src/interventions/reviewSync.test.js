import { it, expect, vi } from 'vitest';
import { reviewRequest } from '../../supabase/functions/learning-hub/reviews.ts';
import { exchange, latestReviews, reviewKey } from './reviewSync';
import { invokeBackend } from '../backend';
vi.mock('../backend', () => ({ invokeBackend: vi.fn() }));

const staff = { id: 'one', role: 'Teacher', active: true };
const scope = { owner: 'one', role: 'Teacher' };
const day = '2026-10-01';
const first = { key: 'a'.repeat(64), at: Date.parse(day) + 1, reviewed: true };
const undo = { ...first, at: first.at + 1, reviewed: false };
const second = { ...first, key: 'b'.repeat(64) };
const input = { action: 'intervention-reviews', day, role: 'Teacher', changes: [first] };
it('uses the authenticated actor and staff role for both marks and reads', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: [first] });
  const response = await reviewRequest({ rpc }, staff, input);
  expect(rpc).toHaveBeenCalledWith('sync_intervention_reviews', {
    actor: 'one',
    scope_role: 'Teacher',
    for_day: day,
    changes: [first],
  });
  expect(await response.json()).toEqual({ day, states: [first] });
  const admin = { ...staff, id: 'admin', role: 'Administrator' };
  await reviewRequest({ rpc }, admin, { ...input, role: 'Administrator', changes: [] });
  expect(rpc).toHaveBeenLastCalledWith('sync_intervention_reviews', {
    actor: 'admin',
    scope_role: 'Administrator',
    for_day: day,
    changes: [],
  });
});
it('rejects other roles, injected owners, duplicate or malformed rows and inconsistent dates', async () => {
  const rpc = vi.fn();
  for (const change of [
    { active: false },
    { role: 'Student' },
    { role: 'Accountant' },
    { role: 'Administrator' },
  ]) {
    expect((await reviewRequest({ rpc }, { ...staff, ...change }, input)).status).toBe(403);
  }
  for (const change of [
    { actor: 'two' },
    { day: '2999-10-01' },
    { changes: [first, first] },
    { changes: [{ ...first, at: first.at - 100 }] },
    { changes: [{ ...first, key: 'learner' }] },
    { changes: [{ ...first, reviewed: 'false' }] },
  ]) {
    await expect(reviewRequest({ rpc }, staff, { ...input, ...change })).rejects.toThrow();
  }
  expect(rpc).not.toHaveBeenCalled();
});
it('keeps the most recent edit per reminder independent of arrival order and favours undo on ties', () => {
  for (const changes of [
    [first, undo, second],
    [second, undo, first],
    [undo, { ...first, at: undo.at }, second],
  ]) {
    const map = latestReviews(changes);
    expect(map.get(first.key)).toEqual(undo);
    expect(map.get(second.key)).toEqual(second);
  }
});
it('keeps the queue until the matching day and every submitted edit are confirmed', async () => {
  for (const response of [
    { day, states: [first] },
    { day, states: [second] },
    { day, states: [] },
    { day: '2026-10-02', states: [undo] },
  ]) {
    invokeBackend.mockResolvedValueOnce(response);
    await expect(exchange(scope, day, [undo])).rejects.toThrow();
  }
  invokeBackend.mockResolvedValueOnce({ day, states: [undo] });
  expect(await exchange(scope, day, [first])).toEqual([undo]);
  expect(invokeBackend).toHaveBeenLastCalledWith('learning-hub', input, 'one');
});
it('creates stable opaque keys across devices while separating years and changed evidence', async () => {
  const key = await reviewKey('year', 'learner');
  expect(key).toMatch(/^[a-f0-9]{64}$/);
  expect(await reviewKey('year', 'learner')).toBe(key);
  expect(await reviewKey('next', 'learner')).not.toBe(key);
  expect(await reviewKey('year', 'new result')).not.toBe(key);
});
