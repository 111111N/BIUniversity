import type { JournalChange } from "../data/journalStore";
import { checkBackupAbort } from "./localBackup";
import { isValidHistoryCellChange } from "./journalHistoryValues";
import { createBackupFindingCollector, createBackupInspectionWork } from "./backupIssueCollector";

type ChainRow = Readonly<Pick<JournalChange, "id" | "studentId" | "lessonId" | "field" | "previousValue" | "nextValue">>;
interface ChainFinding { id: string; level: "review"; code: "disconnected-journal-history"; message: string }
type StudentCells = { attendance: Map<string, ChainRow>; grade: Map<string, ChainRow> };

/** History is persisted newest first. Compare retained neighbours only, without rebuilding an initial journal. */
export const inspectJournalHistoryChain = async (rows: readonly ChainRow[], signal?: AbortSignal) => {
  try {
    const students = new Map<string, StudentCells>();
    const { issues, add } = createBackupFindingCollector<ChainFinding>("цепочкам истории журнала");
    const work = createBackupInspectionWork("цепочек истории журнала", signal);
    let comparedPairs = 0;
    checkBackupAbort(signal); work.assertRecords(rows.length);
    for (const row of rows) {
      await work.step(); work.addText(row.id); work.addText(row.studentId);
      if (row.lessonId !== undefined) work.addText(row.lessonId);
      // Demo batches do not list changed cells; roster events may end a student's previous cell history.
      if (row.field === "demo") { students.clear(); continue; }
      if (row.field === "roster") { students.delete(row.studentId); continue; }
      let cells = students.get(row.studentId);
      if (row.lessonId === undefined) { cells?.[row.field].clear(); continue; }
      if (!isValidHistoryCellChange(row)) { cells?.[row.field].delete(row.lessonId); continue; }
      if (!cells) { cells = { attendance: new Map(), grade: new Map() }; students.set(row.studentId, cells); }
      const newer = cells[row.field].get(row.lessonId);
      if (newer) {
        comparedPairs++;
        if (newer.previousValue !== row.nextValue) add({
          id: newer.id, level: "review", code: "disconnected-journal-history",
          message: "Предыдущее значение более нового события не совпадает с результатом предыдущего сохранённого изменения этой ячейки. Нужно проверить полноту и порядок истории; пропущенные события и значения не восстанавливались.",
        });
      }
      cells[row.field].set(row.lessonId, row);
    }
    checkBackupAbort(signal);
    return { issues, comparedPairs };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    console.error("Не удалось проверить сохранённые цепочки истории журнала:", error);
    throw error;
  }
};
