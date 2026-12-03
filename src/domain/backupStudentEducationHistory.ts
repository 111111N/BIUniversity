import type { AccountChange, AccountFieldChange, AccountsDocument } from "./accounts";
import { resolveArchivedAccountHistory, type ArchivedAccountHistoryIndex } from "./backupAccountHistory";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";
import { isCanonicalBackupInstant } from "./backupHistoryTime";
import { checkBackupAbort } from "./localBackup";

/** Match explicit educational events to their own unique audit, never to the current student state. */
export async function inspectArchivedStudentEducationHistory(document: AccountsDocument, signal?: AbortSignal, prepared?: ArchivedAccountHistoryIndex) {
  const work = createBackupInspectionWork("событий обучения и их аудита", signal), { issues, add } = createBackupIssueCollector("событиям обучения и их аудиту");
  try {
    await work.step(0);
    const events = document.educationEvents ?? []; work.assertRecords(events.length);
    if (!events.length) return { issues, summary: "" };
    const history = await resolveArchivedAccountHistory(document.history, signal, prepared), audits = new Map<string, AccountChange>();
    for (const audit of document.history) {
      await work.step();
      if (history.idCounts.get(audit.id) === 1) { work.addText(audit.id); audits.set(audit.id, audit); }
    }
    let matched = 0, dated = 0, uncertainDates = 0, contradictions = 0;
    for (const event of events) {
      await work.step();
      const recordId = JSON.stringify(["education-event", event.id]); work.addText(recordId);
      const note = (level: "error" | "review", code: string, message: string) => add({ kind: "accounts", level, code, recordId, referenceId: event.accountId, message });
      const audit = audits.get(event.auditId);
      if (!audit) {
        note("review", "unconfirmed-education-event-audit", "У события обучения нет единственного связанного ID аудита в полном источнике. Повторная или похожая запись не выбиралась, история не достраивалась."); continue;
      }
      if (audit.accountId !== event.accountId || audit.actorId !== event.actorId || audit.educationEventId !== event.id || audit.studentOperationBatchId !== event.batchId || audit.action !== "details-changed" || audit.previousRole !== "student" || audit.nextRole !== "student") {
        contradictions++;
        note("error", "education-event-audit-link-conflict", "Событие обучения расходится с собственным аудитом по связям, автору, типу действия или сохранению студенческой роли. Текущая карточка и другое событие не подставлялись."); continue;
      }
      const before = event.before, admitted = event.kind === "admitted", transferred = event.kind === "transferred";
      if (!admitted && !before) {
        note("review", "unconfirmed-education-event-before", "В учебном изменении не сохранено прежнее состояние. Значение before аудита не подтверждалось нынешней группой или состоянием учётки."); continue;
      }
      const expectedEnrollment = event.kind === "reinstated" || admitted ? "studying" : event.kind;
      const stateAgrees = admitted ? event.after.enrollment === "studying"
        : transferred ? before!.groupId !== event.after.groupId && before!.enrollment === "studying" && event.after.enrollment === "studying"
          : before!.groupId === event.after.groupId && event.after.enrollment === expectedEnrollment && before!.enrollment !== event.after.enrollment && (event.kind !== "academicLeave" || before!.enrollment === "studying");
      if (!stateAgrees) {
        contradictions++;
        note("error", "education-event-kind-snapshot-conflict", "Объявленный вид учебного события расходится с сохранённым изменением группы или состояния обучения по действующим правилам регистрации. Имена, основания и значения состояний в замечание не включены."); continue;
      }
      const field = admitted ? "admissionDate" : transferred ? "group" : "enrollmentStatus";
      work.assertRecords(audit.changes?.length ?? 0);
      let fields = 0, value: AccountFieldChange | undefined;
      for (const change of audit.changes ?? []) { await work.step(); if (change.field === field) { fields++; value = change; } }
      if (fields !== 1 || !value) {
        note("review", "unconfirmed-education-event-audit-value", "В связанном аудите нет единственного нужного поля учебного изменения. Событие и текущая карточка не использованы для дописывания аудита."); continue;
      }
      const expectedBefore = admitted ? "" : transferred ? before!.groupId : before!.enrollment;
      const expectedAfter = admitted ? event.effectiveDate : transferred ? event.after.groupId : event.after.enrollment;
      if (value.before !== expectedBefore || value.after !== expectedAfter) {
        contradictions++;
        note("error", "education-event-audit-value-conflict", "Сохранённые before/after нужного поля аудита не соединяются со снимками учебного события. История не исправлялась и не сравнивалась по названиям групп."); continue;
      }
      matched++;
      if (!isCanonicalBackupInstant(event.registeredAt) || !isCanonicalBackupInstant(audit.occurredAt)) {
        uncertainDates++;
        note("review", "unconfirmed-education-event-registration-instant", "Формат времени события или аудита не подтверждает точный канонический момент регистрации. Учебная effectiveDate и дата документа не заменяют этот момент.");
      } else if (event.registeredAt !== audit.occurredAt) {
        contradictions++;
        note("error", "education-event-audit-registration-conflict", "Точные моменты регистрации учебного события и его собственного аудита различаются. Даты не нормализовались и не исправлялись.");
      } else dated++;
    }
    checkBackupAbort(signal);
    return { issues, summary: `Учебных событий: ${events.length}; соединено содержание с собственным аудитом: ${matched}; совпавших точных регистраций: ${dated}; неопределённых дат: ${uncertainDates}; противоречий: ${contradictions}. Проверены сохранённые ID, студенческая роль, вид/снимки и поле изменения; нынешний состав, подлинность основания, исторические полномочия и ранняя полнота не подтверждаются.` };
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось сверить события обучения с их собственным аудитом:", error);
    throw error;
  }
}
