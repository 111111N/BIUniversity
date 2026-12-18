import type { AttendanceStatus, Grade } from "../components/Attendance/data/students";
import type { JournalTeachingArea } from "./journalTeachingArea";

export const SHARED_JOURNAL_PREFIX = "bi-university-journal-v1:";
export const SHARED_JOURNAL_HISTORY_PREFIX = "bi-university-journal-history-v1:";
export interface SharedJournalDocument { key: string; raw: string }
export interface SharedJournalFinding { sourceKey: string; level: "review" | "error"; message: string }
export interface SharedJournalCell {
  sourceKey: string; studentId: string; savedName: string;
  attendance: { present: false } | { present: true; value: AttendanceStatus };
  grade: { present: false } | { present: true; value: Grade };
  decision: "candidate" | "retain" | "conflict"; reasons: string[];
  target: { sharedId: string; accountId: string } | null;
}
export interface SharedJournalSource {
  journalKey: string; historyKey: string; area: JournalTeachingArea;
  journalPresent: boolean; historyPresent: boolean; cells: number;
  targetHistoryIds: string[]; retainedHistoryEvents: number;
  comparedHistoryCells: number; comparedHistoryPairs: number;
}
export interface SharedLessonJournalPlan {
  mode: "preview"; canApply: false; computedAt: string;
  sharedId: string; draftRevision: number; sourceLessonId: string;
  scannedDocuments: number; sources: SharedJournalSource[]; cells: SharedJournalCell[];
  issues: SharedJournalFinding[];
  totals: { candidates: number; retained: number; conflicts: number; attendance: number; grades: number; historyEvents: number };
}
