import { useMemo, useRef, useState, type FormEvent } from "react";
import Dropdown from "../../components/Dropdown";
import TemporalField from "../../components/DateTimePicker/Field";
import RecordEditor, { RecordEditorActions } from "../../components/RecordEditor";
import { useUnsavedChangesGuard } from "../../components/UnsavedChangesProvider";
import useUnsavedChangesWarning from "../../hooks/useUnsavedChangesWarning";
import { administrativeDocumentsService, type AdministrativeDocumentsSnapshot } from "../../data/administrativeDocumentsStore";
import { DOCUMENT_KIND_LABELS, type AdministrativeDocument, type AdministrativeDocumentContext, type AdministrativeDocumentDraft, type AdministrativeDocumentKind } from "../../domain/administrativeDocuments";
import DocumentDetails from "./DocumentDetails";
import DocumentHistory from "./DocumentHistory";
import DocumentSubjects from "./DocumentSubjects";
import DocumentEducationLinks from "./DocumentEducationLinks";
import styles from "./index.module.scss";

const draftFor = (record?: AdministrativeDocument): AdministrativeDocumentDraft => ({ kind: record?.kind ?? "order", number: record?.number ?? "", issuedOn: record?.issuedOn ?? "", issuer: record?.issuer ?? "", title: record?.title ?? "", description: record?.description ?? "", subjectAccountIds: record?.subjects.map(row => row.accountId) ?? [] });
export default function DocumentEditor({ initialRecord, initialContext, source, loading, sourceError, onClose, onSaved, onReviewed }: {
  initialRecord?: AdministrativeDocument; initialContext: AdministrativeDocumentContext; source?: AdministrativeDocumentsSnapshot; loading: boolean; sourceError: string;
  onClose(): void; onSaved(message: string): void; onReviewed(snapshot: AdministrativeDocumentsSnapshot): void;
}) {
  const [record, setRecord] = useState(initialRecord), [context, setContext] = useState(initialContext);
  const [mode, setMode] = useState<"read" | "register" | "correct" | "annul">(initialRecord ? "read" : "register");
  const [draft, setDraft] = useState(() => draftFor(initialRecord)), [subjects, setSubjects] = useState(() => initialRecord?.subjects.map(row => ({ id: row.accountId, name: row.name })) ?? []);
  const [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const pending = useRef(false), { requestAction } = useUnsavedChangesGuard();
  const submittedDraft = useMemo(() => ({ ...draft, subjectAccountIds: subjects.map(row => row.id) }), [draft, subjects]);
  const changed = JSON.stringify(submittedDraft) !== JSON.stringify(draftFor(record));
  const dirty = mode !== "read" && (changed || reason !== "");
  useUnsavedChangesWarning(dirty || busy);
  const stale = Boolean(source && (source.revision !== context.expectedRevision || source.actorRevision !== context.actorRevision || source.accountsRevision !== context.accountsRevision));
  const locked = busy || loading || Boolean(sourceError) || !source || stale;
  const close = () => { if (!busy) requestAction(onClose); };
  const review = async () => {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try {
      const latest = await administrativeDocumentsService.read(context.actorId), target = record && latest.documents.find(row => row.id === record.id);
      if (record && (!target || mode !== "read" && target.revision !== record.revision)) throw new Error("Сам документ изменился. Ввод сохранён; откройте актуальную карточку заново.");
      if (mode === "read" && target) { setRecord(target); setDraft(draftFor(target)); setSubjects(target.subjects.map(row => ({ id: row.accountId, name: row.name }))); }
      setContext({ actorId: context.actorId, actorRevision: latest.actorRevision, expectedRevision: latest.revision, accountsRevision: latest.accountsRevision });
      onReviewed(latest);
    } catch (failure) { console.error("Не удалось перепроверить контекст документа:", failure); setError(failure instanceof Error ? failure.message : "Не удалось перепроверить данные. Ввод сохранён."); }
    finally { pending.current = false; setBusy(false); }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (locked || pending.current || mode === "read") return;
    pending.current = true; setBusy(true); setError("");
    try {
      if (mode === "register") await administrativeDocumentsService.execute({ ...context, type: "register", draft: submittedDraft });
      else {
        if (!record) throw new Error("Сначала выберите документ.");
        const base = { ...context, documentId: record.id, documentRevision: record.revision, reason };
        await administrativeDocumentsService.execute(mode === "correct" ? { ...base, type: "correct", draft: submittedDraft } : { ...base, type: "annul" });
      }
      await onSaved(mode === "register" ? "Документ зарегистрирован." : mode === "correct" ? "Исправление сохранено в истории." : "Документ аннулирован. История сохранена.");
    } catch (failure) { console.error("Не удалось выполнить действие с документом:", failure); setError(failure instanceof Error ? failure.message : "Действие недоступно. Ввод сохранён."); }
    finally { pending.current = false; setBusy(false); }
  };
  const start = (next: "correct" | "annul") => requestAction(() => { setMode(next); setReason(""); setError(""); });
  return <RecordEditor title={mode === "register" ? "Регистрация документа" : mode === "correct" ? "Исправление реквизитов" : mode === "annul" ? "Аннулирование документа" : record?.title ?? "Документ"} dirty={mode === "read" ? undefined : dirty} busy={busy} onClose={close}>
    {(error || sourceError) && <p className={styles.error} role="alert">{error || sourceError}</p>}
    {(stale || sourceError || error) && <div className={styles.notice}><p>{stale || sourceError ? "Реестр или учётные записи изменились. Перепроверьте данные перед продолжением." : "Введённые значения сохранены. Можно перепроверить актуальность данных."}</p><button type="button" disabled={busy || loading} onClick={() => void review()}>Перепроверить, сохранив ввод</button></div>}
    {mode === "read" && record ? <><DocumentDetails document={record} />{record.status === "registered" && <div className={styles.actions}><button type="button" disabled={locked} onClick={() => start("correct")}>Исправить реквизиты</button><button type="button" disabled={locked} onClick={() => start("annul")}>Аннулировать</button></div>}</> : <form onSubmit={event => void save(event)}>
      {mode === "annul" ? record && <DocumentDetails document={record} /> : <>
        <fieldset className={styles.fields} disabled={locked}><legend>Реквизиты документа</legend><div className={styles.grid}>
          <Dropdown label="Вид документа" disabled={locked} value={draft.kind} options={Object.entries(DOCUMENT_KIND_LABELS).map(([value, label]) => ({ value, label }))} onChange={value => setDraft({ ...draft, kind: value as AdministrativeDocumentKind })} />
          <label className={styles.field}>Номер<input required maxLength={80} value={draft.number} onChange={event => setDraft({ ...draft, number: event.target.value })} /></label>
          <TemporalField label="Дата документа" value={draft.issuedOn} required disabled={locked} onChange={issuedOn => setDraft({ ...draft, issuedOn })} />
          <label className={styles.field}>Издатель<input required minLength={2} maxLength={240} value={draft.issuer} onChange={event => setDraft({ ...draft, issuer: event.target.value })} /></label>
        </div><label className={styles.field}>Название<input required minLength={2} maxLength={240} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
          <label className={styles.field}>Примечание<textarea maxLength={2000} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>
        </fieldset><DocumentSubjects context={context} selected={subjects} disabled={locked} onChange={setSubjects} />
      </>}
      {mode !== "register" && <label className={styles.field}>Причина {mode === "annul" ? "аннулирования" : "исправления"}<textarea required minLength={3} maxLength={1000} disabled={locked} value={reason} onChange={event => setReason(event.target.value)} /></label>}
      <RecordEditorActions label={mode === "register" ? "Зарегистрировать" : mode === "correct" ? "Сохранить исправление" : "Аннулировать документ"} disabled={locked || mode === "correct" && !changed || mode === "annul" && reason.trim().length < 3} busy={busy} onCancel={close} hint={mode === "annul" ? "Аннулирование сохраняет карточку и все предыдущие версии." : "Регистрация фиксирует реквизиты и связи. Учебные действия выполняются отдельно."} />
    </form>}
    {record && mode === "read" && <DocumentEducationLinks document={record} context={context} disabled={locked} onBusy={setBusy} onSaved={onSaved} onReview={review} />}
    {record && <DocumentHistory context={context} documentId={record.id} />}
  </RecordEditor>;
}
