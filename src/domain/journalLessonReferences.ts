import type { ManagedScheduleSnapshot } from "./scheduleManagement";
import type { JournalTeachingArea } from "./journalTeachingArea";
import { checkBackupAbort } from "./localBackup";
import { createBackupFindingCollector, createBackupInspectionWork } from "./backupIssueCollector";

type LessonStatus = "matched" | "unchecked-area" | "legacy" | "unavailable" | "draft-only" | "missing" | "foreign-area";
export interface JournalLessonReference { lessonId: string; recordId: string }
interface LessonFinding { level: "review"; code: string; message: string; recordId?: string }

/** Retained schedule entries, including cancelled/rescheduled ones, define archived lesson identities. */
export const createArchivedJournalLessonIndex = async (schedule: ManagedScheduleSnapshot | undefined, signal?: AbortSignal) => {
  try {
    const lessons = new Map<string, Map<string, Set<string>>>(); const draftIds = new Set<string>();
    const work = createBackupInspectionWork("индекса занятий журнала", signal);
    let records = schedule?.journal.length ?? 0;
    checkBackupAbort(signal); work.assertRecords(records); work.assertRecords(schedule?.drafts.length ?? 0);
    const step = work.step;
    for (const lesson of schedule?.journal ?? []) {
      await step();
      work.addText(lesson.id); work.addText(lesson.subjectId); work.addText(lesson.groupId);
      let subjects = lessons.get(lesson.id);
      if (!subjects) { subjects = new Map(); lessons.set(lesson.id, subjects); }
      let groups = subjects.get(lesson.subjectId);
      if (!groups) { groups = new Set(); subjects.set(lesson.subjectId, groups); }
      groups.add(lesson.groupId);
    }
    for (const week of schedule?.drafts ?? []) {
      await step();
      records += week.lessons.length; work.assertRecords(records);
      for (const lesson of week.lessons) { await step(); work.addText(lesson.id); draftIds.add(lesson.id); }
    }
    checkBackupAbort(signal);
    return {
      resolve(lessonId: string, area: JournalTeachingArea): LessonStatus {
        work.check(); work.addText(lessonId);
        if (area.status !== "matched") return "unchecked-area";
        if (!lessonId.startsWith("managed:")) return "legacy";
        if (!schedule) return "unavailable";
        const subjects = lessons.get(lessonId);
        if (subjects?.get(area.subjectId)?.has(area.groupId)) return "matched";
        if (subjects) return "foreign-area";
        return draftIds.has(lessonId) ? "draft-only" : "missing";
      },
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    console.error("Не удалось построить ограниченный индекс сохранённых занятий журнала:", error);
    throw error;
  }
};

export const inspectJournalLessonReferences = async (
  references: Iterable<JournalLessonReference>, index: Awaited<ReturnType<typeof createArchivedJournalLessonIndex>>,
  area: JournalTeachingArea, signal?: AbortSignal,
) => {
  try {
    const { issues, add } = createBackupFindingCollector<LessonFinding>("ссылкам журнала на занятия");
    const work = createBackupInspectionWork("ссылок журнала на занятия", signal);
    let matched = 0; let unresolved = 0; let unavailableReported = false;
    checkBackupAbort(signal);
    for (const reference of references) {
      await work.step(); work.addText(reference.lessonId); work.addText(reference.recordId);
      const status = index.resolve(reference.lessonId, area);
      if (status === "matched") { matched++; continue; }
      unresolved++;
      // The source list already reports its unresolved area; do not repeat it for every cell.
      if (status === "unchecked-area") continue;
      if (status === "unavailable") {
        if (!unavailableReported) add({ level: "review", code: "unchecked-journal-lessons",
          message: "Связи с занятиями не проверены: расписание отсутствует или не читается в архиве. Черновики, данные браузера и занятия по совпадению даты не подставлялись.",
        });
        unavailableReported = true; continue;
      }
      add({ level: "review", code: `${status}-journal-lesson`, recordId: reference.recordId,
        message: status === "legacy"
          ? "Сохранённый ключ занятия не относится к стабильным ID управляемого расписания. Историческая связь не подтверждена; занятие по дате, названию или встроенному примеру не подбиралось."
          : status === "draft-only"
            ? "ID занятия найден только в черновиках расписания, а не в сохранённой истории опубликованных занятий. Связь с результатами требует проверки; черновик не принят за проведённую пару."
            : status === "foreign-area"
              ? "ID занятия есть в истории расписания, но для другой дисциплины или группы. Связь требует проверки; результат и занятие не переносились в другую учебную область."
              : "ID занятия отсутствует в сохранённой истории расписания. Связь требует проверки; отсутствующая пара не создавалась и не подбиралась по дате.",
      });
    }
    checkBackupAbort(signal);
    return { issues, matched, unresolved };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    console.error("Не удалось проверить сохранённые ссылки журнала на занятия:", error);
    throw error;
  }
};
