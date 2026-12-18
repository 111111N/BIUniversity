import type { Student } from "../components/Attendance/data/students";
import type { JournalChange } from "../data/journalStore";
import type { ManagedScheduleSnapshot } from "./scheduleManagement";
import type { SharedLessonProjection } from "./sharedLessonProjectionTypes";
import { validateJournalRows, validateJournalHistory } from "./journalDocumentCodec";
import { resolveJournalTeachingArea, type ArchivedJournalCatalogs } from "./journalTeachingArea";
import { inspectJournalHistoryChain } from "./journalHistoryChain";
import { inspectJournalHistorySnapshot } from "./journalHistorySnapshot";
import { getJournalHistoryValueIssues } from "./journalHistoryValues";
import { createBackupFindingCollector, createBackupInspectionWork } from "./backupIssueCollector";
import { checkBackupAbort } from "./localBackup";
import { SHARED_JOURNAL_PREFIX, SHARED_JOURNAL_HISTORY_PREFIX, type SharedJournalDocument, type SharedJournalFinding, type SharedJournalCell, type SharedLessonJournalPlan } from "./sharedLessonJournalTypes";

/** Read literal saved cells. Missing storage never invokes the journal's demo/roster fallback. */
export async function planSharedLessonJournal(input: {
  projection: SharedLessonProjection; schedule: ManagedScheduleSnapshot;
  catalogs: ArchivedJournalCatalogs; documents: readonly SharedJournalDocument[]; signal?: AbortSignal;
}): Promise<SharedLessonJournalPlan> {
  try {
    const { projection, schedule, signal } = input, lesson = projection.lesson;
    const work = createBackupInspectionWork("сохранения отметок общей пары", signal);
    const inspectValue = async (value: unknown, depth = 0): Promise<void> => {
      await work.step();
      if (depth > 32) throw new Error("Вложенность источника журнала больше 32. Полная сверка отменена.");
      if (Array.isArray(value)) for (const child of value) await inspectValue(child, depth + 1);
      else if (value !== null && typeof value === "object") {
        for (const key in value) if (Object.hasOwn(value, key)) await inspectValue((value as Record<string, unknown>)[key], depth + 1);
      }
    };
    const { issues, add } = createBackupFindingCollector<SharedJournalFinding>("сохранению отметок общей пары");
    const documents = new Map<string, string>(), scopes = new Set<string>();
    if (input.documents.length > 1000) throw new Error("Источников журнала больше 1 000. Неполная сверка не создана.");
    for (const doc of input.documents) {
      await work.step(); work.addText(doc.key); work.addText(doc.raw);
      if (documents.has(doc.key)) throw new Error("Повторяется ключ источника журнала. Последняя версия не выбиралась.");
      const prefix = doc.key.startsWith(SHARED_JOURNAL_HISTORY_PREFIX) ? SHARED_JOURNAL_HISTORY_PREFIX : SHARED_JOURNAL_PREFIX;
      if (!doc.key.startsWith(prefix) || !doc.key.slice(prefix.length)) throw new Error(`Не поддерживается ключ журнала: ${doc.key}`);
      documents.set(doc.key, doc.raw); scopes.add(doc.key.slice(prefix.length));
    }
    const participants = new Map(projection.participants.map(row => [row.accountId, row]));
    if (participants.size !== projection.participants.length) throw new Error("В предполагаемом журнале повторяются участники.");
    const retainedLessons = new Map<string, ManagedScheduleSnapshot["journal"]>();
    for (const row of schedule.journal) {
      await work.step();
      if (row.id !== lesson.sourceLessonId) continue;
      const key = JSON.stringify([row.subjectId, row.groupId]), list = retainedLessons.get(key) ?? [];
      list.push(row); retainedLessons.set(key, list);
    }
    const cells: SharedJournalCell[] = [], sources: SharedLessonJournalPlan["sources"] = [];
    const byStudent = new Map<string, SharedJournalCell[]>();
    let records = 0;
    for (const scope of scopes) {
      await work.step();
      const journalKey = SHARED_JOURNAL_PREFIX + scope, historyKey = SHARED_JOURNAL_HISTORY_PREFIX + scope;
      const raw = documents.get(journalKey), historyRaw = documents.get(historyKey);
      let students: Student[], history: JournalChange[];
      try {
        const parsed: unknown = raw === undefined ? undefined : JSON.parse(raw);
        const parsedHistory: unknown = historyRaw === undefined ? undefined : JSON.parse(historyRaw);
        await inspectValue(parsed); await inspectValue(parsedHistory);
        students = raw === undefined ? [] : validateJournalRows(parsed) as Student[];
        history = historyRaw === undefined ? [] : validateJournalHistory(parsedHistory);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        throw new Error(`Источник ${journalKey} не читается. Полная сверка отменена: ${error instanceof Error ? error.message : "неверная схема"}`);
      }
      records += students.length + history.length; work.assertRecords(records);
      const ids = new Set<string>(), eventIds = new Set<string>(), relevant: Student[] = [];
      for (const row of students) {
        await work.step();
        if (ids.has(row.id)) throw new Error(`Повторяется ID студента в ${journalKey}. Строки не объединялись.`);
        ids.add(row.id);
        // Charge every cell, including unrelated lessons, before building a complete-source result.
        for (const field of [row.attendance, row.grades]) for (const key in field) if (Object.hasOwn(field, key)) await work.step();
        if (Object.hasOwn(row.attendance, lesson.sourceLessonId) || Object.hasOwn(row.grades, lesson.sourceLessonId)) relevant.push(row);
      }
      const targetHistory: JournalChange[] = [];
      for (const row of history) {
        await work.step();
        if (eventIds.has(row.id)) throw new Error(`Повторяется ID события в ${historyKey}. События не отбрасывались.`);
        eventIds.add(row.id);
        if (row.lessonId === lesson.sourceLessonId) targetHistory.push(row);
      }
      if (!relevant.length && !targetHistory.length) continue;
      const area = await resolveJournalTeachingArea(scope, input.catalogs, signal);
      const bindings = area.status === "matched" ? retainedLessons.get(JSON.stringify([area.subjectId, area.groupId])) ?? [] : [];
      const binding = bindings.length === 1 ? bindings[0] : undefined;
      const sameLesson = binding?.journalState === "active" && binding.scheduleId === lesson.scheduleId
        && binding.subjectId === lesson.subjectId && binding.teacherId === lesson.teacherId
        && binding.date === lesson.date && binding.startsAt === lesson.startsAt && binding.endsAt === lesson.endsAt && binding.type === lesson.type;
      let uncertain = false, previousTime = Infinity;
      const finding = (message: string, level: "review" | "error" = "review") => { uncertain = true; add({ sourceKey: historyKey, level, message }); };
      for (const row of history) {
        await work.step();
        const time = Date.parse(row.changedAt);
        if (time > previousTime) finding("Нарушен сохранённый порядок истории от новых событий к старым.");
        previousTime = time;
        for (const issue of getJournalHistoryValueIssues(row)) finding(issue.message, issue.level);
      }
      const chain = await inspectJournalHistoryChain(history, signal);
      const snapshot = await inspectJournalHistorySnapshot(history, raw === undefined ? { status: "absent" } : { status: "readable", students }, signal);
      for (const issue of [...chain.issues, ...snapshot.issues]) finding(issue.message);
      if (historyRaw === undefined) finding("Сохранённая история этой учебной области отсутствует; происхождение отметок не подтверждено.");
      // Older events cannot prove a current cell across a demo replacement, roster or unknown-lesson boundary.
      const audited = new Set<string>(), blockedStudents = new Set<string>(), blockedFields = new Set<string>();
      for (const row of history) {
        await work.step();
        if (row.field === "demo") break;
        if (row.field === "roster") { blockedStudents.add(row.studentId); continue; }
        const key = JSON.stringify([row.studentId, row.field]);
        if (blockedStudents.has(row.studentId) || blockedFields.has(key)) continue;
        if (row.lessonId === undefined) { blockedFields.add(key); continue; }
        if (row.lessonId === lesson.sourceLessonId) audited.add(key);
      }
      if (targetHistory.some(row => !ids.has(row.studentId))) finding("История исходной пары содержит студента, которого нет в сохранённом снимке. События сохраняются отдельно.");
      const start = cells.length;
      for (const row of relevant) {
        await work.step(); const participant = participants.get(row.id), reasons: string[] = [];
        const attendance: SharedJournalCell["attendance"] = Object.hasOwn(row.attendance, lesson.sourceLessonId) ? { present: true, value: row.attendance[lesson.sourceLessonId] } : { present: false };
        const grade: SharedJournalCell["grade"] = Object.hasOwn(row.grades, lesson.sourceLessonId) ? { present: true, value: row.grades[lesson.sourceLessonId] } : { present: false };
        if (area.status !== "matched") reasons.push("Учебная область ключа не определена однозначно.");
        if (!sameLesson) reasons.push("Нет точного действующего источника с теми же предметом, преподавателем, датой, временем и типом пары.");
        if (!participant) reasons.push("Студент не включён в предполагаемый журнал общей пары.");
        else {
          if (area.status !== "matched" || participant.groupId !== area.groupId) reasons.push("Группа сохранённого журнала не совпадает с группой участника.");
          if (participant.basis !== "education-event") reasons.push("Принадлежность пока планируется; историческое основание обучения не подтверждено.");
        }
        if (uncertain) reasons.push("Есть замечания к истории или её сверке с сохранённым журналом.");
        if (attendance.present && !audited.has(JSON.stringify([row.id, "attendance"])) || grade.present && !audited.has(JSON.stringify([row.id, "grade"]))) reasons.push("Для одной из сохранённых ячеек нет события с точным ID пары в удержанной истории.");
        const cell: SharedJournalCell = { sourceKey: journalKey, studentId: row.id, savedName: row.name, attendance, grade,
          decision: reasons.length ? "retain" : "candidate", reasons, target: participant ? { ...participant.cellOwner } : null };
        cells.push(cell); const list = byStudent.get(row.id) ?? []; list.push(cell); byStudent.set(row.id, list);
      }
      sources.push({ journalKey, historyKey, area, journalPresent: raw !== undefined, historyPresent: historyRaw !== undefined,
        cells: cells.length - start, targetHistoryIds: targetHistory.map(row => row.id), retainedHistoryEvents: history.length,
        comparedHistoryCells: snapshot.comparedCells, comparedHistoryPairs: chain.comparedPairs });
    }
    for (const list of byStudent.values()) if (list.length > 1) for (const cell of list) {
      await work.step(); cell.decision = "conflict"; cell.reasons.push("У студента есть ячейки этой пары в нескольких источниках. Даже одинаковые значения автоматически не объединяются.");
    }
    checkBackupAbort(signal);
    return { mode: "preview", canApply: false, computedAt: new Date().toISOString(), sharedId: lesson.sharedId, draftRevision: lesson.draftRevision,
      sourceLessonId: lesson.sourceLessonId, scannedDocuments: documents.size, sources, cells, issues,
      totals: { candidates: cells.filter(row => row.decision === "candidate").length, retained: cells.filter(row => row.decision === "retain").length,
        conflicts: cells.filter(row => row.decision === "conflict").length, attendance: cells.filter(row => row.attendance.present).length,
        grades: cells.filter(row => row.grade.present).length, historyEvents: sources.reduce((sum, row) => sum + row.targetHistoryIds.length, 0) } };
  } catch (error) { if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось составить план сохранения отметок общего занятия:", error); throw error; }
}
