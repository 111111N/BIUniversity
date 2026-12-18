import { getManagedWeekKey, validateManagedLesson } from "./scheduleManagement";
import { validateTeachingAudienceSnapshot } from "./teachingAudiences";
import type { SharedLessonDraft, SharedLessonDraftEvent, SharedLessonDraftsDocument } from "./sharedLessonDraftTypes";

export const SHARED_DRAFT_LIMITS = { records: 1000, history: 5000, participants: 5000, issues: 1000, rawCharacters: 8 * 1024 * 1024 } as const;
export const emptySharedLessonDrafts = (): SharedLessonDraftsDocument => ({ version: 1, revision: 0, drafts: [], history: [] });
export const sharedDraftReason = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ");
const text = (value: unknown, max = 160): value is string => typeof value === "string" && value.length > 0 && value.length <= max && value.trim() === value && !Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
const exact = (value: unknown, fields: string[]): value is Record<string, unknown> => object(value) && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field));
const integer = (value: unknown, min = 0): value is number => Number.isSafeInteger(value) && Number(value) >= min;
const instant = (value: unknown): value is string => typeof value === "string" && /^\d{4}-/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
function fail(): never { throw new Error("Проекты общих занятий или история их изменений повреждены. Исходные данные сохранены."); }
const contextFields = ["actorId", "actorRevision", "accountsRevision", "groupsRevision", "expectedRevision", "scheduleRevision", "calendarsRevision", "teachingRevision", "roomsRevision", "subjectsRevision"];
const lessonFields = ["id", "scheduleId", "subjectId", "groupId", "teacherId", "teacherName", "date", "startsAt", "endsAt", "type", "room", "roomId", "roomRevision", "roomBuilding", "teachingAssignmentId", "teachingAssignmentRevision"];
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => same(value, b[index]));
  if (!object(a) || !object(b)) return false;
  const keys = Object.keys(a); return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
};
export const sameSharedLessonSnapshot = same;
export const validateSharedLessonDraft = (value: unknown): SharedLessonDraft => {
  if (!exact(value, ["id", "revision", "status", "reference", "lesson", "audience", "audienceEventId", "participants", "review"]) || !text(value.id) || !value.id.startsWith("shared:") || !integer(value.revision, 1) || !["draft", "archived"].includes(String(value.status)) || !text(value.audienceEventId)) fail();
  const reference = value.reference, lesson = value.lesson;
  if (!exact(reference, ["source", "weekStart", "groupId", "lessonId"]) || !["draft", "published"].includes(String(reference.source)) || !text(reference.weekStart) || getManagedWeekKey(reference.weekStart) !== reference.weekStart || !text(reference.groupId) || !text(reference.lessonId)) fail();
  if (!object(lesson) || Object.keys(lesson).some(key => !lessonFields.includes(key)) || !["id", "subjectId", "groupId", "teacherId", "teacherName", "date", "startsAt", "endsAt", "type", "room"].every(key => text(lesson[key])) || !integer(lesson.scheduleId, 1)) fail();
  if (validateManagedLesson(lesson as unknown as SharedLessonDraft["lesson"]).length || reference.lessonId !== lesson.id || reference.groupId !== lesson.groupId || reference.weekStart !== getManagedWeekKey(String(lesson.date))) fail();
  if (lesson.teachingAssignmentId !== undefined ? !text(lesson.teachingAssignmentId) || !integer(lesson.teachingAssignmentRevision, 1) : lesson.teachingAssignmentRevision !== undefined) fail();
  const audience = validateTeachingAudienceSnapshot(value.audience);
  if (audience.status !== "active" || !audience.groupIds.includes(String(lesson.groupId)) || String(lesson.date) < audience.startsOn || String(lesson.date) > audience.endsOn || audience.kind === "stream" && lesson.type !== "lecture") fail();
  if (!Array.isArray(value.participants) || value.participants.length > SHARED_DRAFT_LIMITS.participants) fail();
  const participantIds = new Set<string>();
  for (const row of value.participants) {
    if (!exact(row, ["accountId", "accountRevision", "groupId", "basis", "eventId"]) || !text(row.accountId) || participantIds.has(row.accountId) || row.accountRevision !== null && !integer(row.accountRevision, 1) || row.groupId !== null && !text(row.groupId) || row.eventId !== null && !text(row.eventId) || !["education-event", "current-planning", "unknown", "outside", "missing"].includes(String(row.basis))) fail();
    if (row.basis === "missing" ? row.accountRevision !== null : row.accountRevision === null) fail();
    if (row.basis === "education-event" && (!row.eventId || !audience.groupIds.includes(String(row.groupId))) || row.basis === "current-planning" && (row.eventId !== null || !audience.groupIds.includes(String(row.groupId)))) fail();
    participantIds.add(row.accountId);
  }
  if (audience.kind === "subgroup" && (participantIds.size !== audience.members.length || audience.members.some(member => !participantIds.has(member.accountId)))) fail();
  const review = value.review;
  if (!exact(review, ["checkedAt", "context", "status", "issues", "canPublish"]) || !instant(review.checkedAt) || review.canPublish !== false || !["checked", "review", "blocked"].includes(String(review.status)) || !exact(review.context, contextFields)) fail();
  const context = review.context;
  if (!text(context.actorId) || !integer(context.actorRevision, 1) || contextFields.some(key => key !== "actorId" && !integer(context[key])) || Number(context.expectedRevision) < audience.revision) fail();
  if (!Array.isArray(review.issues) || review.issues.length > SHARED_DRAFT_LIMITS.issues) fail();
  const issueIds = new Set<string>();
  for (const issue of review.issues) {
    if (!object(issue) || !["level", "code", "message"].every(key => Object.hasOwn(issue, key)) || Object.keys(issue).some(key => !["level", "code", "message", "groupId", "accountId", "lessonId", "source"].includes(key)) || !["error", "review"].includes(String(issue.level)) || !text(issue.code, 320) || !text(issue.message, 2000) || ["groupId", "accountId", "lessonId"].some(key => issue[key] !== undefined && !text(issue[key])) || issue.source !== undefined && !["draft", "published", "demo"].includes(String(issue.source))) fail();
    const key = JSON.stringify([issue.level, issue.code, issue.groupId, issue.accountId, issue.lessonId, issue.source]); if (issueIds.has(key)) fail(); issueIds.add(key);
  }
  const expected = review.issues.some(issue => issue.level === "error") ? "blocked" : review.issues.length ? "review" : "checked";
  if (review.status !== expected) fail();
  return value as unknown as SharedLessonDraft;
};
export function decodeSharedLessonDrafts(raw: string): SharedLessonDraftsDocument {
  if (raw.length > SHARED_DRAFT_LIMITS.rawCharacters) fail();
  const value: unknown = JSON.parse(raw);
  if (!exact(value, ["version", "revision", "drafts", "history"]) || value.version !== 1 || !Array.isArray(value.drafts) || value.drafts.length > SHARED_DRAFT_LIMITS.records || !Array.isArray(value.history) || value.history.length > SHARED_DRAFT_LIMITS.history || value.revision !== value.history.length) fail();
  const replay = new Map<string, SharedLessonDraft>(), baseIds = new Map<string, string>(), scheduleIds = new Map<number, string>(), eventIds = new Set<string>(); let time = "";
  for (const event of value.history) {
    if (!exact(event, ["id", "actorId", "actorRevision", "occurredAt", "action", "reason", "before", "after"]) || !text(event.id) || eventIds.has(event.id) || !text(event.actorId) || !integer(event.actorRevision, 1) || !instant(event.occurredAt) || event.occurredAt < time || !text(event.reason, 1000) || event.reason.length < 3) fail();
    const before = event.before === null ? null : validateSharedLessonDraft(event.before), after = validateSharedLessonDraft(event.after);
    if (!same(replay.get(after.id) ?? null, before) || after.revision !== (before?.revision ?? 0) + 1 || baseIds.has(after.lesson.id) && baseIds.get(after.lesson.id) !== after.id || before && (before.lesson.id !== after.lesson.id || before.lesson.scheduleId !== after.lesson.scheduleId) || after.review.checkedAt > event.occurredAt) fail();
    if (event.action === "create") { if (before || after.status !== "draft") fail(); }
    else if (event.action === "archive") { if (!before || before.status !== "draft" || after.status !== "archived" || !same({ ...before, revision: after.revision, status: "archived" }, after)) fail(); }
    else if (event.action !== "refresh" || !before || after.status !== "draft") fail();
    if (before && after.review.checkedAt < before.review.checkedAt) fail();
    if (scheduleIds.has(after.lesson.scheduleId) && scheduleIds.get(after.lesson.scheduleId) !== after.lesson.id) fail();
    if (event.action !== "archive" && (after.review.context.actorId !== event.actorId || after.review.context.actorRevision !== event.actorRevision)) fail();
    replay.set(after.id, after); baseIds.set(after.lesson.id, after.id); scheduleIds.set(after.lesson.scheduleId, after.lesson.id); eventIds.add(event.id); time = event.occurredAt;
  }
  const rows = value.drafts.map(validateSharedLessonDraft);
  if (rows.length !== replay.size || new Set(rows.map(row => row.id)).size !== rows.length || rows.some(row => !same(row, replay.get(row.id)))) fail();
  return value as unknown as SharedLessonDraftsDocument;
}
export const appendSharedLessonDraft = (document: SharedLessonDraftsDocument, event: SharedLessonDraftEvent) => decodeSharedLessonDrafts(JSON.stringify({ version: 1, revision: document.revision + 1, drafts: [...document.drafts.filter(row => row.id !== event.after.id), event.after], history: [...document.history, event] }));
