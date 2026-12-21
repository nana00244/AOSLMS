import { useMemo, type ReactNode } from 'react';
import { useStore } from '../store';
import type { User } from '../data';
import { profileAccess } from '../learnerProfile/permissions';
import { useReviewSync } from './useReviewSync';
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
    reviewStatus: string;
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
function Feed({ overview, user, rooms, cacheKey, children }: Props & Scope) {
  const { data } = useStore();
  const feed = useDashboard(user.id, cacheKey, overview);
  const { day, snapshot, pending } = feed;
  const year = data.settings.year;
  const result = useMemo(
    () =>
      snapshot &&
      dashboard(
        user,
        data.students,
        snapshot,
        pending,
        day,
        year,
        data.settings.term,
        data.settings.termStartedOn,
      ),
    [
      user,
      data.students,
      snapshot,
      pending,
      day,
      year,
      data.settings.term,
      data.settings.termStartedOn,
    ],
  );
  const tokens = useMemo(() => {
    const actions = result?.actions ?? [];
    return [
      ...reminders(actions, user.role, 'today', day),
      ...reminders(actions, user.role, 'alerts', day),
    ].map((r) => r.token);
  }, [result, user.role, day]);
  const {
    seen,
    toggle,
    status: reviewStatus,
    refreshReviews,
  } = useReviewSync({ owner: user.id, role: user.role, year, day, cacheKey, tokens });
  const actions = result?.actions ?? [];
  return children({
    ...feed,
    refresh: () => {
      feed.refresh();
      refreshReviews();
    },
    reviewStatus,
    user,
    rooms,
    cacheKey,
    result,
    toggle,
    daily: reminders(actions, user.role, 'today', day, seen),
    alerts: reminders(actions, user.role, 'alerts', day, seen),
  });
}
