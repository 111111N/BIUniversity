import { academicLessonInstant } from "./academicTime";
import type { AudienceLessonReview } from "./audienceLessonReviewTypes";
import { checkAudienceReviewAbort } from "./audienceLessonReview";
import { sameSharedLessonSnapshot, validateSharedLessonDraft } from "./sharedLessonDrafts";
import type { SharedLessonDraft, SharedLessonParticipant } from "./sharedLessonDraftTypes";
import type { ProjectedSharedParticipant, SharedLessonOwner, SharedLessonPreviewAccount, SharedLessonProjection, SharedLessonViewerResult } from "./sharedLessonProjectionTypes";

/** Group views refer to one owner; conflicting identities must never be silently deduplicated. */
export const uniqueSharedLessonOwners = (rows: readonly SharedLessonOwner[]): SharedLessonOwner[] => {
  if (rows.length > 10000) throw new Error("Проекций общих занятий больше 10 000. Неполный результат не создан.");
  const owners = new Map<string, SharedLessonOwner>(), sourceIds = new Map<string, string>(), scheduleIds = new Map<number, string>();
  for (const row of rows) {
    if (!row.sharedId.startsWith("shared:") || !row.sourceLessonId.startsWith("managed:") || !Number.isSafeInteger(row.draftRevision) || row.draftRevision < 1 || !Number.isSafeInteger(row.scheduleId) || row.scheduleId < 1) throw new Error("Некорректная идентичность общего занятия.");
    const previous = owners.get(row.sharedId);
    if (previous && (previous.draftRevision !== row.draftRevision || previous.sourceLessonId !== row.sourceLessonId || previous.scheduleId !== row.scheduleId) || sourceIds.has(row.sourceLessonId) && sourceIds.get(row.sourceLessonId) !== row.sharedId || scheduleIds.has(row.scheduleId) && scheduleIds.get(row.scheduleId) !== row.sharedId) throw new Error("Проекции ссылаются на несовместимые версии или разные общие занятия с одной исходной парой. Автоматическое объединение запрещено.");
    owners.set(row.sharedId, { ...row }); sourceIds.set(row.sourceLessonId, row.sharedId); scheduleIds.set(row.scheduleId, row.sharedId);
  }
  return [...owners.values()];
};
export const sharedParticipantsFromReview = (review: AudienceLessonReview): SharedLessonParticipant[] => review.participants.map(row => ({ accountId: row.accountId, accountRevision: row.accountRevision, groupId: row.groupId ?? null, basis: row.basis, eventId: row.eventId ?? null }));

