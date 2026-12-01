import { describe, expect, it } from 'vitest';
import { emptyState } from '../emptyState';
import { gradeKey } from '../data';
import { projectWorkspace } from '../backendAccess';
import { reportCardService } from './reportCardService';

describe('student report visibility', () => {
  it('includes the current draft and recorded terms without exposing another student', () => {
    const state = emptyState();
    state.settings.term = 2;
    state.students = ['S1', 'S2'].map((id) => ({
      id,
      name: id,
      classId: 'BS 1',
      gender: '',
      dob: '',
      guardian: '',
      phone: '',
      enrolled: '',
      status: 'Active',
    }));
    state.grades[gradeKey('S1', 1, 'English Language')] = { sba: 30, exam: 40, remark: 'Good' };
    state.verified = ['S2|3', 'S1|1', 'S1|1'];
    const reports = reportCardService.getReportCardsForStudent(state, 'S1');
    expect(reports.map(({ term, certified }) => ({ term, certified }))).toEqual([
      { term: 2, certified: false },
      { term: 1, certified: true },
    ]);
    expect(reports[1].subjects.find((row) => row.subject === 'English Language')).toMatchObject({
      total: 70,
    });
    expect(reportCardService.getReportCardsForStudent(state, 'missing')).toEqual([]);
    const projected = projectWorkspace(state, {
      id: 'U1',
      name: 'Student',
      email: 'student@example.test',
      role: 'Student',
      active: true,
      classes: [],
      studentId: 'S1',
    });
    expect(reportCardService.getReportCardsForStudent(projected, 'S1')).toEqual(reports);
    expect(reportCardService.getReportCardsForStudent(projected, 'S2')).toEqual([]);
    state.verified = [];
    expect(
      reportCardService.getReportCardsForStudent(state, 'S1').every((report) => !report.certified),
    ).toBe(true);
  });

  it('includes draft terms with grades, remarks or conduct and ignores invalid terms', () => {
    const state = emptyState();
    state.students = [
      {
        id: 'S1',
        name: '',
        classId: 'BS 1',
        gender: '',
        dob: '',
        guardian: '',
        phone: '',
        enrolled: '',
        status: 'Active',
      },
    ];
    state.remarks['S1|2'] = 'Keep going';
    state.conduct['S1|3'] = {};
    state.verified = ['S1|0', 'S1|4', 'S1|invalid'];
    expect(
      reportCardService.getReportCardsForStudent(state, 'S1').map((report) => report.term),
    ).toEqual([3, 2, 1]);
  });
});
