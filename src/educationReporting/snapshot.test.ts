import { expect, it } from 'vitest';
import { seed } from '../data';
import { emptyInputs } from './inputs';
import { sections, report, type Pack } from './sections';
import { metrics } from './metrics';
import { fingerprint, freezeReport } from './snapshot';

async function example(pack: Pack = 'Enrolment', reviewed = true) {
  const state = seed();
  const inputs = { ...emptyInputs(state), from: '2026-09-07', asOf: '2026-09-10' };
  const { name: school, year } = state.settings;
  const sheets = report(
    pack,
    sections(state, inputs, metrics(state, inputs)),
    inputs,
    '',
    9,
  ).sheets;
  const context = { school, year, term: inputs.term, asOf: inputs.asOf };
  const hash = await fingerprint(pack, reviewed, sheets, context);
  return {
    state,
    sheets,
    context,
    request: { pack, year, revision: 9, inputs, reviewed, fingerprint: hash },
  };
}
it('keeps history independent from subsequent roster changes and strips learner identities', async () => {
  const { state, request, sheets } = await example();
  const copy = await freezeReport(state, 9, request);
  const before = JSON.stringify(copy);
  for (const s of state.students) expect(before).not.toContain(s.name);
  expect(copy.sheets).toEqual(sheets);
  state.students = [];
  expect(JSON.stringify(copy)).toBe(before);
  await expect(freezeReport(state, 9, request)).rejects.toThrow(/preview has changed/);
});
it('refuses stale or altered reports, including changed dates with identical totals', async () => {
  const { state, request, context, sheets } = await example();
  await expect(freezeReport(state, 10, request)).rejects.toThrow(/Conflict/);
  await expect(freezeReport(state, 9, { ...request, year: '2025/2026' })).rejects.toThrow(
    /Conflict/,
  );
  await expect(freezeReport(state, 9, { ...request, reviewed: false })).rejects.toThrow(/Conflict/);
  expect(
    await fingerprint(request.pack, true, sheets, { ...context, asOf: '2026-09-11' }),
  ).not.toEqual(request.fingerprint);
});
it('allows draft storage but refuses to archive failed checks as reviewed', async () => {
  const { state, request } = await example('Census & EMIS', false);
  expect((await freezeReport(state, 9, request)).context.status).toContain('DRAFT');
  await expect(freezeReport(state, 9, { ...request, reviewed: true })).rejects.toThrow(
    /required checks/,
  );
});
