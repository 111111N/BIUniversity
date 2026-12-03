import { BACKUP_LIMITS, checkBackupAbort, type AdministrativeBackup } from "./localBackup";
import type { BackupDocumentCheck } from "./localBackupDocuments";
import { getPlannerStorageOwner, PLANNER_STORAGE_KEY } from "./plannerStorage";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";

export const BACKUP_PLANNER_DOCUMENTS = { planners: { key: PLANNER_STORAGE_KEY, prefix: PLANNER_STORAGE_KEY, label: "Планировщики" } } as const;
export const isBackupPlannerKey = (key: string) => key.startsWith(PLANNER_STORAGE_KEY);
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const date = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
class PlannerInspectionLimitError extends Error {}

const decodePlannerDocument = (raw: string, chargeRows?: (count: number) => void): Record<string, unknown>[] => {
  const rows: unknown = JSON.parse(raw);
  if (Array.isArray(rows)) chargeRows?.(rows.length);
  if (!Array.isArray(rows) || !rows.every((row: unknown) => isRecord(row) && typeof row.id === "string" && Boolean(row.id.trim())
    && typeof row.title === "string" && date(row.createdAt)
    && (row.text === undefined || typeof row.text === "string")
    && (row.startAt === undefined || date(row.startAt)) && (row.endAt === undefined || date(row.endAt))
    && (row.completed === undefined || typeof row.completed === "boolean")
    && (row.priority === undefined || ["low", "medium", "high"].includes(row.priority as string))
    && (row.category === undefined || ["study", "personal"].includes(row.category as string)))) {
    throw new Error("Не читается схема задач планировщика: проверьте ID, текстовые поля, даты, состояние выполнения, приоритет и категорию. Записи не исправлялись и не отбрасывались.");
  }
  if (new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error("В списке задач планировщика повторяются ID. Задачи не объединялись и не удалялись.");
  return rows;
};

export const decodePlannerBackupNotes = (raw: string) => decodePlannerDocument(raw);

/** Archive ownership is checked only against archived accounts, regardless of their current role/status. */
export const inspectBackupPlanners = async (entries: Readonly<AdministrativeBackup["localStorage"]>, accountIds?: ReadonlySet<string>, signal?: AbortSignal, completedAt?: string) => {
  try {
    const { issues, add: addIssue } = createBackupIssueCollector("планировщикам");
    const work = createBackupInspectionWork("планировщиков", signal), cutoff = Date.parse(completedAt ?? "");
    let documents = 0, invalid = 0, records = 0, scannedRows = 0, inputBytes = 0;
    const chargeRows = (count: number) => {
      try { scannedRows += count; work.assertRecords(scannedRows); work.check(count * 2); }
      catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        throw new PlannerInspectionLimitError(error instanceof Error ? error.message : "Превышен объём проверки планировщиков. Частичный результат не создан.");
      }
    };
    checkBackupAbort(signal);
    for (const entry of entries) {
      await work.step();
      if (!isBackupPlannerKey(entry.key)) continue;
      inputBytes += (entry.key.length + entry.raw.length) * 2;
      if (inputBytes > BACKUP_LIMITS.textBytes) throw new Error("Источники планировщиков превышают лимит 16 МиБ. Частичный результат не создан.");
      documents++;
      const owner = getPlannerStorageOwner(entry.key);
      if (owner === undefined) {
        invalid++;
        addIssue({ kind: "planners", level: "error", code: "unsupported-planner-key", referenceId: entry.key, message: "Ключ планировщика не соответствует текущему формату или неоднозначно задаёт владельца. Список не переименован и не объединён с другим." });
        continue;
      }
      if (!accountIds) addIssue({ kind: "planners", level: "review", code: "unchecked-planner-owner", referenceId: entry.key, message: "Владелец планировщика не проверен: учётные записи отсутствуют или не читаются в архиве. Учётки браузера не подставлялись." });
      else if (!accountIds.has(owner)) addIssue({ kind: "planners", level: "error", code: "missing-planner-owner", referenceId: entry.key, message: "В архиве нет учётной записи владельца этого планировщика. Задачи не переданы другому пользователю." });
      let notes: Record<string, unknown>[];
      try { notes = decodePlannerDocument(entry.raw, chargeRows); }
      catch (error) {
        checkBackupAbort(signal);
        if (error instanceof PlannerInspectionLimitError) throw error;
        invalid++;
        addIssue({ kind: "planners", level: "error", code: "invalid-planner-document", referenceId: entry.key,
          message: error instanceof SyntaxError ? "Некорректный JSON списка задач. Исходный текст не включён в отчёт." : error instanceof Error ? error.message : "Не удалось проверить список задач планировщика.",
        });
        continue;
      }
      records += notes.length;
      for (const note of notes) {
        await work.step();
        if (Number.isFinite(cutoff) && Date.parse(note.createdAt as string) > cutoff) addIssue({ kind: "planners", level: "error", code: "planner-created-after-cutoff", referenceId: entry.key, recordId: note.id as string, message: "Время создания задачи позже границы проверки набора. Будущая дата начала или окончания задачи сама по себе допустима; запись не изменялась." });
        if (date(note.startAt) && date(note.endAt) && Date.parse(note.endAt) <= Date.parse(note.startAt)) addIssue({
          kind: "planners", level: "error", code: "invalid-planner-interval", referenceId: entry.key, recordId: note.id as string,
          message: "Время окончания задачи не позже времени начала. Даты не изменены.",
        });
      }
    }
    checkBackupAbort(signal);
    if (documents && completedAt !== undefined && !Number.isFinite(cutoff)) addIssue({ kind: "planners", level: "review", code: "unchecked-planner-cutoff", message: "Граница времени для проверки создания задач не подтверждена. Время устройства не подставлялось." });
    const checks: BackupDocumentCheck[] = [{ kind: "planners", key: PLANNER_STORAGE_KEY, label: BACKUP_PLANNER_DOCUMENTS.planners.label, documents,
      status: !documents ? "absent" : invalid ? "invalid" : "valid", ...(documents && !invalid ? { records } : {}),
      message: !documents ? "Сохранённых списков планировщика нет в архиве. Демонстрационные задачи не подставляются."
        : `Списков: ${documents}; прочитано: ${documents - invalid}; не читается: ${invalid}. Структура задач и владельцы проверяются отдельно; замечания не изменяют задачи.`,
    }];
    return { checks, issues };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    console.error("Не удалось завершить ограниченную проверку планировщиков архива:", error);
    throw error;
  }
};
