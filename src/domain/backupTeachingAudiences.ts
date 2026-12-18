import type { AccountsDocument } from "./accounts";
import type { GroupCatalogDocument } from "./groupCatalog";
import type { TeachingAudiencesDocument } from "./teachingAudienceTypes";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";
import { isCanonicalBackupInstant } from "./backupHistoryTime";
import { audienceIdentity, audiencePeriodsOverlap } from "./teachingAudiences";

/** References are checked within this archive; current roles or groups do not prove historical access. */
export async function inspectArchivedTeachingAudiences(document: TeachingAudiencesDocument, accounts: AccountsDocument | undefined, groups: GroupCatalogDocument | undefined, baselineGroupIds: readonly string[] | undefined, completedAt: string, signal?: AbortSignal) {
  try {
    const { issues, add } = createBackupIssueCollector("подгруппам и потокам"), work = createBackupInspectionWork("проверки составов", signal);
    work.assertRecords(document.audiences.length + document.history.length); work.assertRecords(accounts?.accounts.length ?? 0); work.assertRecords(groups?.groups.length ?? 0); work.assertRecords(baselineGroupIds?.length ?? 0);
    const accountMap = new Map<string, NonNullable<AccountsDocument["accounts"]>[number]>(), groupIds = new Set<string>();
    for (const account of accounts?.accounts ?? []) { await work.step(); work.addText(account.id); if (accountMap.has(account.id)) throw new Error("В источнике составов повторяются ID учёток."); accountMap.set(account.id, account); }
    for (const group of groups?.groups ?? []) { await work.step(); work.addText(group.id); groupIds.add(group.id); }
    for (const id of baselineGroupIds ?? []) { await work.step(); work.addText(id); groupIds.add(id); }
    const issue = (level: "error" | "review", code: string, message: string, recordId?: string, referenceId?: string) => add({ kind: "teachingAudiences", level, code, message, recordId, referenceId });
    const cutoff = isCanonicalBackupInstant(completedAt);
    for (const event of document.history) {
      await work.step(); work.addText(event.id); work.addText(event.actorId);
      const actor = accountMap.get(event.actorId);
      if (!accounts) issue("review", "unchecked-audience-author", "Источник учёток отсутствует или повреждён; автор изменения состава не проверен.", event.id);
      else if (!actor) issue("error", "missing-audience-author", "Автор изменения состава отсутствует в архиве.", event.id, event.actorId);
      else if (actor.revision < event.actorRevision) issue("error", "audience-author-revision-ahead", "Сохранённая версия автора состава новее его учётки в архиве.", event.id, event.actorId);
      if (cutoff && event.occurredAt > completedAt) issue("error", "audience-event-after-backup", "Состав изменён после завершения архива.", event.id);
      for (const id of event.after.groupIds) {
        await work.step(); work.addText(id);
        if (groups && !groupIds.has(id)) issue(baselineGroupIds ? "error" : "review", baselineGroupIds ? "missing-audience-group" : "unchecked-audience-baseline-group", baselineGroupIds ? "Группа состава отсутствует в архиве и известном каталоге ID." : "Группа состава не найдена в выбранном документе. Полный набор ID первоначального каталога не передан; его значения не подставлялись из живых данных.", event.id, id);
      }
      for (const member of event.after.members) {
        await work.step(); work.addText(member.accountId);
        const account = accountMap.get(member.accountId);
        if (accounts && !account) issue("error", "missing-audience-member", "Участник сохранённой подгруппы отсутствует в архиве.", event.id, member.accountId);
        else if (account && account.revision < member.accountRevision) issue("error", "audience-member-revision-ahead", "Версия выбранного участника новее его учётки в архиве.", event.id, member.accountId);
      }
    }
    const byIdentity = new Map<string, TeachingAudiencesDocument["audiences"]>();
    for (const row of document.audiences) {
      await work.step(); if (row.status !== "active") continue;
      const identity = audienceIdentity(row); work.addText(identity);
      const same = byIdentity.get(identity) ?? [];
      same.push(row); byIdentity.set(identity, same);
    }
    for (const rows of byIdentity.values()) {
      rows.sort((a, b) => { work.check(); return a.startsOn.localeCompare(b.startsOn) || a.id.localeCompare(b.id); });
      let previous: TeachingAudiencesDocument["audiences"][number] | undefined;
      for (const row of rows) {
        await work.step();
        if (previous && audiencePeriodsOverlap(row, previous)) issue("error", "overlapping-audience-identity", "Одинаково названные составы с теми же группами имеют пересекающиеся периоды.", row.id, previous.id);
        if (!previous || row.endsOn > previous.endsOn) previous = row;
      }
    }
    if (document.history.length) issue("review", "unconfirmed-audience-provenance", "Связи проверены по сохранённым ID и версиям. Полномочия автора, происхождение состава и принадлежность студентов на дату занятия требуют отдельного подтверждения; нынешняя роль или группа их не заменяют.");
    if (!groups && document.audiences.length) issue("review", "unchecked-audience-groups", "Каталог групп отсутствует или повреждён. Группы составов не подтверждены.");
    if (!cutoff && document.history.length) issue("review", "unchecked-audience-cutoff", "Время завершения архива не подтверждено; граница истории составов не проверена.");
    await work.step(0); return issues;
  } catch (error) { console.error("Не удалось полностью проверить подгруппы и потоки архива:", error); throw error; }
}
