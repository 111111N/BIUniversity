import { getStudentGroupId, type AccountsDocument } from "./accounts";
import { isAccountActive } from "./accountAccessState";
import { isStudyingStudent } from "./studentEnrollment";
import { getMoscowDateKey, type StudentEducationEvent } from "./studentEducationEvent";
import type { TeachingAudience } from "./teachingAudienceTypes";
import type { ManagedLesson } from "./scheduleManagement";
import { getCalendarDayIssue } from "./groupCalendars";
import type { GroupCalendarsDocument } from "./groupCalendarTypes";
import { teachingAssignmentAllowsLesson, type TeachingAssignmentsDocument } from "./teachingAssignments";
import { compareLessonRooms, indexRooms, roomLessonIssues, type RoomsDocument } from "./rooms";
import type { AudienceLessonContext, AudienceLessonIssue, AudienceLessonParticipant, AudienceLessonReference, AudienceLessonReview } from "./audienceLessonReviewTypes";

export interface AudienceLessonReviewSources {
  audience: TeachingAudience; lesson: ManagedLesson; reference: AudienceLessonReference; context: AudienceLessonContext;
  accounts: Pick<AccountsDocument, "accounts" | "educationEvents">;
  groups: { id: string; name: string; active: boolean }[];
  subject: { id: string; name: string; active: boolean } | undefined;
  offeredGroupIds: ReadonlySet<string>; calendars: GroupCalendarsDocument; teaching: TeachingAssignmentsDocument; rooms: RoomsDocument;
  candidates: { lesson: ManagedLesson; source: "draft" | "published" | "demo"; samePublication?: boolean }[];
}
export const checkAudienceReviewAbort = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException("Проверка состава отменена.", "AbortError"); };

