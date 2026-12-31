import { Button } from '../components/ui';
import { useState } from 'react';
import { topicId, topicLimit } from './topicId';

export function TopicEntry({
  level,
  add,
  selected = [],
  pending,
  label = 'Add a topic',
}: {
  level: string;
  add: (id: string) => void;
  selected?: string[];
  pending?: (value: boolean) => void;
  label?: string;
}) {
  const [value, set] = useState('');
  const id = topicId(level, value);
  const duplicate = selected.some((s) => s.toLowerCase() === id.toLowerCase());
  function update(v: string) {
    set(v);
    pending?.(!!v.trim());
  }
  function accept() {
    if (id && !duplicate) {
      add(id);
      update('');
    }
  }
  return (
    <div className="tp-stack">
      <div className="tp-row">
        <label style={{ flex: '1 1 15rem' }}>
          {label}
          <input
            value={value}
            maxLength={topicLimit}
            placeholder="e.g. How clouds form"
            onChange={(e) => update(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                accept();
              }
            }}
          />
        </label>
        <Button type="button" variant="secondary" disabled={!id || duplicate} onClick={accept}>
          Add topic
        </Button>
      </div>
      {value.trim() && (
        <small role="status">
          {!id
            ? 'Enter a topic without links, email addresses or markup.'
            : duplicate
              ? 'Already selected. Assign it to more periods below.'
              : 'Select Add topic or press Enter to include this topic.'}
        </small>
      )}
    </div>
  );
}
export const disclosure =
  'Lesson generation searches online using the topic or curriculum goal, subject and level. Leave out names and private details. Check sources and videos before sharing with learners.';
