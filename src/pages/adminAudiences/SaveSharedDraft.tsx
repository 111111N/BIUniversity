import { useEffect, useRef, useState } from "react";
import { sharedLessonDraftsService } from "../../data/sharedLessonDraftsStore";
import type { AudienceLessonReview } from "../../domain/audienceLessonReviewTypes";
import styles from "./index.module.scss";

type Found = ReturnType<typeof sharedLessonDraftsService.find>;
export default function SaveSharedDraft({ result }: { result: AudienceLessonReview }) {
  const [found, setFound] = useState<Found>(), [error, setError] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const pending = useRef(false), mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const load = () => {
      try { setFound(sharedLessonDraftsService.find(result.context.actorId, result.lesson.id)); setError(""); }
      catch (error) { console.error("Не удалось подготовить сохранение проекта:", error); setFound(undefined); setError(error instanceof Error ? error.message : "Проекты недоступны."); }
    };
    load(); const stop = sharedLessonDraftsService.subscribe(load);
    return () => { mounted.current = false; stop(); };
  }, [result]);
  const save = async () => {
    if (!found || pending.current) return;
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const saved = await sharedLessonDraftsService.save({ context: result.context, audienceId: result.audience.id, audienceRevision: result.audience.revision, reference: result.reference, expectedRevision: found.revision, ...(found.draft ? { draftId: found.draft.id, draftRevision: found.draft.revision } : {}) });
      if (mounted.current) setMessage(`Проект сохранён · версия ${saved.revision}. Расписание не изменено.`);
    } catch (error) {
      console.error("Не удалось сохранить проект из проверки:", error);
      if (mounted.current) setError(error instanceof Error ? error.message : "Проект не сохранён.");
    } finally { pending.current = false; if (mounted.current) setBusy(false); }
  };
  const validShape = result.audience && !result.issues.some(issue => ["archived-audience", "outside-audience-period", "lesson-group-outside-audience", "unsupported-stream-lesson-type"].includes(issue.code));
  return <div className={styles.panel}>
    <p>Проект общего занятия</p><p className={styles.note}>Сохраняются исходная пара, версия состава, участники и замечания. Перед записью проверка выполняется заново. Публикация и общий журнал пока недоступны.</p>
    {found?.draft && <p className={styles.note}>Существующий проект: {found.draft.id} · версия {found.draft.revision}{found.draft.audience.id !== result.audience.id ? ` · сейчас связан с составом «${found.draft.audience.name}». Обновление заменит связь с сохранением истории.` : ""}</p>}
    <div className={styles.actions}><button type="button" className={styles.primary} disabled={!found || busy || !validShape} onClick={() => void save()}>{busy ? "Сохраняем…" : !found?.draft ? "Сохранить проект" : found.draft.status === "archived" ? "Вернуть проект из архива и обновить" : "Обновить проект по этой проверке"}</button></div>
    {error && <p className={styles.error} role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </div>;
}
