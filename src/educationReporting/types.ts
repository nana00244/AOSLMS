export type Cell = string | number | null;
export interface Sheet {
  name: string;
  note: string;
  headers: string[];
  rows: Cell[][];
}
export type Area =
  | 'School'
  | 'Enrolment'
  | 'Staff'
  | 'Textbooks'
  | 'Infrastructure'
  | 'Attendance'
  | 'Academics'
  | 'Improvement';
export interface Issue {
  area: Area;
  severity: 'error' | 'warning';
  message: string;
}
export interface Scope {
  asOf: string;
  from: string;
  term: number;
}
export interface Results {
  enrolment: Sheet[];
  attendance: Sheet[];
  academics: Sheet[];
  issues: Issue[];
  total: number;
  byClass: Record<string, number>;
  attendanceRate: number | null;
  academicMean: number | null;
  coverage?: {
    marked: number;
    attended: number;
    recorded: number;
    assessed: number;
    complete: number;
    points: number;
  };
}
export interface Context {
  attendanceFrom?: string;
  school: string;
  year: string;
  term: number;
  asOf: string;
  status: string;
  generated: string;
}
