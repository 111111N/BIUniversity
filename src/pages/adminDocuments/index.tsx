import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Card from "../../components/Card";
import Dropdown from "../../components/Dropdown";
import SearchField from "../../components/SearchField";
import { useRole } from "../../components/RoleContext";
import { administrativeDocumentsService, type AdministrativeDocumentsSnapshot } from "../../data/administrativeDocumentsStore";
import { DOCUMENT_KIND_LABELS, type AdministrativeDocument, type AdministrativeDocumentContext } from "../../domain/administrativeDocuments";
import { matchesSearchText } from "../../domain/search";
import DocumentEditor from "./DocumentEditor";
import styles from "./index.module.scss";

function DocumentsWorkspace({ actorId }: { actorId: string }) {
  const [params, setParams] = useSearchParams();
  const requestedId = params.get("document"), eventFilter = params.get("event");
  const [source, setSource] = useState<{ snapshot?: AdministrativeDocumentsSnapshot; loading: boolean; error: string }>({ loading: true, error: "" });
  const [query, setQuery] = useState(""), [status, setStatus] = useState("all"), [kind, setKind] = useState("all"), [page, setPage] = useState(1), [message, setMessage] = useState("");
  const [editor, setEditor] = useState<{ record?: AdministrativeDocument; context: AdministrativeDocumentContext } | null>(null);
  const [editorSession, setEditorSession] = useState(0);
  const generation = useRef(0);
  const invalidate = useCallback(() => { generation.current++; }, []);
  const refresh = useCallback(() => {
    const request = ++generation.current;
    setSource(previous => ({ ...previous, loading: true }));
    void administrativeDocumentsService.read(actorId).then(snapshot => {
      if (generation.current === request) setSource({ snapshot, loading: false, error: "" });
    }).catch(error => {
      console.error("Не удалось обновить страницу реестра документов:", error);
      if (generation.current === request) setSource({ loading: false, error: error instanceof Error ? error.message : "Реестр недоступен." });
    });
  }, [actorId]);
  useEffect(() => { refresh(); const stop = administrativeDocumentsService.subscribe(refresh); return () => { invalidate(); stop(); }; }, [refresh, invalidate]);
  const snapshot = source.snapshot;
  const rows = useMemo(() => (snapshot?.documents ?? []).filter(row => (!eventFilter || row.educationLinks?.some(link => link.eventId === eventFilter)) && (status === "all" || row.status === status) && (kind === "all" || row.kind === kind)
    && matchesSearchText([row.number, row.title, row.issuer, row.description, ...row.subjects.map(subject => `${subject.name} ${subject.accountId}`)].join(" "), query))
    .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || a.number.localeCompare(b.number, "ru") || a.id.localeCompare(b.id)), [snapshot, status, kind, query, eventFilter]);
  const requestedRecord = requestedId && snapshot?.documents.find(row => row.id === requestedId);
  const selectedEditor = editor ?? (requestedRecord && snapshot ? { record: requestedRecord, context: { actorId, expectedRevision: snapshot.revision, actorRevision: snapshot.actorRevision, accountsRevision: snapshot.accountsRevision } } : null);
  const close = () => { setEditor(null); if (requestedId !== null) { const next = new URLSearchParams(params); next.delete("document"); setParams(next, { replace: true }); } };
  const finishSave = async (text: string) => {
    setMessage(text);
    if (!requestedId) { setEditor(null); return; }
    try {
      const latest = await administrativeDocumentsService.read(actorId);
      invalidate(); setSource({ snapshot: latest, loading: false, error: "" }); setEditor(null); setEditorSession(value => value + 1);
    } catch (error) {
      console.error("Изменение документа сохранено, но карточку не удалось перечитать:", error);
      setSource({ loading: false, error: "Изменение сохранено. Не удалось перечитать реестр; повторите чтение данных." });
    }
  };
  const pages = Math.max(1, Math.ceil(rows.length / 20)), currentPage = Math.min(page, pages);
  const open = (record?: AdministrativeDocument) => {
    if (!snapshot || source.loading || source.error) return;
    if (requestedId !== null) { const next = new URLSearchParams(params); next.delete("document"); setParams(next, { replace: true }); }
    setMessage(""); setEditor({ record, context: { actorId, expectedRevision: snapshot.revision, actorRevision: snapshot.actorRevision, accountsRevision: snapshot.accountsRevision } });
  };
  return <div className={styles.page}><h1>Документы и приказы</h1>
    {message && <p role="status">{message}</p>}
    {requestedId && snapshot && !requestedRecord && !source.loading && <Card className={styles.error} role="alert">Документ по ссылке недоступен. <button type="button" onClick={close}>К реестру</button></Card>}
    {selectedEditor ? <DocumentEditor key={`${selectedEditor.record?.id ?? "new"}:${editorSession}`} initialRecord={selectedEditor.record} initialContext={selectedEditor.context} source={snapshot} loading={source.loading} sourceError={source.error} onClose={close} onSaved={finishSave} onReviewed={latest => { generation.current++; setSource({ snapshot: latest, loading: false, error: "" }); }} /> : <>
      <Card className={styles.stack}><SearchField label="Поиск по реквизитам и связанным учётным записям" value={query} onChange={value => { setQuery(value.slice(0, 256)); setPage(1); }} />
        <div className={styles.grid}><Dropdown label="Вид документа" value={kind} options={[{ value: "all", label: "Все виды" }, ...Object.entries(DOCUMENT_KIND_LABELS).map(([value, label]) => ({ value, label }))]} onChange={value => { setKind(value); setPage(1); }} />
          <Dropdown label="Состояние" value={status} options={[{ value: "all", label: "Все состояния" }, { value: "registered", label: "Зарегистрированные" }, { value: "annulled", label: "Аннулированные" }]} onChange={value => { setStatus(value); setPage(1); }} /></div>
        <div className={styles.actions}><span className={styles.note}>Найдено: {rows.length}</span><button type="button" className={styles.primary} disabled={source.loading || !snapshot || Boolean(source.error)} onClick={() => open()}>Зарегистрировать документ</button></div>
      </Card>
      {eventFilter && <Card className={styles.actions}><span>Документы выбранного учебного события</span><button type="button" onClick={() => { const next = new URLSearchParams(params); next.delete("event"); setParams(next); setPage(1); }}>Показать весь реестр</button></Card>}
      {source.error && <Card className={styles.error} role="alert">{source.error}<button type="button" disabled={source.loading} onClick={refresh}>Повторить</button></Card>}
      {source.loading && <p role="status">Загрузка документов…</p>}
      <div className={styles.list}>{rows.slice((currentPage - 1) * 20, currentPage * 20).map(row => <Card className={styles.card} key={row.id}>
        <div className={styles.actions}><span className={styles.note}>{DOCUMENT_KIND_LABELS[row.kind]} · {row.status === "registered" ? "Зарегистрирован" : "Аннулирован"}</span><span className={styles.note}>{row.issuedOn.split("-").reverse().join(".")}</span></div>
        <h2>{row.title}</h2><p>№ {row.number} · {row.issuer}</p>{row.subjects.length > 0 && <p className={styles.note}>Связанных учётных записей: {row.subjects.length}</p>}
        <button type="button" disabled={source.loading || Boolean(source.error)} onClick={() => open(row)}>Реквизиты и история</button>
      </Card>)}</div>
      {snapshot && !source.loading && !rows.length && <Card>{snapshot.documents.length ? "По выбранным условиям документы не найдены." : "Документы пока не зарегистрированы."}</Card>}
      {pages > 1 && <nav className={styles.actions} aria-label="Страницы реестра документов"><button type="button" disabled={source.loading || currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Назад</button><span>{currentPage} / {pages}</span><button type="button" disabled={source.loading || currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Далее</button></nav>}
    </>}
  </div>;
}
export default function AdminDocuments() { const { currentUser } = useRole(); return <DocumentsWorkspace key={currentUser.id} actorId={currentUser.id} />; }
