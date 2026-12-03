import type { AccountsDocument } from "./accounts";
import { checkBackupAbort } from "./localBackup";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";

/** Compare saved high-water marks with current records; never reconstruct deleted issuances. */
const inspectStudentNumbers = async (document: AccountsDocument, signal?: AbortSignal) => {
  checkBackupAbort(signal);
  const work = createBackupInspectionWork("номеров и счётчиков зачеток", signal), { issues, add } = createBackupIssueCollector("номерам и счётчикам зачеток");
  await work.step(0); work.assertRecords(document.accounts.length);
  const counters = document.studentNumberCounters ?? {};
  const counterKeys = Object.keys(counters); work.assertRecords(counterKeys.length);
  const scopes = new Map<string, number>();
  let records = 0; let exhausted = 0;
  const setScope = (key: string, value: number) => {
    if (!scopes.has(key)) work.addText(key);
    scopes.set(key, value); work.assertRecords(scopes.size);
  };
  for (const account of document.accounts) {
    await work.step();
    const record = account.studentRecord;
    if (!record) continue;
    records++;
    const key = `${record.year}:${record.campus}`;
    setScope(key, Math.max(scopes.get(key) ?? 0, record.sequence));
  }
  for (const key of counterKeys) {
    await work.step(); const saved = counters[key];
    if (!scopes.has(key)) setScope(key, 0);
    if (saved >= 9999) exhausted++;
  }
  for (const [scope, maximum] of scopes) {
    await work.step();
    const saved = counters[scope];
    if (maximum >= 9999 && (saved ?? 0) < 9999) exhausted++;
    if (!maximum) continue;
    if (saved === undefined) add({ kind: "accounts", level: "review", code: "missing-student-number-counter", recordId: scope,
      message: "В учётках сохранены номера зачеток, но счётчик их года и корпуса отсутствует. Текущая выдача учитывает максимум оставшихся номеров; полнота прежних выдач и безопасный перенос счётчика не подтверждены. Счётчик не создавался.",
    });
    else if (saved < maximum) add({ kind: "accounts", level: "review", code: "lagging-student-number-counter", recordId: scope,
      message: "Сохранённый счётчик ниже номера зачетки в учётках того же года и корпуса. Текущая выдача учитывает максимум оставшихся номеров; расхождение требует проверки перед переносом. Счётчик и зачетки не исправлялись.",
    });
  }
  checkBackupAbort(signal);
  const summary = records || scopes.size ? `Номеров зачеток в учётках: ${records}; сохранённых счётчиков: ${counterKeys.length}; областей года и корпуса: ${scopes.size}; требуют проверки: ${issues.length}; областей с исчерпанной нумерацией: ${exhausted}. Значение выше максимума оставшихся номеров допустимо и не уменьшается. Сверка не подтверждает полноту ранних выдач и не определяет следующий номер после объединения архивов.` : "";
  return { issues, summary };
};

export const inspectArchivedStudentNumbers = async (...args: Parameters<typeof inspectStudentNumbers>) => {
  try { return await inspectStudentNumbers(...args); }
  catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось проверить номера и счётчики зачеток в архиве:", error);
    throw error;
  }
};
