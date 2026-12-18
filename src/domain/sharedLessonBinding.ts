import type { ManagedLesson } from "./scheduleManagement";

export interface SharedLessonBinding {
  version: 1; sharedId: string; draftRevision: number;
  audienceId: string; audienceRevision: number; audienceEventId: string;
  kind: "subgroup" | "stream"; groupIds: string[];
  participants: { accountId: string; accountRevision: number; groupId: string; basis: "education-event" | "current-planning"; eventId: string | null }[];
  publishedBy: string; actorRevision: number; publishedAt: string; reason: string;
}
const text = (value: unknown): value is string => typeof value === "string" && Boolean(value.trim()) && value.length <= 160;
const positive = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0;
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
export function validSharedLessonBinding(value: unknown, lesson: Pick<ManagedLesson, "groupId" | "type">): value is SharedLessonBinding {
  if (!record(value) || Object.keys(value).length !== 13 || value.version !== 1 || !text(value.sharedId) || !value.sharedId.startsWith("shared:") || !positive(value.draftRevision)
    || !text(value.audienceId) || !positive(value.audienceRevision) || !text(value.audienceEventId) || !text(value.publishedBy) || !positive(value.actorRevision)
    || typeof value.publishedAt !== "string" || !Number.isFinite(Date.parse(value.publishedAt)) || new Date(value.publishedAt).toISOString() !== value.publishedAt
    || typeof value.reason !== "string" || value.reason.trim().length < 3 || value.reason.length > 1200
    || !Array.isArray(value.groupIds) || value.groupIds.length > 100 || !value.groupIds.every(text) || new Set(value.groupIds).size !== value.groupIds.length || !value.groupIds.includes(lesson.groupId)
    || !(value.kind === "subgroup" && value.groupIds.length === 1 || value.kind === "stream" && value.groupIds.length >= 2 && lesson.type === "lecture")
    || !Array.isArray(value.participants) || !value.participants.length || value.participants.length > 5000) return false;
  const ids = new Set<string>();
  for (const row of value.participants) {
    if (!record(row) || Object.keys(row).length !== 5 || !text(row.accountId) || ids.has(row.accountId) || !positive(row.accountRevision) || !text(row.groupId) || !value.groupIds.includes(row.groupId)
      || !(row.basis === "education-event" && text(row.eventId) || row.basis === "current-planning" && (row.eventId === null || text(row.eventId)))) return false;
    ids.add(row.accountId);
  }
  return true;
}
export const getManagedLessonGroupIds = (lesson: ManagedLesson): readonly string[] => lesson.shared?.groupIds ?? [lesson.groupId];
export const expandManagedLessonGroups = (lesson: ManagedLesson): ManagedLesson[] => getManagedLessonGroupIds(lesson).map(groupId => ({ ...lesson, groupId }));
