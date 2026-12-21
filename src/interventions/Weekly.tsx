import { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { today, type Student } from '../data';
import { useStore } from '../store';
import { Button } from '../components/ui';
import { localRecovery } from '../recovery/offline';
import { addDays } from '../recovery/outcomes';
import { dashboard, type Snapshot } from './model';
import './coordination.css';

export function Weekly({
  students,
  subject,
  records,
}: {
  students: Student[];
  subject: string;
  records?: Pick<Snapshot, 'plans' | 'attempts'>;
}) {
  const {
    user,
    data: { settings },
  } = useStore();
  const day = today();
  const [offset, move] = useState(0);
  const [cache, show] = useState<Pick<Snapshot, 'plans' | 'attempts' | 'asOf'>>();
  const start = addDays(day, offset * 7 - ((new Date(day).getUTCDay() + 6) % 7));
  const end = addDays(start, 6);
  useEffect(() => {
    if (!user || records) return;
    let active = true;
    const scope = JSON.stringify([
      user.id,
      user.role,
      user.classes,
      user.classAllowedSubjects,
      settings.year,
    ]);
    localRecovery(user)
      .then(({ copy }) => {
        if (active) show(copy?.scope === scope ? copy : undefined);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [records, user, settings.year]);
  const work = useMemo(() => {
    const source = records ?? cache;
    if (!user || !source) return [];
    const snapshot = {
      asOf: day,
      pupils: students,
      plans: source.plans.filter((p) => p.subject === subject),
      attempts: source.attempts,
      family: [],
    };
    const { actions } = dashboard(
      user,
      students,
      snapshot,
      [],
      day,
      settings.year,
      settings.term,
      settings.termStartedOn,
    );
    return actions
      .filter((a) => a.subject === subject)
      .flatMap((a) => {
        const review = a.decision?.document.review;
        const dates = a.due
          ? [
              {
                label:
                  a.stage === 'Plan support' ? (a.decision?.document.route ?? a.stage) : a.stage,
                date: a.due,
                href: a.href,
              },
            ]
          : [];
        if (review && a.stage !== 'Baseline')
          dates.push({
            label: 'Review decision',
            date: review,
            href: '/interventions?' + new URLSearchParams({ q: a.student.id, subject }),
          });
        return dates.map((d) => ({
          ...d,
          key: a.key + d.label,
          student: a.student.name,
          topic: a.topic,
        }));
      })
      .filter((d) => d.date <= end && (offset === 0 || d.date >= start))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [records, cache, students, user, subject, day, settings, start, end, offset]);
  if (!records && !cache) return null;
  return (
    <details className="coord-panel">
      <summary>
        Weekly support · {students[0]?.classId} · {subject} · {work.length} scheduled or overdue
      </summary>
      <div className="coord-row">
        <Button variant="secondary" onClick={() => move(offset - 1)}>
          Previous week
        </Button>
        <strong>
          {start} – {end}
        </strong>
        <Button variant="secondary" onClick={() => move(offset + 1)}>
          Next week
        </Button>
        {!!offset && (
          <Button variant="secondary" onClick={() => move(0)}>
            This week
          </Button>
        )}
      </div>
      {!records && (
        <p>Downloaded records from {cache?.asOf.slice(0, 10)}. Refresh after reconnecting.</p>
      )}
      {!work.length && <p>No scheduled support in this week.</p>}
      {work.map((w) => (
        <p key={w.key}>
          <Link to={w.href}>
            {w.date} · {w.label}
          </Link>{' '}
          · {w.student} · {w.topic} {w.date < day ? ' · Overdue' : ''}
        </p>
      ))}
      <Link
        to={'/interventions?' + new URLSearchParams({ class: students[0]?.classId ?? '', subject })}
      >
        Review unresolved gaps and baseline checks
      </Link>
    </details>
  );
}
