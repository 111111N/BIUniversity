import { useEffect, useState } from "react";
import { sharedLessonDraftsService } from "../../data/sharedLessonDraftsStore";
import SharedDraftSnapshot from "./SharedDraftSnapshot";
import styles from "./index.module.scss";

export default function SharedDraftHistory({ actorId, draftId, revision, groups, names }: { actorId: string; draftId: string; revision: number; groups: ReadonlyMap<string, string>; names: ReadonlyMap<string, string> }) {
  const [page, setPage] = useState(1), [open, setOpen] = useState(false), [state, setState] = useState<{ key: string; data?: ReturnType<typeof sharedLessonDraftsService.history>; error?: string }>({ key: "" });
  const key = JSON.stringify([actorId, draftId, revision, page]);
  useEffect(() => {
    if (!open) return;
    try { setState({ key, data: sharedLessonDraftsService.history(actorId, draftId, page) }); }
    catch (error) { console.error("Не удалось показать историю общего занятия:", error); setState({ key, error: error instanceof Error ? error.message : "История недоступна." }); }
  }, [actorId, draftId, page, open, key]);
  const current = state.key === key ? state : undefined, pages = Math.max(1, Math.ceil((current?.data?.total ?? 0) / 20));
  return <details className={styles.panel} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}><summary>История проекта</summary>{open && <>
    {current?.error && <p className={styles.error} role="alert">{current.error}</p>}{!current && <p role="status">Читаем историю…</p>}
    <ol className={styles.history}>{current?.data?.events.map(row => <li key={row.id}><p>{new Date(row.occurredAt).toLocaleString("ru-RU")} · {row.action === "create" ? "Создан" : row.action === "refresh" ? "Обновлён" : "Архивирован"}</p><small className={styles.note}>Автор: {names.get(row.actorId) ?? row.actorId} · {row.actorId} · версия {row.actorRevision} · событие {row.id}</small><p>Описание операции: {row.reason}</p>
      {row.before && <details className={styles.panel}><summary>До изменения · версия {row.before.revision}</summary><SharedDraftSnapshot draft={row.before} groups={groups} names={names} /></details>}
      <details className={styles.panel}><summary>После изменения · версия {row.after.revision}</summary><SharedDraftSnapshot draft={row.after} groups={groups} names={names} /></details>
    </li>)}</ol>
    {pages > 1 && <nav className={styles.actions} aria-label="Страницы истории проекта"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</button><span>{page} / {pages}</span><button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Далее</button></nav>}
  </>}</details>;
}
