import { sharedLessonProjectionService } from "./sharedLessonProjectionService";
import { audienceLessonReviewService } from "./audienceLessonReviewService";
import { readSharedLessonDraftsDocument } from "./sharedLessonDraftsRead";
import { planSharedLessonJournal } from "../domain/sharedLessonJournalPlan";
import { projectSharedJournalViews } from "../domain/sharedJournalViews";
import { checkBackupAbort } from "../domain/localBackup";
import { SHARED_JOURNAL_PREFIX, SHARED_JOURNAL_HISTORY_PREFIX, type SharedJournalDocument } from "../domain/sharedLessonJournalTypes";

const journalNamespace = (key: string) => key.startsWith("bi-university-journal-");
const journalKeys = () => {
  if (localStorage.length > 25000) throw new Error("Хранилище содержит больше 25 000 ключей. Полная сверка журналов недоступна.");
  const keys: string[] = []; let bytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && journalNamespace(key)) {
      bytes += key.length * 2;
      if (key.length > 4096 || bytes > 16 * 1024 * 1024) throw new Error("Ключи журналов превышают предел размера. Полная сверка отменена.");
      keys.push(key);
    }
  }
  if (keys.length > 1000) throw new Error("Источников журнала больше 1 000. Неполная сверка не создана.");
  return keys.sort();
};
const assertPinned = (documents: readonly SharedJournalDocument[]) => {
  const keys = journalKeys();
  if (keys.length !== documents.length || documents.some((row, i) => row.key !== keys[i] || localStorage.getItem(row.key) !== row.raw)) throw new Error("Журналы или их история изменились во время сверки. Повторите расчёт; прежний результат не применяется.");
};

export const sharedLessonJournalService = {
  async preview(command: { actorId: string; draftId: string; draftRevision: number; signal?: AbortSignal }) {
    const captured = { actorId: command.actorId, draftId: command.draftId, draftRevision: command.draftRevision, signal: command.signal };
    try {
      const preview = await sharedLessonProjectionService.preview(captured);
      const document = readSharedLessonDraftsDocument();
      const draft = document.drafts.find(row => row.id === captured.draftId && row.revision === captured.draftRevision && row.status === "draft");
      if (!draft) throw new Error("Проект изменился. Откройте актуальную версию.");
      const source = audienceLessonReviewService.assertCurrent(preview.projection.context, draft.audience.id, draft.audience.revision);
      const documents: SharedJournalDocument[] = []; let bytes = 0;
      for (const key of journalKeys()) {
        checkBackupAbort(captured.signal);
        if (!key.startsWith(SHARED_JOURNAL_PREFIX) && !key.startsWith(SHARED_JOURNAL_HISTORY_PREFIX)) throw new Error(`В хранилище есть неподдерживаемый источник журнала: ${key}. Полная сверка отменена.`);
        const raw = localStorage.getItem(key);
        if (raw === null) throw new Error("Источник журнала исчез во время чтения. Повторите расчёт.");
        bytes += (key.length + raw.length) * 2;
        if (bytes > 16 * 1024 * 1024) throw new Error("Сохранённые журналы и история превышают 16 МиБ. Неполная сверка не создана.");
        documents.push({ key, raw });
        if (documents.length % 128 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
      const subjectIds = new Set(source.subjects.map(row => row.id)), groupIds = new Set(source.groups.map(row => row.id));
      // Retired teaching areas are also evidence; present-day catalogs must not erase old journal scopes.
      for (const row of source.schedule.journal) { subjectIds.add(row.subjectId); groupIds.add(row.groupId); }
      const plan = await planSharedLessonJournal({ projection: preview.projection, schedule: source.schedule, catalogs: { subjectIds, groupIds }, documents, signal: captured.signal });
      const views = await projectSharedJournalViews(preview.projection, plan, preview.accounts, captured.signal);
      checkBackupAbort(captured.signal);
      audienceLessonReviewService.assertCurrent(preview.projection.context, draft.audience.id, draft.audience.revision);
      if (readSharedLessonDraftsDocument().revision !== document.revision) throw new Error("Проекты изменились во время сверки. Обновите список проектов.");
      assertPinned(documents);
      return { plan, views };
    } catch (error) { if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось проверить сохранение отметок общего занятия:", error); throw error; }
  },
  subscribe(listener: () => void) {
    const stop = sharedLessonProjectionService.subscribe(listener);
    const storage = (event: StorageEvent) => { if (event.key === null || journalNamespace(event.key)) listener(); };
    window.addEventListener("storage", storage); window.addEventListener("bi-university-journal-change", listener);
    return () => { stop(); window.removeEventListener("storage", storage); window.removeEventListener("bi-university-journal-change", listener); };
  },
};
