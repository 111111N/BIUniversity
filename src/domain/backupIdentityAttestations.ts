import type { AccountsDocument } from "./accounts";
import type { AdministrativeDocumentsDocument, AdministrativeDocumentEvent } from "./administrativeDocumentTypes";
import { matchesAttestationSource, type IdentityAttestationsDocument } from "./identityAttestations";
import { isCanonicalBackupInstant } from "./backupHistoryTime";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";

/** Archive-only inspection; a local snapshot is not independent proof of an old identity. */
export async function inspectArchivedIdentityAttestations(document: IdentityAttestationsDocument, accounts: AccountsDocument | undefined,
  registry: AdministrativeDocumentsDocument | undefined, completedAt: string, signal?: AbortSignal) {
  try {
    const work = createBackupInspectionWork("подтверждающих сведений", signal), { issues, add } = createBackupIssueCollector("подтверждающим сведениям");
    await work.step(0); work.assertRecords(document.events.length); work.assertRecords(accounts?.accounts.length ?? 0);
    work.assertRecords(accounts?.persons?.length ?? 0); work.assertRecords(registry?.history.length ?? 0);
    const accountIndex = new Map<string, NonNullable<typeof accounts>["accounts"][number]>();
    for (const account of accounts?.accounts ?? []) {
      await work.step(); work.addText(account.id);
      if (accountIndex.has(account.id)) throw new Error("Повтор ID учётной записи в источнике подтверждающих сведений. Частичный результат не создан.");
      accountIndex.set(account.id, account);
    }
    const people = new Map<string, NonNullable<NonNullable<typeof accounts>["persons"]>[number]>();
    for (const person of accounts?.persons ?? []) {
      await work.step(); work.addText(person.id);
      if (people.has(person.id)) throw new Error("Повтор ID человека в источнике подтверждающих сведений. Частичный результат не создан.");
      people.set(person.id, person);
    }
    const events = new Map<string, AdministrativeDocumentEvent>();
    for (const event of registry?.history ?? []) {
      await work.step(); work.addText(event.id);
      if (events.has(event.id)) throw new Error("Повтор ID события документа в источнике подтверждающих сведений. Частичный результат не создан.");
      events.set(event.id, event);
    }
    const sourceDocuments = new Map<string, "registered" | "annulled">();
    work.assertRecords(registry?.documents.length ?? 0);
    for (const record of registry?.documents ?? []) {
      await work.step(); work.addText(record.id);
      if (sourceDocuments.has(record.id)) throw new Error("Повтор ID документа в источнике подтверждающих сведений. Частичный результат не создан.");
      sourceDocuments.set(record.id, record.status);
    }
    const withdrawn = new Set(document.events.filter(event => event.action === "withdraw").map(event => event.recordId));
    const knownCutoff = isCanonicalBackupInstant(completedAt);
    const finding = (level: "error" | "review", code: string, recordId: string, message: string) => add({ kind: "identityAttestations", level, code, recordId, message });
    for (const event of document.events) {
      await work.step(); work.addText(event.id); work.addText(event.actorId);
      const actor = accountIndex.get(event.actorId);
      if (!accounts || !actor) finding("error", "missing-attestation-author", event.id, "Автор подтверждающих сведений отсутствует в том же архиве.");
      else if (actor.revision < event.actorRevision) finding("error", "future-attestation-author-revision", event.id, "Ревизия автора позже сохранённой в архиве учётной записи.");
      if (knownCutoff && event.recordedAt > completedAt) finding("error", "attestation-after-backup", event.id, "Сведения или их отзыв зарегистрированы после завершения архива.");
      if (event.action !== "register") continue;
      work.addText(event.targetId); work.addText(event.source.eventId); work.addText(event.source.documentId);
      const target = event.kind === "person-name" ? people.get(event.targetId) : accountIndex.get(event.targetId);
      if (!target) finding("error", "missing-attestation-target", event.id, "Карточка подтверждающих сведений отсутствует в том же архиве.");
      else if (target.revision < event.targetRevision) finding("error", "future-attestation-target-revision", event.id, "Ревизия карточки при регистрации позже её сохранённой версии.");
      const source = events.get(event.source.eventId);
      await work.step(source?.after.subjects.length ?? 0);
      if (!source || !matchesAttestationSource(event.source, source)) finding("error", "unproven-attestation-document", event.id, "Снимок основания не совпадает с точной версией и связью документа в том же архиве.");
      if (!withdrawn.has(event.id)) {
        const annulled = sourceDocuments.get(event.source.documentId) === "annulled";
        if (annulled) finding("review", "annulled-attestation-document", event.id, "Основание аннулировано, а сведения не отозваны. Нужна предметная проверка.");
      }
    }
    if (document.events.length) finding("review", "attestation-provenance-review", "registry", "Сохранённые ссылки и авторы не подтверждают подлинность документа или исторические полномочия. Перенос требует независимой проверки происхождения.");
    if (document.events.length && !knownCutoff) finding("review", "unknown-attestation-backup-cutoff", "registry", "Точная граница завершения архива неизвестна; время регистрации не подтверждено границей.");
    return issues;
  } catch (error) { console.error("Не удалось проверить архивные подтверждающие сведения:", error); throw error; }
}
