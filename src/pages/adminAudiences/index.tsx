import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import Link from "../../components/ChecksContextLink";
import Card from "../../components/Card";
import Dropdown from "../../components/Dropdown";
import SearchField from "../../components/SearchField";
import RecordEditor, { RecordEditorActions } from "../../components/RecordEditor";
import { useRole } from "../../components/RoleContext";
import { useUnsavedChangesGuard } from "../../components/UnsavedChangesProvider";
import AdministrationReturnNotice from "../../components/AdministrationReturnNotice";
import useUnsavedChangesWarning from "../../hooks/useUnsavedChangesWarning";
import useTeachingAudiences from "../../hooks/useTeachingAudiences";
import { teachingAudiencesService } from "../../data/teachingAudiencesStore";
import { getMoscowDateKey } from "../../domain/studentEducationEvent";
import { matchesSearchText } from "../../domain/search";
import type { AudienceContext, AudienceDraft, TeachingAudience } from "../../domain/teachingAudienceTypes";
import AudienceDetails from "./Details";
import AudienceHistory from "./History";
import EditorFields from "./EditorFields";
import AudienceComposition from "./Composition";
import LessonReviewPanel from "./LessonReviewPanel";
import SharedDraftsPanel from "./SharedDraftsPanel";
import styles from "./index.module.scss";

