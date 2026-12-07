import { BACKUP_DATABASES, BACKUP_LIMITS, checkBackupAbort, createBackupBudget, type AdministrativeBackup, type BackupStoreMetadata } from "../domain/localBackup";
import { canonicalBackupValue, validateAdministrativeBackup } from "../domain/localBackupValidation";
import { capturePortalStorage, createBrowserBackupDependencies, type BackupCommand, type BackupDependencies } from "./localBackupService";
import { inspectBackupDocuments, type BackupDocumentReview } from "../domain/localBackupDocuments";
import type { BackupDifference, BackupDifferenceKind, BackupDifferenceReference } from "../domain/backupComparison";
import { compareBackupPlannerRecords, type BackupPlannerComparison } from "../domain/backupPlannerComparison";
import { compareBackupCatalogRecords, type BackupCatalogComparison } from "../domain/backupCatalogComparison";
import { compareBackupAccountRecords, type BackupAccountComparison } from "../domain/backupAccountComparison";
import { compareBackupLearningRecords, type BackupLearningComparison } from "../domain/backupLearningComparison";
import { compareBackupScheduleRecords, type BackupScheduleComparison } from "../domain/backupScheduleComparison";
import { compareBackupJournalRecords, compareBackupJournalSnapshotRecords, type BackupJournalComparison, type BackupJournalSnapshotComparison } from "../domain/backupJournalComparison";
import { bindBackupInspectionPreview, releaseBackupInspectionPreview } from "./localBackupConflictPreviewService";
import { compareBackupNotificationRecords, type BackupNotificationComparison } from "../domain/backupNotificationComparison";
import { compareBackupFileDifference, type BackupFileDifferenceDetails } from "../domain/backupFileDifference";
import { createBackupMaterialAreaComparison } from "../domain/backupMaterialAreaComparison";
import { compareBackupAssessmentRecords, type BackupAssessmentComparison } from "../domain/backupAssessmentComparison";
import { compareBackupScheduleCatalogRecords, type BackupScheduleCatalogComparison } from "../domain/backupScheduleCatalogComparison";
import { compareBackupAcademicRecords, type BackupAcademicComparison } from "../domain/backupAcademicComparison";
import { compareBackupRegistryRecords, type BackupRegistryComparison } from "../domain/backupRegistryComparison";
import { assertCompleteBackupDocumentReview } from "../domain/backupDocumentReviewIntegrity";
import { captureBackupDatabaseSnapshot, fingerprintBackupDatabaseSnapshot } from "./localBackupDatabaseSnapshot";
export type { BackupDifference, BackupDifferenceKind } from "../domain/backupComparison";

export interface BackupInspection {
  actor: { id: string; revision: number };
  filename: string; source: AdministrativeBackup["source"]; completedAt: string; inspectedAt: string; sha256: string;
  totals: AdministrativeBackup["totals"]; warnings: string[]; documents: BackupDocumentReview;
  comparison: { same: number; new: number; different: number; currentOnly: number; schema: number; differences: BackupDifference[] };
  plannerComparison?: BackupPlannerComparison;
  catalogComparison?: BackupCatalogComparison;
  accountComparison?: BackupAccountComparison;
  learningComparison?: BackupLearningComparison;
  scheduleComparison?: BackupScheduleComparison;
  journalComparison?: BackupJournalComparison;
  journalSnapshotComparison?: BackupJournalSnapshotComparison;
  notificationComparison?: BackupNotificationComparison;
  assessmentComparison?: BackupAssessmentComparison;
  scheduleCatalogComparison?: BackupScheduleCatalogComparison;
  academicComparison?: BackupAcademicComparison;
  registryComparison?: BackupRegistryComparison;
}
export interface BackupInspectionCommand extends BackupCommand { file: File }
const areaNames: Record<string, string> = {
  "bi-university-cabinet": "Материалы", "bi-university-message-files": "Вложения сообщений", "bi-university-learning-files": "Файлы заданий и ответов",
};
const schemaKey = (store: BackupStoreMetadata) => JSON.stringify({ keyPath: store.keyPath, autoIncrement: store.autoIncrement, indexes: [...store.indexes].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0).map((index) => [index.name, index.keyPath, index.unique, index.multiEntry]) });
const databaseInventory = (databases: Awaited<ReturnType<BackupDependencies["listDatabases"]>>) => JSON.stringify(BACKUP_DATABASES.map(({ name }) => {
  const database = databases.find(item => item.name === name);
  return [name, database !== undefined, database?.version ?? null];
}));
const recordLabel = (key: AdministrativeBackup["databases"][number]["stores"][number]["records"][number]["key"]) => key.type === "string" ? key.value : canonicalBackupValue(key);

