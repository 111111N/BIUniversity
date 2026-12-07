import { isAccountActive } from "./accountAccessState";
import type { PortalAccount } from "./accounts";
import type { StudentEducationEvent } from "./studentEducationEvent";

import { DOCUMENT_KIND_LABELS, type AdministrativeDocument, type AdministrativeDocumentCommand, type AdministrativeDocumentEvent, type AdministrativeDocumentsDocument } from "./administrativeDocumentTypes";
export * from "./administrativeDocumentTypes";
function fail(message = "Реестр документов или история его изменений повреждены."): never { throw new Error(message); }
const exact = (value: unknown, keys: readonly string[]): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)));
const clean = (value: string) => value.trim().replace(/\s+/g, " ");
const text = (value: unknown, min = 1, max = 160): value is string => typeof value === "string" && value.length >= min && value.length <= max && clean(value) === value && !Array.from(value).some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127);
const normalizeNote = (value: string) => value.trim().replace(/\r\n?/g, "\n");
const note = (value: unknown, min: number, max: number): value is string => typeof value === "string" && value.length >= min && value.length <= max && normalizeNote(value) === value
  && !Array.from(value).some(character => { const code = character.charCodeAt(0); return code < 32 && code !== 9 && code !== 10 || code === 127; });
const revision = (value: unknown, min = 0): value is number => Number.isSafeInteger(value) && Number(value) >= min;
const instant = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const date = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "0001-01-01" && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
const fields = ["id", "revision", "kind", "number", "issuedOn", "issuer", "title", "description", "status", "subjects"];
const validEducationLink = (value: unknown): value is NonNullable<AdministrativeDocument["educationLinks"]>[number] => exact(value, ["eventId", "accountId"]) && text(value.eventId) && text(value.accountId);
const validRecord = (value: unknown): value is AdministrativeDocument => {
  if (!value || typeof value !== "object" || !exact(value, [...fields, ...(Object.hasOwn(value, "educationLinks") ? ["educationLinks"] : [])]) || !text(value.id) || !revision(value.revision, 1) || typeof value.kind !== "string" || !Object.hasOwn(DOCUMENT_KIND_LABELS, value.kind)
    || !text(value.number, 1, 80) || !date(value.issuedOn) || !text(value.issuer, 2, 240) || !text(value.title, 2, 240) || !note(value.description, 0, 2000)
    || !["registered", "annulled"].includes(String(value.status)) || !Array.isArray(value.subjects) || value.subjects.length > 100) return false;
  const ids = new Set<string>();
  for (const subject of value.subjects) {
    if (!exact(subject, ["accountId", "personId", "accountRevision", "name"]) || !text(subject.accountId) || ids.has(subject.accountId) || subject.personId !== null && !text(subject.personId)
      || !revision(subject.accountRevision, 1) || !text(subject.name, 2, 120)) return false;
    ids.add(subject.accountId);
  }
  if (Object.hasOwn(value, "educationLinks")) {
    if (!Array.isArray(value.educationLinks) || value.educationLinks.length > 1000) return false;
    const linked = new Set<string>();
    for (const link of value.educationLinks) {
      if (!validEducationLink(link) || linked.has(link.eventId)) return false;
      linked.add(link.eventId);
    }
  }
  return true;
};
const requisites = (row: AdministrativeDocument) => JSON.stringify([row.kind, row.number, row.issuedOn, row.issuer, row.title, row.description,
  row.subjects.map(subject => [subject.accountId, subject.personId, subject.accountRevision, subject.name])]);
const linkValues = (row: AdministrativeDocument) => (row.educationLinks ?? []).map(link => [link.eventId, link.accountId]);
const sameLinks = (left: AdministrativeDocument, right: AdministrativeDocument) => JSON.stringify(linkValues(left)) === JSON.stringify(linkValues(right));
const details = (row: AdministrativeDocument) => JSON.stringify([requisites(row), linkValues(row)]);
const validLinkChange = (before: AdministrativeDocument, after: AdministrativeDocument, adding: boolean) => {
  const left = before.educationLinks ?? [], right = after.educationLinks ?? [];
  if (adding) return right.length === left.length + 1 && JSON.stringify(linkValues(before)) === JSON.stringify(linkValues(after).slice(0, -1));
  const remaining = new Set(right.map(link => link.eventId));
  return left.length === right.length + 1 && JSON.stringify(left.filter(link => remaining.has(link.eventId)).map(link => [link.eventId, link.accountId])) === JSON.stringify(linkValues(after));
};
const same = (left: AdministrativeDocument | null | undefined, right: AdministrativeDocument | null | undefined) => !left || !right ? left === right
  : left.id === right.id && left.revision === right.revision && left.status === right.status && details(left) === details(right);
const identity = (row: AdministrativeDocument) => JSON.stringify([row.kind, row.issuer.toLocaleLowerCase("ru-RU"), row.issuedOn, row.number.toLocaleLowerCase("ru-RU")]);
export const emptyAdministrativeDocuments = (): AdministrativeDocumentsDocument => ({ version: 1, revision: 0, documents: [], history: [] });
export const getDocumentEducationLinkProblem = (event: StudentEducationEvent, registeredAt: string) => !text(event.id) || !text(event.accountId)
  ? "ID события или учётной записи не поддерживается реестром документов."
  : !instant(event.registeredAt) || event.registeredAt > registeredAt ? "Не подтверждено время регистрации выбранного события обучения." : "";

