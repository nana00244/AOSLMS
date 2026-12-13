import { useState } from 'react';
import { Button } from '../components/ui';
import { download } from '../store';
import { serialize, type Inputs, type Identity } from './inputs';
import type { Remote, reportingApi } from './cloud';

export function YearInputs({
  identity,
  read,
  online,
  copy,
}: {
  identity: Identity;
  read: ReturnType<typeof reportingApi>['read'];
  online: boolean;
  copy: (inputs: Inputs) => void;
}) {
  const start = Number(identity.year.split('/')[0]);
  const [year, choose] = useState(start ? String(start - 1) + '/' + start : '');
  const [file, show] = useState<Remote>();
  const [loading, busy] = useState(false);
  const [error, fail] = useState('');
  async function lookup() {
    busy(true);
    fail('');
    show(undefined);
    try {
      const draft = await read(year.trim());
      if (draft.inputs) show(draft);
      else fail('No shared inputs found for this academic year.');
    } catch {
      fail('Could not retrieve inputs. Check your connection and try again.');
    } finally {
      busy(false);
    }
  }
  const inputs = file?.inputs;
  return (
    <details className="gh-card">
      <summary>Previous years’ inputs and inventory</summary>
      <div className="gh-stack">
        <p>
          Open the last shared draft for a previous year. Download the full inputs file or carry its
          stock counts into {identity.year}. Check the counts and class names before reporting.
        </p>
        <div className="gh-row">
          <label>
            Previous academic year
            <input
              value={year}
              maxLength={80}
              disabled={loading}
              placeholder="2025/2026"
              onChange={(e) => {
                choose(e.target.value);
                show(undefined);
                fail('');
              }}
            />
          </label>
          <Button
            variant="secondary"
            disabled={!online || loading || !year.trim() || year.trim() === identity.year}
            onClick={() => void lookup()}
          >
            {loading ? 'Checking…' : 'Find inputs'}
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
        {inputs && (
          <>
            <p>
              Version {file.version} · {inputs.books.length} textbook entries ·{' '}
              {inputs.assets.length} facility entries · {inputs.actions.length} improvement actions
            </p>
            <div className="gh-actions">
              <Button
                variant="secondary"
                onClick={() =>
                  download(
                    'aos-inputs-' + year.replace(/[^0-9]/g, '') + '.json',
                    serialize({ name: identity.name, year: year.trim() }, inputs),
                    'application/json',
                  )
                }
              >
                Download previous inputs
              </Button>
              <Button
                disabled={!online}
                onClick={() => {
                  if (
                    confirm(
                      'Replace the current shared textbook and infrastructure counts with the inventory from ' +
                        year.trim() +
                        '?',
                    )
                  )
                    copy(inputs);
                }}
              >
                Carry inventory forward
              </Button>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
