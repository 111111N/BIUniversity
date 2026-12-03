import { checkBackupAbort } from "./localBackup";
import { createBackupInspectionWork } from "./backupIssueCollector";

export interface ArchivedJournalCatalogs { subjectIds?: ReadonlySet<string>; groupIds?: ReadonlySet<string> }
export type JournalTeachingArea = { status: "matched"; subjectId: string; groupId: string }
  | { status: "unavailable" | "unresolved" | "ambiguous" };

/** IDs are literal: a colon can belong to either ID, so only one archived pair can resolve the key. */
export const resolveJournalTeachingArea = async (scope: string, catalogs: ArchivedJournalCatalogs, signal?: AbortSignal): Promise<JournalTeachingArea> => {
  try {
    checkBackupAbort(signal);
    if (!catalogs.subjectIds || !catalogs.groupIds) return { status: "unavailable" };
    const work = createBackupInspectionWork("учебной области ключа журнала", signal);
    work.assertRecords(catalogs.subjectIds.size); work.assertRecords(catalogs.groupIds.size); work.addText(scope);
    let matched: JournalTeachingArea | undefined;
    // Probe literal separators, not every catalog row; charge candidates before hashing large substrings.
    for (let separator = scope.indexOf(":"); separator >= 0; separator = scope.indexOf(":", separator + 1)) {
      await work.step();
      const subjectId = scope.slice(0, separator), groupId = scope.slice(separator + 1);
      work.addText(subjectId); work.addText(groupId);
      if (!catalogs.subjectIds.has(subjectId)) continue;
      if (!catalogs.groupIds.has(groupId)) continue;
      if (matched) return { status: "ambiguous" };
      matched = { status: "matched", subjectId, groupId };
    }
    checkBackupAbort(signal);
    return matched ?? { status: "unresolved" };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    console.error("Не удалось определить сохранённую учебную область ключа журнала:", error);
    throw error;
  }
};
