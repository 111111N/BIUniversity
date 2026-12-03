import { checkBackupAbort } from "./localBackup";

export async function loadBackupStudentChecks(signal?: AbortSignal) {
  try {
    checkBackupAbort(signal);
    const checks = await import("./backupStudentChecks");
    checkBackupAbort(signal);
    return checks;
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось загрузить сверки зачеток и студенческих пакетов:", error);
    throw error;
  }
}
