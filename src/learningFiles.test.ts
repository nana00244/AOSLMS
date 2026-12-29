import { describe, expect, it } from 'vitest';
import { seed } from './data';
import { applyChanges, projectWorkspace } from './backendAccess';
import { workspaceSchema } from './validation';
import { visibleLearningFile } from '../supabase/functions/workspace/learningFile';
import { resourceFileError } from './services/resourceMedia';

describe('private coursework files', () => {
  const state = seed();
  const [admin, teacher, student, accountant] = state.users;
  const assignment = state.assignments[0];
  const own = state.submissions.find((s) => s.studentId === student.studentId)!;
  const peer = state.submissions.find((s) => s.studentId !== student.studentId)!;
  const task = { assignmentId: assignment.id, path: teacher.id + '/brief.docx' };
  const work = { submissionId: own.id, path: student.id + '/answer.xlsx' };
  const other = { submissionId: peer.id, path: 'other/answer.xlsx' };
  Object.assign(assignment, { storagePath: task.path, filename: 'brief.docx' });
  Object.assign(own, { storagePath: work.path, filename: 'answer.xlsx' });
  Object.assign(peer, { storagePath: other.path, filename: 'answer.xlsx' });
  it('persists assignment attachments and scopes them to the projected assignment and submission', () => {
    expect(workspaceSchema.parse(state).assignments[0]).toMatchObject({
      storagePath: task.path,
      filename: 'brief.docx',
    });
    for (const actor of [admin, teacher, student]) {
      const visible = projectWorkspace(state, actor);
      expect(visibleLearningFile(visible, task)?.id).toBe(task.assignmentId);
      expect(visibleLearningFile(visible, work)?.id).toBe(own.id);
      expect(visibleLearningFile(visible, { path: work.path })?.id).toBe(own.id);
      expect(visibleLearningFile(visible, { ...work, path: other.path })).toBeUndefined();
      expect(visibleLearningFile(visible, { ...task, path: work.path })).toBeUndefined();
      expect(visibleLearningFile(visible, { ...task, submissionId: own.id })).toBeUndefined();
      expect(visibleLearningFile(visible, other)?.id).toBe(actor === student ? undefined : peer.id);
    }
  });
  it('does not sign hidden or outdated coursework, including a submission without its visible parent', () => {
    const nextTerm = {
      ...state,
      assignments: [{ ...assignment, term: 'Term ' + (state.settings.term === 1 ? 2 : 1) }],
    };
    for (const actor of [teacher, student]) {
      const visible = projectWorkspace(nextTerm, actor);
      for (const request of [task, work, { path: work.path }])
        expect(visibleLearningFile(visible, request)).toBeUndefined();
    }
    for (const actor of [
      accountant,
      { ...teacher, classes: [state.classes[1]] },
      { ...teacher, classAllowedSubjects: { [assignment.classId]: ['Mathematics'] } },
    ]) {
      const visible = projectWorkspace(state, actor);
      expect(visibleLearningFile(visible, task)).toBeUndefined();
      expect(visibleLearningFile(visible, work)).toBeUndefined();
    }
  });
  it('rejects attaching another user’s file and keeps the submission upload limit', () => {
    expect(() =>
      applyChanges(state, teacher, [
        {
          collection: 'assignments',
          id: assignment.id,
          before: assignment,
          after: { ...assignment, storagePath: work.path },
        },
      ]),
    ).toThrow('uploaded by your account');
    const file = { name: 'project.pptx', size: 6 * 1024 * 1024 } as File;
    expect(resourceFileError(file, 5)).toContain('5 MB');
    expect(resourceFileError(file)).toBe('');
  });
});
