import { decodeAccountsDocument, getStudentGroupId, isAccountActive, type AccountsDocument } from "./accounts";
import { decodeGroupCatalog, type GroupCatalogDocument } from "./groupCatalog";
import { decodeSubjectCatalog, type SubjectCatalogDocument } from "./subjectCatalog";
import { ACADEMIC_PERIODS_STORAGE_KEY, decodeAcademicPeriodsDocument } from "./academicPeriods";
import { EDUCATION_DIRECTORIES_KEY, decodeEducationDirectories } from "./educationDirectories";
import { CURRICULA_KEY } from "./curriculumTypes";
import { decodeCurricula } from "./curricula";
import { GROUP_CALENDARS_KEY } from "./groupCalendarTypes";
import { decodeGroupCalendars } from "./groupCalendars";
import { inspectArchivedGroupCalendars } from "./backupGroupCalendars";
import { TEACHING_ASSIGNMENTS_KEY, decodeTeachingAssignments } from "./teachingAssignments";
import { hasArchivedTeachingReferences, inspectArchivedTeachingAssignments } from "./backupTeachingAssignments";
import { inspectArchivedSchedulePublications } from "./backupSchedulePublications";
import { SCHEDULE_TEMPLATES_KEY, decodeScheduleTemplates } from "./scheduleTemplates";
import { inspectArchivedScheduleTemplates } from "./backupScheduleTemplates";
import { ROOMS_KEY, decodeRooms } from "./rooms";
import { decodeManagedSchedule, MANAGED_SCHEDULE_KEY, type ManagedScheduleSnapshot } from "./scheduleManagement";
import { checkBackupAbort, type AdministrativeBackup } from "./localBackup";
import { decodeBackupAssignments, decodeBackupSubmissions } from "./assignmentStorage";
import { inspectLearningDependencies } from "./backupLearningDependencies";
import { BACKUP_JOURNAL_DOCUMENTS, getBackupJournalKind, inspectBackupJournals } from "./backupJournalDocuments";
import { BACKUP_PLANNER_DOCUMENTS, inspectBackupPlanners, isBackupPlannerKey } from "./backupPlannerDocuments";
import { BACKUP_NOTIFICATION_DOCUMENTS, inspectBackupNotifications, isBackupNotificationKey } from "./backupNotificationDocuments";
import { BACKUP_SETTINGS_DOCUMENTS, inspectBackupSettings, isBackupSettingKey } from "./backupSettingsDocuments";
import { BACKUP_MESSAGING_DOCUMENTS, inspectBackupMessaging, isBackupMessagingKey } from "./backupMessagingDocuments";
import { inspectArchivedLearningAttachments } from "./backupLearningAttachments";
import { BACKUP_MATERIAL_DOCUMENTS, inspectArchivedMaterials } from "./backupMaterials";
import { inspectArchivedGroupStates } from "./backupGroupStates";
import { inspectArchivedGroupHistory } from "./backupGroupHistory";
import { inspectArchivedScheduleConflicts } from "./backupScheduleConflicts";
import { indexArchivedAccountHistory, type ArchivedAccountHistoryIndex } from "./backupAccountHistory";
import { loadBackupStudentChecks } from "./backupStudentChecksLoader";
import type { ArchivedAccountCreations } from "./backupAccountCreations";
import { BACKUP_ASSESSMENT_DOCUMENTS, inspectBackupAssessments, isBackupAssessmentKey } from "./backupAssessmentDocuments";
import { createBackupIssueCollector } from "./backupIssueCollector";
import { inspectArchivedFileSchemaCoverage } from "./backupFileSchemaCoverage";
import { inspectArchivedScheduleCalendars } from "./backupScheduleCalendars";
import { inspectArchivedAcademicPeriodCalendars } from "./backupAcademicPeriodCalendars";
import { ADMINISTRATIVE_DOCUMENTS_KEY } from "./administrativeDocumentTypes";
import { IDENTITY_ATTESTATIONS_KEY } from "./identityAttestationTypes";
import { TEACHING_AUDIENCES_KEY } from "./teachingAudienceTypes";
import { SHARED_LESSON_DRAFTS_KEY } from "./sharedLessonDraftTypes";