type Editor = { record?: TeachingAudience; mode: "save" | "archive"; context: AudienceContext; value: AudienceDraft; initial: string };
const draftOf = (record?: TeachingAudience): AudienceDraft => ({ kind: record?.kind ?? "subgroup", name: record?.name ?? "", groupIds: record?.groupIds ?? [], memberIds: record?.members.map(member => member.accountId) ?? [], startsOn: record?.startsOn ?? getMoscowDateKey(), endsOn: record?.endsOn ?? "", reason: "" });
function AudiencesWorkspace({ actorId }: { actorId: string }) {
  const source = useTeachingAudiences(actorId), guard = useUnsavedChangesGuard(), [params, setParams] = useSearchParams();
  const [editor, setEditor] = useState<Editor | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const pending = useRef(false), generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  const dirty = Boolean(editor && JSON.stringify(editor.value) !== editor.initial);
  useUnsavedChangesWarning(dirty || busy);
  const snapshot = source.snapshot, stale = Boolean(editor && (!snapshot || JSON.stringify(editor.context) !== JSON.stringify(snapshot.context)));
  const locked = busy || source.loading || Boolean(source.error);
  const q = params.get("q") ?? "", kind = params.get("kind") ?? "all", status = params.get("status") ?? "active", rawPage = params.get("page") ?? "1", page = Number(rawPage);
  const queryError = q.length > 256 || !["all", "subgroup", "stream"].includes(kind) || !["all", "active", "archived"].includes(status) || !/^[1-9]\d*$/u.test(rawPage) || !Number.isSafeInteger(page);
  const groups = new Map(snapshot?.groups.map(group => [group.id, group.name]) ?? []), names = new Map(snapshot?.accountNames.map(account => [account.id, account.name]) ?? []);
  const rows = (snapshot?.audiences ?? []).filter(row => (kind === "all" || row.kind === kind) && (status === "all" || row.status === status) && matchesSearchText([row.name, ...row.groupIds.map(id => groups.get(id) ?? id)].join(" "), q)).sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true }) || a.id.localeCompare(b.id));
  const pages = Math.max(1, Math.ceil(rows.length / 20)), currentPage = Math.min(page || 1, pages);
  const change = (key: string, value: string) => setParams(previous => { const next = new URLSearchParams(previous); next.set(key, value); if (key !== "page") next.delete("page"); return next; });
  const open = (record?: TeachingAudience, mode: Editor["mode"] = "save", copy = false) => {
    if (!snapshot || locked) return;
    const value = draftOf(record);
    if (copy && record) {
      const following = new Date(`${record.endsOn}T00:00:00Z`); following.setUTCDate(following.getUTCDate() + 1);
      value.startsOn = record.endsOn >= getMoscowDateKey() ? following.toISOString().slice(0, 10) : getMoscowDateKey();
      value.endsOn = "";
    }
    setEditor({ record: copy ? undefined : record, mode, context: snapshot.context, value, initial: JSON.stringify(value) }); setError(""); setMessage("");
  };
  const close = () => { if (busy) return; const leave = () => { setEditor(null); setError(""); }; if (dirty) guard.requestAction(leave); else leave(); };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (!editor || pending.current || locked || stale) return;
    const token = ++generation.current; pending.current = true; setBusy(true); setError(""); setMessage("");
    try {
      if (editor.mode === "archive" && editor.record) await teachingAudiencesService.execute({ ...editor.context, type: "archive", audienceId: editor.record.id, audienceRevision: editor.record.revision, reason: editor.value.reason });
      else await teachingAudiencesService.execute({ ...editor.context, type: "save", audienceId: editor.record?.id, audienceRevision: editor.record?.revision, draft: editor.value });
      if (token === generation.current) { setEditor(null); setMessage(editor.mode === "archive" ? "Состав перенесён в архив. История сохранена." : "Состав сохранён."); source.refresh(); }
    } catch (failure) { console.error("Не удалось сохранить состав:", failure); if (token === generation.current) setError(failure instanceof Error ? failure.message : "Состав не сохранён."); }
    finally { if (token === generation.current) { pending.current = false; setBusy(false); } }
  };
  const review = async () => {
    if (!editor || pending.current) return;
    const token = ++generation.current; pending.current = true; setBusy(true); setError("");
    try {
      const current = await teachingAudiencesService.read(actorId);
      if (token !== generation.current) return;
      if (editor.record && current.audiences.find(row => row.id === editor.record?.id)?.revision !== editor.record.revision) throw new Error("Сам состав изменился. Сохраните свой ввод и откройте актуальную карточку.");
      setEditor({ ...editor, context: current.context }); source.refresh();
    } catch (failure) { console.error("Не удалось перепроверить состав:", failure); if (token === generation.current) setError(failure instanceof Error ? failure.message : "Проверка недоступна."); }
    finally { if (token === generation.current) { pending.current = false; setBusy(false); } }
  };
  return <div className={`pageContainer ${styles.page}`}><AdministrationReturnNotice /><nav className={styles.actions}><Link to="/admin/groups">Группы</Link><Link to="/admin/schedule">Редактор расписания</Link></nav>
    {(source.error || error) && <p className={styles.error} role="alert">{source.error || error}</p>}{message && <p role="status">{message}</p>}
    {editor ? <RecordEditor title={editor.mode === "archive" ? "Перенести состав в архив" : editor.record ? "Изменить состав" : "Новый состав"} dirty={dirty} busy={busy} onClose={close}><form className={styles.stack} onSubmit={event => void save(event)}>
      {editor.mode === "archive" && editor.record ? <><h3>{editor.record.name}</h3><p>Состав останется в истории. Для следующего периода можно создать отдельный состав.</p><label className={styles.field}>Причина<textarea value={editor.value.reason} minLength={3} maxLength={1000} rows={3} required disabled={locked} onChange={event => setEditor({ ...editor, value: { ...editor.value, reason: event.target.value } })} /></label></> : snapshot && <EditorFields value={editor.value} snapshot={snapshot} existing={Boolean(editor.record)} disabled={locked} onChange={value => setEditor({ ...editor, value })} />}
      {stale && <div className={styles.error}><p>Источники изменились. Перепроверьте форму перед сохранением.</p><button type="button" disabled={busy} onClick={() => void review()}>Перепроверить</button></div>}
      <RecordEditorActions label={editor.mode === "archive" ? "В архив" : "Сохранить"} disabled={locked || stale || !dirty} busy={busy} onCancel={close} />
    </form></RecordEditor> : <>
      <Card><div className={styles.actions}><h1>Подгруппы и потоки</h1><button className={styles.primary} type="button" disabled={locked || !snapshot} onClick={() => open()}>Создать состав</button></div><SearchField label="Поиск состава или группы" value={q} onChange={value => change("q", value.slice(0, 256))} /><div className={styles.actions}><Dropdown label="Вид" value={kind} options={[{ value: "all", label: "Все" }, { value: "subgroup", label: "Подгруппы" }, { value: "stream", label: "Потоки" }]} onChange={value => change("kind", value)} /><Dropdown label="Состояние" value={status} options={[{ value: "active", label: "Действующие" }, { value: "archived", label: "Архив" }, { value: "all", label: "Все" }]} onChange={value => change("status", value)} /></div></Card>
      {queryError && <Card><p role="alert">Параметры фильтра недопустимы.</p><button type="button" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Сбросить фильтры</button></Card>}
      {source.loading && <p role="status">Загрузка составов…</p>}
      {!source.loading && snapshot && !queryError && <><p className={styles.note}>Справочник составов. Подключение к занятиям будет отдельным этапом; расписание пока не использует эти записи.</p>{!rows.length && <Card>Составы не найдены.</Card>}
        {rows.slice((currentPage - 1) * 20, currentPage * 20).map(row => <Card key={row.id}><div className={styles.stack}><h2>{row.name}</h2><AudienceDetails audience={row} groups={groups} names={names} /><div className={styles.actions}>{row.status === "active" && <>{row.startsOn >= getMoscowDateKey() && <button type="button" disabled={locked} onClick={() => open(row)}>Изменить</button>}<button type="button" disabled={locked} onClick={() => open(row, "archive")}>В архив</button></>}<button type="button" disabled={locked} onClick={() => open(row, "save", true)}>Создать на основе</button></div><AudienceComposition context={snapshot.context} audience={row} groups={groups} /><LessonReviewPanel context={snapshot.context} audience={row} groups={groups} /><SharedDraftsPanel actorId={actorId} audienceId={row.id} groups={groups} names={names} /><AudienceHistory context={snapshot.context} audienceId={row.id} groups={groups} names={names} /></div></Card>)}
        {pages > 1 && <nav className={styles.actions} aria-label="Страницы составов"><button type="button" disabled={currentPage === 1} onClick={() => change("page", String(currentPage - 1))}>Назад</button><span>{currentPage} / {pages}</span><button type="button" disabled={currentPage === pages} onClick={() => change("page", String(currentPage + 1))}>Далее</button></nav>}
      </>}
    </>}{source.error && <button type="button" onClick={source.refresh}>Повторить чтение</button>}
  </div>;
}
export default function TeachingAudiencesPage() { const { currentUser } = useRole(); return <AudiencesWorkspace key={currentUser.id} actorId={currentUser.id} />; }
