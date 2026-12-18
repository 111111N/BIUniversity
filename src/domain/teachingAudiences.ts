import { isEducationDate } from "./studentEducationEvent";
import type { TeachingAudience, TeachingAudienceEvent, TeachingAudiencesDocument } from "./teachingAudienceTypes";

export const validateTeachingAudienceSnapshot = (value: unknown): TeachingAudience => audience(value);

export const AUDIENCE_LIMITS = { audiences: 2000, events: 10000, members: 2000, groups: 100, rawCharacters: 8 * 1024 * 1024 } as const;
export const emptyTeachingAudiences = (): TeachingAudiencesDocument => ({ version: 1, revision: 0, audiences: [], history: [] });
export const normalizeAudienceText = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ");
const exact = (value: unknown, fields: string[]): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field)));
const text = (value: unknown, max = 160): value is string => typeof value === "string" && value.length > 0 && value.length <= max && value === normalizeAudienceText(value) && !Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
function fail(): never { throw new Error("Состав подгрупп и потоков либо его история повреждены. Исходные данные сохранены."); }
const instant = (value: unknown): value is string => typeof value === "string" && /^\d{4}-/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const audience = (value: unknown): TeachingAudience => {
  if (!exact(value, ["id", "revision", "kind", "name", "groupIds", "members", "startsOn", "endsOn", "status"]) || !text(value.id) || !positive(value.revision) || !text(value.name, 120) || !["subgroup", "stream"].includes(String(value.kind)) || !["active", "archived"].includes(String(value.status)) || !isEducationDate(value.startsOn) || !isEducationDate(value.endsOn) || value.endsOn < value.startsOn) fail();
  if (!Array.isArray(value.groupIds) || !value.groupIds.every(id => text(id)) || new Set(value.groupIds).size !== value.groupIds.length || value.groupIds.length > AUDIENCE_LIMITS.groups || value.groupIds.length < (value.kind === "stream" ? 2 : 1) || value.kind === "subgroup" && value.groupIds.length !== 1) fail();
  if (!Array.isArray(value.members) || value.members.length > AUDIENCE_LIMITS.members || value.kind === "stream" && value.members.length !== 0 || value.kind === "subgroup" && value.members.length === 0) fail();
  const memberIds = new Set<string>();
  for (const member of value.members) {
    if (!exact(member, ["accountId", "accountRevision", "groupId"]) || !text(member.accountId) || !positive(member.accountRevision) || !text(member.groupId) || !value.groupIds.includes(member.groupId) || memberIds.has(member.accountId)) fail();
    memberIds.add(member.accountId);
  }
  return value as unknown as TeachingAudience;
};
const same = (a: TeachingAudience | null | undefined, b: TeachingAudience | null | undefined) => !a || !b ? a === b : a.id === b.id && a.revision === b.revision && a.kind === b.kind && a.name === b.name && a.startsOn === b.startsOn && a.endsOn === b.endsOn && a.status === b.status && JSON.stringify(a.groupIds) === JSON.stringify(b.groupIds) && a.members.length === b.members.length && a.members.every((member, index) => {
  const other = b.members[index]; return member.accountId === other.accountId && member.accountRevision === other.accountRevision && member.groupId === other.groupId;
});
export const audienceIdentity = (row: TeachingAudience) => JSON.stringify([row.kind, row.name.toLocaleLowerCase("ru-RU").replaceAll("ё", "е"), [...row.groupIds].sort()]);
export const audiencePeriodsOverlap = (a: TeachingAudience, b: TeachingAudience) => a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;

/** Replay verifies full snapshots; it does not turn a planned roster into historical membership evidence. */
export function decodeTeachingAudiences(raw: string): TeachingAudiencesDocument {
  if (raw.length > AUDIENCE_LIMITS.rawCharacters) fail();
  const value: unknown = JSON.parse(raw);
  if (!exact(value, ["version", "revision", "audiences", "history"]) || value.version !== 1 || !Array.isArray(value.audiences) || value.audiences.length > AUDIENCE_LIMITS.audiences || !Array.isArray(value.history) || value.history.length > AUDIENCE_LIMITS.events || value.revision !== value.history.length) fail();
  const replay = new Map<string, TeachingAudience>(), ids = new Set<string>();
  let time = "";
  for (const event of value.history) {
    if (!exact(event, ["id", "actorId", "actorRevision", "occurredAt", "action", "reason", "before", "after"]) || !text(event.id) || ids.has(event.id) || !text(event.actorId) || !positive(event.actorRevision) || !instant(event.occurredAt) || event.occurredAt < time || !text(event.reason, 1000) || event.reason.length < 3) fail();
    const before = event.before === null ? null : audience(event.before), after = audience(event.after);
    if (!same(replay.get(after.id) ?? null, before) || after.revision !== (before?.revision ?? 0) + 1) fail();
    if (!before) { if (event.action !== "create" || after.status !== "active") fail(); }
    else {
      if (before.status !== "active" || before.kind !== after.kind) fail();
      if (event.action === "archive") { if (after.status !== "archived" || !same({ ...before, revision: after.revision, status: "archived" }, after)) fail(); }
      else if (event.action !== "update" || after.status !== "active" || same({ ...before, revision: after.revision }, after)) fail();
    }
    replay.set(after.id, after); ids.add(event.id); time = event.occurredAt;
  }
  const rows = value.audiences.map(audience);
  if (rows.length !== replay.size || new Set(rows.map(row => row.id)).size !== rows.length || rows.some(row => !same(row, replay.get(row.id)))) fail();
  return value as unknown as TeachingAudiencesDocument;
}
export const appendTeachingAudience = (document: TeachingAudiencesDocument, event: TeachingAudienceEvent) => decodeTeachingAudiences(JSON.stringify({ version: 1, revision: document.revision + 1, audiences: [...document.audiences.filter(row => row.id !== event.after.id), event.after], history: [...document.history, event] }));
export const audienceVersion = (document: TeachingAudiencesDocument, id: string, revision: number) => document.history.find(event => event.after.id === id && event.after.revision === revision)?.after;
