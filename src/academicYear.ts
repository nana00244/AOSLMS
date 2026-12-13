import type { Settings } from './data.ts';

export function validNextYear(current: string, next: string) {
  const start = Number(current.match(/[0-9]{4}/)?.[0] || 0);
  const [first, second] = next.split('/').map(Number);
  return /^[0-9]{4}\/[0-9]{4}$/.test(next) && second === first + 1 && first > start;
}

// The first cycle has no token so pre-upgrade IndexedDB queues remain compatible.
// After rollover even an unversioned device must stop before reusing term keys.
export function requireCurrentCycle(settings: Settings, save: { academicCycleId?: string }) {
  if (settings.academicCycleId !== save.academicCycleId)
    throw Error(
      'Conflict: This entry belongs to a different academic year. Download pending entries and review it separately.',
    );
}

export function protectAcademicYear(before: Settings, after: Settings) {
  requireCurrentCycle(before, after);
  if (before.year.trim() && before.year !== after.year)
    throw Error('Close the current academic year in Settings before changing the year.');
}
