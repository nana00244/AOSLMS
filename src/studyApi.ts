import { invokeBackend } from './backend';
import type { Attempt, Submission } from './bece/types';
import type { Result } from './recovery/outcomes';
export type Stage = 'result' | 'reassessment' | 'retention';
export interface Correction {
  stage: Stage;
  before: Result;
  after: Result;
  at: string;
  reason: string;
  by: string;
  actor: string;
}
export interface PlanRecord {
  originClass?: string;
  id: string;
  studentId: string;
  classId: string;
  subject: string;
  document: Record<string, unknown>;
  updatedAt?: string;
  corrections?: Correction[];
  correctedAt?: string;
}
export const listPlans = (owner: string): Promise<PlanRecord[]> =>
  invokeBackend('learning-hub', { action: 'plans' }, owner);
export const attemptsFor = (owner: string): Promise<Attempt[]> =>
  invokeBackend('learning-hub', { action: 'bece-history' }, owner);
export const submitMock = (attempt: Submission, owner: string): Promise<Attempt> =>
  invokeBackend('learning-hub', { action: 'bece-submit', attempt }, owner);
export const markMock = (
  id: string,
  marks: number[],
  feedback: string,
  owner: string,
  markedAt?: string,
  moderate?: boolean,
): Promise<Attempt> =>
  invokeBackend(
    'learning-hub',
    { action: 'bece-mark', id, marks, feedback, markedAt, moderate },
    owner,
  );
