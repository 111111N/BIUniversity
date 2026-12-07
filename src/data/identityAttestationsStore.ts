import { readIdentityTarget } from "./accountStore";
import { readAdministrativeDocuments, administrativeDocumentsService } from "./administrativeDocumentsStore";
import { executeAdministrationWrite } from "./administrationWrite";
import { matchesSearchText } from "../domain/search";
import type { IdentityEvidenceKind } from "../domain/identityEvidence";
import type { AdministrativeDocument } from "../domain/administrativeDocumentTypes";
import { IDENTITY_ATTESTATIONS_KEY, appendIdentityAttestation, decodeIdentityAttestations, emptyIdentityAttestations, matchesAttestationSource,
  type IdentityAttestationContext, type IdentityAttestationDraft, type IdentityAttestation, type IdentityAttestationWithdrawal } from "../domain/identityAttestations";

const CHANGE_EVENT = "bi-university-identity-attestations-change";
export const readIdentityAttestations = () => {
  const raw = localStorage.getItem(IDENTITY_ATTESTATIONS_KEY);
  return raw === null ? emptyIdentityAttestations() : decodeIdentityAttestations(raw);
};
const readContext = (actorId: string, kind: IdentityEvidenceKind, targetId: string) => {
  const target = readIdentityTarget(actorId, kind, targetId), registry = readAdministrativeDocuments(), document = readIdentityAttestations();
  const context: IdentityAttestationContext = { ...target, registryRevision: registry.revision, expectedRevision: document.revision };
  return { context, registry, document };
};
const currentContext = (expected: IdentityAttestationContext) => {
  const state = readContext(expected.actorId, expected.kind, expected.targetId);
  if (state.context.actorRevision !== expected.actorRevision || state.context.accountsRevision !== expected.accountsRevision
      || state.context.registryRevision !== expected.registryRevision || state.context.expectedRevision !== expected.expectedRevision
      || state.context.targetRevision !== expected.targetRevision) throw new Error("Карточка, права или реестр изменились. Перепроверьте данные, сохранив ввод.");
  return state;
};
const subjectFor = (record: AdministrativeDocument, context: Pick<IdentityAttestationContext, "kind" | "targetId">) => record.subjects.find(subject =>
  context.kind === "person-name" ? subject.personId === context.targetId : subject.accountId === context.targetId);
