import type { JournalChange } from "../data/journalStore";

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === "string" && Boolean(value.trim());
const attendance = (value: unknown) => typeof value === "string" && ["unmarked", "present", "sick", "absent"].includes(value);
const grade = (value: unknown) => value === null || (typeof value === "number" && [2, 3, 4, 5].includes(value));
const cell = (value: unknown) => value === null || typeof value === "string" || (typeof value === "number" && Number.isFinite(value));
const validActor = (value: unknown) => isRecord(value) && nonempty(value.id) && typeof value.name === "string"
  && (value.role === undefined || ["student", "teacher", "configurator"].includes(value.role as string))
  && (value.memberships === undefined || (Array.isArray(value.memberships) && value.memberships.every((membership: unknown) => isRecord(membership)
    && nonempty(membership.subjectId) && Array.isArray(membership.groupIds) && membership.groupIds.every(nonempty))));

export const journalRowsValue = (parsed: unknown) => isRecord(parsed) && parsed.version === 2 ? parsed.students : parsed;
export const validateJournalRows = (parsed: unknown): unknown[] => {
  const rows = journalRowsValue(parsed);
  if (!Array.isArray(rows) || !rows.every((row: unknown) => isRecord(row) && nonempty(row.id) && typeof row.name === "string"
    && isRecord(row.attendance) && Object.entries(row.attendance).every(([key, value]) => nonempty(key) && attendance(value))
    && isRecord(row.grades) && Object.entries(row.grades).every(([key, value]) => nonempty(key) && grade(value)))) {
    throw new Error("Не читается схема журнала: поддерживаются массив студентов и документ версии 2 с корректными отметками и оценками.");
  }
  return rows;
};

export const validateJournalHistory = (rows: unknown): JournalChange[] => {
  if (!Array.isArray(rows) || !rows.every((row: unknown) => isRecord(row) && nonempty(row.id)
    && typeof row.changedAt === "string" && Number.isFinite(Date.parse(row.changedAt))
    && nonempty(row.studentId) && typeof row.studentName === "string"
    && (row.lessonId === undefined || nonempty(row.lessonId))
    && ["attendance", "grade", "roster", "demo"].includes(row.field as string)
    && cell(row.previousValue) && cell(row.nextValue) && validActor(row.actor))) {
    throw new Error("Не читается схема истории журнала: проверьте ID, даты, автора и поля изменений. Повреждённые события не отбрасывались.");
  }
  return rows as JournalChange[];
};

export const decodeBackupJournalRows = (raw: string) => validateJournalRows(JSON.parse(raw));
export const decodeBackupJournalHistory = (raw: string) => validateJournalHistory(JSON.parse(raw));
