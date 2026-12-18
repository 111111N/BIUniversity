import { appendSharedLessonDraft } from "../domain/sharedLessonDrafts";
import { SHARED_LESSON_DRAFTS_KEY, type SharedLessonDraft, type SharedLessonDraftEvent } from "../domain/sharedLessonDraftTypes";
import type { AudienceLessonContext, AudienceLessonReference } from "../domain/audienceLessonReviewTypes";
import { audienceLessonReviewService } from "./audienceLessonReviewService";
import { readTeachingAudienceContext } from "./teachingAudiencesStore";
import { executeAdministrationWrite } from "./administrationWrite";
import { readSharedLessonDraftsDocument, SHARED_LESSON_DRAFTS_CHANGE, subscribeSharedLessonDrafts } from "./sharedLessonDraftsRead";

const STALE = "Проекты общих занятий изменились. Обновите список и повторите действие.";
const write = (document: ReturnType<typeof readSharedLessonDraftsDocument>, event: SharedLessonDraftEvent) => {
  const next = appendSharedLessonDraft(document, event);
  try { localStorage.setItem(SHARED_LESSON_DRAFTS_KEY, JSON.stringify(next)); }
  catch (error) { console.error("Не удалось записать проекты общих занятий:", error); throw new Error("Проект не сохранён. Проверьте доступ и свободное место в хранилище браузера."); }
  window.dispatchEvent(new Event(SHARED_LESSON_DRAFTS_CHANGE));
  return event.after;
};
const now = (document: ReturnType<typeof readSharedLessonDraftsDocument>) => {
  const time = new Date().toISOString();
  if (time < (document.history.at(-1)?.occurredAt ?? "")) throw new Error("Часы устройства отстают от истории проектов. Исправьте время устройства.");
  return time;
};
export const sharedLessonDraftsService = {
  read(actorId: string, audienceId: string) {
    try {
      readTeachingAudienceContext(actorId);
      const document = readSharedLessonDraftsDocument(), ids = new Set<string>();
      for (const event of document.history) if (event.after.audience.id === audienceId) ids.add(event.after.id);
      return { revision: document.revision, drafts: document.drafts.filter(row => ids.has(row.id)).sort((a, b) => a.lesson.date.localeCompare(b.lesson.date) || a.lesson.startsAt.localeCompare(b.lesson.startsAt) || a.id.localeCompare(b.id)) };
    } catch (error) { console.error("Не удалось прочитать проекты общих занятий:", error); throw error; }
  },
  find(actorId: string, lessonId: string) {
    try {
      readTeachingAudienceContext(actorId);
      const document = readSharedLessonDraftsDocument();
      return { revision: document.revision, draft: document.drafts.find(row => row.lesson.id === lessonId) };
    } catch (error) { console.error("Не удалось найти проект общей пары:", error); throw error; }
  },
  history(actorId: string, draftId: string, page: number) {
    try {
      readTeachingAudienceContext(actorId);
      if (!Number.isSafeInteger(page) || page < 1) throw new Error("Выберите корректную страницу истории.");
      const events = readSharedLessonDraftsDocument().history.filter(row => row.after.id === draftId).reverse();
      return { total: events.length, events: events.slice((page - 1) * 20, page * 20) };
    } catch (error) { console.error("Не удалось прочитать историю проекта:", error); throw error; }
  },
  async save(command: { context: AudienceLessonContext; audienceId: string; audienceRevision: number; reference: AudienceLessonReference; expectedRevision: number; draftId?: string; draftRevision?: number }) {
    const captured = structuredClone(command);
    return executeAdministrationWrite(async () => {
      try {
        const document = readSharedLessonDraftsDocument();
        if (document.revision !== captured.expectedRevision) throw new Error(STALE);
        const before = document.drafts.find(row => row.lesson.id === captured.reference.lessonId) ?? null;
        if (before ? before.id !== captured.draftId || before.revision !== captured.draftRevision : captured.draftId !== undefined || captured.draftRevision !== undefined) throw new Error(STALE);
        // Повторная проверка проходит внутри общей очереди записей, а не доверяет результату UI.
        const result = await audienceLessonReviewService.review(captured);
        const source = audienceLessonReviewService.assertCurrent(result.context, captured.audienceId, captured.audienceRevision);
        if (readSharedLessonDraftsDocument().revision !== document.revision) throw new Error(STALE);
        const audienceEvent = source.document.history.find(row => row.after.id === source.audience.id && row.after.revision === source.audience.revision);
        if (!audienceEvent) throw new Error("Не найдена сохранённая версия состава. Проект не создан.");
        if (audienceEvent.occurredAt > result.checkedAt) throw new Error("Часы устройства отстают от сохранённой версии состава. Исправьте время и повторите проверку.");
        if (before && before.lesson.scheduleId !== result.lesson.scheduleId) throw new Error("Постоянный номер исходной пары изменился. Обновление проекта запрещено.");
        if (source.audience.status !== "active" || !source.audience.groupIds.includes(result.lesson.groupId) || result.lesson.date < source.audience.startsOn || result.lesson.date > source.audience.endsOn || source.audience.kind === "stream" && result.lesson.type !== "lecture") throw new Error("Для проекта нужен действующий состав в пределах его периода; для потока выберите лекцию.");
        const after: SharedLessonDraft = { id: before?.id ?? `shared:${crypto.randomUUID()}`, revision: (before?.revision ?? 0) + 1, status: "draft", reference: result.reference, lesson: result.lesson,
          audience: structuredClone(source.audience), audienceEventId: audienceEvent.id,
          participants: result.participants.map(row => ({ accountId: row.accountId, accountRevision: row.accountRevision, groupId: row.groupId ?? null, basis: row.basis, eventId: row.eventId ?? null })),
          review: { checkedAt: result.checkedAt, context: result.context, status: result.status, issues: result.issues, canPublish: false } };
        const occurredAt = now(document);
        return write(document, { id: crypto.randomUUID(), actorId: source.context.actorId, actorRevision: source.context.actorRevision, occurredAt, action: before ? "refresh" : "create", reason: before ? "Проект обновлён по выбранной паре и повторной проверке состава" : "Проект создан по выбранной паре и проверке состава", before, after });
      } catch (error) { console.error("Не удалось сохранить проект общего занятия:", error); throw error; }
    });
  },
  async archive(command: { actorId: string; expectedRevision: number; draftId: string; draftRevision: number }) {
    const captured = structuredClone(command);
    return executeAdministrationWrite(() => {
      try {
        const source = readTeachingAudienceContext(captured.actorId), document = readSharedLessonDraftsDocument();
        const before = document.drafts.find(row => row.id === captured.draftId);
        if (document.revision !== captured.expectedRevision || !before || before.revision !== captured.draftRevision || before.status !== "draft") throw new Error(STALE);
        const after: SharedLessonDraft = { ...before, revision: before.revision + 1, status: "archived" };
        return write(document, { id: crypto.randomUUID(), actorId: source.context.actorId, actorRevision: source.context.actorRevision, occurredAt: now(document), action: "archive", reason: "Проект перенесён в архив по команде настройщика", before, after });
      } catch (error) { console.error("Не удалось архивировать проект общего занятия:", error); throw error; }
    });
  },
  subscribe: subscribeSharedLessonDrafts,
};
