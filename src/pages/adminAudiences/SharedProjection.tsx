import { useEffect, useRef, useState } from "react";
import { sharedLessonProjectionService } from "../../data/sharedLessonProjectionService";
import ProjectionResults from "./ProjectionResults";
import styles from "./index.module.scss";

type Preview = Awaited<ReturnType<typeof sharedLessonProjectionService.preview>>;
export default function SharedProjection({ actorId, draftId, draftRevision }: { actorId: string; draftId: string; draftRevision: number }) {
  const [retry, setRetry] = useState(0), [state, setState] = useState<{ key: string; data?: Preview; error?: string }>({ key: "" });
  const operation = useRef<AbortController | null>(null), key = JSON.stringify([actorId, draftId, draftRevision, retry]);
  useEffect(() => {
    const controller = new AbortController(); operation.current = controller;
    void sharedLessonProjectionService.preview({ actorId, draftId, draftRevision, signal: controller.signal }).then(data => { if (operation.current === controller && !controller.signal.aborted) setState({ key, data }); }).catch(error => {
      if (operation.current !== controller || controller.signal.aborted) return;
      console.error("Не удалось показать предпросмотр общего занятия:", error); setState({ key, error: error instanceof Error ? error.message : "Предпросмотр недоступен." });
    }).finally(() => { if (operation.current === controller) operation.current = null; });
    return () => { controller.abort(); if (operation.current === controller) operation.current = null; };
  }, [actorId, draftId, draftRevision, retry, key]);
  useEffect(() => sharedLessonProjectionService.subscribe(() => { operation.current?.abort(); operation.current = null; setState({ key, error: "Источники изменились. Перепроверьте проект и повторите расчёт; прежний результат скрыт." }); }), [key]);
  const current = state.key === key ? state : undefined, busy = !current;
  return <div className={styles.stack}>
    <p className={styles.note}>Расчёт использует сохранённый проект и заново проверяет источники. Если проект устарел, обновите его через проверку состава для пары.</p>
    {busy && <p role="status">Рассчитываем видимость и состав общего занятия…</p>}{current?.error && <p className={styles.error} role="alert">{current.error}</p>}
    <div className={styles.actions}><button type="button" disabled={busy} onClick={() => setRetry(value => value + 1)}>Повторить расчёт</button>{busy && <button type="button" onClick={() => { operation.current?.abort(); operation.current = null; setState({ key, error: "Расчёт отменён. Можно повторить его." }); }}>Отменить расчёт</button>}</div>
    {current?.data && <ProjectionResults key={key} {...current.data} actorId={actorId} />}
  </div>;
}
