import type { AudienceContext, TeachingAudience } from "./teachingAudienceTypes";
import type { ManagedLesson } from "./scheduleManagement";

export interface AudienceLessonContext extends AudienceContext {
  scheduleRevision: number; calendarsRevision: number; teachingRevision: number; roomsRevision: number; subjectsRevision: number;
}
export interface AudienceLessonReference { source: "draft" | "published"; weekStart: string; groupId: string; lessonId: string }
export interface AudienceLessonOption { reference: AudienceLessonReference; label: string }
export interface AudienceLessonIssue { level: "error" | "review"; code: string; message: string; groupId?: string; accountId?: string; lessonId?: string; source?: "draft" | "published" | "demo" }
export interface AudienceLessonParticipant {
  accountId: string; accountRevision: number | null; name: string; login: string;
  groupId?: string; basis: "education-event" | "current-planning" | "unknown" | "outside" | "missing"; eventId?: string;
}
export interface AudienceLessonReview {
  checkedAt: string; context: AudienceLessonContext; audience: Pick<TeachingAudience, "id" | "revision" | "name" | "kind">;
  reference: AudienceLessonReference; lesson: ManagedLesson; subjectName: string;
  status: "checked" | "review" | "blocked"; canPublish: false;
  groups: { id: string; name: string; calendarIds: string[]; teachingAllowed: boolean; teachingAssignmentId?: string; teachingAssignmentRevision?: number }[];
  participants: AudienceLessonParticipant[]; counts: { participants: number; confirmed: number; planned: number; unresolved: number; errors: number; reviews: number };
  issues: AudienceLessonIssue[];
}
export const audienceLessonReferenceKey = (reference: AudienceLessonReference) => JSON.stringify([reference.source, reference.weekStart, reference.groupId, reference.lessonId]);
