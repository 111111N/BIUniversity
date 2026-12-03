import type { AccountsDocument } from "./accounts";
import { checkBackupAbort } from "./localBackup";
import type { ArchivedAccountHistoryIndex } from "./backupAccountHistory";
import type { ArchivedAccountCreations } from "./backupAccountCreations";

/** Load the bounded evidence reader separately and reuse its exact source in later checks. */
export async function inspectArchivedStudentImports(document: AccountsDocument, signal?: AbortSignal, historyIndex?: ArchivedAccountHistoryIndex, prepared?: ArchivedAccountCreations) {
  try {
    checkBackupAbort(signal);
    const { resolveArchivedAccountCreations } = await import("./backupAccountCreations");
    const creationIndex = await resolveArchivedAccountCreations(document, signal, historyIndex, prepared);
    return { issues: creationIndex.issues, summary: creationIndex.summary, creationIndex };
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось проверить квитанции импорта студентов:", error);
    throw error;
  }
}