/** Registration time and document date are separate; a previous snapshot is never reconstructed. */
export function decodeAdministrativeDocuments(raw: string): AdministrativeDocumentsDocument {
  if (typeof raw !== "string" || raw.length > 8 * 1024 * 1024) fail("Реестр документов превышает поддерживаемый размер.");
  const value: unknown = JSON.parse(raw);
  if (!exact(value, ["version", "revision", "documents", "history"]) || value.version !== 1 || !Array.isArray(value.documents) || value.documents.length > 5000
    || !Array.isArray(value.history) || value.history.length > 20000 || value.revision !== value.history.length) fail();
  const current = new Map<string, AdministrativeDocument>(), eventIds = new Set<string>(), identities = new Map<string, string>();
  let previousTime = "";
  for (const event of value.history) {
    const compact = Boolean(event && typeof event === "object" && Object.hasOwn(event, "educationLink"));
    if (!exact(event, ["id", "actorId", "occurredAt", "action", "reason", "before", "after", ...(compact ? ["educationLink"] : [])]) || !text(event.id) || eventIds.has(event.id) || !text(event.actorId) || !instant(event.occurredAt)
      || event.occurredAt < previousTime || !validRecord(event.after) || event.before !== null && !validRecord(event.before) || !note(event.reason, 0, 1000)) fail();
    let before = event.before as AdministrativeDocument | null, after = event.after;
    if (compact) {
      if (!before || !["link-education", "unlink-education"].includes(String(event.action)) || !validEducationLink(event.educationLink) || Object.hasOwn(before, "educationLinks") || Object.hasOwn(after, "educationLinks")) fail();
      const saved = current.get(after.id), known = saved?.educationLinks ?? [], link = event.educationLink;
      const existing = known.find(row => row.eventId === link.eventId);
      if (event.action === "link-education" ? Boolean(existing) : !existing || existing.accountId !== link.accountId) fail();
      before = { ...before, ...(saved?.educationLinks !== undefined ? { educationLinks: known } : {}) };
      after = { ...after, educationLinks: event.action === "link-education" ? [...known, link] : known.filter(row => row.eventId !== link.eventId) };
      if (after.educationLinks!.length > 1000) fail();
    }
    if (before === null) {
      if (event.action !== "register" || event.reason !== "" || current.has(after.id) || after.revision !== 1 || after.status !== "registered" || after.educationLinks?.length) fail();
    } else {
      if (!same(before, current.get(after.id)) || before.id !== after.id || after.revision !== before.revision + 1 || before.status !== "registered" || !note(event.reason, 3, 1000)) fail();
      if (event.action === "correct") {
        if (after.status !== "registered" || requisites(before) === requisites(after) || !sameLinks(before, after)) fail();
      } else if (event.action === "annul") {
        if (after.status !== "annulled" || details(before) !== details(after)) fail();
      } else if (event.action === "link-education" || event.action === "unlink-education") {
        if (after.status !== "registered" || requisites(before) !== requisites(after) || !compact && !validLinkChange(before, after, event.action === "link-education")) fail();
      } else fail();
    }
    const key = identity(after), owner = identities.get(key);
    if (owner && owner !== after.id) fail("Реквизиты документа уже встречались в реестре. Проверьте запись и историю исправлений.");
    identities.set(key, after.id); current.set(after.id, after); eventIds.add(event.id); previousTime = event.occurredAt;
  }
  if (value.documents.length !== current.size) fail();
  const seen = new Set<string>();
  for (const record of value.documents) {
    if (!validRecord(record) || seen.has(record.id) || !same(record, current.get(record.id))) fail();
    seen.add(record.id);
  }
  return value as unknown as AdministrativeDocumentsDocument;
}