export const createBackupInspectionService = (dependencies: BackupDependencies) => {
  let previous: BackupInspection | null = null, generation = 0;
  return {
  async inspect(command: BackupInspectionCommand): Promise<BackupInspection> {
    const currentGeneration = ++generation; releaseBackupInspectionPreview(previous); previous = null;
    try {
      checkBackupAbort(command.signal); dependencies.authorize(command);
      if (!command.file.size || command.file.size > BACKUP_LIMITS.archiveBytes) throw new Error("Выберите непустой архив JSON размером не более 128 МиБ.");
      command.onProgress?.("Читаем и проверяем файл…");
      const bytes = await command.file.arrayBuffer(); checkBackupAbort(command.signal);
      let parsed: unknown;
      try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
      catch { throw new Error("Не удалось прочитать JSON в кодировке UTF-8. Выберите исходный файл резервной копии."); }
      const archive = await validateAdministrativeBackup(parsed, command.signal);
      dependencies.authorize(command);
      if (typeof crypto === "undefined" || typeof crypto.subtle?.digest !== "function") throw new Error("Браузеру недоступно вычисление отпечатка файла. Проверка архива остановлена; исходные данные не изменены.");
      const digest = await crypto.subtle.digest("SHA-256", bytes); checkBackupAbort(command.signal);
      const sha256 = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
      command.onProgress?.("Проверяем документы и учебные ссылки архива…");
      const documents = await inspectBackupDocuments(archive, command.actorId, dependencies.documentBaseline, command.signal);
      assertCompleteBackupDocumentReview(documents);
      dependencies.authorize(command);
      const warnings = ["Результаты проверки поддерживаемых документов, ссылок, материалов, учебных файлов и вложений переписки указаны отдельно. Внутренние схемы остальных записей, подлинность заявленных владельцев, права участников и возможность восстановления ещё не подтверждены.", "Архив не подписан: совпадение формата и отпечаток файла не подтверждают его автора и подлинность."];
      if (archive.source.origin !== dependencies.origin || archive.source.basePath !== dependencies.basePath) warnings.push("Архив создан по другому адресу портала. Совпадение ID между разными установками требует отдельной проверки.");
      for (const entry of archive.localStorage) {
        if (!["bi-university-theme", "bi-university-demo-account", "bi-university-demo-role", "bi-university-planner-view"].includes(entry.key) && !entry.key.startsWith("bi-university-schedule-view:")) {
          try { JSON.parse(entry.raw); } catch { warnings.push("В архиве есть исходные строки, которые не читаются как JSON. Они сохранены без исправлений; восстановление потребует проверки."); break; }
        }
      }
      const comparison: BackupInspection["comparison"] = { same: 0, new: 0, different: 0, currentOnly: 0, schema: 0, differences: [] };
      const difference = (kind: BackupDifferenceKind, area: string, id: string, reference: BackupDifferenceReference, fileDifference?: BackupFileDifferenceDetails) => {
        if (kind === "current-only") comparison.currentOnly++; else comparison[kind]++;
        comparison.differences.push({ kind, area, id, reference, ...(fileDifference ? { fileDifference } : {}) });
      };
      command.onProgress?.("Сравниваем сохранённые записи…");
      const before = capturePortalStorage(dependencies.storage); const current = new Map(before.map((entry) => [entry.key, entry.raw]));
      const plannerComparison = await compareBackupPlannerRecords(archive.localStorage, before, command.signal);
      const catalogComparison = await compareBackupCatalogRecords(archive.localStorage, before, command.signal);
      const accountComparison = await compareBackupAccountRecords(archive.localStorage, before, command.signal);
      const learningComparison = await compareBackupLearningRecords(archive.localStorage, before, command.signal);
      const scheduleComparison = await compareBackupScheduleRecords(archive.localStorage, before, command.signal);
      const scheduleCatalogComparison = await compareBackupScheduleCatalogRecords(archive.localStorage, before, command.signal);
      const academicComparison = await compareBackupAcademicRecords(archive.localStorage, before, command.signal);
      const registryComparison = await compareBackupRegistryRecords(archive.localStorage, before, command.signal);
      const journalComparison = await compareBackupJournalRecords(archive.localStorage, before, command.signal);
      const journalSnapshotComparison = await compareBackupJournalSnapshotRecords(archive.localStorage, before, command.signal);
      const notificationComparison = await compareBackupNotificationRecords(archive.localStorage, before, command.signal);
      const assessmentComparison = await compareBackupAssessmentRecords(archive.localStorage, before, command.signal);
      dependencies.authorize(command);
      for (const entry of archive.localStorage) {
        if (!current.has(entry.key)) difference("new", "Локальные данные", entry.key, { storage: "localStorage", key: entry.key });
        else if (current.get(entry.key) !== entry.raw) difference("different", "Локальные данные", entry.key, { storage: "localStorage", key: entry.key });
        else comparison.same++;
        current.delete(entry.key);
      }
      for (const key of current.keys()) difference("current-only", "Локальные данные", key, { storage: "localStorage", key });
      const available = await dependencies.listDatabases(); const budget = createBackupBudget(), fileSnapshots = new Map<string, string>();
      let comparedRecords = 0;
      let materialAreas: Awaited<ReturnType<typeof createBackupMaterialAreaComparison>> | undefined;
      for (const source of BACKUP_DATABASES) {
        checkBackupAbort(command.signal);
        command.onProgress?.(`Сравниваем вложения: ${BACKUP_DATABASES.indexOf(source) + 1} из ${BACKUP_DATABASES.length}…`);
        const archived = archive.databases.find((database) => database.name === source.name)!;
        const raw = available.some((database) => database.name === source.name) ? await dependencies.readDatabase(source.name, source.store, command.signal) : { name: source.name, version: null, capturedAt: new Date().toISOString(), stores: [] };
        const { database: live, fingerprint } = await captureBackupDatabaseSnapshot(raw, budget, command.signal);
        fileSnapshots.set(source.name, fingerprint);
        if (archived.version !== live.version) difference("schema", areaNames[source.name], "Версия или наличие базы данных отличаются", { storage: "schema", database: source.name });
        const archiveStores = new Map(archived.stores.map((store) => [store.name, store]));
        for (const store of live.stores) {
          const archivedStore = archiveStores.get(store.name); archiveStores.delete(store.name);
          const area = `${areaNames[source.name]} · ${store.name}`;
          if (!archivedStore || schemaKey(store) !== schemaKey(archivedStore)) difference("schema", area, "Структура хранилища отличается", { storage: "schema", database: source.name, store: store.name });
          const archiveRecords = new Map((archivedStore?.records ?? []).map((record) => [canonicalBackupValue(record.key), record]));
          for (const record of store.records) {
            if (++comparedRecords % 128 === 0) { await new Promise<void>((resolve) => setTimeout(resolve, 0)); checkBackupAbort(command.signal); }
            const key = record.key;
            const encodedKey = canonicalBackupValue(key); const original = archiveRecords.get(encodedKey); archiveRecords.delete(encodedKey);
            const reference: BackupDifferenceReference = { storage: "indexedDB", database: source.name, store: store.name, key };
            if (!original) difference("current-only", area, recordLabel(key), reference);
            else {
              const value = record.value;
              if (canonicalBackupValue(value) === canonicalBackupValue(original.value)) comparison.same++;
              else {
                const fileDifference = await compareBackupFileDifference(
                  { database: source.name, version: archived.version, store: archivedStore!, key: original.key, value: original.value },
                  { database: source.name, version: live.version, store, key, value }, command.signal,
                );
                if (fileDifference && source.name === "bi-university-cabinet" && store.name === "teacher-files") {
                  materialAreas ??= await createBackupMaterialAreaComparison(archive.localStorage, before, command.signal);
                  fileDifference.materialArea = await materialAreas.compare(original.value, value, fileDifference.issues.filter(issue => issue.reason !== "unknown-fields").map(issue => issue.source));
                }
                difference("different", area, recordLabel(key), reference, fileDifference);
              }
            }
          }
          for (const record of archiveRecords.values()) difference("new", area, recordLabel(record.key), { storage: "indexedDB", database: source.name, store: store.name, key: record.key });
        }
        for (const store of archiveStores.values()) {
          const area = `${areaNames[source.name]} · ${store.name}`;
          difference("schema", area, "Хранилище есть только в архиве", { storage: "schema", database: source.name, store: store.name });
          for (const record of store.records) difference("new", area, recordLabel(record.key), { storage: "indexedDB", database: source.name, store: store.name, key: record.key });
        }
      }
      command.onProgress?.("Проверяем актуальность файловых данных…");
      const currentFiles = await dependencies.listDatabases(), freshnessBudget = createBackupBudget();
      for (const source of BACKUP_DATABASES) {
        checkBackupAbort(command.signal); dependencies.authorize(command);
        const raw = currentFiles.some(database => database.name === source.name) ? await dependencies.readDatabase(source.name, source.store, command.signal) : { name: source.name, version: null, capturedAt: new Date().toISOString(), stores: [] };
        const fingerprint = await fingerprintBackupDatabaseSnapshot(raw, freshnessBudget, command.signal);
        if (fileSnapshots.get(source.name) !== fingerprint) throw new Error("Текущие файлы или схема хранилища изменились во время сравнения. Проверьте архив заново.");
      }
      const latest = await dependencies.listDatabases(); checkBackupAbort(command.signal); dependencies.authorize(command);
      if (JSON.stringify(before) !== JSON.stringify(capturePortalStorage(dependencies.storage)) || databaseInventory(available) !== databaseInventory(latest)) throw new Error("Текущие данные изменились во время сравнения. Завершите редактирование в других вкладках и повторите проверку.");
      warnings.push("Файловые базы повторно сверены отдельными чтениями. Это не общий атомарный снимок: перед будущим применением потребуется новая проверка всех источников.");
      const inspection: BackupInspection = { actor: { id: command.actorId, revision: command.actorRevision }, filename: command.file.name, source: archive.source, completedAt: archive.completedAt, inspectedAt: new Date().toISOString(), sha256, totals: archive.totals, warnings, documents, comparison, plannerComparison, catalogComparison, accountComparison, learningComparison, scheduleComparison, scheduleCatalogComparison, academicComparison, registryComparison, journalComparison, journalSnapshotComparison, notificationComparison, assessmentComparison };
      if (currentGeneration !== generation) throw new DOMException("Проверка заменена новым файлом.", "AbortError");
      bindBackupInspectionPreview(inspection, command.file, before, fileSnapshots);
      previous = inspection;
      return inspection;
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) console.error("Не удалось проверить резервную копию портала:", error);
      throw error;
    }
  },
  };
};
export const backupInspectionService = { inspect: (command: BackupInspectionCommand) => createBackupInspectionService(createBrowserBackupDependencies()).inspect(command) };
