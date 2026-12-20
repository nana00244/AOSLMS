import type { Action } from './model';
import type { User } from '../data';

export type ReminderView = 'today' | 'alerts';
export type Reminder = {
  item: Action;
  label: string;
  days?: number;
  threshold?: number;
  reviewed: boolean;
  token: string;
  priority: number;
  href: string;
  action: string;
};
export const urgentDays = 7;
export const standardDays = 14;
export const elapsed = (start: string, day: string) =>
  (Date.parse(day) - Date.parse(start)) / 86400000;

function dailyTask(a: Action, day: string) {
  if (a.categories.includes('overdue')) return { label: 'Overdue check', priority: 0 };
  if (a.categories.includes('review')) return { label: 'Review approach', priority: 1 };
  if (a.stage === 'Plan support')
    return a.categories.includes('immediate')
      ? { label: 'Reteach', priority: 2 }
      : { label: 'Plan guided practice', priority: 5 };
  if (a.stage === 'Teach') return { label: 'Lesson ready', priority: 3 };
  if (!a.due || a.due > day) return;
  if (a.categories.includes('family'))
    return {
      label: a.due < day ? 'Follow up with family' : 'Reply due today',
      priority: a.due < day ? 3 : 4,
    };
  return { label: 'Check due today', priority: 2 };
}

// Acknowledging a prompt never changes assessment or family evidence. New results,
// changed due dates, a different class or a new stage make the prompt visible again.
export function reminders(
  actions: Action[],
  role: User['role'],
  view: ReminderView,
  day: string,
  seen: ReadonlySet<string> = new Set(),
): Reminder[] {
  if (role !== 'Administrator' && (role !== 'Teacher' || view === 'alerts')) return [];
  const rows: Reminder[] = [];
  for (const item of actions) {
    const task = dailyTask(item, day);
    const days = item.gapSince ? elapsed(item.gapSince, day) : undefined;
    const urgent = item.categories.includes('immediate') || item.categories.includes('review');
    const threshold = urgent ? urgentDays : standardDays;
    const alert = view === 'alerts';
    if (alert) {
      if (
        !item.categories.includes('gap') ||
        days === undefined ||
        !Number.isInteger(days) ||
        days < threshold
      )
        continue;
    } else if (!task) continue;
    const token = JSON.stringify([
      view,
      item.student.classId,
      item.key,
      item.stage,
      item.due,
      item.event,
      item.gapSince,
      item.categories,
    ]);
    const future = !!item.due && item.due > day;
    rows.push({
      item,
      token,
      days,
      reviewed: seen.has(token),
      threshold: alert ? threshold : undefined,
      label: alert ? (urgent ? 'Priority gap' : 'Persistent gap') : task!.label,
      priority: alert ? (urgent ? 0 : 1) : task!.priority,
      href: alert || future ? item.profile : item.href,
      action: alert ? 'Review gap' : future ? 'Review support' : item.action,
    });
  }
  return rows.sort(
    (a, b) =>
      Number(a.reviewed) - Number(b.reviewed) ||
      a.priority - b.priority ||
      (view === 'alerts' ? (b.days ?? 0) - (a.days ?? 0) : 0) ||
      (a.item.due ?? '9999').localeCompare(b.item.due ?? '9999') ||
      (b.days ?? 0) - (a.days ?? 0) ||
      a.item.student.name.localeCompare(b.item.student.name) ||
      a.token.localeCompare(b.token),
  );
}
