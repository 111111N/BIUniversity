import { readAccountsState, subscribeAccounts } from "./accountStore";
import { executeAdministrationWrite } from "./administrationWrite";
import { isAccountActive } from "../domain/accounts";
import { matchesSearchText } from "../domain/search";
import { EDUCATION_EVENT_LABELS } from "../domain/studentEducationEvent";
import type { DocumentEducationLink } from "../domain/administrativeDocumentTypes";
import { ADMINISTRATIVE_DOCUMENTS_KEY, decodeAdministrativeDocuments, emptyAdministrativeDocuments, executeAdministrativeDocumentCommand, getDocumentEducationLinkProblem,
  type AdministrativeDocumentCommand, type AdministrativeDocumentContext } from "../domain/administrativeDocuments";

const CHANGE_EVENT = "bi-university-administrative-documents-change";
export const readAdministrativeDocuments = () => {
  const raw = localStorage.getItem(ADMINISTRATIVE_DOCUMENTS_KEY);
  return raw === null ? emptyAdministrativeDocuments() : decodeAdministrativeDocuments(raw);
};
const authorizedSource = (actorId: string) => {
  const source = readAccountsState();
  if (source.error) throw new Error(source.error);
  const actor = source.accounts.find(row => row.id === actorId);
  if (!actor || actor.role !== "configurator" || !isAccountActive(actor)) throw new Error("Реестр документов доступен только действующему настройщику.");
  return { source, actor };
};
const currentContext = (context: AdministrativeDocumentContext) => {
  const { source, actor } = authorizedSource(context.actorId), document = readAdministrativeDocuments();
  if (actor.revision !== context.actorRevision || source.revision !== context.accountsRevision || document.revision !== context.expectedRevision) throw new Error("Реестр или учётные записи изменились. Обновите данные и перепроверьте ввод.");
  return { source, document };
};
export const administrativeDocumentsService = {
  async read(actorId: string) {
    try {
      const { source, actor } = authorizedSource(actorId), document = readAdministrativeDocuments();
      return { documents: document.documents, revision: document.revision, actorRevision: actor.revision, accountsRevision: source.revision };
    } catch (error) { console.error("Не удалось прочитать реестр документов:", error); throw error; }
  },
  async execute(command: AdministrativeDocumentCommand) {
    try {
      const captured = structuredClone(command);
      return await executeAdministrationWrite(() => {
        const { source } = authorizedSource(captured.actorId);
        const next = executeAdministrativeDocumentCommand(readAdministrativeDocuments(), captured, source,
          { documentId: captured.type === "register" ? crypto.randomUUID() : captured.documentId, eventId: crypto.randomUUID(), occurredAt: new Date().toISOString() });
        localStorage.setItem(ADMINISTRATIVE_DOCUMENTS_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event(CHANGE_EVENT));
      });
    } catch (error) { console.error("Не удалось сохранить изменение реестра документов:", error); throw error; }
  },
  async findAccounts(context: AdministrativeDocumentContext, query: string, requestedPage = 1) {
    try {
      if (typeof query !== "string" || query.length > 256 || !Number.isSafeInteger(requestedPage) || requestedPage < 1) throw new Error("Проверьте поиск связанных учётных записей.");
      const { source } = currentContext(context);
      const rows = source.accounts.filter(row => matchesSearchText(`${row.name} ${row.login} ${row.id}`, query)).sort((a, b) => a.name.localeCompare(b.name, "ru") || a.id.localeCompare(b.id));
      const pages = Math.max(1, Math.ceil(rows.length / 20)), page = Math.min(requestedPage, pages);
      return { items: rows.slice((page - 1) * 20, page * 20).map(({ id, name, login, role }) => ({ id, name, login, role })), page, pages, total: rows.length };
    } catch (error) { console.error("Не удалось найти учётные записи для документа:", error); throw error; }
  },
  async history(context: AdministrativeDocumentContext, documentId: string, requestedPage = 1) {
    try {
      if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) throw new Error("Выберите корректную страницу истории документа.");
      const { document } = currentContext(context);
      if (!document.documents.some(row => row.id === documentId)) throw new Error("Документ недоступен.");
      const events = document.history.filter(row => row.after.id === documentId).reverse(), pages = Math.max(1, Math.ceil(events.length / 20)), page = Math.min(requestedPage, pages);
      return { items: events.slice((page - 1) * 20, page * 20), page, pages, total: events.length };
    } catch (error) { console.error("Не удалось прочитать историю документа:", error); throw error; }
  },
  async findEducationEvents(context: AdministrativeDocumentContext, documentId: string, query: string, linkedOnly: boolean, requestedPage = 1) {
    try {
      if (typeof query !== "string" || query.length > 256 || !Number.isSafeInteger(requestedPage) || requestedPage < 1 || typeof linkedOnly !== "boolean") throw new Error("Проверьте поиск событий обучения.");
      const { source, document } = currentContext(context), target = document.documents.find(row => row.id === documentId);
      if (!target) throw new Error("Документ недоступен.");
      const accounts = new Map(source.accounts.map(account => [account.id, account])), events = new Map(source.educationEvents.map(event => [event.id, event]));
      const linked = new Set(target.educationLinks?.map(link => link.eventId));
      const now = new Date().toISOString();
      const references: DocumentEducationLink[] = linkedOnly ? target.educationLinks ?? [] : source.educationEvents.filter(event => !linked.has(event.id)).map(event => ({ eventId: event.id, accountId: event.accountId }));
      const rows = references.map(reference => {
        const event = events.get(reference.eventId), matching = event?.accountId === reference.accountId;
        return { ...reference, name: accounts.get(reference.accountId)?.name ?? reference.accountId, missing: !event || !matching,
          problem: event && matching ? getDocumentEducationLinkProblem(event, now) : "Событие недоступно.",
          label: event && matching ? EDUCATION_EVENT_LABELS[event.kind] : "Событие недоступно", effectiveDate: event && matching ? event.effectiveDate : "",
          groupName: event && matching ? event.after.groupName : "", registeredAt: event && matching ? event.registeredAt : "" };
      }).filter(row => matchesSearchText(`${row.name} ${row.accountId} ${row.eventId} ${row.label} ${row.groupName} ${row.effectiveDate}`, query))
        .sort((a, b) => (Date.parse(b.registeredAt) || 0) - (Date.parse(a.registeredAt) || 0) || a.eventId.localeCompare(b.eventId));
      const pages = Math.max(1, Math.ceil(rows.length / 20)), page = Math.min(requestedPage, pages);
      return { items: rows.slice((page - 1) * 20, page * 20), page, pages, total: rows.length };
    } catch (error) { console.error("Не удалось найти события обучения для документа:", error); throw error; }
  },
  async documentsForEducation(actorId: string, accountId: string, eventIds: string[]) {
    try {
      const { source } = authorizedSource(actorId), document = readAdministrativeDocuments();
      if (!Array.isArray(eventIds) || eventIds.length > 25000 || eventIds.some(id => typeof id !== "string" || !id)) throw new Error("Выберите корректную выборку событий обучения.");
      if (!source.accounts.some(account => account.id === accountId)) throw new Error("Учётная запись студента недоступна.");
      const requested = new Set(eventIds), own = new Set(source.educationEvents.filter(event => event.accountId === accountId).map(event => event.id));
      if (eventIds.some(id => !own.has(id))) throw new Error("Выборка событий обучения изменилась. Обновите историю.");
      type Item = { documentId: string; number: string; issuedOn: string; title: string; annulled: boolean };
      const result = new Map<string, { eventId: string; items: Item[]; total: number }>();
      let visited = 0;
      for (const record of document.documents) for (const link of record.educationLinks ?? []) {
        if (++visited > 500000) throw new Error("Связей документов слишком много для этой выборки. Уточните состав реестра.");
        if (requested.has(link.eventId) && link.accountId === accountId) {
          const group = result.get(link.eventId) ?? { eventId: link.eventId, items: [], total: 0 };
          group.total++;
          if (group.items.length < 5) group.items.push({ documentId: record.id, number: record.number, issuedOn: record.issuedOn, title: record.title, annulled: record.status === "annulled" });
          result.set(link.eventId, group);
        }
      }
      return [...result.values()];
    } catch (error) { console.error("Не удалось прочитать документы событий обучения:", error); throw error; }
  },
  subscribe(listener: () => void) {
    const onStorage = (event: StorageEvent) => { if (event.key === ADMINISTRATIVE_DOCUMENTS_KEY || event.key === null) listener(); };
    window.addEventListener(CHANGE_EVENT, listener); window.addEventListener("storage", onStorage);
    const stop = subscribeAccounts(listener);
    return () => { stop(); window.removeEventListener(CHANGE_EVENT, listener); window.removeEventListener("storage", onStorage); };
  },
};
export type AdministrativeDocumentsSnapshot = Awaited<ReturnType<typeof administrativeDocumentsService.read>>;
