import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import SearchField from "../../components/SearchField";
import Tabs from "../../components/Tabs";
import useUnsavedChangesWarning from "../../hooks/useUnsavedChangesWarning";
import { administrativeDocumentsService } from "../../data/administrativeDocumentsStore";
import type { AdministrativeDocument, AdministrativeDocumentContext } from "../../domain/administrativeDocumentTypes";
import styles from "./index.module.scss";

type Result = Awaited<ReturnType<typeof administrativeDocumentsService.findEducationEvents>>;
type Target = Result["items"][number];
export default function DocumentEducationLinks({ document, context, disabled, onBusy, onSaved, onReview }: {
  document: AdministrativeDocument; context: AdministrativeDocumentContext; disabled: boolean; onBusy(value: boolean): void; onSaved(message: string): void; onReview(): Promise<void>;
}) {
  const [open, setOpen] = useState(false), [tab, setTab] = useState("linked"), [query, setQuery] = useState(""), [page, setPage] = useState(1), [retry, setRetry] = useState(0);
  const [target, setTarget] = useState<{ item: Target; removing: boolean } | null>(null), [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [state, setState] = useState<{ key: string; result?: Result; error?: string }>({ key: "" });
  const pending = useRef(false), key = JSON.stringify([context, document.id, tab, query, page, retry]);
  useUnsavedChangesWarning(Boolean(target) || busy);
  const writable = !disabled && document.status === "registered";
  useEffect(() => {
    if (!open || disabled) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void administrativeDocumentsService.findEducationEvents(context, document.id, query, tab === "linked", page).then(result => {
        if (!cancelled) setState({ key, result });
      }).catch(failure => {
        console.error("Не удалось показать связи документа с обучением:", failure);
        if (!cancelled) setState({ key, error: failure instanceof Error ? failure.message : "События недоступны." });
      });
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [context, disabled, document.id, key, open, page, query, retry, tab]);
  const current = state.key === key ? state : undefined;
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!writable || pending.current || !target) return;
    pending.current = true; setBusy(true); onBusy(true); setError("");
    try {
      await administrativeDocumentsService.execute({ ...context, type: target.removing ? "unlink-education" : "link-education", documentId: document.id, documentRevision: document.revision, educationEventId: target.item.eventId, reason });
      await onSaved(target.removing ? "Связь снята. Причина и прежняя версия сохранены в истории документа." : "Документ связан с событием обучения.");
    } catch (failure) { console.error("Не удалось сохранить связь документа с обучением:", failure); setError(failure instanceof Error ? failure.message : "Связь не сохранена. Ввод сохранён."); }
    finally { pending.current = false; setBusy(false); onBusy(false); }
  };
  return <details className={styles.panel} onToggle={event => setOpen(event.currentTarget.open)}><summary>События обучения · {document.educationLinks?.length ?? 0}</summary>
    {open && <div className={styles.stack}><p className={styles.note}>Связь фиксируется сейчас по ID существующего события. Она не меняет дату, основание и состояние обучения студента.</p>
      {target ? <form className={styles.stack} onSubmit={event => void save(event)}>
        <h3>{target.removing ? "Снять связь" : "Связать с документом"}</h3><p>{target.item.name} · {target.item.label}{target.item.effectiveDate && ` · ${target.item.effectiveDate.split("-").reverse().join(".")}`}</p>
        <label className={styles.field}>Причина<textarea required minLength={3} maxLength={1000} disabled={!writable} value={reason} onChange={event => setReason(event.target.value)} /></label>
        {error && <div className={styles.error}><p role="alert">{error}</p><button type="button" disabled={busy} onClick={() => void onReview()}>Перепроверить, сохранив ввод</button></div>}
        <div className={styles.actions}><button type="button" disabled={busy} onClick={() => { setTarget(null); setReason(""); setError(""); }}>Отмена</button><button type="submit" disabled={!writable || reason.trim().length < 3}>{busy ? "Сохраняем…" : target.removing ? "Снять связь" : "Сохранить связь"}</button></div>
      </form> : <>
        <Tabs ariaLabel="События документа" value={tab} items={[{ value: "linked", label: "Связанные" }, { value: "available", label: "Добавить связь" }]} onChange={value => { setTab(value); setPage(1); }} />
        <SearchField label="Поиск по студенту, группе или событию" value={query} onChange={value => { setQuery(value.slice(0, 256)); setPage(1); }} onSearch={() => setRetry(value => value + 1)} />
        {!disabled && !current && <p role="status">Загрузка событий…</p>}
        {current?.error && <p role="alert">{current.error} <button type="button" disabled={disabled} onClick={() => setRetry(value => value + 1)}>Повторить</button></p>}
        {current?.result && <><ul className={styles.subjects}>{current.result.items.map(item => <li key={item.eventId}><span>{item.name}<small>{item.label}{item.effectiveDate && ` · ${item.effectiveDate.split("-").reverse().join(".")}`} · {item.groupName || item.eventId}</small>{tab !== "linked" && item.problem && <small>{item.problem}</small>}{!item.missing && <Link to={`/admin/students/${encodeURIComponent(item.accountId)}/education?event=${encodeURIComponent(item.eventId)}`}>Событие и основание</Link>}</span>
          {document.status === "registered" && <button type="button" disabled={disabled || tab !== "linked" && Boolean(item.problem)} onClick={() => { setTarget({ item, removing: tab === "linked" }); setReason(""); setError(""); }}>{tab === "linked" ? "Снять связь" : "Связать"}</button>}
        </li>)}</ul>{!current.result.total && <p>{tab === "linked" ? "Связанные события не найдены." : "Подходящие события не найдены."}</p>}
          {current.result.pages > 1 && <nav className={styles.actions} aria-label="Страницы событий документа"><button type="button" disabled={disabled || current.result.page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>Назад</button><span>{current.result.page} / {current.result.pages}</span><button type="button" disabled={disabled || current.result.page >= current.result.pages} onClick={() => setPage(value => value + 1)}>Далее</button></nav>}
        </>}
      </>}
    </div>}
  </details>;
}
