import { readJson, HttpError } from '../_shared/security.ts';
import { envelope } from '../../../src/exchange/model.ts';
import config from '../../../src/school-site.json' with { type: 'json' };
import { tokenPattern } from './reports.ts';
const { project, site } = config;
export async function fetchSchool(key: string) {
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
