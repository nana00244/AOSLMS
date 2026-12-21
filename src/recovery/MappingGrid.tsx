import { useState } from 'react';
import { skillLabels } from './outcomes';
import { courseworkSubjectId, type Assignment } from '../data';
import { Field } from '../components/ui';

export function MappingGrid({
  assignment,
  slots,
}: {
  assignment: Assignment;
  slots: { slotKey: string; title: string }[];
}) {
  const [open, toggle] = useState(false);
  const [selected, select] = useState(slots[0]?.slotKey);
  const [query, search] = useState('');
  const [links, change] = useState(assignment.skillLinks ?? {});
  const [reviewed, setReview] = useState(false);
  const current = links[selected];
  const key = courseworkSubjectId(assignment.subject);
  const grade =
    Number(assignment.classId.match(/\d+/)?.[0]) + (/JHS/i.test(assignment.classId) ? 6 : 0);
  const words = (s: string): string[] => s.toLowerCase().match(/[a-z]{4,}/g) ?? [];
  const tokens = words(assignment.title + ' ' + slots.find((s) => s.slotKey === selected)?.title);
  const options = open
    ? [...skillLabels.values()]
        .filter(
          (s) =>
            courseworkSubjectId(s.subject) === key &&
            (s.id === current?.skillId ||
              (s.code + ' ' + s.sub_strand).toLowerCase().includes(query.toLowerCase().trim())),
        )
        .map((s) => ({
          ...s,
          rank:
            (s.code.startsWith('B' + grade + '.') ? 1 : 0) +
            words(s.sub_strand).filter((w) => tokens.includes(w)).length * 2,
        }))
        .sort((a, b) => b.rank - a.rank)
    : [];
  const changed = JSON.stringify(links) !== JSON.stringify(assignment.skillLinks ?? {});
  return (
    <details className="lr-details" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>NaCCA skill links · {Object.keys(links).length} linked</summary>
      <input type="hidden" name="curriculumLinks" value={JSON.stringify(links)} />
      {open && (
        <>
          <p>
            Link a score column only when it measures one skill. Suggestions use the class level and
            similar topic words. Leave mixed totals unlinked.
          </p>
          <div className="form-grid">
            <Field label="Score column">
              <select
                value={selected}
                onChange={(e) => {
                  select(e.target.value);
                  search('');
                }}
              >
                {slots.map((s) => (
                  <option key={s.slotKey} value={s.slotKey}>
                    {s.title}
                    {links[s.slotKey] ? ' · linked' : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Find topic or indicator">
              <input type="search" value={query} onChange={(e) => search(e.target.value)} />
            </Field>
            <Field label="Suggested indicator">
              <select
                value={current?.skillId ?? ''}
                onChange={(e) => {
                  const next = { ...links };
                  const skill = skillLabels.get(e.target.value);
                  if (!skill) delete next[selected];
                  else next[selected] = { skillId: skill.id, subject: skill.subject };
                  setReview(false);
                  change(next);
                }}
              >
                <option value="">Unlinked</option>
                {options.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.sub_strand}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {changed && (
            <label>
              <input
                type="checkbox"
                checked={reviewed}
                onChange={(e) => setReview(e.target.checked)}
              />{' '}
              I reviewed the selected indicators. Saving will update learner profiles for this
              class.
            </label>
          )}
        </>
      )}
      <input type="hidden" name="linksReviewed" value={String(!changed || reviewed)} />
    </details>
  );
}