export const BACKUP_CORE_DOCUMENTS = {
  accounts: { key: "bi-university-accounts-v1", prefix: "bi-university-accounts-", label: "Учётные записи" },
  groups: { key: "bi-university-group-catalog-v1", prefix: "bi-university-group-catalog-", label: "Группы" },
  subjects: { key: "bi-university-subject-catalog-v1", prefix: "bi-university-subject-catalog-", label: "Дисциплины" },
  schedule: { key: MANAGED_SCHEDULE_KEY, prefix: "bi-university-managed-schedule-", label: "Расписание" },
} as const;
export const BACKUP_LEARNING_DOCUMENTS = {
  assignments: { key: "bi-university-demo-assignments", prefix: "bi-university-demo-assignments", label: "Задания" },
  submissions: { key: "bi-university-demo-submissions", prefix: "bi-university-demo-submissions", label: "Ответы и попытки" },
} as const;
export const BACKUP_PERIOD_DOCUMENTS = {
  periods: { key: ACADEMIC_PERIODS_STORAGE_KEY, prefix: "bi-university-academic-periods-", label: "Учебные годы и семестры" },
  educationDirectories: { key: EDUCATION_DIRECTORIES_KEY, prefix: "bi-university-education-directories-", label: "Программы и формы обучения" },
  curricula: { key: CURRICULA_KEY, prefix: "bi-university-curricula-", label: "Учебные планы и назначения групп" },
  groupCalendars: { key: GROUP_CALENDARS_KEY, prefix: "bi-university-group-calendars-", label: "Календари групп и закрытие периодов" },
  teachingAssignments: { key: TEACHING_ASSIGNMENTS_KEY, prefix: "bi-university-teaching-assignments-", label: "Преподаватели по типам занятий" },
} as const;
export const BACKUP_SCHEDULE_DOCUMENTS = {
  sharedLessonDrafts: { key: SHARED_LESSON_DRAFTS_KEY, prefix: "bi-university-shared-lesson-drafts-", label: "Проекты общих занятий" },
  teachingAudiences: { key: TEACHING_AUDIENCES_KEY, prefix: "bi-university-teaching-audiences-", label: "Подгруппы и потоки" },
  scheduleTemplates: { key: SCHEDULE_TEMPLATES_KEY, prefix: "bi-university-schedule-templates-", label: "Именованные шаблоны расписания" },
  rooms: { key: ROOMS_KEY, prefix: "bi-university-rooms-", label: "Аудитории" },
} as const;
export const BACKUP_REGISTRY_DOCUMENTS = {
  identityAttestations: { key: IDENTITY_ATTESTATIONS_KEY, prefix: "bi-university-identity-attestations-", label: "Сведения о ФИО и почте по документам" },
  administrativeDocuments: { key: ADMINISTRATIVE_DOCUMENTS_KEY, prefix: "bi-university-administrative-documents-", label: "Документы и приказы" },
} as const;
const STATIC_BACKUP_DOCUMENTS = { ...BACKUP_CORE_DOCUMENTS, ...BACKUP_LEARNING_DOCUMENTS, ...BACKUP_PERIOD_DOCUMENTS, ...BACKUP_SCHEDULE_DOCUMENTS, ...BACKUP_REGISTRY_DOCUMENTS };
export const BACKUP_DOCUMENTS = { ...STATIC_BACKUP_DOCUMENTS, ...BACKUP_JOURNAL_DOCUMENTS, ...BACKUP_PLANNER_DOCUMENTS, ...BACKUP_NOTIFICATION_DOCUMENTS, ...BACKUP_SETTINGS_DOCUMENTS, ...BACKUP_MESSAGING_DOCUMENTS, ...BACKUP_MATERIAL_DOCUMENTS, ...BACKUP_ASSESSMENT_DOCUMENTS };
export type BackupDocumentKind = keyof typeof BACKUP_DOCUMENTS;
export interface BackupDocumentBaseline { groupIds: readonly string[]; requiredSubjectIds: readonly string[] }
export interface BackupDocumentCheck {
  kind: BackupDocumentKind; key: string; label: string; status: "valid" | "invalid" | "absent"; message: string; revision?: number; records?: number; documents?: number; keys?: number;
}
export interface BackupDocumentIssue {
  level: "error" | "review"; kind: BackupDocumentKind; code: string; message: string; referenceId?: string; recordId?: string;
}
export interface BackupDocumentReview {
  checks: BackupDocumentCheck[]; issues: BackupDocumentIssue[];
  uncheckedKeys?: string[];
  counts: { valid: number; invalid: number; absent: number; unchecked: number; errors: number; reviews: number };
}
const NO_BASELINE: BackupDocumentBaseline = { groupIds: [], requiredSubjectIds: [] };

