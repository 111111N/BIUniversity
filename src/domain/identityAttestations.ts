import type { AdministrativeDocumentEvent } from "./administrativeDocumentTypes";
import type { IdentityAttestation, IdentityAttestationSource, IdentityAttestationEvent, IdentityAttestationsDocument } from "./identityAttestationTypes";
export * from "./identityAttestationTypes";

export const matchesAttestationSource = (source: IdentityAttestationSource, event: AdministrativeDocumentEvent) => event.id === source.eventId
  && event.occurredAt === source.recordedAt && event.after.id === source.documentId && event.after.revision === source.revision
  && event.after.status === "registered" && event.after.number === source.number && event.after.issuedOn === source.issuedOn
  && event.after.issuer === source.issuer && event.after.title === source.title
  && event.after.subjects.some(subject => subject.accountId === source.subjectAccountId && subject.personId === source.subjectPersonId);
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const keys = (value: Record<string, unknown>, expected: string[]) => Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
const text = (value: unknown, min: number, max: number, multiline = false): value is string => typeof value === "string" && value === value.trim()
  && value.length >= min && value.length <= max && ![...value].some(character => {
    const code = character.charCodeAt(0);
    return code === 127 || code < 32 && !(multiline && [9, 10, 13].includes(code));
  });
const id = (value: unknown): value is string => text(value, 1, 160);
const revision = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 1;
const instant = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  && value.slice(0, 4) !== "0000" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
export const isAttestationDate = (value: unknown): value is string => typeof value === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)
  && value.slice(0, 4) !== "0000" && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
const moscowDateFormat = new Intl.DateTimeFormat("en", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" });
const moscowDate = (value: string) => {
  const parts = moscowDateFormat.formatToParts(new Date(value));
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)!.value.padStart(type === "year" ? 4 : 2, "0")).join("-");
};
const sourceValid = (source: unknown): source is IdentityAttestationSource => object(source)
  && keys(source, ["documentId", "revision", "eventId", "recordedAt", "number", "issuedOn", "issuer", "title", "subjectAccountId", "subjectPersonId"])
  && id(source.documentId) && revision(source.revision) && id(source.eventId) && instant(source.recordedAt)
  && text(source.number, 1, 80) && isAttestationDate(source.issuedOn) && text(source.issuer, 2, 240) && text(source.title, 2, 240)
  && id(source.subjectAccountId) && (source.subjectPersonId === null || id(source.subjectPersonId));
export const emptyIdentityAttestations = (): IdentityAttestationsDocument => ({ version: 1, revision: 0, events: [] });
export const validateIdentityAttestations = (value: unknown): IdentityAttestationsDocument => {
  if (!object(value) || !keys(value, ["version", "revision", "events"]) || value.version !== 1 || !Array.isArray(value.events)
      || value.events.length > 10_000 || value.revision !== value.events.length) throw new Error("Повреждён формат подтверждающих сведений или превышен предел истории.");
  const ids = new Set<string>(), records = new Map<string, IdentityAttestation>(), withdrawn = new Set<string>();
  let time = "";
  for (const entry of value.events) {
    if (!object(entry) || !id(entry.id) || ids.has(entry.id) || !id(entry.actorId) || !revision(entry.actorRevision)
        || !instant(entry.recordedAt) || entry.recordedAt < time || !text(entry.reason, 3, 1000, true)) throw new Error("Нарушены авторство, время или причина подтверждающих сведений.");
    if (entry.action === "register") {
      if (records.size >= 5000) throw new Error("В реестре больше 5000 записей сведений. Предел истории оставляет место для их отзыва.");
      if (!keys(entry, ["id", "actorId", "actorRevision", "recordedAt", "reason", "action", "kind", "targetId", "targetRevision", "value", "asOfDate", "locator", "source"])
          || !["person-name", "account-email"].includes(String(entry.kind)) || !id(entry.targetId) || !revision(entry.targetRevision)
          || !isAttestationDate(entry.asOfDate) || entry.asOfDate > moscowDate(entry.recordedAt) || !text(entry.locator, 1, 500)
          || !sourceValid(entry.source) || entry.source.recordedAt > entry.recordedAt
          || (entry.kind === "person-name" ? entry.source.subjectPersonId !== entry.targetId || !text(entry.value, 2, 120) || /\s{2,}/.test(entry.value)
            : entry.source.subjectAccountId !== entry.targetId || !text(entry.value, 0, 254) || Boolean(entry.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry.value)))) {
        throw new Error("Некорректны значение, дата или документ подтверждающих сведений.");
      }
      records.set(entry.id, entry as unknown as IdentityAttestation);
    } else if (entry.action === "withdraw") {
      if (!keys(entry, ["id", "actorId", "actorRevision", "recordedAt", "reason", "action", "recordId"]) || !id(entry.recordId)
          || !records.has(entry.recordId) || withdrawn.has(entry.recordId)) throw new Error("Отзыв сведений не связан с действующей записью.");
      withdrawn.add(entry.recordId);
    } else throw new Error("Неизвестное действие с подтверждающими сведениями.");
    ids.add(entry.id); time = entry.recordedAt;
  }
  return value as unknown as IdentityAttestationsDocument;
};
export const decodeIdentityAttestations = (raw: string) => {
  if (raw.length > 8 * 1024 * 1024) throw new Error("Подтверждающие сведения превышают предел 16 МиБ.");
  return validateIdentityAttestations(JSON.parse(raw));
};
export const appendIdentityAttestation = (source: IdentityAttestationsDocument, expectedRevision: number, event: IdentityAttestationEvent) => {
  if (source.revision !== expectedRevision) throw new Error("Подтверждающие сведения изменились. Перепроверьте данные, сохранив ввод.");
  const next = validateIdentityAttestations({ ...source, revision: source.revision + 1, events: [...source.events, event] });
  if (JSON.stringify(next).length > 8 * 1024 * 1024) throw new Error("Подтверждающие сведения превышают предел 16 МиБ. Изменение не записано.");
  return next;
};
