import { audienceLessonReviewService } from "./audienceLessonReviewService";
import { readTeachingAudienceContext } from "./teachingAudiencesStore";
import { readSharedLessonDraftsDocument, subscribeSharedLessonDrafts } from "./sharedLessonDraftsRead";
import { projectSharedLesson } from "../domain/sharedLessonProjection";
import { sameSharedLessonSnapshot } from "../domain/sharedLessonDrafts";
import { checkAudienceReviewAbort } from "../domain/audienceLessonReview";
import { isAccountActive } from "../domain/accounts";
import type { SharedLessonPreviewAccount } from "../domain/sharedLessonProjectionTypes";

export const sharedLessonProjectionService = {
  async preview(command: { actorId: string; draftId: string; draftRevision: number; signal?: AbortSignal }) {
    const captured = { actorId: command.actorId, draftId: command.draftId, draftRevision: command.draftRevision };
    try {
      checkAudienceReviewAbort(command.signal);
      const source = readTeachingAudienceContext(captured.actorId), document = readSharedLessonDraftsDocument();
      const draft = document.drafts.find(row => row.id === captured.draftId && row.revision === captured.draftRevision);
      if (!draft || draft.status !== "draft") throw new Error("Проект изменён, архивирован или недоступен. Обновите список проектов.");
      const audience = source.document.audiences.find(row => row.id === draft.audience.id);
      if (!audience || !sameSharedLessonSnapshot(audience, draft.audience)) throw new Error("Состав проекта изменился. Обновите проект по актуальной проверке пары.");
      // Меняется только проверяющий; ревизии данных сохранённого проекта должны оставаться актуальными.
      const context = { ...draft.review.context, actorId: source.context.actorId, actorRevision: source.context.actorRevision };
      audienceLessonReviewService.assertCurrent(context, audience.id, audience.revision);
      const review = await audienceLessonReviewService.review({ context, audienceId: audience.id, audienceRevision: audience.revision, reference: draft.reference, signal: command.signal });
      const projection = await projectSharedLesson(draft, review, command.signal);
      checkAudienceReviewAbort(command.signal);
      const viewerIds = new Set([captured.actorId, draft.lesson.teacherId, ...draft.participants.map(row => row.accountId)]);
      const accounts: SharedLessonPreviewAccount[] = []; let steps = 0, bytes = 0;
      for (const row of source.accounts.accounts) {
        if (++steps % 128 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
        checkAudienceReviewAbort(command.signal);
        if (row.role === "configurator" && !viewerIds.has(row.id)) continue;
        const account = { id: row.id, revision: row.revision, name: row.name, role: row.role, active: isAccountActive(row) };
        bytes += JSON.stringify(account).length * 2;
        if (bytes > 8 * 1024 * 1024) throw new Error("Данные выбора учёток для предпросмотра превышают 8 МиБ. Неполный результат не создан.");
        accounts.push(account);
      }
      audienceLessonReviewService.assertCurrent(context, audience.id, audience.revision);
      if (readSharedLessonDraftsDocument().revision !== document.revision) throw new Error("Проекты изменились во время расчёта. Обновите список и повторите предпросмотр.");
      return { projection, accounts, subjectName: review.subjectName, teacherName: draft.lesson.teacherName };
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) console.error("Не удалось рассчитать проекции общего занятия:", error); throw error; }
  },
  subscribe(listener: () => void) {
    const stops = [audienceLessonReviewService.subscribe(listener), subscribeSharedLessonDrafts(listener)];
    return () => stops.forEach(stop => stop());
  },
};
