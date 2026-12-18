import type { TeachingAudience } from "./teachingAudienceTypes";
import type { AudienceLessonContext, AudienceLessonIssue, AudienceLessonReference } from "./audienceLessonReviewTypes";
import type { ManagedLesson } from "./scheduleManagement";

export const SHARED_LESSON_DRAFTS_KEY = "bi-university-shared-lesson-drafts-v1";
export interface SharedLessonParticipant {
  accountId: string; accountRevision: number | null; groupId: string | null;
  basis: "education-event" | "current-planning" | "unknown" | "outside" | "missing"; eventId: string | null;
}
export interface SharedLessonDraft {
  id: string; revision: number; status: "draft" | "archived";
  reference: AudienceLessonReference; lesson: ManagedLesson; audience: TeachingAudience; audienceEventId: string;
  participants: SharedLessonParticipant[];
  review: { checkedAt: string; context: AudienceLessonContext; status: "checked" | "review" | "blocked"; issues: AudienceLessonIssue[]; canPublish: false };
}
export interface SharedLessonDraftEvent {
  id: string; actorId: string; actorRevision: number; occurredAt: string; action: "create" | "refresh" | "archive";
  reason: string; before: SharedLessonDraft | null; after: SharedLessonDraft;
}
export interface SharedLessonDraftsDocument { version: 1; revision: number; drafts: SharedLessonDraft[]; history: SharedLessonDraftEvent[] }