const pageNumber = (page: number) => {
  if (!Number.isSafeInteger(page) || page < 1) throw new Error("Некорректная страница подтверждающих сведений.");
};
const persist = (document: ReturnType<typeof readIdentityAttestations>) => {
  localStorage.setItem(IDENTITY_ATTESTATIONS_KEY, JSON.stringify(document));
  window.dispatchEvent(new Event(CHANGE_EVENT));
};
export const identityAttestationsService = {
  async read(actorId: string, kind: IdentityEvidenceKind, targetId: string, requestedPage = 1) {
    try {
      pageNumber(requestedPage);
      const { context, registry, document } = readContext(actorId, kind, targetId);
      const withdrawals = new Map<string, IdentityAttestationWithdrawal>();
      for (const event of document.events) if (event.action === "withdraw") withdrawals.set(event.recordId, event);
      const records = document.events.filter((event): event is IdentityAttestation => event.action === "register" && event.kind === kind && event.targetId === targetId).reverse();
      const valuesByDate = new Map<string, string>();
      let conflicting = false;
      for (const record of records) if (!withdrawals.has(record.id)) {
        if (valuesByDate.has(record.asOfDate) && valuesByDate.get(record.asOfDate) !== record.value) conflicting = true;
        valuesByDate.set(record.asOfDate, record.value);
      }
      const pages = Math.max(1, Math.ceil(records.length / 20)), page = Math.min(requestedPage, pages);
      const byId = new Map(registry.documents.map(record => [record.id, record]));
      const sourceEvents = new Map(registry.history.map(event => [event.id, event]));
      return { context, total: records.length, pages, page, conflicting, items: records.slice((page - 1) * 20, page * 20).map(record => {
        const source = byId.get(record.source.documentId);
        const event = sourceEvents.get(record.source.eventId), matched = event && matchesAttestationSource(record.source, event);
        return { record, withdrawal: withdrawals.get(record.id), sourceState: !source ? "missing" : !matched ? "unmatched" : source.status === "annulled" ? "annulled" : source.revision !== record.source.revision ? "changed" : "registered" };
      }) };
    } catch (error) { console.error("Не удалось прочитать подтверждающие сведения:", error); throw error; }
  },
  async findDocuments(context: IdentityAttestationContext, query: string, requestedPage = 1) {
    try {
      pageNumber(requestedPage);
      if (typeof query !== "string" || query.length > 256) throw new Error("Проверьте поиск документов-оснований.");
      const { registry } = currentContext(context);
      const rows = registry.documents.filter(record => record.status === "registered" && subjectFor(record, context)
        && matchesSearchText(`${record.number} ${record.issuedOn} ${record.issuer} ${record.title}`, query))
        .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || a.id.localeCompare(b.id));
      const pages = Math.max(1, Math.ceil(rows.length / 20)), page = Math.min(requestedPage, pages);
      return { items: rows.slice((page - 1) * 20, page * 20).map(({ id, revision, number, issuedOn, title }) => ({ id, revision, number, issuedOn, title })), total: rows.length, pages, page };
    } catch (error) { console.error("Не удалось найти документы для подтверждающих сведений:", error); throw error; }
  },
  async register(context: IdentityAttestationContext, draft: IdentityAttestationDraft) {
    try {
      const captured = structuredClone({ context, draft });
      return await executeAdministrationWrite(() => {
        const { context: fresh, registry, document } = currentContext(captured.context);
        const source = registry.documents.find(record => record.id === captured.draft.sourceId), subject = source && subjectFor(source, fresh);
        const sourceEvent = source && registry.history.find(event => event.after.id === source.id && event.after.revision === source.revision);
        if (!source || source.status !== "registered" || source.revision !== captured.draft.sourceRevision || !subject || !sourceEvent) throw new Error("Документ изменился, аннулирован или не связан с выбранной карточкой. Выберите основание заново.");
        const record: IdentityAttestation = { id: crypto.randomUUID(), action: "register", actorId: fresh.actorId, actorRevision: fresh.actorRevision,
          recordedAt: new Date().toISOString(), kind: fresh.kind, targetId: fresh.targetId, targetRevision: fresh.targetRevision,
          value: fresh.kind === "person-name" ? captured.draft.value.trim().replace(/\s+/g, " ") : captured.draft.value.trim(),
          asOfDate: captured.draft.asOfDate, locator: captured.draft.locator.trim(), reason: captured.draft.reason.trim(),
          source: { documentId: source.id, revision: source.revision, eventId: sourceEvent.id, recordedAt: sourceEvent.occurredAt,
            number: source.number, issuedOn: source.issuedOn, issuer: source.issuer, title: source.title, subjectAccountId: subject.accountId, subjectPersonId: subject.personId } };
        persist(appendIdentityAttestation(document, fresh.expectedRevision, record));
      });
    } catch (error) { console.error("Не удалось зарегистрировать подтверждающие сведения:", error); throw error; }
  },
  async withdraw(context: IdentityAttestationContext, recordId: string, reason: string) {
    try {
      const captured = structuredClone({ context, recordId, reason });
      return await executeAdministrationWrite(() => {
        const { context: fresh, document } = currentContext(captured.context);
        const target = document.events.find(event => event.id === captured.recordId);
        if (!target || target.action !== "register" || target.kind !== fresh.kind || target.targetId !== fresh.targetId) throw new Error("Выбрана запись другой карточки или запись недоступна.");
        persist(appendIdentityAttestation(document, fresh.expectedRevision, { id: crypto.randomUUID(), action: "withdraw", actorId: fresh.actorId,
          actorRevision: fresh.actorRevision, recordedAt: new Date().toISOString(), recordId: target.id, reason: captured.reason.trim() }));
      });
    } catch (error) { console.error("Не удалось отозвать подтверждающие сведения:", error); throw error; }
  },
  subscribe(listener: () => void) {
    const onStorage = (event: StorageEvent) => { if (event.key === IDENTITY_ATTESTATIONS_KEY || event.key === null) listener(); };
    window.addEventListener(CHANGE_EVENT, listener); window.addEventListener("storage", onStorage);
    const stopDocuments = administrativeDocumentsService.subscribe(listener);
    return () => { window.removeEventListener(CHANGE_EVENT, listener); window.removeEventListener("storage", onStorage); stopDocuments(); };
  },
};
export type IdentityAttestationsSnapshot = Awaited<ReturnType<typeof identityAttestationsService.read>>;
