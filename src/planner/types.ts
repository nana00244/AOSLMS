import type { ReviewRequest, SchemeRequest, TwoDayNotes, WeeklyNotes } from './validation.ts';
export interface Question {
  id: string;
  prompt: string;
  options: string[];
  answer: string;
  rubric: { description: string; marks: number }[];
}
export interface Notes {
  objective: string;
  materials: string;
  starter: string;
  teaching: string;
  support: string;
  core: string;
  extension: string;
  plenary: string;
}
export interface Lesson {
  classId: string;
  subject: string;
  year: string;
  term: number;
  week: number;
  date: string;
  minutes: number;
  skillId: string;
  notes: Notes | TwoDayNotes | WeeklyNotes;
  resources: { title: string; url: string }[];
  questions: Question[];
}
export interface Plan extends Lesson {
  id: string;
  reviewSchemeId?: string;
  owner: string;
  author: string;
  status: 'draft' | 'submitted' | 'returned' | 'approved' | 'taught';
  shared: boolean;
  updatedAt: string;
  feedback: string;
  reviewer: string;
  reviewedAt?: string;
  taughtOn?: string;
  comments: { author: string; body: string; at: string }[];
}
export type Operation =
  | ReviewRequest
  | SchemeRequest
  | { action: 'planner-list'; year: string; term: number; withSchemes?: boolean }
  | { action: 'planner-save'; lesson: Lesson; id?: string; updatedAt?: string }
  | {
      action: 'planner-change';
      id: string;
      updatedAt: string;
      transition:
        | 'submit'
        | 'review-comment'
        | 'withdraw'
        | 'approve'
        | 'return'
        | 'teach'
        | 'share'
        | 'unshare'
        | 'delete'
        | 'comment';
      feedback?: string;
      taughtOn?: string;
    };

export function indicatorIds(lesson: Lesson) {
  const days = 'days' in lesson.notes ? lesson.notes.days : [];
  return [...new Set([lesson.skillId, ...days.map((day) => day.skillId ?? lesson.skillId)])];
}
