import type { AccountsDocument } from "./accounts";

export type IdentityEvidenceKind = "person-name" | "account-email";
export interface IdentityEvidenceQuery { kind: IdentityEvidenceKind; id: string; page: number }
export interface IdentityEvidenceEntry {
  id: string; actorId: string; recordedAt: string; exactTime: boolean;
  revision?: number; before?: string; after: string;
  externalReference?: { source: string; value: string };
}
export interface IdentityEvidencePage {
  kind: IdentityEvidenceKind; id: string; current: string; revision: number;
  entries: IdentityEvidenceEntry[]; total: number; page: number; pages: number;
  warnings: string[];
}

// A calendar date alone does not establish an audit instant or its time zone.
export const hasIdentityEvidenceInstant = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return false;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return false;
  const offset = value.endsWith("Z") ? 0 : (Number(value.slice(-5, -3)) * 60 + Number(value.slice(-2))) * (value.at(-6) === "-" ? -1 : 1);
  const wall = new Date(time + offset * 60_000);
  return Number.isFinite(wall.getTime()) && wall.toISOString().slice(0, 19) === value.slice(0, 19);
};

/** Reads stored evidence only; never reconstructs intervals from the current value. */
export const queryIdentityEvidence = (state: AccountsDocument, query: IdentityEvidenceQuery): IdentityEvidencePage => {
  if (!["person-name", "account-email"].includes(query.kind) || typeof query.id !== "string" || !query.id
      || !Number.isSafeInteger(query.page) || query.page < 1) throw new Error("Проверьте объект и страницу истории данных.");
  const warnings = new Set<string>();
  if (state.history.length + (state.personHistory?.length ?? 0) > 500_000) throw new Error("Источник истории превышает предел безопасного просмотра. Частичная история не показана.");
  const entries: IdentityEvidenceEntry[] = [];
  const ids = new Set<string>();
  const actors = new Set(state.accounts.map(account => account.id));
  let characters = 0;
  const append = (entry: IdentityEvidenceEntry) => {
    if (ids.has(entry.id)) throw new Error("В истории данных повторяется ID события. Просмотр остановлен.");
    ids.add(entry.id);
    characters += entry.id.length + entry.actorId.length + entry.recordedAt.length + entry.after.length + (entry.before?.length ?? 0)
      + (entry.externalReference?.source.length ?? 0) + (entry.externalReference?.value.length ?? 0);
    if (entries.length >= 100_000 || characters > 8 * 1024 * 1024) throw new Error("История данных превышает предел безопасного просмотра. Частичная история не показана.");
    if (!entry.exactTime) warnings.add("У части событий не сохранён точный момент с часовым поясом.");
    if (!actors.has(entry.actorId)) warnings.add("Автор части событий отсутствует в текущем реестре учётных записей. Его ID сохранён как источник аудита.");
    if (entry.revision === undefined) warnings.add("У части событий не сохранена ревизия карточки. Она не вычислялась по позиции события.");
    const previous = entries.at(-1);
    if (previous && previous.exactTime && entry.exactTime && Date.parse(entry.recordedAt) < Date.parse(previous.recordedAt)) {
      warnings.add("Порядок сохранённых событий расходится с их временем. События показаны в обратном порядке записи.");
    }
    entries.push(entry);
  };
  let current: string, revision: number;
  if (query.kind === "person-name") {
    const person = state.persons?.find(row => row.id === query.id);
    if (!person) throw new Error("Человек не найден. Обновите реестр людей.");
    current = person.name; revision = person.revision;
    for (const event of state.personHistory ?? []) {
      if (event.personId !== query.id) continue;
      // A snapshot without a rename still records the name at this audit event.
      append({ id: event.id, actorId: event.actorId, recordedAt: event.occurredAt,
        exactTime: hasIdentityEvidenceInstant(event.occurredAt), revision: event.snapshot.revision,
        ...(entries.length ? { before: entries.at(-1)!.after } : {}), after: event.snapshot.name,
        ...(event.snapshot.externalReference ? { externalReference: { ...event.snapshot.externalReference } } : {}) });
    }
    if (person.legacyAccountId) warnings.add("Первоначальное ФИО перенесённой карточки не сохранено отдельным снимком человека. Дата создания учётки не определяет начало истории ФИО.");
    if (!entries.length) warnings.add("Есть только текущее ФИО. Датированных снимков человека нет.");
  } else {
    const account = state.accounts.find(row => row.id === query.id);
    if (!account) throw new Error("Учётная запись не найдена. Обновите реестр.");
    current = account.email ?? ""; revision = account.revision;
    for (const event of state.history) {
      if (event.accountId !== query.id) continue;
      const changes = event.changes?.filter(change => change.field === "email") ?? [];
      if (changes.length > 1) throw new Error("Одно событие содержит несколько изменений почты. Просмотр остановлен.");
      const change = changes[0];
      if (!change) continue;
      if (entries.length && entries.at(-1)!.after !== change.before) warnings.add("Между изменениями почты есть разрыв значений. Непрерывная история не подтверждена.");
      if (change.before === change.after) warnings.add("Есть событие почты с одинаковыми прежним и новым значениями.");
      append({ id: event.id, actorId: event.actorId, recordedAt: event.occurredAt,
        exactTime: hasIdentityEvidenceInstant(event.occurredAt), revision: event.accountRevisionAfter,
        before: change.before, after: change.after });
    }
    warnings.add("Почта относится к этой учётной записи. Начальное значение и дата его назначения не восстанавливаются из текущей карточки.");
    if (!entries.length) warnings.add("Сохранённых изменений почты нет. Текущее значение не доказывает отсутствие изменений в прошлом.");
  }
  const latest = entries.at(-1);
  let previousRevision = 0;
  for (const entry of entries) {
    if (entry.revision === undefined) continue;
    if (entry.revision > revision || entry.revision <= previousRevision) warnings.add("Ревизии сохранённых событий расходятся с порядком записи или текущей карточкой.");
    previousRevision = entry.revision;
  }
  if (latest && latest.after !== current) warnings.add("Последнее сохранённое значение расходится с текущей карточкой.");
  const pages = Math.max(1, Math.ceil(entries.length / 20)), page = Math.min(query.page, pages);
  const end = entries.length - (page - 1) * 20;
  return { kind: query.kind, id: query.id, current, revision, total: entries.length, page, pages,
    entries: entries.slice(Math.max(0, end - 20), end).reverse(), warnings: [...warnings] };
};
