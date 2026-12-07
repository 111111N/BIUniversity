import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { administrativeDocumentsService } from "../../data/administrativeDocumentsStore";
import type { AdministrativeDocumentContext, AdministrativeDocumentEvent } from "../../domain/administrativeDocuments";
import DocumentDetails from "./DocumentDetails";
import styles from "./index.module.scss";

type Result = Awaited<ReturnType<typeof administrativeDocumentsService.history>>;
const labels = { register: "Зарегистрирован", correct: "Исправлен", annul: "Аннулирован", "link-education": "Добавлена связь с обучением", "unlink-education": "Снята связь с обучением" };
function ChangedEducationLink({ event }: { event: AdministrativeDocumentEvent }) {
  const link = event.educationLink ?? (event.action === "link-education" ? event.after.educationLinks?.at(-1) : event.action === "unlink-education" ? event.before?.educationLinks?.find(before => !event.after.educationLinks?.some(after => after.eventId === before.eventId)) : undefined);
  return link ? <p><Link to={`/admin/students/${encodeURIComponent(link.accountId)}/education?event=${encodeURIComponent(link.eventId)}`}>Событие обучения · {link.eventId}</Link></p> : null;
}
export default function DocumentHistory({ context, documentId }: { context: AdministrativeDocumentContext; documentId: string }) {
  const [open, setOpen] = useState(false), [page, setPage] = useState(1), [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ key: string; result?: Result; error?: string }>({ key: "" });
  const key = JSON.stringify([context, documentId, page, retry]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void administrativeDocumentsService.history(context, documentId, page).then(result => {
      if (!cancelled) setState({ key, result });
    }).catch(error => {
      console.error("Не удалось показать историю документа:", error);
      if (!cancelled) setState({ key, error: error instanceof Error ? error.message : "История недоступна." });
    });
    return () => { cancelled = true; };
  }, [context, documentId, page, retry, key, open]);
  const current = state.key === key ? state : undefined;
  return <details className={styles.panel} onToggle={event => setOpen(event.currentTarget.open)}><summary>История регистрации и изменений</summary>
    {open && <div className={styles.stack}>{!current && <p role="status">Загрузка истории…</p>}{current?.error && <p role="alert">{current.error} <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить</button></p>}
      {current?.result && <><p className={styles.note}>Событий: {current.result.total}. Дата документа не заменяет время регистрации.</p><ol className={styles.history}>{current.result.items.map(event => <li key={event.id}>
        <strong>{labels[event.action]}</strong> · {new Date(event.occurredAt).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })} (Москва)
        <p className={styles.note}>Автор: {event.actorId}</p>{event.reason && <p>Причина: {event.reason}</p>}
        <ChangedEducationLink event={event} />
        <details className={styles.panel}><summary>Реквизиты версии {event.after.revision}</summary><DocumentDetails document={event.after} /></details>
        {event.before && <details className={styles.panel}><summary>Реквизиты до изменения</summary><DocumentDetails document={event.before} /></details>}
      </li>)}</ol>{current.result.pages > 1 && <nav className={styles.actions} aria-label="Страницы истории документа"><button type="button" disabled={current.result.page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>Назад</button><span>{current.result.page} / {current.result.pages}</span><button type="button" disabled={current.result.page >= current.result.pages} onClick={() => setPage(value => value + 1)}>Далее</button></nav>}</>}
    </div>}
  </details>;
}
