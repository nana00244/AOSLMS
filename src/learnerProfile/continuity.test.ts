import { it, expect } from 'vitest';
import { familySchema } from './familyModel';
import { handoverRoom } from './permissions';
import { pathway, strategies } from '../recovery/pathways';
import { skills } from '../recovery/content';
it('limits handover to recorded transfers, keeping current assignments intact', () => {
  const pupil = {
    classId: 'B6',
    classHistory: [{ from: 'B5', year: '2025', term: 3, date: '2026-01-05' }],
  };
  expect(handoverRoom(pupil, 'B6')).toBe('B6');
  expect(handoverRoom(pupil, 'B5')).toBe('B6');
  expect(handoverRoom(pupil, 'B4')).toBeUndefined();
  expect(handoverRoom(undefined, 'B5')).toBeUndefined();
});
it('provides practical methods for every skill and short probes for equivalent fractions', () => {
  const fraction = skills.find((s) => s.code === 'B6.1.3.1.2' && s.subject === 'Mathematics')!;
  expect(pathway(fraction).length).toBeGreaterThanOrEqual(5);
  expect(pathway(fraction).every((p) => p.prompt && p.key)).toBe(true);
  expect(strategies(fraction).some((s) => s.material === 'Paper' && s.demo.includes('fold'))).toBe(
    true,
  );
  expect(skills.every((s) => strategies(s).length >= 3)).toBe(true);
});
const pack = {
  id: crypto.randomUUID(),
  studentId: 's',
  classId: 'B2',
  year: '2026',
  subject: 'Mathematics',
  channel: 'Paper',
  language: 'Twi',
  message: 'Approved wording',
  kind: 'Activity',
  date: '2026-01-01',
  due: '2026-01-10',
  pack: { template: 'count', reviewer: 'School reviewer', english: 'Count ten objects.' },
  callOn: '2026-01-05',
};
it('preserves reviewed bilingual packs and rejects missing review or impossible calls', () => {
  expect(familySchema.safeParse(pack).success).toBe(true);
  expect(familySchema.safeParse({ ...pack, pack: { ...pack.pack, reviewer: '' } }).success).toBe(
    false,
  );
  expect(familySchema.safeParse({ ...pack, callOn: '2025-12-05' }).success).toBe(false);
});
