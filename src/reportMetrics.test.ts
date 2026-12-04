import { describe, expect, it, vi } from 'vitest';
import * as data from './data';
import { buildReportMetrics } from './reportMetrics';

describe('reused report metrics', () => {
  it('preserves per-subject and overall ranks, terms, ties, and class boundaries', () => {
    const state = data.seed();
    state.assignments = [];
    state.submissions = [];
    state.students = state.students.slice(0, 4).map((student, index) => ({
      ...student,
      id: `S${index}`,
      classId: index === 3 ? 'Basic 2' : 'Basic 1',
    }));
    state.grades = {};
    for (const student of state.students) {
      for (const subject of data.classSubjects(student.classId)) {
        state.grades[data.gradeKey(student.id, 1, subject)] = {
          sba: 20,
          exam: student.id === 'S2' ? 10 : 30,
          remark: 'Preserved',
        };
        state.grades[data.gradeKey(student.id, 2, subject)] = {
          sba: 10,
          exam: student.id === 'S2' ? 40 : 10,
          remark: 'Next term',
        };
      }
    }
    const before = structuredClone(state);
    for (const term of [1, 2, 3]) {
      const view = { ...state, settings: { ...state.settings, term } };
      const metrics = buildReportMetrics(view, ['Basic 1']);
      const peers = view.students.filter((student) => student.classId === 'Basic 1');
      expect(metrics.has('S3')).toBe(false);
      for (const student of peers) {
        const result = metrics.get(student.id)!;
        expect(result.classSize).toBe(3);
        expect(result.grades).toEqual(data.studentGrades(view, student));
        expect(result.position).toBe(
          data.rank(
            data.average(view, student),
            peers.map((peer) => data.average(view, peer)),
          ),
        );
        for (const grade of result.grades) {
          expect(result.subjectPositions[grade.subject]).toBe(
            data.rank(
              grade.sba + grade.exam,
              peers.map((peer) => {
                const entry = data
                  .studentGrades(view, peer)
                  .find((item) => item.subject === grade.subject)!;
                return entry.sba + entry.exam;
              }),
            ),
          );
        }
      }
    }
    expect(state).toEqual(before);
  });

  it('computes grades once per pupil for a 40-pupil synthetic report batch', () => {
    const state = data.seed();
    const student = state.students[0];
    state.students = Array.from({ length: 40 }, (_, i) => ({ ...student, id: `LOAD-${i}` }));
    const spy = vi.spyOn(data, 'studentGrades');
    try {
      const metrics = buildReportMetrics(state, [student.classId]);
      expect(metrics.size).toBe(40);
      expect(spy).toHaveBeenCalledTimes(40);
    } finally {
      spy.mockRestore();
    }
  });
});
