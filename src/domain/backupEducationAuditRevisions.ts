import type { AccountChange, AccountsDocument } from "./accounts";
import { resolveArchivedAccountHistory, type ArchivedAccountHistoryIndex } from "./backupAccountHistory";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";
import { checkBackupAbort } from "./localBackup";

/** Compare two explicitly saved revisions; no revision is derived from a history position or current card. */
export async function inspectArchivedEducationAuditRevisions(document: AccountsDocument, signal?: AbortSignal, prepared?: ArchivedAccountHistoryIndex) {
  const work = createBackupInspectionWork("явных ревизий учебного события и аудита", signal), { issues, add } = createBackupIssueCollector("явным ревизиям учебного события и аудита");
  try {
    await work.step(0);
    const events = document.educationEvents ?? []; work.assertRecords(events.length);
    if (!events.length) return { issues, summary: "" };
    const history = await resolveArchivedAccountHistory(document.history, signal, prepared), audits = new Map<string, AccountChange>();
    for (const event of document.history) {
      await work.step();
      if (history.idCounts.get(event.id) === 1) { work.addText(event.id); audits.set(event.id, event); }
    }
    let checked = 0, unknown = 0, conflicts = 0;
    for (const event of events) {
      await work.step(); const recordId = JSON.stringify(["education-audit-revision", event.id]); work.addText(recordId);
      const finding = (level: "error" | "review", code: string, message: string) => add({ kind: "accounts", level, code, recordId, referenceId: event.accountId, message });
      const audit = audits.get(event.auditId);
      if (!audit || audit.accountId !== event.accountId || audit.educationEventId !== event.id || audit.accountRevisionAfter === undefined) {
        unknown++;
        finding("review", "unconfirmed-education-audit-revision", "В собственном однозначном аудите учебного события не сохранена явная ревизия. Номер не выводился из позиции истории, даже согласованной, или из нынешнего счётчика."); continue;
      }
      if (!Number.isSafeInteger(audit.accountRevisionAfter) || audit.accountRevisionAfter < 1) throw new Error("Явная ревизия собственного аудита некорректна. Частичный результат не создан.");
      checked++;
      if (event.accountRevisionAfter !== audit.accountRevisionAfter) {
        conflicts++;
        finding("error", "education-audit-revision-conflict", "Явно сохранённые accountRevisionAfter учебного события и собственного аудита различаются. История и карточка не использовались для исправления значений.");
      }
    }
    checkBackupAbort(signal);
    return { issues, summary: `Явные ревизии учебного события/аудита: сопоставлений ${checked}; неподтверждённых ${unknown}; противоречий ${conflicts}. Это согласованность двух сохранённых значений, не подтверждение подлинности, ранней полноты или разрешение восстановления.` };
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось сверить явные ревизии учебных событий и собственного аудита:", error);
    throw error;
  }
}
