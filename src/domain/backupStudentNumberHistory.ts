import type { AccountFieldChange, AccountsDocument } from "./accounts";
import { checkBackupAbort } from "./localBackup";
import type { BackupDocumentIssue } from "./localBackupDocuments";
import { resolveArchivedAccountHistory, type ArchivedAccountHistoryIndex } from "./backupAccountHistory";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";
import { isCanonicalBackupInstant } from "./backupHistoryTime";

/** Check explicit issuance events only; creation and imports need not have a separate event. */
const inspectStudentNumberHistory = async (document: AccountsDocument, signal?: AbortSignal, historyIndex?: ArchivedAccountHistoryIndex) => {
  checkBackupAbort(signal);
  const work = createBackupInspectionWork("истории выдачи зачеток", signal), { issues, add } = createBackupIssueCollector("истории выдачи зачеток");
  await work.step(0); work.assertRecords(document.accounts.length);
  const accounts = new Map<string, AccountsDocument["accounts"][number]>();
  for (const account of document.accounts) { await work.step(); work.addText(account.id); accounts.set(account.id, account); }
  const history = await resolveArchivedAccountHistory(document.history, signal, historyIndex);
  work.assertRecords(history.issuances.length);
  const ids = history.idCounts;
  let total = 0; let matched = 0; let roleConflicts = 0; let dated = 0; let uncertainDates = 0; let dateConflicts = 0;
  for (const { entry, position } of history.issuances) {
    await work.step();
    if (entry.action !== "student-number-issued") continue;
    total++;
    const recordId = JSON.stringify(["history", entry.id, position + 1]); work.addText(recordId);
    const note = (level: BackupDocumentIssue["level"], code: string, message: string) => add({ kind: "accounts", level, code, recordId, message });
    if (!entry.id.trim() || ids.get(entry.id) !== 1) {
      note("review", "unresolved-student-number-history-id", "У записи выдачи нет однозначного ID события. Строка истории сохранена отдельно; событие по совпадению других полей не выбиралось."); continue;
    }
    if (entry.previousRole !== "student" || entry.nextRole !== "student") {
      roleConflicts++;
      note("error", "student-number-history-role-conflict", "Явная выдача зачетки содержит роли, несовместимые с действующим условием выдачи только студенту без смены его типа. Текущая роль учётки не подставлялась вместо события.");
    }
    work.assertRecords(entry.changes?.length ?? 0);
    let fields = 0, changeValue: AccountFieldChange | undefined;
    for (const change of entry.changes ?? []) { await work.step(); if (change.field === "studentNumber") { fields++; changeValue = change; } }
    const value = fields === 1 ? changeValue : undefined;
    if (!value || value.before !== "" || value.after.length !== 9 || !/^[2-9]\d{3}[1-9]\d{4}$/.test(value.after) || value.after.endsWith("0000")) {
      note("review", "unresolved-student-number-history-value", "В записи явной выдачи не сохранено однозначное изменение номера зачетки из пустого значения в поддерживаемый номер. Старое событие не исправлялось; номер из учётки вместо него не подставлялся."); continue;
    }
    const account = accounts.get(entry.accountId);
    if (!account) {
      note("review", "missing-student-number-history-account", "Учётка из события выдачи отсутствует в архиве. Связь не подтверждена; другая учётка по ФИО, логину или номеру не подбиралась."); continue;
    }
    if (!account.studentRecord) {
      note("review", "missing-student-number-history-record", "В событии указана выдача, но у связанной учётки не сохранена зачетка. Требуется проверка исходных данных; номер из истории не назначался автоматически."); continue;
    }
    if (account.studentRecord.number !== value.after) {
      note("error", "student-number-history-conflict", "Номер зачетки в событии выдачи расходится с номером сохранённой учётки с тем же ID. Номера не включены в замечание; история, учётка и счётчики не изменялись."); continue;
    }
    matched++;
    if (!isCanonicalBackupInstant(entry.occurredAt) || !isCanonicalBackupInstant(account.studentRecord.issuedAt)) {
      uncertainDates++;
      note("review", "unconfirmed-student-number-issuance-instant", "Время явной выдачи или issuedAt зачетки не имеет точного канонического формата. Начало учётки и текущая дата не заменяют момент выдачи.");
    } else if (entry.occurredAt !== account.studentRecord.issuedAt) {
      dateConflicts++;
      note("error", "student-number-issuance-time-conflict", "Точный момент явной выдачи расходится с issuedAt той же зачетки, хотя действующая выдача сохраняет один момент. Номер, история и даты не исправлялись.");
    } else dated++;
  }
  checkBackupAbort(signal);
  return { issues, summary: total ? `Записей явной выдачи зачетки: ${total}; совпавших номеров учёток: ${matched}; с совпавшим точным моментом: ${dated}; несовместимых ролей выдачи: ${roleConflicts}; неопределённых дат: ${uncertainDates}; расхождений времени: ${dateConflicts}; прочих несопоставленных событий: ${total - matched}. Отсутствие отдельного события не считается ошибкой для создания, импорта и смены роли. Согласованность номера/регистрации не подтверждает подлинность истории, полномочия автора или полноту ранних выдач; исторические значения не используются для пересчёта счётчиков.` : "" };
};

export const inspectArchivedStudentNumberHistory = async (...args: Parameters<typeof inspectStudentNumberHistory>) => {
  try { return await inspectStudentNumberHistory(...args); }
  catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось проверить историю явной выдачи зачеток в архиве:", error);
    throw error;
  }
};
