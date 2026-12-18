import { getStudentGroupId, type PortalAccount } from "./accounts";
import { getMoscowDateKey, isEducationDate, type StudentEducationEvent } from "./studentEducationEvent";
import type { StudentEnrollmentStatus } from "./studentEnrollment";
import type { TeachingAudience } from "./teachingAudienceTypes";
import { matchesSearchText } from "./search";

export interface AudienceCompositionQuery { date: string; q: string; page: number }
export type AudienceMembershipKnowledge = "confirmed" | "outside" | "unknown" | "missing";
export interface AudienceCompositionRow { accountId: string; name: string; login: string; groupId?: string; enrollment?: StudentEnrollmentStatus; knowledge: AudienceMembershipKnowledge; eventId?: string; effectiveDate?: string }
export interface AudienceCompositionResult { rows: AudienceCompositionRow[]; counts: Record<AudienceMembershipKnowledge, number>; date: string; withinPeriod: boolean; total: number; page: number; pages: number }

/** Use only explicit education events; old/current profile fields never establish membership on a past date. */
export function queryTeachingAudienceComposition(audience: TeachingAudience, accounts: readonly PortalAccount[], events: readonly StudentEducationEvent[], query: AudienceCompositionQuery, registeredAt = new Date().toISOString()): AudienceCompositionResult {
  if (!query || !isEducationDate(query.date) || query.date > getMoscowDateKey(registeredAt)) throw new Error("Для просмотра состава выберите сегодня или прошедшую дату. Будущий состав по событиям обучения пока неизвестен.");
  if (typeof query.q !== "string" || query.q.length > 256 || !Number.isSafeInteger(query.page) || query.page < 1) throw new Error("Проверьте параметры просмотра состава.");
  const atDate = new Map<string, StudentEducationEvent>(), first = new Map<string, StudentEducationEvent>();
  const groups = new Set(audience.groupIds);
  for (const event of events) {
    if (!first.has(event.accountId)) first.set(event.accountId, event);
    if (event.effectiveDate <= query.date) atDate.set(event.accountId, event);
  }
  const byId = new Map(accounts.map(account => [account.id, account]));
  const candidates = audience.kind === "subgroup" ? audience.members.map(member => member.accountId) : accounts.filter(account => {
    const event = atDate.get(account.id);
    if (event) return groups.has(event.after.groupId) && event.after.enrollment === "studying";
    const firstEvent = first.get(account.id);
    return groups.has(getStudentGroupId(account) ?? "") || Boolean(firstEvent && groups.has(firstEvent.before?.groupId ?? firstEvent.after.groupId));
  }).map(account => account.id);
  const counts: Record<AudienceMembershipKnowledge, number> = { confirmed: 0, outside: 0, unknown: 0, missing: 0 }, rows: AudienceCompositionRow[] = [];
  for (const accountId of candidates) {
    const account = byId.get(accountId), event = atDate.get(accountId);
    const knowledge: AudienceMembershipKnowledge = !account ? "missing" : !event ? "unknown" : event.after.enrollment === "studying" && groups.has(event.after.groupId) ? "confirmed" : "outside";
    counts[knowledge]++;
    const name = account?.name ?? "Учётная запись недоступна", login = account?.login ?? "";
    if (!matchesSearchText(`${name} ${login} ${accountId}`, query.q)) continue;
    rows.push({ accountId, name, login, knowledge, ...(event ? { groupId: event.after.groupId, enrollment: event.after.enrollment, eventId: event.id, effectiveDate: event.effectiveDate } : {}) });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true }) || a.accountId.localeCompare(b.accountId));
  const pages = Math.max(1, Math.ceil(rows.length / 20)), page = Math.min(query.page, pages);
  return { rows: rows.slice((page - 1) * 20, page * 20), counts, date: query.date, withinPeriod: audience.startsOn <= query.date && query.date <= audience.endsOn, total: rows.length, page, pages };
}
