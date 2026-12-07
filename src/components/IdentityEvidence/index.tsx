import { useCallback, useEffect, useRef, useState } from "react";
import { accountService, subscribeAccounts } from "../../data/accountStore";
import type { IdentityEvidenceKind, IdentityEvidencePage } from "../../domain/identityEvidence";
import styles from "./index.module.scss";
import IdentityAttestations from "./Attestations";

interface Props { actorId: string; kind: IdentityEvidenceKind; targetId: string }
const valueText = (value: string) => value || "Не указана";

function EvidenceView({ actorId, kind, targetId }: Props) {
  const [open, setOpen] = useState(false), [page, setPage] = useState(1);
  const [state, setState] = useState<{ key: string; snapshot?: IdentityEvidencePage; error: string; loading: boolean }>({ key: "", error: "", loading: false });
  const generation = useRef(0);
  const invalidate = useCallback(() => { generation.current++; }, []);
  const key = JSON.stringify([actorId, kind, targetId, page]);
  const refresh = useCallback(() => {
    if (!open) return;
    const request = ++generation.current;
    setState({ key, error: "", loading: true });
    void accountService.identityEvidence({ actorId, query: { kind, id: targetId, page } }).then(snapshot => {
      if (request === generation.current) setState({ key, snapshot, loading: false, error: "" });
    }).catch(error => {
      console.error("Не удалось открыть историю значений:", error);
      if (request === generation.current) setState({ key, loading: false, error: error instanceof Error ? error.message : "История временно недоступна." });
    });
  }, [actorId, kind, targetId, page, key, open]);
  useEffect(() => {
    if (!open) return;
    refresh();
    const stop = subscribeAccounts(refresh);
    return () => { invalidate(); stop(); };
  }, [refresh, open, invalidate]);
  const visible = state.key === key ? state : undefined;
  const snapshot = visible?.snapshot;
  const name = kind === "person-name";
  const title = name ? "История ФИО и внешнего ID" : "История почты этой учётной записи";
  return <details className={styles.evidence} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{title}</summary>
    {open && <div className={styles.body}>
      <p className={styles.note}>{name ? "Снимки человека по personId; одинаковое ФИО не объединяет людей." : "Изменения по accountId; почта других учётных записей человека сюда не включается."} Время означает запись в локальный аудит, а не дату начала действия данных.</p>
      {(!visible || visible.loading) && <p role="status">Читаем сохранённую историю…</p>}
      {visible?.error && <p className={styles.error} role="alert">{visible.error} <button type="button" onClick={refresh}>Повторить чтение</button></p>}
      {snapshot && <>
        <p className={styles.current}>Текущее {name ? "ФИО" : "значение"}: <strong>{name ? snapshot.current : valueText(snapshot.current)}</strong> · ревизия {snapshot.revision}</p>
        <ul className={styles.notes}>{snapshot.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
        <p className={styles.note} role="status">{name ? "Снимков" : "Изменений"}: {snapshot.total} · сначала последние записи</p>
        <ol className={styles.entries} start={(snapshot.page - 1) * 20 + 1}>{snapshot.entries.map(entry => <li key={entry.id}>
          <header><strong>{name ? "Снимок человека" : "Изменение почты"}</strong>{entry.exactTime ? <time dateTime={entry.recordedAt}>{new Date(entry.recordedAt).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })} мск</time> : <span>Точный момент не сохранён · исходная дата: {entry.recordedAt}</span>}</header>
          <dl>
            <div><dt>{name ? "ФИО в предыдущем снимке" : "Было"}</dt><dd>{entry.before === undefined ? "Предыдущего снимка нет" : name ? entry.before : valueText(entry.before)}</dd></div>
            <div><dt>{name ? "ФИО в этом снимке" : "Стало"}</dt><dd>{name ? entry.after : valueText(entry.after)}</dd></div>
          </dl>
          {name && <p>Внешний ID в снимке: {entry.externalReference ? `${entry.externalReference.source}: ${entry.externalReference.value}` : "Не указан"}</p>}
          <p className={styles.note}>Автор (ID): {entry.actorId} · событие: {entry.id} · ревизия: {entry.revision ?? "не сохранена"}</p>
        </li>)}</ol>
        {snapshot.pages > 1 && <nav className={styles.pagination} aria-label={`Страницы: ${title}`}><button type="button" disabled={snapshot.page <= 1} onClick={() => setPage(snapshot.page - 1)}>Назад</button><span>{snapshot.page} / {snapshot.pages}</span><button type="button" disabled={snapshot.page >= snapshot.pages} onClick={() => setPage(snapshot.page + 1)}>Далее</button></nav>}
      </>}
    </div>}
  </details>;
}

export default function IdentityEvidence(props: Props) {
  return <><EvidenceView key={JSON.stringify([props.actorId, props.kind, props.targetId])} {...props} /><IdentityAttestations {...props} /></>;
}
