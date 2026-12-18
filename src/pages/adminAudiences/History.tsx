import { useEffect, useState } from "react";
import { teachingAudiencesService } from "../../data/teachingAudiencesStore";
import type { AudienceContext } from "../../domain/teachingAudienceTypes";
import AudienceDetails from "./Details";
import styles from "./index.module.scss";

type Result = Awaited<ReturnType<typeof teachingAudiencesService.history>>;
export default function AudienceHistory({ context, audienceId, groups, names }: { context: AudienceContext; audienceId: string; groups: ReadonlyMap<string, string>; names: ReadonlyMap<string, string> }) {
  const [open, setOpen] = useState(false), [page, setPage] = useState(1), [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ key: string; result?: Result; error?: string }>({ key: "" });
  const key = JSON.stringify([context, audienceId, page, retry]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void teachingAudiencesService.history(context, audienceId, page).then(result => { if (!cancelled) setState({ key, result }); }).catch(error => {
      console.error("Не удалось показать историю состава:", error);
      if (!cancelled) setState({ key, error: error instanceof Error ? error.message : "История недоступна." });
    });
    return () => { cancelled = true; };
  }, [context, audienceId, page, retry, key, open]);
  const current = state.key === key ? state : undefined;
  return <details className={styles.panel} onToggle={event => setOpen(event.currentTarget.open)}><summary>История состава</summary>{open && <div className={styles.stack}>
    {!current && <p role="status">Загрузка истории…</p>}{current?.error && <p role="alert">{current.error} <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить</button></p>}
    {current?.result && <><ol className={styles.history}>{current.result.events.map(event => <li key={event.id}>
      <strong>{event.action === "create" ? "Создан" : event.action === "update" ? "Изменён" : "Перенесён в архив"}</strong> · {new Date(event.occurredAt).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })} (МСК)
      <p>{event.reason}</p><p className={styles.note}>Автор: {event.actorId} · версия учётки {event.actorRevision}</p>
      <details className={styles.panel}><summary>Сохранённая версия · {event.after.revision}</summary><h3>{event.after.name}</h3><AudienceDetails audience={event.after} groups={groups} names={names} /></details>
      {event.before && <details className={styles.panel}><summary>До изменения · {event.before.revision}</summary><h3>{event.before.name}</h3><AudienceDetails audience={event.before} groups={groups} names={names} /></details>}
    </li>)}</ol><nav className={styles.actions} aria-label="Страницы истории состава"><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</button><span>{page} / {current.result.pages} · событий {current.result.total}</span><button type="button" disabled={page === current.result.pages} onClick={() => setPage(page + 1)}>Далее</button></nav></>}
  </div>}</details>;
}
