import type { ScheduleTemplatesDocument } from "./scheduleTemplates";
import type { ManagedScheduleSnapshot, SchedulePublicationVersion } from "./scheduleManagement";
import type { BackupDocumentIssue } from "./localBackupDocuments";
import { checkBackupAbort } from "./localBackup";
import { createBackupFindingCollector, createBackupInspectionWork } from "./backupIssueCollector";
export async function inspectArchivedScheduleTemplates(document: ScheduleTemplatesDocument, sources: { accountIds?: Set<string>; schedule?: ManagedScheduleSnapshot }, completedAt: string, signal?: AbortSignal): Promise<BackupDocumentIssue[]> {
  try {
    const { issues, add } = createBackupFindingCollector<BackupDocumentIssue>("шаблонам расписания", value => JSON.stringify([value.code, value.recordId, value.referenceId]));
    const work = createBackupInspectionWork("шаблонов расписания", signal);
    const publications = new Map<string, SchedulePublicationVersion>();
    checkBackupAbort(signal);
    work.assertRecords(document.templates.length + document.history.length);
    work.assertRecords(sources.schedule?.publications?.length ?? 0);
    for (const publication of sources.schedule?.publications ?? []) {
      await work.step(); work.addText(publication.id); work.addText(publication.occurredAt);
      if (publications.has(publication.id)) throw new Error("В источнике шаблонов повторяются ID публикаций. Последняя публикация не выбиралась; частичный результат не создан.");
      publications.set(publication.id, publication);
    }
    const issue = (value: Omit<BackupDocumentIssue, "kind">) => add({ kind: "scheduleTemplates", ...value });
    for (const event of document.history) {
      await work.step();
      for (const text of [event.id, event.actorId, event.occurredAt, event.after.id, event.after.publicationId]) work.addText(text);
      if (!sources.accountIds) issue({ level: "review", code: "unchecked-template-author", referenceId: event.actorId, message: "Автор шаблона не проверен: учётные записи отсутствуют в архиве." });
      else if (!sources.accountIds.has(event.actorId)) issue({ level: "error", code: "missing-template-author", recordId: event.id, referenceId: event.actorId, message: "Автор изменения шаблона отсутствует в архиве." });
      const publication = publications.get(event.after.publicationId);
      if (!sources.schedule) issue({ level: "review", code: "unchecked-template-publication", referenceId: event.after.publicationId, message: "Источник шаблона не проверен: расписание отсутствует или повреждено в архиве." });
      else if (!publication) issue({ level: "error", code: "missing-template-publication", recordId: event.after.id, referenceId: event.after.publicationId, message: "Архивная публикация, на которую ссылается шаблон, отсутствует в сохранённом расписании." });
      else if (!publication.week.lessons.length || publication.occurredAt > event.occurredAt) issue({ level: "error", code: "invalid-template-publication", recordId: event.after.id, referenceId: publication.id, message: "Источник шаблона пуст или зафиксирован позже создания/изменения шаблона." });
      if (Date.parse(event.occurredAt) > Date.parse(completedAt)) issue({ level: "error", code: "template-event-after-backup", recordId: event.id, message: "Шаблон изменён после завершения архива." });
    }
    if (document.history.length) {
      issue({ level: "review", code: "unconfirmed-template-authority", message: "Исторические полномочия и совместный выбор шаблонов с версиями публикаций требуют отдельной проверки G03. Схема не разрешает восстановление." });
      if (!Number.isFinite(Date.parse(completedAt))) issue({ level: "review", code: "unchecked-template-cutoff", message: "Время завершения архива не подтверждено для проверки шаблонов." });
    }
    checkBackupAbort(signal);
    return issues;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    console.error("Не удалось завершить ограниченную проверку архивных шаблонов расписания:", error);
    throw error;
  }
}
