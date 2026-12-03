import type { AccountChange, AccountsDocument } from "./accounts";
import { archivedAccountBatchKey, resolveArchivedAccountHistory, type ArchivedAccountHistoryIndex } from "./backupAccountHistory";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";
import { isCanonicalBackupInstant } from "./backupHistoryTime";
import { checkBackupAbort } from "./localBackup";
import type { StudentImportReceipt } from "./studentImportReceipt";

interface CreationAnchor { event: AccountChange; time: number; origin: "manual" | "student-import" }
export interface ArchivedAccountCreations {
  readonly source: AccountsDocument;
  readonly anchors: ReadonlyMap<string, CreationAnchor>;
  readonly issues: ReturnType<typeof createBackupIssueCollector>["issues"];
  readonly summary: string;
}
interface ImportClaim {
  created: number;
  earliestSkip: number;
  uncertainSkip: boolean;
}
const RECEIPT_KEYS = new Set(["id", "fingerprint", "actorId", "createdAt", "sourceRowCount", "created", "skipped"]);
const CREATED_KEYS = new Set(["line", "accountId", "studentNumber"]);
const SKIPPED_KEYS = new Set(["line", "accountId"]);

/** Matches internal account creation only; receipts never prove a person's identity or the creator's authority. */
export async function indexArchivedAccountCreations(document: AccountsDocument, signal?: AbortSignal, index?: ArchivedAccountHistoryIndex): Promise<ArchivedAccountCreations> {
  const work = createBackupInspectionWork("источников создания учёток", signal), { issues, add } = createBackupIssueCollector("источникам создания учёток");
  try {
    await work.step(0); work.assertRecords(document.accounts.length); work.assertRecords(document.history.length);
    const history = await resolveArchivedAccountHistory(document.history, signal, index), imports = document.studentImports ?? [];
    work.assertRecords(imports.length);
    const accounts = new Map<string, AccountsDocument["accounts"][number]>(), candidates = new Map<string, { first: AccountChange; creation?: AccountChange; count: number }>();
    const claims = new Map<string, ImportClaim>(), receiptIds = new Map<string, number>(), fingerprints = new Map<string, number>();
    const supported = new Map<StudentImportReceipt, boolean>(), supportedRows = new Set<object>();
    const anchors = new Map<string, CreationAnchor>();
    const knownKeys = async (value: object, allowed: ReadonlySet<string>) => {
      let known = true;
      for (const key of Object.keys(value)) { await work.step(); work.addText(key); if (!allowed.has(key)) known = false; }
      return known;
    };
    const note = (receipt: StudentImportReceipt, row: StudentImportReceipt["created"][number], level: "error" | "review", code: string, message: string) => add({ kind: "accounts", level, code, recordId: JSON.stringify(["student-import", receipt.id, row.line, row.accountId]), referenceId: row.accountId, message });
    for (const account of document.accounts) { await work.step(); work.addText(account.id); accounts.set(account.id, account); }
    for (const event of document.history) {
      await work.step();
      let candidate = candidates.get(event.accountId);
      if (!candidate) { work.addText(event.accountId); candidate = { first: event, count: 0 }; candidates.set(event.accountId, candidate); }
      if (event.action === "created") { candidate.count++; candidate.creation ??= event; }
    }
    let sourceRows = 0, created = 0, matched = 0, skipped = 0, imported = 0;
    for (const receipt of imports) {
      await work.step(); work.addText(receipt.id); work.addText(receipt.fingerprint);
      receiptIds.set(receipt.id, (receiptIds.get(receipt.id) ?? 0) + 1);
      fingerprints.set(receipt.fingerprint, (fingerprints.get(receipt.fingerprint) ?? 0) + 1);
      const receiptSupported = await knownKeys(receipt, RECEIPT_KEYS);
      supported.set(receipt, receiptSupported);
      for (const row of receipt.created) {
        work.assertRecords(++sourceRows); await work.step(); created++;
        if (await knownKeys(row, CREATED_KEYS)) supportedRows.add(row);
        const claim = claims.get(row.accountId) ?? { created: 0, earliestSkip: Infinity, uncertainSkip: false };
        if (!claims.has(row.accountId)) work.addText(row.accountId);
        claim.created++; claims.set(row.accountId, claim);
      }
      for (const row of receipt.skipped) {
        work.assertRecords(++sourceRows); await work.step(); skipped++;
        const rowSupported = await knownKeys(row, SKIPPED_KEYS), claim = claims.get(row.accountId) ?? { created: 0, earliestSkip: Infinity, uncertainSkip: false };
        if (!claims.has(row.accountId)) work.addText(row.accountId);
        if (!receiptSupported || !rowSupported || !isCanonicalBackupInstant(receipt.createdAt)) claim.uncertainSkip = true;
        else claim.earliestSkip = Math.min(claim.earliestSkip, Date.parse(receipt.createdAt));
        claims.set(row.accountId, claim);
      }
    }
    const creationStart = (accountId: string) => {
      work.check();
      const account = accounts.get(accountId), candidate = candidates.get(accountId), event = candidate?.creation;
      if (!account || !candidate || !event || candidate.count !== 1 || candidate.first !== event || !event.id.trim() || history.idCounts.get(event.id) !== 1 || event.previousRole !== null || !isCanonicalBackupInstant(account.createdAt ?? "") || !isCanonicalBackupInstant(event.occurredAt) || account.createdAt !== event.occurredAt) return undefined;
      return { account, event, time: Date.parse(event.occurredAt) };
    };
    // A skipped row asserts prior existence. Uncertain or earlier evidence must not be erased by a later creation claim.
    const priorExistence = (accountId: string, time: number) => {
      work.check(); const claim = claims.get(accountId);
      return claim?.uncertainSkip ? "uncertain" : claim && claim.earliestSkip < time ? "earlier" : undefined;
    };
    for (const account of document.accounts) {
      await work.step(); const start = creationStart(account.id), claim = claims.get(account.id);
      if (!start || start.event.importBatchId !== undefined || claim?.created) continue;
      const previous = priorExistence(account.id, start.time);
      if (previous) {
        add({ kind: "accounts", level: previous === "earlier" ? "error" : "review", code: previous === "earlier" ? "student-import-skip-before-account-creation" : "unconfirmed-account-creation-import-skip", recordId: start.event.id, referenceId: account.id, message: "Пропущенная существующая строка импорта указывает на более раннее или неопределённое существование учётки. Позднее событие создания не принято за подтверждённое начало её истории." });
        continue;
      }
      anchors.set(account.id, { event: start.event, time: start.time, origin: "manual" });
    }
    for (const receipt of imports) {
      for (const row of receipt.created) {
        await work.step();
        const rows = history.imports.get(archivedAccountBatchKey(receipt.id, row.accountId)) ?? [];
        if (!rows.length) { note(receipt, row, "review", "missing-student-import-audit", "У созданной строки импорта нет связанной записи аудита. Событие не достраивалось из квитанции или текущей учётки."); continue; }
        const audit = rows[0];
        if (rows.length !== 1 || !audit.id.trim() || history.idCounts.get(audit.id) !== 1) {
          note(receipt, row, "review", "ambiguous-student-import-audit", "Созданная строка импорта не имеет единственной записи аудита с однозначным ID. Записи не объединялись и не выбирались по приоритету."); continue;
        }
        if (audit.action !== "created" || audit.previousRole !== null || audit.nextRole !== "student" || audit.actorId !== receipt.actorId) {
          note(receipt, row, "error", "student-import-audit-conflict", "Тип действия, роли или заявленный автор аудита расходятся с созданием студента в квитанции импорта. Текущая роль автора не подставлялась вместо истории."); continue;
        }
        matched++;
        if (!supported.get(receipt) || !supportedRows.has(row)) {
          note(receipt, row, "review", "unsupported-student-import-creation-fields", "Дополнительные поля квитанции или созданной строки не имеют подтверждённой семантики. Источник не использован для установления начала учётки."); continue;
        }
        if (claims.get(row.accountId)?.created !== 1 || receiptIds.get(receipt.id) !== 1 || fingerprints.get(receipt.fingerprint) !== 1) {
          note(receipt, row, "review", "ambiguous-student-import-creation-claim", "Создание учётки заявлено неоднозначными пакетами или строками. Приоритет квитанции не выбирался и повторный ID не принят за новую учётку."); continue;
        }
        const account = accounts.get(row.accountId), record = account?.studentRecord;
        if (!account || !record || record.number !== row.studentNumber) {
          note(receipt, row, "error", "student-import-creation-record-conflict", "Квитанция не соединяется с зачеткой указанной учётки. Значения номера не включены в замечание и не исправлялись."); continue;
        }
        if (![receipt.createdAt, audit.occurredAt, account.createdAt ?? "", record.issuedAt].every(isCanonicalBackupInstant)) {
          note(receipt, row, "review", "unconfirmed-student-import-creation-instant", "Квитанция, аудит, создание учётки или выдача зачетки не имеют точного канонического момента. Условная полночь не использована как начало истории."); continue;
        }
        if (receipt.createdAt !== audit.occurredAt || account.createdAt !== receipt.createdAt || record.issuedAt !== receipt.createdAt) {
          note(receipt, row, "error", "student-import-creation-time-conflict", "Точные даты квитанции, события создания, учётки и выдачи зачетки не совпадают, хотя импорт сохраняет один момент. Начало учётки не подтверждено."); continue;
        }
        const start = creationStart(row.accountId);
        if (!start || start.event !== audit) {
          note(receipt, row, "review", "unconfirmed-student-import-creation-start", "Связанное создание не является единственным первым событием учётки. Ранняя история и повторное создание ID не заменены квитанцией импорта."); continue;
        }
        const previous = priorExistence(row.accountId, start.time);
        if (previous) {
          note(receipt, row, previous === "earlier" ? "error" : "review", previous === "earlier" ? "student-import-skip-before-account-creation" : "unconfirmed-account-creation-import-skip", "Другая квитанция указывает на более раннее или неопределённое существование пропущенной учётки. Заявленное создание не принято за начало истории."); continue;
        }
        anchors.set(row.accountId, { event: audit, time: start.time, origin: "student-import" }); imported++;
      }
    }
    checkBackupAbort(signal);
    return { source: document, anchors, issues, summary: imports.length ? `Пакетов импорта студентов: ${imports.length}; созданных строк: ${created}; согласовано с типом/автором аудита: ${matched}; подтверждено внутренних начал учёток: ${imported}; пропущенных существующих строк: ${skipped}. Сверены квитанция, единственное первое событие, точные даты и зачетка. Это внутренняя согласованность; подлинность CSV, личность человека, исторический состав и полномочия автора не подтверждены.` : "" };
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось проверить источники создания внутренних учётных записей:", error);
    throw error;
  }
}

export function resolveArchivedAccountCreations(document: AccountsDocument, signal?: AbortSignal, history?: ArchivedAccountHistoryIndex, prepared?: ArchivedAccountCreations) {
  checkBackupAbort(signal);
  if (history && history.source !== document.history || prepared && prepared.source !== document) throw new Error("Источники создания относятся к другому полному документу. Повторите проверку.");
  return prepared ? Promise.resolve(prepared) : indexArchivedAccountCreations(document, signal, history);
}
