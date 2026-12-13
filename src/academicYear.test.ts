import { describe, expect, it } from 'vitest';
import { validNextYear, protectAcademicYear, requireCurrentCycle } from './academicYear';
import { seed, gradeKey, studentGrades } from './data';
import { reportCardService } from './services/reportCardService';
import { workspaceSchema } from './validation';
import { previewPendingRecovery } from './pendingRecovery';

describe('academic year isolation', () => {
  it('allows initial setup and rejects ordinary year edits or token changes', () => {
    const settings = seed().settings;
    expect(() => protectAcademicYear({ ...settings, year: '' }, settings)).not.toThrow();
    expect(() => protectAcademicYear(settings, { ...settings, term: 2 })).not.toThrow();
    expect(() => protectAcademicYear(settings, { ...settings, year: '2030/2031' })).toThrow(
      'Close',
    );
    expect(() =>
      protectAcademicYear(settings, { ...settings, academicCycleId: crypto.randomUUID() }),
    ).toThrow('Conflict');
    expect(validNextYear('2026/2027', '2027/2028')).toBe(true);
    for (const invalid of ['2026/2027', '2027/2030', '2025/2026', 'next'])
      expect(validNextYear('2026/2027', invalid)).toBe(false);
  });
  it('blocks old saves and recovery files after rollover, preserving prior receipts', () => {
    const state = seed();
    const admin = state.users.find((u) => u.role === 'Administrator')!;
    const save = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      owner: admin.id,
      changes: [],
    };
    expect(() => requireCurrentCycle(state.settings, {})).not.toThrow();
    state.settings.academicCycleId = crypto.randomUUID();
    expect(() => requireCurrentCycle(state.settings, {})).toThrow('different academic year');
    expect(() => requireCurrentCycle(state.settings, { ...state.settings })).not.toThrow();
    expect(previewPendingRecovery(state, admin, [save], new Set())[0].status).toBe('conflict');
    expect(previewPendingRecovery(state, admin, [save], new Set([save.id]))[0].status).toBe(
      'confirmed',
    );
  });
  it('preserves a real zero, an unassessed component and a missing subject independently', () => {
    const state = seed();
    state.assignments = [];
    state.submissions = [];
    const student = state.students[0];
    const key = gradeKey(student.id, state.settings.term, 'Mathematics');
    state.grades = { [key]: { sba: 0, exam: null, remark: 'Check later' } };
    expect(workspaceSchema.shape.grades.parse(state.grades)).toEqual(state.grades);
    expect(studentGrades(state, student)[0]).toMatchObject({
      hasSba: true,
      hasExam: false,
      complete: false,
    });
    const report = () =>
      reportCardService
        .getReportCardsForStudent(state, student.id)
        .find((r) => r.term === state.settings.term)!;
    expect(report().subjects[0]).toMatchObject({ sba: 0, exam: null, total: null });
    expect(report().subjects[1]).toMatchObject({ sba: null, exam: null, total: null });
    expect(report().overall).toBeNull();
    state.grades[key].exam = 0;
    expect(report().subjects[0]).toMatchObject({ sba: 0, exam: 0, total: 0, grade: 'F' });
  });
});
