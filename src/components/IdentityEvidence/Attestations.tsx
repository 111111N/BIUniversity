import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import TemporalField from "../DateTimePicker/Field";
import { useUnsavedChangesGuard } from "../UnsavedChangesProvider";
import useUnsavedChangesWarning from "../../hooks/useUnsavedChangesWarning";
import { identityAttestationsService, type IdentityAttestationsSnapshot } from "../../data/identityAttestationsStore";
import { isAttestationDate, type IdentityAttestationContext } from "../../domain/identityAttestations";
import type { IdentityEvidenceKind } from "../../domain/identityEvidence";
import AttestationDocuments, { type SourceChoice } from "./AttestationDocuments";
import styles from "./index.module.scss";

interface Props { actorId: string; kind: IdentityEvidenceKind; targetId: string }
type Editor = { mode: "register"; context: IdentityAttestationContext; value: string; asOfDate: string; locator: string; reason: string; source?: SourceChoice }
  | { mode: "withdraw"; context: IdentityAttestationContext; recordId: string; value: string; asOfDate: string; reason: string };
const timeText = (value: string) => `${new Date(value).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })} мск`;
const sourceLabels: Record<string, string> = { registered: "Документ зарегистрирован", changed: "Документ изменён после внесения; ниже сохранены прежние реквизиты", annulled: "Документ аннулирован; сведения автоматически не отозваны", missing: "Документ отсутствует в текущем реестре", unmatched: "Сохранённая версия основания не совпала с историей документа; требуется проверка" };
function AttestationsView({ actorId, kind, targetId }: Props) {
  const [open, setOpen] = useState(false), [page, setPage] = useState(1), [editor, setEditor] = useState<Editor | null>(null);
  const [state, setState] = useState<{ key: string; snapshot?: IdentityAttestationsSnapshot; loading: boolean; error: string }>({ key: "", loading: false, error: "" });
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const generation = useRef(0), pending = useRef(false), formId = useId(), { requestAction } = useUnsavedChangesGuard();
  const invalidate = useCallback(() => { generation.current++; }, []);
  const key = JSON.stringify([actorId, kind, targetId, page]);
  const refresh = useCallback(() => {
    if (!open) return;
    const request = ++generation.current;
    setState({ key, loading: true, error: "" });
    void identityAttestationsService.read(actorId, kind, targetId, page).then(snapshot => {
      if (request === generation.current) setState({ key, snapshot, loading: false, error: "" });
    }).catch(failure => {
      console.error("Не удалось обновить подтверждающие сведения:", failure);
      if (request === generation.current) setState({ key, loading: false, error: failure instanceof Error ? failure.message : "Сведения временно недоступны." });
    });
  }, [actorId, kind, targetId, page, key, open]);
  useEffect(() => {
    if (!open) return;
    refresh(); const stop = identityAttestationsService.subscribe(refresh);
    return () => { invalidate(); stop(); };
  }, [refresh, open, invalidate]);
  const visible = state.key === key ? state : undefined, snapshot = visible?.snapshot;
  const dirty = Boolean(editor && (editor.reason || editor.mode === "register" && (editor.value || editor.asOfDate || editor.locator || editor.source)));
  useUnsavedChangesWarning(dirty || busy);
  const stale = Boolean(editor && snapshot && JSON.stringify(editor.context) !== JSON.stringify(snapshot.context));
  const locked = busy || !snapshot || Boolean(visible?.error) || stale;
  const cancel = () => { if (!busy) requestAction(() => { setEditor(null); setError(""); }); };
  const review = async () => {
    if (!editor || pending.current) return;
    pending.current = true; setBusy(true); setError("");
    const request = ++generation.current;
    try {
      const latest = await identityAttestationsService.read(actorId, kind, targetId, page);
      if (request !== generation.current) return;
      setState({ key, snapshot: latest, loading: false, error: "" });
      setEditor(previous => previous ? previous.mode === "register" ? { ...previous, context: latest.context, source: undefined } : { ...previous, context: latest.context } : null);
      setMessage("Контекст обновлён. Для внесения сведений выберите документ заново; остальные поля сохранены.");
    } catch (failure) { console.error("Не удалось перепроверить основания сведений:", failure); setError(failure instanceof Error ? failure.message : "Не удалось перепроверить данные. Ввод сохранён."); }
    finally { pending.current = false; setBusy(false); }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!editor || locked || pending.current) return;
    pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      if (editor.mode === "register") {
        if (!editor.source) throw new Error("Выберите документ-основание.");
        await identityAttestationsService.register(editor.context, { value: editor.value, asOfDate: editor.asOfDate, locator: editor.locator,
          reason: editor.reason, sourceId: editor.source.id, sourceRevision: editor.source.revision });
      } else await identityAttestationsService.withdraw(editor.context, editor.recordId, editor.reason);
      setEditor(null); setMessage(editor.mode === "register" ? "Сведения внесены. Текущая карточка не изменена." : "Сведения отозваны. Запись и причина сохранены.");
      refresh();
    } catch (failure) { console.error("Не удалось сохранить подтверждающие сведения:", failure); setError(failure instanceof Error ? failure.message : "Не удалось сохранить сведения. Ввод сохранён."); }
    finally { pending.current = false; setBusy(false); }
  };
  const valid = editor && editor.reason.trim().length >= 3 && (editor.mode === "withdraw" || editor.source && isAttestationDate(editor.asOfDate)
    && editor.locator.trim().length >= 1 && (kind === "person-name" ? editor.value.trim().length >= 2 : !editor.value.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editor.value.trim())));
  return <details className={styles.evidence} open={open} aria-busy={busy}>
    <summary aria-disabled={busy} onClick={event => { event.preventDefault(); if (busy) return; if (open) requestAction(() => { setEditor(null); setOpen(false); }); else setOpen(true); }}>Сведения по документам</summary>
    {open && <div className={styles.body}>
      <p className={styles.note}>Отдельные сведения на указанную дату. Их вносит настройщик по документу; система не проверяет подлинность источника и не меняет текущую карточку.</p>
      {(!visible || visible.loading) && <p role="status">Читаем сведения и основания…</p>}
      {visible?.error && <p className={styles.error} role="alert">{visible.error} <button type="button" onClick={refresh}>Повторить чтение</button></p>}
      {error && <p className={styles.error} role="alert">{error}</p>}{message && <p role="status">{message}</p>}
      {snapshot && !editor && <button type="button" disabled={busy} onClick={() => { setMessage(""); setError(""); setEditor({ mode: "register", context: snapshot.context, value: "", asOfDate: "", locator: "", reason: "" }); }}>Внести сведения по документу</button>}
      {editor && <form className={styles.form} onSubmit={event => void save(event)}>
        <h3>{editor.mode === "register" ? "Новые сведения на дату" : "Отзыв сведений"}</h3>
        {editor.mode === "withdraw" && <p>Запись на {editor.asOfDate}: <strong>{editor.value || "Почта не указана"}</strong> · ID: {editor.recordId}</p>}
        {(stale || visible?.error || error) && <div className={styles.notice}><p>Перед продолжением перепроверьте актуальность оснований. Ввод сохранён.</p><button type="button" disabled={busy} onClick={() => void review()}>Перепроверить, сохранив ввод</button></div>}
        <fieldset disabled={locked} className={styles.form}>
          <legend className={styles.srOnly}>Значение и основание</legend>
          {editor.mode === "register" && <>
            <label className={styles.field} htmlFor={`${formId}-value`}>{kind === "person-name" ? "ФИО по документу" : "Почта по документу (пусто — не указана)"}<input id={`${formId}-value`} required={kind === "person-name"} maxLength={kind === "person-name" ? 120 : 254} value={editor.value} onChange={event => { const value = event.target.value; setEditor(previous => previous?.mode === "register" ? { ...previous, value } : previous); }} /></label>
            <TemporalField label="Сведения на дату" value={editor.asOfDate} required disabled={locked} onChange={asOfDate => setEditor(previous => previous?.mode === "register" ? { ...previous, asOfDate } : previous)} />
            <AttestationDocuments key={JSON.stringify(editor.context)} context={editor.context} disabled={locked} selected={editor.source} onSelect={source => setEditor(previous => previous?.mode === "register" ? { ...previous, source } : previous)} />
            <label className={styles.field} htmlFor={`${formId}-locator`}>Страница или пункт документа<input id={`${formId}-locator`} required maxLength={500} value={editor.locator} onChange={event => { const locator = event.target.value; setEditor(previous => previous?.mode === "register" ? { ...previous, locator } : previous); }} /></label>
          </>}
          <label className={styles.field} htmlFor={`${formId}-reason`}>{editor.mode === "register" ? "Причина внесения" : "Причина отзыва"}<textarea id={`${formId}-reason`} required minLength={3} maxLength={1000} value={editor.reason} onChange={event => { const reason = event.target.value; setEditor(previous => previous ? { ...previous, reason } : null); }} /></label>
        </fieldset>
        <div className={styles.actions}><button type="submit" disabled={locked || !valid}>{busy ? "Сохраняем…" : editor.mode === "register" ? "Внести сведения" : "Отозвать сведения"}</button><button type="button" disabled={busy} onClick={cancel}>Отмена</button></div>
      </form>}
      {snapshot && <>{snapshot.conflicting && <p className={styles.notice}>На одну дату внесены разные действующие значения. Приоритет автоматически не выбирается; проверьте основания.</p>}<p className={styles.note} role="status">Записей: {snapshot.total} · сначала последние внесённые</p><ol className={styles.entries}>{snapshot.items.map(({ record, withdrawal, sourceState }) => <li key={record.id}>
        <header><strong>{withdrawal ? "Отозванные сведения" : "Внесённые сведения"} на {record.asOfDate}</strong><span>Внесено: {timeText(record.recordedAt)}</span></header>
        <p><strong>{record.value || "Почта не указана"}</strong></p>
        <p>Основание: <Link to={`/admin/documents?document=${encodeURIComponent(record.source.documentId)}`}>№ {record.source.number} от {record.source.issuedOn}</Link> · {record.source.title} · {record.source.issuer}</p>
        <p>Страница/пункт: {record.locator}</p><p>Причина: {record.reason}</p>
        <p className={styles.note}>{sourceLabels[sourceState]}. Снимок основания: ревизия {record.source.revision}, событие {record.source.eventId}.</p>
        <p className={styles.note}>Автор (ID): {record.actorId} · запись: {record.id}</p>
        {withdrawal ? <p>Отозвано: {timeText(withdrawal.recordedAt)} · автор (ID): {withdrawal.actorId} · {withdrawal.reason}</p> : <button type="button" disabled={Boolean(editor) || busy} onClick={() => { setError(""); setMessage(""); setEditor({ mode: "withdraw", context: snapshot.context, recordId: record.id, value: record.value, asOfDate: record.asOfDate, reason: "" }); }}>Отозвать с причиной</button>}
      </li>)}</ol>
        {!snapshot.total && <p className={styles.note}>Сведения по документам пока не вносились. Значения из текущей карточки сюда автоматически не копируются.</p>}
        {snapshot.pages > 1 && <nav className={styles.pagination} aria-label="Страницы сведений по документам"><button type="button" disabled={Boolean(editor) || busy || snapshot.page <= 1} onClick={() => setPage(snapshot.page - 1)}>Назад</button><span>{snapshot.page} / {snapshot.pages}</span><button type="button" disabled={Boolean(editor) || busy || snapshot.page >= snapshot.pages} onClick={() => setPage(snapshot.page + 1)}>Далее</button></nav>}
      </>}
    </div>}
  </details>;
}
export default function IdentityAttestations(props: Props) { return <AttestationsView key={JSON.stringify([props.actorId, props.kind, props.targetId])} {...props} />; }
