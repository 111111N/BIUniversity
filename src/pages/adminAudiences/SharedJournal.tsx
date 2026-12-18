import { useEffect, useRef, useState } from "react";
import { sharedLessonJournalService } from "../../data/sharedLessonJournalService";
import SharedJournalResults from "./SharedJournalResults";
import styles from "./index.module.scss";

export default function SharedJournal({ actorId, draftId, draftRevision }: { actorId: string; draftId: string; draftRevision: number }) {
  const [retry, setRetry] = useState(0), [state, setState] = useState<{ key: string; data?: Awaited<ReturnType<typeof sharedLessonJournalService.preview>>; error?: string }>({ key: "" });
  const operation = useRef<AbortController | null>(null), key = JSON.stringify([actorId, draftId, draftRevision, retry]);
  useEffect(() => {
    const controller = new AbortController(); operation.current = controller;
    void sharedLessonJournalService.preview({ actorId, draftId, draftRevision, signal: controller.signal }).then(data => {
      if (operation.current === controller && !controller.signal.aborted) setState({ key, data });
    }).catch(error => {
      if (operation.current !== controller || controller.signal.aborted) return;
      console.error("Не удалось показать сверку прежних отметок:", error);
      setState({ key, error: error instanceof Error ? error.message : "Сверка недоступна." });
    }).finally(() => { if (operation.current === controller) operation.current = null; });
    return () => { controller.abort(); if (operation.current === controller) operation.current = null; };
  }, [actorId, draftId, draftRevision, retry, key]);
  useEffect(() => sharedLessonJournalService.subscribe(() => {
    operation.current?.abort(); operation.current = null;
    setState({ key, error: "Источники изменились. Прежняя сверка скрыта; проверьте актуальность проекта и повторите расчёт." });
  }), [key]);
  const current = state.key === key ? state : undefined, busy = !current;
  return <div className={styles.stack}>
    <p className={styles.note}>Сверяем сохранённые ячейки с точным ID исходной пары во всех локальных журналах, включая прежние предметы и группы. Отметки, состав и история не изменяются.</p>
    {busy && <p role="status">Проверяем журналы и сохранённую историю…</p>}{current?.error && <p className={styles.error} role="alert">{current.error}</p>}
    <div className={styles.actions}><button type="button" disabled={busy} onClick={() => setRetry(value => value + 1)}>Повторить сверку</button>{busy && <button type="button" onClick={() => { operation.current?.abort(); operation.current = null; setState({ key, error: "Сверка отменена. Можно повторить её." }); }}>Отменить сверку</button>}</div>
    {current?.data && <SharedJournalResults key={key} {...current.data} />}
  </div>;
}