export function executeAdministrativeDocumentCommand(source: AdministrativeDocumentsDocument, command: AdministrativeDocumentCommand,
  dependencies: { accounts: PortalAccount[]; revision: number; educationEvents?: StudentEducationEvent[] }, metadata: { documentId: string; eventId: string; occurredAt: string }): AdministrativeDocumentsDocument {
  const state = decodeAdministrativeDocuments(JSON.stringify(source));
  const actor = dependencies.accounts.find(row => row.id === command.actorId);
  if (!actor || actor.role !== "configurator" || !isAccountActive(actor)) fail("Реестр документов доступен только действующему настройщику.");
  if (state.revision !== command.expectedRevision || actor.revision !== command.actorRevision || dependencies.revision !== command.accountsRevision) fail("Реестр или учётные записи изменились. Перепроверьте данные; ввод сохранён.");
  const creating = command.type === "register";
  const common = ["type", "actorId", "actorRevision", "expectedRevision", "accountsRevision"];
  if (!exact(command, [...common, ...(creating ? ["draft"] : ["documentId", "documentRevision", "reason", ...(command.type === "correct" ? ["draft"] : []), ...(["link-education", "unlink-education"].includes(command.type) ? ["educationEventId"] : [])])]) || !["register", "correct", "annul", "link-education", "unlink-education"].includes(command.type)) fail("Неизвестное действие с документом.");
  if (!text(metadata.documentId) || !text(metadata.eventId) || !instant(metadata.occurredAt) || metadata.occurredAt < (state.history.at(-1)?.occurredAt ?? "")) fail("Не удалось подготовить ID или время регистрации документа.");
  const before = creating ? null : state.documents.find(row => row.id === command.documentId);
  if (!creating && (!before || before.revision !== command.documentRevision || before.id !== metadata.documentId || before.status !== "registered")) fail("Документ изменился или аннулирован. Откройте актуальную карточку.");
  if (creating && state.documents.some(row => row.id === metadata.documentId)) fail("Не удалось подготовить уникальный ID документа.");
  let after: AdministrativeDocument;
  if (command.type === "annul") after = { ...before!, revision: before!.revision + 1, status: "annulled" };
  else if (command.type === "link-education" || command.type === "unlink-education") {
    if (!text(command.educationEventId)) fail("Выберите событие обучения.");
    const links = before!.educationLinks ?? [], existing = links.find(link => link.eventId === command.educationEventId);
    if (command.type === "link-education") {
      if (existing) fail("Это событие уже связано с документом.");
      const targets = dependencies.educationEvents?.filter(event => event.id === command.educationEventId);
      if (!targets || targets.length !== 1 || !dependencies.accounts.some(account => account.id === targets[0].accountId)) fail("Событие обучения недоступно или неоднозначно. Обновите данные.");
      const linkProblem = getDocumentEducationLinkProblem(targets[0], metadata.occurredAt);
      if (linkProblem) fail(linkProblem);
      if (links.length >= 1000) fail("С документом уже связано 1000 событий обучения.");
      after = { ...before!, revision: before!.revision + 1, educationLinks: [...links, { eventId: targets[0].id, accountId: targets[0].accountId }] };
    } else {
      if (!existing) fail("Связь с событием уже отсутствует. Обновите данные.");
      after = { ...before!, revision: before!.revision + 1, educationLinks: links.filter(link => link.eventId !== command.educationEventId) };
    }
  }
  else if (command.type === "register" || command.type === "correct") {
    const draft = command.draft;
    if (!exact(draft, ["kind", "number", "issuedOn", "issuer", "title", "description", "subjectAccountIds"]) || ![draft.number, draft.issuedOn, draft.issuer, draft.title, draft.description].every(value => typeof value === "string")
      || !Array.isArray(draft.subjectAccountIds) || draft.subjectAccountIds.length > 100 || draft.subjectAccountIds.some(id => !text(id)) || new Set(draft.subjectAccountIds).size !== draft.subjectAccountIds.length) fail("Проверьте реквизиты документа и связанные учётные записи.");
    const accounts = new Map(dependencies.accounts.map(row => [row.id, row]));
    const subjects = [...draft.subjectAccountIds].sort().map(accountId => {
      const retained = before?.subjects.find(row => row.accountId === accountId);
      if (retained) return retained;
      const account = accounts.get(accountId);
      if (!account) return fail("Связанная учётная запись недоступна. Обновите выбор.");
      return { accountId, personId: account.personId ?? null, accountRevision: account.revision, name: clean(account.name) };
    });
    after = { id: metadata.documentId, revision: (before?.revision ?? 0) + 1, kind: draft.kind, number: clean(draft.number), issuedOn: draft.issuedOn,
      issuer: clean(draft.issuer), title: clean(draft.title), description: normalizeNote(draft.description), status: "registered", subjects,
      ...(before?.educationLinks !== undefined ? { educationLinks: before.educationLinks } : {}) };
    if (!validRecord(after)) fail("Заполните вид, номер, дату, издателя и название документа. Проверьте длину полей.");
    if (before && details(before) === details(after)) fail("Реквизиты документа не изменились.");
  } else return fail("Неизвестное действие с документом.");
  const reason = command.type === "register" ? "" : typeof command.reason === "string" ? normalizeNote(command.reason) : "";
  if (command.type !== "register" && !note(reason, 3, 1000)) fail("Укажите причину изменения длиной от 3 до 1000 символов.");
  const compact = command.type === "link-education" || command.type === "unlink-education";
  const withoutLinks = (record: AdministrativeDocument) => { const result = { ...record }; delete result.educationLinks; return result; };
  const educationLink = compact ? (command.type === "link-education" ? after.educationLinks : before!.educationLinks)?.find(link => link.eventId === command.educationEventId) : undefined;
  const event: AdministrativeDocumentEvent = { id: metadata.eventId, actorId: actor.id, occurredAt: metadata.occurredAt, action: command.type, reason,
    before: compact ? withoutLinks(before!) : before ?? null, after: compact ? withoutLinks(after) : after, ...(educationLink ? { educationLink } : {}) };
  return decodeAdministrativeDocuments(JSON.stringify({ ...state, revision: state.revision + 1, documents: [...state.documents.filter(row => row.id !== after.id), after], history: [...state.history, event] }));
}
