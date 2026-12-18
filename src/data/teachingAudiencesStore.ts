import { getStudentGroupId } from "../domain/accounts";
import { isAccountActive } from "../domain/accountAccessState";
import { isStudyingStudent } from "../domain/studentEnrollment";
import { getMoscowDateKey, isEducationDate } from "../domain/studentEducationEvent";
import { appendTeachingAudience, audienceIdentity, audiencePeriodsOverlap, audienceVersion, AUDIENCE_LIMITS, normalizeAudienceText } from "../domain/teachingAudiences";
import { queryTeachingAudienceComposition, type AudienceCompositionQuery } from "../domain/teachingAudienceComposition";
import { TEACHING_AUDIENCES_KEY, type AudienceCommand, type AudienceContext, type TeachingAudience } from "../domain/teachingAudienceTypes";
import { readAccountsState, subscribeAccounts } from "./accountStore";
import { readGroupCatalogState, subscribeGroupCatalog } from "./groupCatalogStore";
import { executeAdministrationWrite } from "./administrationWrite";
import { readTeachingAudiencesDocument, subscribeTeachingAudiences, TEACHING_AUDIENCES_CHANGE_EVENT } from "./teachingAudiencesRead";

const sources = (actorId: string) => {
  const accounts = readAccountsState();
  if (accounts.error) throw new Error(accounts.error);
  const actor = accounts.accounts.find(row => row.id === actorId);
  if (!actor || actor.role !== "configurator" || !isAccountActive(actor)) throw new Error("Управление подгруппами и потоками доступно действующему настройщику.");
  const groups = readGroupCatalogState();
  if (groups.error) throw new Error(groups.error);
  const document = readTeachingAudiencesDocument();
  const context: AudienceContext = { actorId, actorRevision: actor.revision, accountsRevision: accounts.revision, groupsRevision: groups.revision, expectedRevision: document.revision };
  return { accounts, groups, document, context };
};
const checkContext = (expected: AudienceContext, current: AudienceContext) => {
  if ((Object.keys(current) as (keyof AudienceContext)[]).some(key => expected[key] !== current[key])) throw new Error("Состав, группы или доступ изменились. Перепроверьте форму; введённые данные сохранены.");
};
export const readTeachingAudienceContext = sources;
export const teachingAudiencesService = {
  async read(actorId: string) {
    try {
      const source = sources(actorId);
      return { context: source.context, audiences: source.document.audiences,
        accountNames: source.accounts.accounts.map(account => ({ id: account.id, name: account.name })),
        groups: source.groups.groups.map(group => ({ id: group.id, name: group.name, active: source.groups.managed.find(row => row.id === group.id)?.status !== "archived" })),
        students: source.accounts.accounts.filter(isStudyingStudent).map(account => ({ id: account.id, revision: account.revision, name: account.name, login: account.login, groupId: getStudentGroupId(account) })),
      };
    } catch (error) { console.error("Не удалось прочитать подгруппы и потоки:", error); throw error; }
  },
  async execute(command: AudienceCommand) {
    const captured = structuredClone(command);
    return executeAdministrationWrite(() => {
      try {
        const source = sources(captured.actorId); checkContext(captured, source.context);
        const before = source.document.audiences.find(row => row.id === captured.audienceId) ?? null;
        if (captured.audienceId && (!before || before.revision !== captured.audienceRevision)) throw new Error("Карточка состава изменилась. Откройте её актуальную версию; ввод сохранён.");
        if (before?.status === "archived") throw new Error("Архивный состав неизменяем. Создайте новый состав на нужный период.");
        const occurredAt = new Date().toISOString(), today = getMoscowDateKey(occurredAt);
        if (occurredAt < (source.document.history.at(-1)?.occurredAt ?? "")) throw new Error("Часы устройства отстают от последнего изменения. Исправьте время и повторите сохранение.");
        const rawReason = captured.type === "save" ? captured.draft?.reason : captured.reason;
        if (typeof rawReason !== "string") throw new Error("Укажите основание изменения состава.");
        const reason = normalizeAudienceText(rawReason);
        if (reason.length < 3 || reason.length > 1000) throw new Error("Основание должно содержать от 3 до 1000 символов.");
        let after: TeachingAudience;
        if (captured.type === "archive") {
          if (!before) throw new Error("Выберите существующий состав.");
          after = { ...before, revision: before.revision + 1, status: "archived" };
        } else {
          const draft = captured.draft;
          if (!draft || !["subgroup", "stream"].includes(draft.kind) || typeof draft.name !== "string" || !Array.isArray(draft.groupIds) || !Array.isArray(draft.memberIds) || [...draft.groupIds, ...draft.memberIds].some(id => typeof id !== "string" || !id.trim())) throw new Error("Проверьте название, вид и состав.");
          if (before && before.kind !== draft.kind) throw new Error("Вид существующего состава не меняется. Создайте отдельную подгруппу или поток.");
          if (!isEducationDate(draft.startsOn) || !isEducationDate(draft.endsOn) || draft.endsOn < draft.startsOn) throw new Error("Укажите корректные даты начала и окончания периода.");
          if (draft.startsOn < today) throw new Error("Прошлый состав не переписывается. Создайте новую версию с началом сегодня или позже.");
          if (before && before.startsOn < today) throw new Error("Период уже начался. Сохраните его историю и создайте отдельный состав на следующий период.");
          const name = normalizeAudienceText(draft.name), groupIds = [...draft.groupIds].sort(), memberIds = [...draft.memberIds].sort();
          if (!name || name.length > 120) throw new Error("Укажите название до 120 символов.");
          if (new Set(groupIds).size !== groupIds.length || groupIds.length > AUDIENCE_LIMITS.groups || groupIds.length < (draft.kind === "stream" ? 2 : 1) || draft.kind === "subgroup" && groupIds.length !== 1) throw new Error("Для подгруппы выберите одну группу, для потока — от двух до ста разных групп.");
          const activeGroups = new Set(source.groups.groups.filter(group => source.groups.managed.find(row => row.id === group.id)?.status !== "archived").map(row => row.id));
          if (groupIds.some(id => !activeGroups.has(id))) throw new Error("Одна из групп недоступна или перенесена в архив. Уточните состав.");
          if (new Set(memberIds).size !== memberIds.length || memberIds.length > AUDIENCE_LIMITS.members || draft.kind === "stream" && memberIds.length !== 0 || draft.kind === "subgroup" && !memberIds.length) throw new Error("Для подгруппы выберите от одного до двух тысяч студентов. У потока состав задаётся группами.");
          const byId = new Map(source.accounts.accounts.map(account => [account.id, account]));
          const members = memberIds.map(accountId => {
            const account = byId.get(accountId), groupId = account && getStudentGroupId(account);
            if (!account || !isStudyingStudent(account) || !groupId || !groupIds.includes(groupId)) throw new Error("Один из студентов больше не учится в выбранной группе. Перепроверьте список; выбор сохранён.");
            return { accountId, accountRevision: account.revision, groupId };
          });
          after = { id: before?.id ?? crypto.randomUUID(), revision: (before?.revision ?? 0) + 1, kind: draft.kind, name, groupIds, members, startsOn: draft.startsOn, endsOn: draft.endsOn, status: "active" };
          if (before && JSON.stringify({ ...before, revision: after.revision }) === JSON.stringify(after)) throw new Error("Состав и параметры не изменились.");
          if (source.document.audiences.some(row => row.id !== after.id && row.status === "active" && audienceIdentity(row) === audienceIdentity(after) && audiencePeriodsOverlap(row, after))) throw new Error("Состав с таким названием и группами уже действует в пересекающемся периоде. Уточните название или даты.");
        }
        const next = appendTeachingAudience(source.document, { id: crypto.randomUUID(), actorId: captured.actorId, actorRevision: captured.actorRevision, occurredAt, action: !before ? "create" : captured.type === "archive" ? "archive" : "update", reason, before, after });
        localStorage.setItem(TEACHING_AUDIENCES_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event(TEACHING_AUDIENCES_CHANGE_EVENT));
        return after;
      } catch (error) {
        console.error("Не удалось изменить подгруппу или поток. Исходные данные сохранены:", error);
        if (error instanceof DOMException && error.name === "QuotaExceededError") throw new Error("Недостаточно места для состава и его истории. Изменения не сохранены.");
        throw error;
      }
    });
  },
  async history(context: AudienceContext, audienceId: string, page: number) {
    try {
      const source = sources(context.actorId); checkContext(context, source.context);
      if (!source.document.audiences.some(row => row.id === audienceId)) throw new Error("Состав недоступен.");
      const events = source.document.history.filter(event => event.after.id === audienceId).reverse(), pages = Math.max(1, Math.ceil(events.length / 20));
      if (!Number.isSafeInteger(page) || page < 1 || page > pages) throw new Error("Выберите корректную страницу истории.");
      return { events: events.slice((page - 1) * 20, page * 20), total: events.length, page, pages };
    } catch (error) { console.error("Не удалось прочитать историю состава:", error); throw error; }
  },
  async composition(context: AudienceContext, audienceId: string, revision: number, query: AudienceCompositionQuery) {
    try {
      const source = sources(context.actorId); checkContext(context, source.context);
      const record = audienceVersion(source.document, audienceId, revision);
      if (!record) throw new Error("Указанная версия состава недоступна.");
      return queryTeachingAudienceComposition(record, source.accounts.accounts, source.accounts.educationEvents, query);
    } catch (error) { console.error("Не удалось проверить состав на дату:", error); throw error; }
  },
  subscribe(listener: () => void) {
    const stops = [subscribeTeachingAudiences(listener), subscribeAccounts(listener), subscribeGroupCatalog(listener)];
    return () => stops.forEach(stop => stop());
  },
};
export type TeachingAudiencesSnapshot = Awaited<ReturnType<typeof teachingAudiencesService.read>>;
