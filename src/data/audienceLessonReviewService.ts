import { getManagedWeekKey } from "../domain/scheduleManagement";
import { audienceLessonReferenceKey, type AudienceLessonContext, type AudienceLessonReference } from "../domain/audienceLessonReviewTypes";
import type { AudienceContext } from "../domain/teachingAudienceTypes";
import { checkAudienceReviewAbort, reviewAudienceLesson } from "../domain/audienceLessonReview";
import { lessonTypeLabels } from "../domain/academic";
import { readTeachingAudienceContext, teachingAudiencesService } from "./teachingAudiencesStore";
import { getOtherPublishedLessons, readManagedScheduleState, subscribeManagedSchedule } from "./managedScheduleStore";
import { readGroupCalendarsDocument, subscribeGroupCalendars } from "./groupCalendarRead";
import { readTeachingAssignmentsDocument, subscribeTeachingAssignments } from "./teachingAssignmentsRead";
import { readRoomsDocument, subscribeRooms } from "./roomsRead";
import { refreshAcademicCatalog, SUBJECTS, SUBJECT_GROUP_OFFERINGS } from "./academicCatalog";

const STALE = "Расписание, состав или связанные справочники изменились. Обновите список пар и повторите проверку.";
const matching = (expected: AudienceContext, current: AudienceContext) => (Object.keys(current) as (keyof AudienceContext)[]).every(key => expected[key] === current[key]);
const same = (expected: AudienceLessonContext, current: AudienceLessonContext) => (Object.keys(current) as (keyof AudienceLessonContext)[]).every(key => expected[key] === current[key]);
const readSources = (expected: AudienceContext, audienceId: string, revision: number) => {
  const audienceSource = readTeachingAudienceContext(expected.actorId);
  if (!matching(expected, audienceSource.context)) throw new Error(STALE);
  const audience = audienceSource.document.audiences.find(row => row.id === audienceId && row.revision === revision);
  if (!audience) throw new Error("Указанная версия состава больше не является текущей. Откройте актуальную карточку.");
  const schedule = readManagedScheduleState();
  if (schedule.error) throw new Error(schedule.error);
  const catalog = refreshAcademicCatalog();
  if (catalog.error) throw new Error(catalog.error);
  const calendars = readGroupCalendarsDocument(), teaching = readTeachingAssignmentsDocument(), rooms = readRoomsDocument();
  const context: AudienceLessonContext = { ...audienceSource.context, scheduleRevision: schedule.snapshot.revision, calendarsRevision: calendars.revision, teachingRevision: teaching.revision, roomsRevision: rooms.revision, subjectsRevision: catalog.revision };
  return { ...audienceSource, audience, schedule: schedule.snapshot, calendars, teaching, rooms, context,
    groups: audienceSource.groups.groups.map(group => ({ id: group.id, name: group.name, active: group.status !== "archived" })),
    subjects: SUBJECTS.map(subject => ({ id: subject.id, name: subject.name, active: subject.status !== "archived" })),
    offerings: SUBJECT_GROUP_OFFERINGS.map(row => ({ subjectId: row.subjectId, groupId: row.groupId })),
  };
};
interface Target { context: AudienceContext; audienceId: string; audienceRevision: number; signal?: AbortSignal }
export const audienceLessonReviewService = {
  assertCurrent(context: AudienceLessonContext, audienceId: string, revision: number) {
    const source = readSources(context, audienceId, revision);
    if (!same(context, source.context)) throw new Error(STALE);
    return source;
  },
  async list(command: Target & { weekStart: string; groupId?: string }) {
    try {
      checkAudienceReviewAbort(command.signal);
      const source = readSources(command.context, command.audienceId, command.audienceRevision);
      if (typeof command.weekStart !== "string" || !command.weekStart || getManagedWeekKey(command.weekStart) !== command.weekStart) throw new Error("Выберите корректную неделю для проверки состава.");
      if (command.groupId && !source.audience.groupIds.includes(command.groupId)) throw new Error("Группа фильтра не входит в выбранный состав.");
      const groups = new Map(source.groups.map(group => [group.id, group.name])), subjects = new Map(source.subjects.map(subject => [subject.id, subject.name]));
      const options = (["draft", "published"] as const).flatMap(kind => (kind === "draft" ? source.schedule.drafts : source.schedule.published)
        .filter(week => week.weekStart === command.weekStart && source.audience.groupIds.includes(week.groupId) && (!command.groupId || command.groupId === week.groupId))
        .flatMap(week => week.lessons.map(lesson => ({ reference: { source: kind, groupId: week.groupId, weekStart: week.weekStart, lessonId: lesson.id },
          label: `${kind === "draft" ? "Черновик" : "Публикация"} · ${lesson.date.split("-").reverse().join(".")} ${lesson.startsAt}–${lesson.endsAt} · ${subjects.get(lesson.subjectId) ?? lesson.subjectId} · ${lessonTypeLabels[lesson.type]} · ${groups.get(week.groupId) ?? week.groupId}`,
        }))));
      if (options.length > 2500) throw new Error("На неделе больше 2 500 пар выбранных групп. Уточните фильтр группы; неполный список не показан.");
      options.sort((a, b) => a.label.localeCompare(b.label, "ru", { numeric: true }) || audienceLessonReferenceKey(a.reference).localeCompare(audienceLessonReferenceKey(b.reference)));
      checkAudienceReviewAbort(command.signal);
      return { context: source.context, options, groups: source.groups.filter(group => source.audience.groupIds.includes(group.id)).map(group => ({ id: group.id, name: group.name })) };
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) console.error("Не удалось прочитать пары для проверки состава:", error); throw error; }
  },
  async review(command: Omit<Target, "context"> & { context: AudienceLessonContext; reference: AudienceLessonReference }) {
    const captured = structuredClone({ ...command, signal: undefined });
    try {
      checkAudienceReviewAbort(command.signal);
      const source = readSources(captured.context, captured.audienceId, captured.audienceRevision);
      if (!same(captured.context, source.context)) throw new Error(STALE);
      const reference = captured.reference;
      if (!reference || !["draft", "published"].includes(reference.source) || typeof reference.weekStart !== "string" || !reference.weekStart || getManagedWeekKey(reference.weekStart) !== reference.weekStart || !source.audience.groupIds.includes(reference.groupId)) throw new Error("Выберите пару из актуального списка выбранного состава.");
      const weeks = reference.source === "draft" ? source.schedule.drafts : source.schedule.published;
      const week = weeks.find(row => row.weekStart === reference.weekStart && row.groupId === reference.groupId), lesson = week?.lessons.find(row => row.id === reference.lessonId);
      if (!week || !lesson) throw new Error("Выбранная пара больше недоступна. Обновите список.");
      const otherPublished = getOtherPublishedLessons(source.schedule, reference.weekStart, reference.groupId);
      const candidates = [
        ...week.lessons.filter(row => row.id !== lesson.id).map(lesson => ({ lesson, source: reference.source, samePublication: true })),
        ...otherPublished.map(lesson => ({ lesson, source: lesson.id.startsWith("demo:") ? "demo" as const : "published" as const })),
        ...source.schedule.drafts.filter(row => row.weekStart === reference.weekStart && row.groupId !== reference.groupId).flatMap(row => row.lessons.map(lesson => ({ lesson, source: "draft" as const }))),
      ];
      const checkedAt = new Date().toISOString();
      const result = await reviewAudienceLesson({ context: source.context, audience: source.audience, lesson, reference, accounts: source.accounts,
        groups: source.groups, subject: source.subjects.find(row => row.id === lesson.subjectId),
        offeredGroupIds: new Set(source.offerings.filter(row => row.subjectId === lesson.subjectId).map(row => row.groupId)),
        calendars: source.calendars, teaching: source.teaching, rooms: source.rooms, candidates,
      }, checkedAt, command.signal);
      checkAudienceReviewAbort(command.signal);
      const current = readSources(captured.context, captured.audienceId, captured.audienceRevision);
      if (!same(source.context, current.context)) throw new Error(STALE);
      return result;
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) console.error("Не удалось проверить назначение состава на пару:", error); throw error; }
  },
  subscribe(listener: () => void) {
    const stops = [teachingAudiencesService.subscribe(listener), subscribeManagedSchedule(listener), subscribeGroupCalendars(listener), subscribeTeachingAssignments(listener), subscribeRooms(listener)];
    return () => stops.forEach(stop => stop());
  },
};