/** Inspect only archived documents; live stores and inferred demo accounts never fill gaps. */
export async function inspectBackupDocuments(archive: AdministrativeBackup, actorId: string, baseline = NO_BASELINE, signal?: AbortSignal): Promise<BackupDocumentReview> {
  checkBackupAbort(signal);
  const rows = new Map(archive.localStorage.map((entry) => [entry.key, entry.raw]));
  const uncheckedKeys: string[] = [];
  const findings = createBackupIssueCollector("проверке документов архива");
  const result: BackupDocumentReview = { checks: [], issues: findings.issues, uncheckedKeys, counts: { valid: 0, invalid: 0, absent: 0, unchecked: 0, errors: 0, reviews: 0 } };
  const seen = new Set<string>();
  const issue = (value: BackupDocumentIssue) => {
    const id = JSON.stringify([value.kind, value.code, value.referenceId ?? "", value.recordId ?? ""]);
    if (seen.has(id)) return;
    findings.add(value); seen.add(id);
    if (value.level === "error") result.counts.errors++; else result.counts.reviews++;
  };
  const addReview = (review: Pick<BackupDocumentReview, "checks" | "issues">) => {
    for (const check of review.checks) { result.checks.push(check); result.counts[check.status]++; }
    for (const finding of review.issues) issue(finding);
  };
  const read = async <T,>(kind: keyof typeof STATIC_BACKUP_DOCUMENTS, decode: (raw: string) => T, versioned = true): Promise<T | undefined> => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0)); checkBackupAbort(signal);
    const definition = BACKUP_DOCUMENTS[kind]; const raw = rows.get(definition.key);
    if (raw === undefined) {
      result.checks.push({ kind, key: definition.key, label: definition.label, status: "absent", message: "Не сохранён в архиве. Данные браузера и встроенные примеры не подставляются." }); result.counts.absent++; return;
    }
    try {
      const header: unknown = versioned ? JSON.parse(raw) : null;
      if (versioned && (!header || typeof header !== "object" || Array.isArray(header) || !("version" in header) || (kind === "subjects" || kind === "accounts" || kind === "schedule" ? header.version !== 1 && header.version !== 2 : header.version !== 1))) throw new Error(kind === "subjects" || kind === "accounts" || kind === "schedule" ? "Поддерживаются документы версий 1 и 2." : "Поддерживается только документ версии 1.");
      const document = decode(raw);
      const revision = header && typeof header === "object" && "revision" in header && typeof header.revision === "number" ? header.revision : undefined;
      result.checks.push({ kind, key: definition.key, label: definition.label, status: "valid", revision, ...(Array.isArray(document) ? { records: document.length } : {}), message: "Схема прочитана текущей версией приложения. Это не разрешение на восстановление." }); result.counts.valid++;
      return document;
    } catch (reason) {
      const message = reason instanceof SyntaxError ? "Некорректный JSON внутри документа." : reason instanceof Error ? reason.message : "Документ не удалось прочитать.";
      result.checks.push({ kind, key: definition.key, label: definition.label, status: "invalid", message }); result.counts.invalid++;
      issue({ level: "error", kind, code: "invalid-document", message });
    }
  };
  for (const [index, entry] of archive.localStorage.entries()) {
    if (index % 128 === 0) { await new Promise<void>((resolve) => setTimeout(resolve, 0)); checkBackupAbort(signal); }
    const definition = Object.entries(STATIC_BACKUP_DOCUMENTS).find(([, value]) => entry.key.startsWith(value.prefix));
    if (definition && entry.key !== definition[1].key) issue({ level: "error", kind: definition[0] as BackupDocumentKind, code: "unsupported-key", referenceId: entry.key, message: "Найдена неподдерживаемая версия ключа. Она не заменяет документ версии 1 и не будет пропущена при планировании восстановления." });
    if (!Object.values(STATIC_BACKUP_DOCUMENTS).some((value) => value.key === entry.key) && !getBackupJournalKind(entry.key) && !isBackupPlannerKey(entry.key) && !isBackupNotificationKey(entry.key) && !isBackupSettingKey(entry.key) && !isBackupMessagingKey(entry.key) && !isBackupAssessmentKey(entry.key)) {
      result.counts.unchecked++; uncheckedKeys.push(entry.key);
    }
  }
  const accounts: AccountsDocument | undefined = await read("accounts", decodeAccountsDocument);
  checkBackupAbort(signal);
  const { inspectBackupRegistries } = await import("./backupRegistryChecks");
  await inspectBackupRegistries(read, (kind, count) => { result.checks.find(row => row.kind === kind)!.records = count; }, issue, accounts, archive.completedAt, signal);
  let accountHistoryIndex: ArchivedAccountHistoryIndex | undefined;
  let accountCreationsIndex: ArchivedAccountCreations | undefined;
  const groups: GroupCatalogDocument | undefined = await read("groups", decodeGroupCatalog);
  const { decodeTeachingAudiences } = await import("./teachingAudiences");
  const audiences = await read("teachingAudiences", decodeTeachingAudiences);
  if (audiences) {
    result.checks.find(row => row.kind === "teachingAudiences")!.records = audiences.audiences.length;
    const { inspectArchivedTeachingAudiences } = await import("./backupTeachingAudiences");
    for (const finding of await inspectArchivedTeachingAudiences(audiences, accounts, groups, baseline.groupIds, archive.completedAt, signal)) issue(finding);
  }
  const subjects: SubjectCatalogDocument | undefined = await read("subjects", (raw) => {
    const document = decodeSubjectCatalog(raw);
    const ids = new Set(document.subjects.map((subject) => subject.id));
    if (baseline.requiredSubjectIds.some((id) => !ids.has(id))) throw new Error("В каталоге отсутствуют встроенные дисциплины текущей версии приложения.");
    return document;
  });
  const schedule: ManagedScheduleSnapshot | undefined = await read("schedule", (raw) => {
    const document = decodeManagedSchedule(raw);
    if (!document) throw new Error("Некорректная схема расписания, повторяющиеся идентификаторы или нарушена связь опубликованных занятий с журналом.");
    return document;
  });
  const scheduleTemplates = await read("scheduleTemplates", decodeScheduleTemplates);
  const { decodeSharedLessonDrafts } = await import("./sharedLessonDrafts");
  const sharedDrafts = await read("sharedLessonDrafts", decodeSharedLessonDrafts);
  if (sharedDrafts) {
    result.checks.find(row => row.kind === "sharedLessonDrafts")!.records = sharedDrafts.drafts.length;
    const { inspectArchivedSharedLessonDrafts } = await import("./backupSharedLessonDrafts");
    for (const finding of await inspectArchivedSharedLessonDrafts(sharedDrafts, { accounts, audiences, schedule }, archive.completedAt, signal)) issue(finding);
  }
  const rooms = await read("rooms", decodeRooms);
  if (rooms) result.checks.find(row => row.kind === "rooms")!.records = rooms.rooms.length;
  checkBackupAbort(signal);
  const { inspectArchivedRooms } = await import("./backupRooms");
  for (const finding of await inspectArchivedRooms(rooms, { accountIds: accounts && new Set(accounts.accounts.map(row => row.id)), schedule }, archive.completedAt, signal)) issue(finding);
  if (scheduleTemplates) {
    result.checks.find(row => row.kind === "scheduleTemplates")!.records = scheduleTemplates.templates.length;
    for (const finding of await inspectArchivedScheduleTemplates(scheduleTemplates, { accountIds: accounts && new Set(accounts.accounts.map(row => row.id)), schedule }, archive.completedAt, signal)) issue(finding);
  }
  for (const event of subjects?.history ?? []) if (event.origin === "saved-snapshot") issue({ kind: "subjects", level: "review", code: "legacy-subject-snapshot", recordId: event.id, referenceId: event.subjectId, message: "Реквизиты до первого изменения сохранены снимком прежнего каталога. История ранних изменений не создавалась и требует независимого подтверждения." });
  const assignments = await read("assignments", decodeBackupAssignments, false);
  const submissions = await read("submissions", decodeBackupSubmissions, false);
  const periods = await read("periods", decodeAcademicPeriodsDocument);
  const educationDirectories = await read("educationDirectories", decodeEducationDirectories);
  const curricula = await read("curricula", decodeCurricula);
  const groupCalendars = await read("groupCalendars", decodeGroupCalendars);
  const teachingAssignments = await read("teachingAssignments", decodeTeachingAssignments);
  if (teachingAssignments) {
    result.checks.find(row => row.kind === "teachingAssignments")!.records = teachingAssignments.assignments.length;
    for (const finding of await inspectArchivedTeachingAssignments(teachingAssignments, { accountIds: accounts && new Set(accounts.accounts.map(row => row.id)), groupIds: groups && new Set(groups.groups.map(row => row.id)), subjectIds: subjects && new Set(subjects.subjects.map(row => row.id)), periods, schedule }, archive.completedAt, signal)) issue(finding);
    checkBackupAbort(signal);
    const { inspectArchivedTeachingCalendars } = await import("./backupTeachingCalendars");
    const calendarReview = await inspectArchivedTeachingCalendars(teachingAssignments, groupCalendars, periods, archive.completedAt, signal);
    result.checks.find(row => row.kind === "teachingAssignments")!.message += ` ${calendarReview.summary}`;
    for (const finding of calendarReview.issues) issue(finding);
    checkBackupAbort(signal);
    const { inspectArchivedTeachingPublications } = await import("./backupTeachingPublications");
    const publicationReview = await inspectArchivedTeachingPublications(teachingAssignments, schedule, periods, archive.completedAt, signal);
    result.checks.find(row => row.kind === "teachingAssignments")!.message += ` ${publicationReview.summary}`;
    for (const finding of publicationReview.issues) issue(finding);
  } else if (schedule && await hasArchivedTeachingReferences(schedule, signal)) issue({ kind: "teachingAssignments", level: "error", code: "missing-teaching-source", message: "Расписание ссылается на версии назначений по типам занятий, но их источник отсутствует или повреждён в архиве." });
  if (schedule) for (const finding of await inspectArchivedSchedulePublications(schedule, { accountIds: accounts && new Set(accounts.accounts.map(row => row.id)), groupIds: groups && new Set(groups.groups.map(row => row.id)), subjectIds: subjects && new Set(subjects.subjects.map(row => row.id)) }, archive.completedAt, signal)) issue(finding);
  if (accounts) {
    checkBackupAbort(signal);
    const { inspectArchivedPersonExternalHistory } = await import("./backupPersonExternalHistory");
    const personReview = await inspectArchivedPersonExternalHistory(accounts, archive.completedAt, signal);
    result.checks.find(row => row.kind === "accounts")!.message += ` ${personReview.summary}`;
    for (const finding of personReview.issues) issue(finding);
    const history = await indexArchivedAccountHistory(accounts.history, signal);
    accountHistoryIndex = history;
    const { inspectArchivedStudentNumbers, inspectArchivedStudentNumberHistory, inspectArchivedStudentOperations, inspectArchivedStudentImports } = await loadBackupStudentChecks(signal);
    const studentNumbers = await inspectArchivedStudentNumbers(accounts, signal);
    if (studentNumbers.summary) result.checks.find((check) => check.kind === "accounts")!.message += ` ${studentNumbers.summary}`;
    for (const finding of studentNumbers.issues) issue(finding);
    const numberHistory = await inspectArchivedStudentNumberHistory(accounts, signal, history);
    if (numberHistory.summary) result.checks.find((check) => check.kind === "accounts")!.message += ` ${numberHistory.summary}`;
    for (const finding of numberHistory.issues) issue(finding);
    const operations = await inspectArchivedStudentOperations(accounts, signal, history);
    if (operations.summary) result.checks.find((check) => check.kind === "accounts")!.message += ` ${operations.summary}`;
    for (const finding of operations.issues) issue(finding);
    const imports = await inspectArchivedStudentImports(accounts, signal, history);
    accountCreationsIndex = imports.creationIndex;
    if (imports.summary) result.checks.find((check) => check.kind === "accounts")!.message += ` ${imports.summary}`;
    for (const finding of imports.issues) issue(finding);
    const { inspectArchivedStudentEducationHistory } = await import("./backupStudentEducationHistory");
    const educationHistory = await inspectArchivedStudentEducationHistory(accounts, signal, history);
    if (educationHistory.summary) result.checks.find((check) => check.kind === "accounts")!.message += ` ${educationHistory.summary}`;
    for (const finding of educationHistory.issues) issue(finding);
  }
  const groupStates = await inspectArchivedGroupStates(groups, accounts, schedule, archive.completedAt, signal);
  const groupCheck = result.checks.find((check) => check.kind === "groups");
  if (groupCheck) groupCheck.message += ` ${groupStates.summary}`;
  for (const finding of groupStates.issues) issue(finding);
  const groupHistory = await inspectArchivedGroupHistory(groups, signal);
  if (groupCheck) groupCheck.message += ` ${groupHistory.summary}`;
  for (const finding of groupHistory.issues) issue(finding);
  const scheduleConflicts = await inspectArchivedScheduleConflicts(schedule, signal, rooms);
  const scheduleCheck = result.checks.find((check) => check.kind === "schedule");
  if (scheduleCheck) scheduleCheck.message += ` ${scheduleConflicts.summary}`;
  for (const finding of scheduleConflicts.issues) issue(finding);
  const publicationCalendars = await inspectArchivedScheduleCalendars(schedule, groupCalendars, periods, archive.completedAt, signal);
  if (scheduleCheck) scheduleCheck.message += ` ${publicationCalendars.summary}`;
  for (const finding of publicationCalendars.issues) issue(finding);
  const learningFiles = await inspectArchivedLearningAttachments(assignments, submissions, archive.databases, signal);
  for (const check of result.checks) if (check.kind === "assignments" || check.kind === "submissions") check.message += ` ${learningFiles.summaries[check.kind]}`;
  for (const finding of learningFiles.issues) issue(finding);
  const accountIds = accounts ? new Set(accounts.accounts.map((account) => account.id)) : undefined;
  const groupIds = groups ? new Set([...baseline.groupIds, ...groups.groups.map((group) => group.id)]) : undefined;
  const savedGroupIds = new Set(groups?.groups.map((group) => group.id) ?? []);
  const subjectIds = subjects ? new Set(subjects.subjects.map((subject) => subject.id)) : undefined;
  const assessmentReview = await inspectBackupAssessments(archive.localStorage, { accountIds, groupIds: groups ? savedGroupIds : undefined, subjectIds, periods, accounts, subjects, schedule, groupCalendars }, archive.completedAt, signal);
  addReview(assessmentReview);
  const subjectCheck = result.checks.find(check => check.kind === "subjects");
  if (subjectCheck) subjectCheck.message += ` ${assessmentReview.subjectStateSummary}`;
  addReview(await inspectBackupJournals(archive.localStorage, signal, {
    groupIds: groups ? savedGroupIds : undefined, subjectIds, lessonSource: { schedule }, peopleSource: { accountIds }, completedAt: archive.completedAt, calendarSource: { calendars: groupCalendars, periods },
  }));
  addReview(await inspectBackupPlanners(archive.localStorage, accountIds, signal, archive.completedAt));
  addReview(await inspectBackupNotifications(archive.localStorage, accountIds, signal, { assignments, submissions, subjectIds, groupIds: groups ? savedGroupIds : undefined }, archive.completedAt));
  addReview(await inspectBackupSettings(archive.localStorage, accounts?.accounts, signal));
  addReview(await inspectBackupMessaging(archive.localStorage, accountIds, signal, archive.databases, archive.completedAt));
  addReview(await inspectArchivedMaterials(archive.databases, { accountIds, subjectIds, groupIds: groups ? savedGroupIds : undefined }, signal));
  const fileSchemas = await inspectArchivedFileSchemaCoverage(archive.databases, signal);
  for (const finding of fileSchemas.issues) issue(finding);
  for (const summary of fileSchemas.summaries) {
    const check = result.checks.find(item => item.kind === summary.kind);
    if (check) check.message += ` ${summary.message}`;
  }
  let builtInGroups = false; let count = 0;
  const step = async () => { if (++count % 128 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0)); checkBackupAbort(signal); };
  if (groupCalendars) {
    result.checks.find(row => row.kind === "groupCalendars")!.records = groupCalendars.calendars.length;
    for (const finding of await inspectArchivedGroupCalendars(groupCalendars, { accountIds, groupIds: groups ? savedGroupIds : undefined, periods }, archive.completedAt, signal)) issue(finding);
  }
  if (curricula) {
    result.checks.find(row => row.kind === "curricula")!.records = curricula.plans.length + curricula.bindings.length;
    checkBackupAbort(signal);
    const { inspectArchivedCurricula } = await import("./backupCurricula");
    for (const finding of await inspectArchivedCurricula(curricula, { accountIds, groupIds: groups ? savedGroupIds : undefined, subjectIds, subjects, directories: educationDirectories, periods }, archive.completedAt, signal)) issue(finding);
    checkBackupAbort(signal);
    const { inspectArchivedCurriculumCalendars } = await import("./backupCurriculumCalendars");
    const calendarReview = await inspectArchivedCurriculumCalendars(curricula, groupCalendars, periods, archive.completedAt, signal);
    result.checks.find(row => row.kind === "curricula")!.message += ` ${calendarReview.summary}`;
    for (const finding of calendarReview.issues) issue(finding);
  }
  if (educationDirectories) {
    result.checks.find(row => row.kind === "educationDirectories")!.records = educationDirectories.programs.length + educationDirectories.forms.length;
    for (const event of educationDirectories.history) {
      await step();
      if (!accountIds) issue({ kind: "educationDirectories", level: "review", code: "unchecked-education-directory-author", recordId: event.id, referenceId: event.actorId, message: "Автор изменения программы или формы обучения не проверен: справочник учёток отсутствует или не читается в архиве." });
      else if (!accountIds.has(event.actorId)) issue({ kind: "educationDirectories", level: "error", code: "missing-education-directory-author", recordId: event.id, referenceId: event.actorId, message: "В архиве отсутствует учётная запись автора изменения учебного справочника." });
      if (Date.parse(event.occurredAt) > Date.parse(archive.completedAt)) issue({ kind: "educationDirectories", level: "error", code: "education-directory-event-after-backup", recordId: event.id, message: "Изменение программы или формы обучения датировано позже завершения архива." });
    }
    if (educationDirectories.history.length) {
      if (!Number.isFinite(Date.parse(archive.completedAt))) issue({ kind: "educationDirectories", level: "review", code: "unchecked-education-directory-cutoff", message: "Время завершения архива не подтверждено для проверки истории программ и форм обучения." });
      issue({ kind: "educationDirectories", level: "review", code: "unconfirmed-education-directory-authority", message: "Схема учебных справочников и наличие ID авторов не подтверждают исторические полномочия и не разрешают восстановление." });
    }
  }
  if (periods) {
    const check = result.checks.find(row => row.kind === "periods")!;
    check.records = periods.years.length + periods.terms.length;
    const calendarReview = await inspectArchivedAcademicPeriodCalendars(periods, groupCalendars, archive.completedAt, signal);
    check.message += ` ${calendarReview.summary}`;
    for (const finding of calendarReview.issues) issue(finding);
    for (const event of periods.history) {
      await step();
      if (!accountIds) issue({ kind: "periods", level: "review", code: "unchecked-period-author", recordId: event.id, referenceId: event.actorId, message: "Автор изменения учебного периода не проверен: учётные записи отсутствуют или не читаются в архиве." });
      else if (!accountIds.has(event.actorId)) issue({ kind: "periods", level: "error", code: "missing-period-author", recordId: event.id, referenceId: event.actorId, message: "В архиве отсутствует учётная запись автора изменения учебного периода. Сопоставление по имени не выполнялось." });
      if (Date.parse(event.occurredAt) > Date.parse(archive.completedAt)) issue({ kind: "periods", level: "error", code: "period-event-after-backup", recordId: event.id, message: "Изменение учебного периода датировано позже завершения архива." });
    }
    if (periods.history.length) {
      if (!Number.isFinite(Date.parse(archive.completedAt))) issue({ kind: "periods", level: "review", code: "unchecked-period-cutoff", message: "Время завершения архива не подтверждено для проверки истории учебных периодов." });
      issue({ kind: "periods", level: "review", code: "unconfirmed-period-authority", message: "Схема и найденные ID авторов не подтверждают их исторические полномочия. Сегодняшние роли не подставлялись; применение архива требует отдельной проверки." });
    }
  }
  const reference = (kind: BackupDocumentKind, target: "group" | "subject" | "teacher", id: string) => {
    const ids = target === "group" ? groupIds : target === "subject" ? subjectIds : accountIds;
    if (!ids) {
      issue({ level: "review", kind, code: `unchecked-${target}`, message: `Связи с ${target === "group" ? "группами" : target === "subject" ? "дисциплинами" : "преподавателями"} не проверены: соответствующий документ отсутствует или не читается.` }); return;
    }
    if (!ids.has(id)) issue({ level: "error", kind, code: `missing-${target}`, referenceId: id, message: `Ссылка ведёт на отсутствующую ${target === "group" ? "группу" : target === "subject" ? "дисциплину" : "учётную запись преподавателя"}.` });
    else if (target === "group" && !savedGroupIds.has(id)) builtInGroups = true;
  };
  checkBackupAbort(signal);
  const { inspectArchivedActorChronology } = await import("./backupActorChronology");
  const actorChronology = await inspectArchivedActorChronology({ accounts, groups, subjects, periods, directories: educationDirectories, curricula, calendars: groupCalendars, teaching: teachingAssignments, rooms, schedule, templates: scheduleTemplates }, archive.completedAt, signal, accountCreationsIndex);
  if (accounts) result.checks.find(row => row.kind === "accounts")!.message += ` ${actorChronology.summary}`;
  for (const finding of actorChronology.issues) issue(finding);
  if (accounts) {
    checkBackupAbort(signal);
    const { inspectArchivedAccountRoleHistory } = await import("./backupAccountRoleHistory");
    const roleHistory = await inspectArchivedAccountRoleHistory(accounts, archive.completedAt, signal, accountHistoryIndex, schedule, { accounts, groups, subjects, periods, directories: educationDirectories, curricula, calendars: groupCalendars, teaching: teachingAssignments, rooms, schedule, templates: scheduleTemplates }, accountCreationsIndex);
    result.checks.find(row => row.kind === "accounts")!.message += ` ${roleHistory.summary}`;
    for (const finding of roleHistory.issues) issue(finding);
  }
  if (accounts) {
    const actor = accounts.accounts.find((account) => account.id === actorId);
    if (!actor || actor.role !== "configurator" || !isAccountActive(actor)) issue({ level: "error", kind: "accounts", code: "actor-access", message: "Текущий настройщик не сохранит доступ по этому набору учёток. До восстановления нужен отдельный выбор и проверка способа входа." });
    for (const account of accounts.accounts) {
      await step();
      const group = getStudentGroupId(account); if (group) reference("accounts", "group", group);
      for (const membership of account.memberships) {
        await step(); reference("accounts", "subject", membership.subjectId);
        for (const groupId of membership.groupIds) { await step(); reference("accounts", "group", groupId); }
      }
    }
  } else issue({ level: "review", kind: "accounts", code: "unchecked-access", message: "Нельзя проверить доступ настройщика после восстановления: учётки отсутствуют или не читаются." });
  if (schedule) {
    for (const week of [...schedule.drafts, ...schedule.published]) { await step(); reference("schedule", "group", week.groupId); }
    for (const collection of [...schedule.drafts.map((week) => week.lessons), ...schedule.published.map((week) => week.lessons), schedule.journal]) {
      for (const lesson of collection) {
        await step(); reference("schedule", "group", lesson.groupId); reference("schedule", "subject", lesson.subjectId); reference("schedule", "teacher", lesson.teacherId);
      }
    }
  }
  for (const finding of await inspectLearningDependencies(assignments, submissions, { accountIds, groupIds, subjectIds, referenceAssignment: (target, id) => reference("assignments", target, id) }, archive.completedAt, signal)) issue(finding);
  if (builtInGroups) issue({ level: "review", kind: "groups", code: "built-in-groups", message: "Часть ссылок совпадает со встроенными группами текущего приложения, но их определения отсутствуют в архиве. Совместимость исходной версии ещё не подтверждена." });
  checkBackupAbort(signal);
  return result;
}