/** Review a proposed replacement; it never changes the legacy one-group publication or grants lesson access. */
export async function reviewAudienceLesson(source: AudienceLessonReviewSources, checkedAt: string, signal?: AbortSignal): Promise<AudienceLessonReview> {
  checkAudienceReviewAbort(signal);
  const { audience, lesson } = source, today = getMoscowDateKey(checkedAt);
  const accounts = source.accounts.accounts, events = source.accounts.educationEvents ?? [];
  if (accounts.length > 25000 || events.length > 100000 || source.candidates.length > 25000) throw new Error("Источник проверки состава превышает предел: 25 000 учёток/пар или 100 000 событий обучения. Неполный результат не создан.");
  const issues: AudienceLessonIssue[] = [], seen = new Set<string>(); let operations = 0, textSize = 0;
  const check = () => {
    if (++operations > 500000) throw new Error("Проверка назначения состава превышает 500 000 операций. Неполный результат не создан.");
    checkAudienceReviewAbort(signal);
  };
  const step = async () => {
    check();
    if (operations % 512 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
    checkAudienceReviewAbort(signal);
  };
  const text = (value: string) => { textSize += value.length * 2; if (textSize > 16 * 1024 * 1024) throw new Error("Результат проверки состава превышает 16 МиБ текста. Неполный результат не создан."); };
  const issue = (finding: AudienceLessonIssue) => {
    const key = JSON.stringify([finding.level, finding.code, finding.groupId, finding.accountId, finding.lessonId, finding.source]);
    if (seen.has(key)) return;
    if (issues.length >= 5000) throw new Error("Найдено больше 5 000 замечаний к назначению состава. Неполный результат не создан.");
    text(JSON.stringify(finding)); seen.add(key); issues.push(finding);
  };
  if (audience.status !== "active") issue({ level: "error", code: "archived-audience", message: "Состав перенесён в архив. Выберите действующий состав." });
  if (lesson.date < audience.startsOn || lesson.date > audience.endsOn) issue({ level: "error", code: "outside-audience-period", message: "Дата пары находится вне периода действия состава." });
  if (!audience.groupIds.includes(lesson.groupId)) issue({ level: "error", code: "lesson-group-outside-audience", message: "Исходная группа пары не входит в выбранный состав." });
  if (audience.kind === "stream" && lesson.type !== "lecture") issue({ level: "error", code: "unsupported-stream-lesson-type", message: "В этом сценарии потоки проверяются для лекций. Для другого типа потребуется отдельное правило организации занятия." });
  if (!source.subject?.active) issue({ level: "error", code: "unavailable-subject", message: "Дисциплина отсутствует в текущем каталоге или находится в архиве." });
  const byId = new Map<string, typeof accounts[number]>();
  for (const account of accounts) { await step(); if (byId.has(account.id)) throw new Error("В источнике проверки повторяются ID учёток."); byId.set(account.id, account); text(account.id); }
  const teacher = byId.get(lesson.teacherId);
  if (!teacher || teacher.role !== "teacher" || !isAccountActive(teacher)) issue({ level: "error", code: "unavailable-teacher", message: "Преподаватель пары недоступен или не имеет действующей учётной записи преподавателя." });
  const groupMap = new Map(source.groups.map(group => [group.id, group]));
  const teachingGroups = new Set<string>(), assignments = new Map<string, TeachingAssignmentsDocument["assignments"][number]>();
  for (const membership of teacher?.memberships ?? []) { await step(); if (membership.subjectId === lesson.subjectId) for (const id of membership.groupIds) { await step(); teachingGroups.add(id); } }
  for (const assignment of source.teaching.assignments) { await step(); if (assignment.teacherId === lesson.teacherId && assignment.subjectId === lesson.subjectId) { for (const period of assignment.periods) { await step(); text(JSON.stringify(period)); } assignments.set(assignment.groupId, assignment); } }
  const calendarsByGroup = new Map<string, GroupCalendarsDocument["calendars"]>();
  for (const calendar of source.calendars.calendars) { await step(); const rows = calendarsByGroup.get(calendar.group.id) ?? []; rows.push(calendar); calendarsByGroup.set(calendar.group.id, rows); }
  const groups: AudienceLessonReview["groups"] = [];
  for (const id of audience.groupIds) {
    await step(); const group = groupMap.get(id);
    if (!group?.active) issue({ level: "error", code: "unavailable-group", groupId: id, message: "Группа состава недоступна или находится в архиве." });
    if (!source.offeredGroupIds.has(id)) issue({ level: "error", code: "subject-not-offered", groupId: id, message: "Дисциплина не назначена группе состава." });
    const assignment = assignments.get(id);
    const teachingAllowed = Boolean(teacher && teacher.role === "teacher" && isAccountActive(teacher) && teachingGroups.has(id) && teachingAssignmentAllowsLesson(assignment, lesson));
    if (!teachingAllowed) issue({ level: "error", code: "teacher-not-assigned", groupId: id, message: "Преподаватель не назначен на дисциплину, тип пары и группу в выбранном периоде либо его учётка недоступна." });
    const calendars = (calendarsByGroup.get(id) ?? []).filter(calendar => calendar.period.term.startsOn <= lesson.date && lesson.date <= calendar.period.term.endsOn);
    for (const calendar of calendars) {
      await step(); for (const segment of calendar.segments) { await step(); text(segment.id); } for (const day of calendar.daysOff) { await step(); text(day.id); }
      const message = getCalendarDayIssue(calendar, lesson.date);
      if (message) issue({ level: "error", code: `calendar-forbids-lesson:${calendar.id}`, groupId: id, message });
    }
    if (!calendars.length) issue({ level: "review", code: "missing-calendar-coverage", groupId: id, message: "На дату пары нет сохранённого календаря группы. Отсутствие календаря не подтверждает учебный день." });
    groups.push({ id, name: group?.name ?? id, calendarIds: calendars.map(calendar => calendar.id), teachingAllowed, ...(assignment ? { teachingAssignmentId: assignment.id, teachingAssignmentRevision: assignment.revision } : {}) });
  }
  const groupIds = new Set(audience.groupIds), future = lesson.date > today;
  const atDate = new Map<string, StudentEducationEvent>(), first = new Map<string, StudentEducationEvent>();
  for (const event of events) { await step(); if (!first.has(event.accountId)) first.set(event.accountId, event); if (event.effectiveDate <= lesson.date) atDate.set(event.accountId, event); }
  const candidateIds: string[] = [];
  if (audience.kind === "subgroup") candidateIds.push(...audience.members.map(member => member.accountId));
  else for (const account of accounts) {
    await step(); const event = atDate.get(account.id), initial = first.get(account.id);
    if (future ? isStudyingStudent(account) && groupIds.has(getStudentGroupId(account) ?? "") : event ? event.after.enrollment === "studying" && groupIds.has(event.after.groupId) : groupIds.has(getStudentGroupId(account) ?? "") || Boolean(initial && groupIds.has(initial.before?.groupId ?? initial.after.groupId))) candidateIds.push(account.id);
  }
  const participants: AudienceLessonParticipant[] = [];
  for (const accountId of candidateIds) {
    await step(); const account = byId.get(accountId), event = atDate.get(accountId);
    const currentGroup = account && getStudentGroupId(account);
    const basis: AudienceLessonParticipant["basis"] = !account ? "missing" : future ? isStudyingStudent(account) && groupIds.has(currentGroup ?? "") ? "current-planning" : "outside" : !event ? "unknown" : event.after.enrollment === "studying" && groupIds.has(event.after.groupId) ? "education-event" : "outside";
    const groupId = future ? currentGroup : event?.after.groupId;
    const participant: AudienceLessonParticipant = { accountId, accountRevision: account?.revision ?? null, name: account?.name ?? "Учётная запись недоступна", login: account?.login ?? "", basis, ...(groupId ? { groupId } : {}), ...(!future && event ? { eventId: event.id } : {}) };
    text(JSON.stringify(participant)); participants.push(participant);
    if (basis === "missing" || basis === "outside") issue({ level: "error", code: "ineligible-selected-participant", accountId, message: basis === "missing" ? "Явно выбранная учётка участника отсутствует." : future ? "Явно выбранный участник сейчас не учится в группе состава. Уточните планируемый список." : "По событиям обучения выбранный участник на дату пары не учится в группе состава." });
    if (basis === "unknown") issue({ level: "review", code: "unknown-historical-participant", accountId, message: "Недостаточно событий обучения для подтверждения принадлежности выбранного участника на дату пары." });
  }
  if (!participants.length) issue({ level: "review", code: "empty-participant-source", message: "В проверяемом источнике нет участников. Пустая выборка не подтверждает готовность состава." });
  if (future && participants.length) issue({ level: "review", code: "planned-membership-only", message: "Будущий состав рассчитан по нынешним карточкам для планирования. Принадлежность студентов на будущую дату этим не подтверждается." });
  if (!future && audience.kind === "stream") issue({ level: "review", code: "historical-stream-completeness", message: "Полнота старого потока без независимого исходного списка не подтверждена; известные участники показаны по событиям обучения." });
  for (const row of source.rooms.rooms) { await step(); for (const value of [row.id, row.name, row.building, ...row.aliases]) { await step(); text(value); } }
  for (const event of source.rooms.history) { await step(); for (const row of [event.before, event.after]) if (row) for (const value of [row.id, row.name, row.building, ...row.aliases]) { await step(); text(value); } }
  const roomIndex = indexRooms(source.rooms);
  for (const message of roomLessonIssues(lesson, roomIndex, false)) issue({ level: "error", code: "invalid-room-reference", message });
  const room = lesson.roomId && roomIndex.byId.get(lesson.roomId);
  if (room && room.capacity !== null && participants.length > room.capacity) issue({ level: "error", code: "insufficient-room-capacity", message: `Выбрано участников: ${participants.length}; мест в аудитории: ${room.capacity}. Уточните состав или аудиторию.` });
  if (room && room.capacity === null) issue({ level: "review", code: "unknown-room-capacity", message: "В справочнике не указана вместимость аудитории; достаточность мест не проверена." });
  for (const candidate of source.candidates) {
    await step(); const other = candidate.lesson;
    if (other.date !== lesson.date || other.startsAt >= lesson.endsAt || lesson.startsAt >= other.endsAt) continue;
    const level = candidate.source === "draft" && !candidate.samePublication ? "review" : "error";
    const conflict = (code: string, message: string) => issue({ level, code, message, lessonId: other.id, groupId: other.groupId, source: candidate.source });
    if (other.teacherId === lesson.teacherId) conflict("teacher-conflict", "На это время у преподавателя есть другая пара. Совпадающие реквизиты не объединяют занятия автоматически.");
    else if (!byId.has(other.teacherId) && other.teacherName.trim() === lesson.teacherName.trim()) issue({ level: "review", code: "unconfirmed-teacher-conflict", lessonId: other.id, groupId: other.groupId, source: candidate.source, message: "В пересекающейся паре совпадает сохранённое имя преподавателя, но его ID не подтверждён текущими учётками. Проверьте принадлежность пары." });
    if (groupIds.has(other.groupId)) conflict("group-conflict", "На это время у одной из групп состава есть другая пара целой группы.");
    const roomConflict = lesson.roomId ? compareLessonRooms(lesson, other, roomIndex) : null;
    if (roomConflict) conflict("room-conflict", roomConflict === "confirmed" ? "На это время аудитория занята другой парой." : "Возможно пересечение аудитории со старым названием. Уточните карточки аудиторий.");
  }
  participants.sort((a, b) => { check(); return a.name.localeCompare(b.name, "ru", { numeric: true }) || a.accountId.localeCompare(b.accountId); });
  checkAudienceReviewAbort(signal);
  const counts = { participants: participants.length, confirmed: participants.filter(row => row.basis === "education-event").length, planned: participants.filter(row => row.basis === "current-planning").length, unresolved: participants.filter(row => !["education-event", "current-planning"].includes(row.basis)).length, errors: issues.filter(row => row.level === "error").length, reviews: issues.filter(row => row.level === "review").length };
  return { checkedAt, context: source.context, audience: { id: audience.id, revision: audience.revision, name: audience.name, kind: audience.kind }, reference: source.reference, lesson: structuredClone(lesson), subjectName: source.subject?.name ?? lesson.subjectId, status: counts.errors ? "blocked" : counts.reviews ? "review" : "checked", canPublish: false, groups, participants, counts, issues };
}
