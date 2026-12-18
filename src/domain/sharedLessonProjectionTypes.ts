import type { AudienceLessonContext, AudienceLessonIssue } from "./audienceLessonReviewTypes";
import type { LessonType } from "./academic";
import type { SharedLessonParticipant } from "./sharedLessonDraftTypes";

export interface SharedLessonOwner {
  sharedId: string; draftRevision: number; sourceLessonId: string; scheduleId: number;
}
export interface SharedLessonCanonical extends SharedLessonOwner {
  subjectId: string; teacherId: string; date: string; startsAt: string; endsAt: string;
  type: LessonType; room: string; roomId?: string; roomBuilding?: string;
}
export interface ProjectedSharedParticipant {
  accountId: string; accountRevision: number; groupId: string;
  basis: "education-event" | "current-planning"; eventId: string | null;
  cellOwner: { sharedId: string; accountId: string };
}
export interface SharedLessonProjection {
  mode: "preview"; computedAt: string; context: AudienceLessonContext; canPublish: false;
  lesson: SharedLessonCanonical;
  groups: { groupId: string; groupName: string; owner: SharedLessonOwner; participantIds: string[]; teachingAllowed: boolean }[];
  participants: ProjectedSharedParticipant[];
  excluded: { accountId: string; basis: SharedLessonParticipant["basis"]; groupId: string | null }[];
  totals: { uniqueLessons: number; groupViews: number; durationMinutes: number; confirmed: number; planned: number; excluded: number };
  issues: AudienceLessonIssue[];
}
export interface SharedLessonPreviewAccount { id: string; revision: number; name: string; role: "teacher" | "student" | "configurator"; active: boolean }
export type SharedLessonViewerResult = { visible: false; reason: string } | {
  visible: true; mode: "preview"; canEditJournal: false; role: "student";
  lesson: SharedLessonCanonical; ownParticipation: ProjectedSharedParticipant;
} | {
  visible: true; mode: "preview"; canEditJournal: false; role: "teacher" | "configurator";
  lesson: SharedLessonCanonical; groupIds: string[]; participantIds: string[];
};
