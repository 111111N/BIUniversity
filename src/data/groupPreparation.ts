import { getStudentGroupId, isAccountActive } from "../domain/accounts";
import { isStudyingStudent } from "../domain/studentEnrollment";
import { academicLessonInstant } from "../domain/academicTime";
import { getMoscowDateKey } from "../domain/studentEducationEvent";
import { readAccountsState, subscribeAccounts } from "./accountStore";
import { readGroupCatalogState, subscribeGroupCatalog } from "./groupCatalogStore";
import { readGroupCalendarsDocument, subscribeGroupCalendars } from "./groupCalendarRead";
import { readTeachingAssignmentsDocument, subscribeTeachingAssignments } from "./teachingAssignmentsRead";
import { readManagedScheduleState, subscribeManagedSchedule } from "./managedScheduleStore";

export interface PreparationSource<T> { value: T | null; error: string }
function readSource<T>(label: string, read: () => T): PreparationSource<T> {
  try { return { value: read(), error: "" }; }
  catch (error) {
    console.error(`Не удалось прочитать ${label} для обзора группы:`, error);
    return { value: null, error: error instanceof Error ? error.message : `Данные раздела «${label}» недоступны.` };
  }
}

/** Read-only facts about this group. Presence of records never authorizes publication. */
export function readGroupPreparation(actorId: string, groupId: string) {
  const accounts = readAccountsState(), groups = readGroupCatalogState();
  if (accounts.error || groups.error) throw new Error(accounts.error || groups.error);
  const actor = accounts.accounts.find(row => row.id === actorId);
  if (!actor || actor.role !== "configurator" || !isAccountActive(actor)) throw new Error("Обзор группы доступен только действующему настройщику.");
  const group = groups.groups.find(row => row.id === groupId);
  if (!group) throw new Error("Группа больше недоступна. Вернитесь к списку групп.");
  const now = new Date(), checkedAt = now.toISOString();
  const students = accounts.accounts.filter(row => row.role === "student" && getStudentGroupId(row) === groupId);
  const studying = students.filter(isStudyingStudent);
  const teachers = accounts.accounts.filter(row => row.role === "teacher" && isAccountActive(row) && row.memberships.some(scope => scope.groupIds.includes(groupId)));
  const subjectIds = new Set(teachers.flatMap(row => row.memberships.filter(scope => scope.groupIds.includes(groupId)).map(scope => scope.subjectId)));
  const scopes = new Set(teachers.flatMap(row => row.memberships.filter(scope => scope.groupIds.includes(groupId)).map(scope => JSON.stringify([row.id, scope.subjectId]))));
  const teaching = readSource("назначения преподавателей", () => {
    const document = readTeachingAssignmentsDocument();
    return { teachers: teachers.length, subjectIds: [...subjectIds], detailed: document.assignments.filter(row => row.groupId === groupId && row.mode === "periods" && scopes.has(JSON.stringify([row.teacherId, row.subjectId]))).length };
  });
  const calendars = readSource("учебные календари", () => readGroupCalendarsDocument().calendars.filter(row => row.group.id === groupId).map(row => ({ termId: row.period.term.id, state: row.state })));
  const schedule = readSource("расписание", () => {
    const source = readManagedScheduleState();
    if (source.error) throw new Error(source.error);
    return {
      drafts: source.snapshot.drafts.filter(row => row.groupId === groupId).reduce((sum, row) => sum + row.lessons.length, 0),
      future: source.snapshot.published.filter(row => row.groupId === groupId).reduce((sum, row) => sum + row.lessons.filter(lesson => academicLessonInstant(lesson.date, lesson.endsAt) > now.getTime()).length, 0),
    };
  });
  return {
    checkedAt, today: getMoscowDateKey(checkedAt), archived: group.status === "archived",
    students: { total: students.length, studying: studying.length, leave: students.filter(row => row.enrollmentStatus === "academicLeave").length, withoutNumber: studying.filter(row => !row.studentRecord).length },
    teaching, calendars, schedule,
  };
}

export function subscribeGroupPreparation(listener: () => void) {
  const stops = [subscribeAccounts(listener), subscribeGroupCatalog(listener), subscribeTeachingAssignments(listener), subscribeGroupCalendars(listener), subscribeManagedSchedule(listener)];
  const visible = () => { if (document.visibilityState === "visible") listener(); };
  const timer = window.setInterval(listener, 60_000);
  window.addEventListener("focus", listener);
  document.addEventListener("visibilitychange", visible);
  return () => { stops.forEach(stop => stop()); window.clearInterval(timer); window.removeEventListener("focus", listener); document.removeEventListener("visibilitychange", visible); };
}
