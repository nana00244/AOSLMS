import { invokeBackend } from './backend';
import type { Attempt, Submission } from './bece/types';
export interface PlanRecord {
  id: string;
  studentId: string;
  classId: string;
  subject: string;
  document: Record<string, unknown>;
  updatedAt?: string;
}
export const listPlans = (owner: string): Promise<PlanRecord[]> =>
  invokeBackend('learning-hub', { action: 'plans' }, owner);
export const savePlan = (plan: PlanRecord, owner: string): Promise<PlanRecord> =>
  invokeBackend('learning-hub', { action: 'save-plan', plan }, owner);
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
): Promise<Attempt> =>
  invokeBackend('learning-hub', { action: 'bece-mark', id, marks, feedback, markedAt }, owner);
