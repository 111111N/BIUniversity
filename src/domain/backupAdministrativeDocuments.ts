import type { AccountsDocument } from "./accounts";
import type { AdministrativeDocumentsDocument } from "./administrativeDocumentTypes";
import { isCanonicalBackupInstant } from "./backupHistoryTime";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";

/** Read archived references only; existence is not evidence of historical authority. */
export async function inspectArchivedAdministrativeDocuments(document: AdministrativeDocumentsDocument, accounts: AccountsDocument | undefined, completedAt: string, signal?: AbortSignal) {
  try {
    const work = createBackupInspectionWork("реестра документов", signal), { issues, add } = createBackupIssueCollector("реестру документов");
    await work.step(0); work.assertRecords(document.documents.length + document.history.length); work.assertRecords(accounts?.accounts.length ?? 0);
    const accountIds = new Set<string>();
    for (const account of accounts?.accounts ?? []) {
      await work.step(); work.addText(account.id);
      if (accountIds.has(account.id)) throw new Error("В источнике реестра документов повторяются ID учётных записей. Частичный результат не создан.");
      accountIds.add(account.id);
    }
    const educationEvents = new Map<string, NonNullable<AccountsDocument["educationEvents"]>[number]>();
    work.assertRecords(accounts?.educationEvents?.length ?? 0);
    for (const event of accounts?.educationEvents ?? []) {
      await work.step(); work.addText(event.id); work.addText(event.accountId);
      if (educationEvents.has(event.id)) throw new Error("В источнике документов повторяются ID событий обучения. Частичный результат не создан.");
      educationEvents.set(event.id, event);
    }
    const cutoffKnown = isCanonicalBackupInstant(completedAt);
    for (const event of document.history) {
      await work.step(); work.addText(event.id); work.addText(event.actorId);
      if (accounts && !accountIds.has(event.actorId)) add({ kind: "administrativeDocuments", level: "error", code: "missing-document-author", recordId: event.id, referenceId: event.actorId, message: "Автор регистрации или изменения документа отсутствует в архиве." });
      if (cutoffKnown && Date.parse(event.occurredAt) > Date.parse(completedAt)) add({ kind: "administrativeDocuments", level: "error", code: "document-event-after-backup", recordId: event.id, message: "Событие реестра документов произошло после завершения архива." });
      for (const subject of event.after.subjects) {
        await work.step(); work.addText(subject.accountId);
        if (accounts && !accountIds.has(subject.accountId)) add({ kind: "administrativeDocuments", level: "error", code: "missing-document-subject", recordId: event.after.id, referenceId: subject.accountId, message: "Связанная с документом учётная запись отсутствует в архиве." });
      }
      for (const link of event.educationLink ? [event.educationLink] : event.after.educationLinks ?? []) {
        await work.step(); work.addText(link.eventId); work.addText(link.accountId);
        if (!accounts) continue;
        const target = educationEvents.get(link.eventId);
        if (!target) add({ kind: "administrativeDocuments", level: "error", code: "missing-document-education-event", recordId: event.after.id, referenceId: link.eventId, message: "Связанное с документом событие обучения отсутствует в архиве." });
        else if (target.accountId !== link.accountId) add({ kind: "administrativeDocuments", level: "error", code: "foreign-document-education-event", recordId: event.after.id, referenceId: link.eventId, message: "Связь документа указывает на событие другой учётной записи." });
        else if (!isCanonicalBackupInstant(target.registeredAt)) add({ kind: "administrativeDocuments", level: "review", code: "unchecked-document-education-time", recordId: event.after.id, referenceId: link.eventId, message: "Точное время регистрации связанного учебного события не подтверждено." });
        else if (Date.parse(target.registeredAt) > Date.parse(event.occurredAt)) add({ kind: "administrativeDocuments", level: "error", code: "future-document-education-event", recordId: event.id, referenceId: link.eventId, message: "Связь с документом сохранена раньше регистрации учебного события." });
      }
    }
    if (document.history.length) {
      if (!accounts) add({ kind: "administrativeDocuments", level: "review", code: "unchecked-document-accounts", message: "Авторы и связанные учётные записи документов не проверены: источник учёток отсутствует или повреждён." });
      if (!cutoffKnown) add({ kind: "administrativeDocuments", level: "review", code: "unchecked-document-cutoff", message: "Точное время завершения архива не подтверждено для проверки документов." });
      add({ kind: "administrativeDocuments", level: "review", code: "unconfirmed-document-authority", message: "Исторические полномочия, происхождение документов и связи с учебными операциями требуют отдельной проверки. Сохранённое имя относится к добавлению связи, а не к дате издания документа. Восстановление не разрешено этой инспекцией." });
    }
    return issues;
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось проверить архивный реестр документов:", error);
    throw error;
  }
}
