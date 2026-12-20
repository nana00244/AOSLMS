import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore } from '../store';
import type { User } from '../data';
import { profileAccess } from '../learnerProfile/permissions';
import { learningTransaction as store } from '../learningHub/offlineHub';
import { dashboard } from './model';
import { useDashboard } from './useDashboard';
import { reminders, type Reminder } from './reminders';

interface Scope {
  user: User;
  rooms: string[];
  cacheKey: string;
}
interface Props {
  overview?: boolean;
  children: (props: StaffFeed) => ReactNode;
}
export type StaffFeed = Scope &
  ReturnType<typeof useDashboard> & {
    result?: ReturnType<typeof dashboard>;
    daily: Reminder[];
    alerts: Reminder[];
    toggle: (item: Reminder) => void;
  };
export function StaffActions({ overview, children }: Props) {
  const { user, data, allowedClasses } = useStore();
  if (!user?.active || !['Administrator', 'Teacher'].includes(user.role))
    return overview ? null : <p>Teaching staff access required.</p>;
  const rooms = allowedClasses.filter((room) => profileAccess(user, room));
  if (!rooms.length) return overview ? null : <p>No teaching classes assigned.</p>;
  const cacheKey = JSON.stringify([
    'learner',
    user.id,
    'interventions-v1',
    user.role,
    rooms,
    user.classAllowedSubjects,
    data.settings.year,
  ]);
  return <Feed key={cacheKey} {...{ overview, user, rooms, cacheKey, children }} />;
}
type Reviewed = { day: string; tokens: string[] };
function Feed({ overview, user, rooms, cacheKey, children }: Props & Scope) {
  const { data, notify } = useStore();
  const feed = useDashboard(user.id, cacheKey, overview);
  const { day, snapshot, pending } = feed;
  const year = data.settings.year;
  const result = useMemo(
    () => snapshot && dashboard(user, data.students, snapshot, pending, day, year),
    [user, data.students, snapshot, pending, day, year],
  );
  // Private to this account, permission scope and device. Cleared with the learner
  // cache on sign out. Never write to the school record for an acknowledgement.
  const key = cacheKey + ':reviewed';
  const [saved, setSaved] = useState<Reviewed>();
  useEffect(() => {
    let active = true;
    void store<Reviewed | undefined>('readonly', (s) => s.get(key))
      .then((value) => {
        if (active && value?.day === day) setSaved((old) => (old?.day === day ? old : value));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [day, key]);
  const seen = new Set(saved?.day === day ? saved.tokens : []);
  function toggle(reminder: Reminder) {
    if (reminder.reviewed) seen.delete(reminder.token);
    else seen.add(reminder.token);
    const next = { day, tokens: [...seen] };
    setSaved(next);
    void store('readwrite', (s) => s.put(next, key)).catch(() =>
      notify('Review status is only available until you leave this page.'),
    );
  }
  const actions = result?.actions ?? [];
  return children({
    ...feed,
    user,
    rooms,
    cacheKey,
    result,
    toggle,
    daily: reminders(actions, user.role, 'today', day, seen),
    alerts: reminders(actions, user.role, 'alerts', day, seen),
  });
}
