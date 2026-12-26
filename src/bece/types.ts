export type Objective = [
  topic: string,
  prompt: string,
  correct: string,
  wrong1: string,
  wrong2: string,
  wrong3: string,
  explanation: string,
];
export type Written = [topic: string, prompt: string, marks: number, scheme: string];
export interface SubjectBank {
  subject: string;
  minutes: number;
  objective: Objective[];
  written: Written[];
}
export interface Attempt {
  id: string;
  studentId: string;
  classId: string;
  subject: string;
  submittedAt: string;
  version: string;
  // nulls represent unanswered items. Indices refer to the canonical bank.
  answers: (number | null)[];
  questions: number[];
  written: { index: number; response: string }[];
  correct: number;
  mode: 'mock' | 'drill' | 'written';
  marks?: number[];
  feedback?: string;
  markedAt?: string;
  conditions?: {
    started: number;
    completed: number;
    resumed: boolean;
    offline: boolean;
    clockChanged: boolean;
    deadline?: number;
    extra: boolean;
  };
  reviewFlags?: string[];
  moderation?: { prior: number[]; feedback: string; markedAt: string };
}
export type Submission = Pick<
  Attempt,
  'id' | 'subject' | 'version' | 'mode' | 'answers' | 'questions' | 'written' | 'conditions'
>;
