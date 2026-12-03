import { getStudentGroupId, isAccountActive, type UserRole } from "../domain/accounts";
import { withCreatedSubjectMemberships } from "../domain/studentMemberships";
import { readAccountsState } from "./accountStore";
import { DEMO_SUBJECTS, refreshAcademicCatalog } from "./academicCatalog";

export interface AssignmentActor { id: string; role: UserRole }
export class AssignmentAccessError extends Error {}
export function readAssignmentActor(expected: AssignmentActor) {
  const source = readAccountsState(), catalog = refreshAcademicCatalog();
  if (source.error || catalog.error) throw new AssignmentAccessError(source.error || catalog.error);
  const account = source.accounts.find(row => row.id === expected.id);
  if (!account || !isAccountActive(account) || account.role !== expected.role || account.role === "configurator") throw new AssignmentAccessError("Доступ к учебной операции изменился. Обновите учётную запись; ввод сохранён.");
  return withCreatedSubjectMemberships(account, source.accounts, new Set(catalog.subjects.filter(subject => account.studentGroupId || !DEMO_SUBJECTS.some(seed => seed.id === subject.id)).map(subject => subject.id)));
}

export function assertAssignmentAccess(expected: AssignmentActor, targets: readonly { subjectId: string; groupId: string }[]) {
  const actor = readAssignmentActor(expected);
  if (targets.some(target => !actor.memberships.some(membership => membership.subjectId === target.subjectId && membership.groupIds.includes(target.groupId)))) throw new AssignmentAccessError("Назначение дисциплины или группы изменилось. Операция остановлена; ввод сохранён.");
  return actor;
}

export function getAssignmentRecipients(target: { subjectId: string; groupId: string }, role: "student" | "teacher") {
  const source = readAccountsState();
  if (source.error) throw new Error(source.error);
  const hasTeachingAssignment = source.accounts.some(account => account.role === "teacher" && account.memberships.some(row => row.subjectId === target.subjectId && row.groupIds.includes(target.groupId)));
  const recipients = source.accounts.filter(account => isAccountActive(account) && account.role === role && (role === "student"
    ? getStudentGroupId(account) === target.groupId && (account.memberships.some(row => row.subjectId === target.subjectId)
      ? account.memberships.some(row => row.subjectId === target.subjectId && row.groupIds.includes(target.groupId))
      : hasTeachingAssignment && Boolean(account.studentGroupId || !DEMO_SUBJECTS.some(row => row.id === target.subjectId)))
    : account.memberships.some(row => row.subjectId === target.subjectId && row.groupIds.includes(target.groupId)))).map(account => account.id);
  if (role === "teacher" && !recipients.length) throw new Error("Действующий преподаватель для уведомления не найден.");
  return recipients;
}
