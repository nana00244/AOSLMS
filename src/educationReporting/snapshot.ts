import type { State } from '../data.ts';
import { periodIssue, type Inputs } from './inputs.ts';
import { metrics } from './metrics.ts';
import { report, sections, type Pack } from './sections.ts';
import type { Sheet } from './types.ts';

export function reportStatus(reviewed: boolean, errors: number) {
  return reviewed
    ? 'Reviewed by school · For preparation only'
    : 'DRAFT · Not reviewed · ' + errors + ' blocking checks';
}

// Bind the preview to its content, regardless of how JSON object keys are ordered in Postgres.
export async function fingerprint(
  pack: Pack,
  reviewed: boolean,
  sheets: Sheet[],
  context: { school: string; year: string; term: number; asOf: string },
) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([
      context.school,
      context.year,
      context.term,
      context.asOf,
      pack,
      reviewed,
      sheets.map((s) => [s.name, s.note, s.headers, s.rows]),
    ]),
  );
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('');
}

export async function freezeReport(
  state: State,
  revision: number,
  request: {
    year: string;
    pack: Pack;
    inputs: Inputs;
    reviewed: boolean;
    fingerprint: string;
    revision: number;
  },
) {
  const { year, inputs, pack, reviewed } = request;
  if (year !== state.settings.year || revision !== request.revision)
    throw Error('Conflict: reload the latest school records before saving a report.');
  const invalid = periodIssue(inputs);
  if (invalid) throw Error(invalid);
  const result = report(
    pack,
    sections(state, inputs, metrics(state, inputs)),
    inputs,
    '',
    revision,
  );
  if (reviewed && result.errors) throw Error('Resolve required checks before reviewing.');
  const hash = await fingerprint(pack, reviewed, result.sheets, {
    school: state.settings.name,
    year,
    term: inputs.term,
    asOf: inputs.asOf,
  });
  if (hash !== request.fingerprint)
    throw Error('Conflict: the preview has changed. Refresh and check the figures again.');
  const context = {
    school: state.settings.name,
    year,
    term: inputs.term,
    asOf: inputs.asOf,
    attendanceFrom: result.attendanceFrom,
    status: reportStatus(reviewed, result.errors),
    generated: new Date().toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
  };
  return { pack, context, revision, sheets: result.sheets };
}