export async function projectSharedLesson(draft: SharedLessonDraft, review: AudienceLessonReview, signal?: AbortSignal): Promise<SharedLessonProjection> {
  checkAudienceReviewAbort(signal);
  validateSharedLessonDraft(draft);
  if (review.checkedAt < draft.review.checkedAt) throw new Error("Часы устройства отстают от сохранённой проверки проекта. Исправьте время и повторите расчёт.");
  if (draft.status !== "draft") throw new Error("Архивный проект не подготавливается к публикации. Сначала явно верните его из архива и обновите.");
  if (!sameSharedLessonSnapshot(draft.reference, review.reference) || !sameSharedLessonSnapshot(draft.lesson, review.lesson) || draft.audience.id !== review.audience.id || draft.audience.revision !== review.audience.revision || !sameSharedLessonSnapshot(draft.participants, sharedParticipantsFromReview(review))) throw new Error("Пара или участники отличаются от сохранённого проекта. Обновите проект по актуальной проверке и повторите предпросмотр.");
  const groupIds = new Set(draft.audience.groupIds), groups = new Map(review.groups.map(row => [row.id, row]));
  if (groups.size !== groupIds.size || review.groups.length !== groupIds.size || review.groups.some(row => !groupIds.has(row.id))) throw new Error("Проверка содержит неполный или повторяющийся набор групп состава.");
  const participants: ProjectedSharedParticipant[] = [], excluded: SharedLessonProjection["excluded"] = [], byGroup = new Map(draft.audience.groupIds.map(id => [id, [] as string[]]));
  let confirmed = 0, planned = 0, operations = 0, bytes = 0;
  for (const member of draft.participants) {
    if (++operations % 128 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    checkAudienceReviewAbort(signal);
    bytes += JSON.stringify(member).length * 2;
    if (bytes > 4 * 1024 * 1024) throw new Error("Проекция участников превышает 4 МиБ текста. Неполный результат не создан.");
    if ((member.basis === "education-event" || member.basis === "current-planning") && member.groupId && groupIds.has(member.groupId) && member.accountRevision !== null) {
      participants.push({ accountId: member.accountId, accountRevision: member.accountRevision, groupId: member.groupId, basis: member.basis, eventId: member.eventId, cellOwner: { sharedId: draft.id, accountId: member.accountId } });
      byGroup.get(member.groupId)!.push(member.accountId);
      if (member.basis === "education-event") confirmed++; else planned++;
    } else excluded.push({ accountId: member.accountId, basis: member.basis, groupId: member.groupId });
  }
  const owner: SharedLessonOwner = { sharedId: draft.id, draftRevision: draft.revision, sourceLessonId: draft.lesson.id, scheduleId: draft.lesson.scheduleId };
  const projectedGroups = draft.audience.groupIds.map(id => ({ groupId: id, groupName: groups.get(id)!.name, owner: { ...owner }, participantIds: byGroup.get(id)!, teachingAllowed: groups.get(id)!.teachingAllowed }));
  const unique = uniqueSharedLessonOwners(projectedGroups.map(row => row.owner));
  const durationMinutes = (academicLessonInstant(draft.lesson.date, draft.lesson.endsAt) - academicLessonInstant(draft.lesson.date, draft.lesson.startsAt)) / 60000;
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) throw new Error("Не удалось определить длительность общей пары.");
  const { subjectId, teacherId, date, startsAt, endsAt, type, room, roomId, roomBuilding } = draft.lesson;
  checkAudienceReviewAbort(signal);
  return { mode: "preview", canPublish: false, computedAt: review.checkedAt, context: { ...review.context },
    lesson: { ...owner, subjectId, teacherId, date, startsAt, endsAt, type, room, ...(roomId ? { roomId } : {}), ...(roomBuilding ? { roomBuilding } : {}) },
    groups: projectedGroups, participants, excluded, totals: { uniqueLessons: unique.length, groupViews: projectedGroups.length, durationMinutes, confirmed, planned, excluded: excluded.length }, issues: structuredClone(review.issues) };
}

/** Simulation only. Student output deliberately has no other participants, groups, findings or context. */
export const previewSharedLessonForAccount = (projection: SharedLessonProjection, account: SharedLessonPreviewAccount | undefined): SharedLessonViewerResult => {
  if (!account || !account.active) return { visible: false, reason: "Действующий вход этой учётной записи недоступен." };
  if (account.role === "configurator") return { visible: true, mode: "preview", canEditJournal: false, role: "configurator", lesson: structuredClone(projection.lesson), groupIds: projection.groups.map(row => row.groupId), participantIds: projection.participants.map(row => row.accountId) };
  if (account.role === "teacher") {
    if (account.id !== projection.lesson.teacherId || !projection.groups.every(row => row.teachingAllowed)) return { visible: false, reason: "Учётная запись не является назначенным преподавателем всех групп этой пары." };
    return { visible: true, mode: "preview", canEditJournal: false, role: "teacher", lesson: structuredClone(projection.lesson), groupIds: projection.groups.map(row => row.groupId), participantIds: projection.participants.map(row => row.accountId) };
  }
  const own = projection.participants.find(row => row.accountId === account.id);
  if (!own) return { visible: false, reason: "Учётная запись не включена в подтверждённый или явно планируемый список участников этой пары." };
  return { visible: true, mode: "preview", canEditJournal: false, role: "student", lesson: structuredClone(projection.lesson), ownParticipation: structuredClone(own) };
};
