import type { AccountFieldChange, AccountsDocument } from "./accounts";
import type { StudentBulkReceipt } from "./studentBulkReceipt";
import { sameEducationState } from "./studentEducationEvent";
import { checkBackupAbort } from "./localBackup";
import type { BackupDocumentIssue } from "./localBackupDocuments";
import { archivedAccountBatchKey, resolveArchivedAccountHistory, type ArchivedAccountHistoryIndex } from "./backupAccountHistory";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";
import { isCanonicalBackupInstant } from "./backupHistoryTime";

const agreesWithAction = (operation: StudentBulkReceipt, row: StudentBulkReceipt["rows"][number]) => {
  const action = operation.action;
  const changed = !sameEducationState(row.before, row.after);
  if (changed !== (row.outcome === "changed")) return false;
  if (action.kind === "transfer") return row.before.enrollment === "studying" && row.after.enrollment === "studying" && row.after.groupId === action.groupId;
  return row.before.groupId === row.after.groupId && row.after.enrollment === action.kind
    && (row.before.enrollment === "studying" || row.before.enrollment === action.kind);
};

/** Compare each saved operation with its own snapshots and audit, not with later account state. */
const inspectStudentOperations = async (document: AccountsDocument, signal?: AbortSignal, historyIndex?: ArchivedAccountHistoryIndex) => {
  checkBackupAbort(signal);
  const work = createBackupInspectionWork("строк массовых учебных операций", signal), { issues, add } = createBackupIssueCollector("строкам массовых учебных операций");
  await work.step(0);
  const operations = document.studentOperations ?? [];
  work.assertRecords(operations.length);
  if (!operations.length) return { issues, summary: "" };
  const history = await resolveArchivedAccountHistory(document.history, signal, historyIndex);
  const audits = history.operations; const ids = history.idCounts;
  let rows = 0; let matched = 0; let unchanged = 0; let dated = 0; let uncertainDates = 0; let dateConflicts = 0;
  for (const operation of operations) for (const row of operation.rows) {
    await work.step(); work.assertRecords(++rows);
    const recordId = JSON.stringify(["student-operation", operation.id, row.accountId]); work.addText(recordId);
    const note = (level: BackupDocumentIssue["level"], code: string, message: string) => add({ kind: "accounts", level, code, recordId, message });
    if (!agreesWithAction(operation, row)) {
      note("error", "student-operation-snapshot-conflict", "Результат строки массовой операции расходится с её действием или отметкой об изменении. Сверены сохранённые ID групп и состояния обучения, без сравнения с нынешней учёткой. Снимки и пакет не исправлялись."); continue;
    }
    if (row.outcome === "unchanged") { unchanged++; continue; }
    const entries = audits.get(archivedAccountBatchKey(operation.id, row.accountId)) ?? [];
    if (!entries.length) {
      note("review", "missing-student-operation-audit", "Для изменённой строки пакета не сохранена связанная запись аудита. Полнота истории не подтверждена; запись по ФИО, времени или текущему состоянию не подбиралась."); continue;
    }
    const audit = entries[0];
    if (entries.length !== 1 || !audit.id.trim() || ids.get(audit.id) !== 1) {
      note("review", "ambiguous-student-operation-audit", "Изменённая строка пакета не имеет единственной записи аудита с однозначным ID. Записи не объединялись; более позднее или похожее действие не выбиралось."); continue;
    }
    if (audit.action !== "details-changed" || audit.actorId !== operation.actorId || audit.previousRole !== "student" || audit.nextRole !== "student") {
      note("error", "student-operation-audit-conflict", "Тип действия, заявленный ID автора или роли строки аудита расходятся с массовой операцией, которая сохраняет студенческий тип учётки. Это сверка сохранённых сведений, а не подтверждение исторических полномочий; данные не изменялись."); continue;
    }
    const transfer = operation.action.kind === "transfer";
    work.assertRecords(audit.changes?.length ?? 0);
    let fields = 0, change: AccountFieldChange | undefined;
    for (const field of audit.changes ?? []) { await work.step(); if (field.field === "group" || field.field === "enrollmentStatus") { fields++; change = field; } }
    if (fields !== 1 || !change) {
      note("review", "unresolved-student-operation-audit-values", "В аудите строки не сохранено однозначное изменение группы или состояния обучения. Значения из снимка пакета вместо истории не подставлялись."); continue;
    }
    if (change.field !== (transfer ? "group" : "enrollmentStatus") || change.before !== (transfer ? row.before.groupId : row.before.enrollment) || change.after !== (transfer ? row.after.groupId : row.after.enrollment)) {
      note("error", "student-operation-audit-conflict", "Сохранённое изменение группы или состояния в аудите расходится со снимками строки массовой операции. Значения и названия групп в замечание не включены; история не переписывалась."); continue;
    }
    matched++;
    if (!isCanonicalBackupInstant(operation.occurredAt) || !isCanonicalBackupInstant(audit.occurredAt)) {
      uncertainDates++;
      note("review", "unconfirmed-student-operation-audit-instant", "Сохранённый формат времени пакета или его аудита не подтверждает точный канонический момент операции. Дата вступления учебного события в силу и нынешняя карточка вместо него не использованы.");
    } else if (operation.occurredAt !== audit.occurredAt) {
      dateConflicts++;
      note("error", "student-operation-audit-time-conflict", "Точные моменты квитанции и связанного аудита различаются, хотя массовая операция сохраняет один момент регистрации. История и даты не исправлялись.");
    } else dated++;
  }
  checkBackupAbort(signal);
  return { issues, summary: `Пакетов массовых операций: ${operations.length}; строк: ${rows}; согласовано изменённых строк с содержимым аудита: ${matched}; с совпавшим точным моментом: ${dated}; неопределённых дат: ${uncertainDates}; расхождений времени: ${dateConflicts}; без изменения: ${unchanged}; прочих строк на разбор: ${rows - matched - unchanged}. Сверяются действие, снимки, роли студента, ID заявленного автора и содержимое связанного аудита. Более поздняя учётка и названия групп не заменяют исторические сведения; совпадение регистрации не подтверждает учебную effectiveDate, основания, полномочия и полноту истории.` };
};

export const inspectArchivedStudentOperations = async (...args: Parameters<typeof inspectStudentOperations>) => {
  try { return await inspectStudentOperations(...args); }
  catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось проверить строки массовых учебных операций в архиве:", error);
    throw error;
  }
};
