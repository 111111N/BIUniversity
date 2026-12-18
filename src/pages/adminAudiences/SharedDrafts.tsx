import { useEffect, useRef, useState } from "react";
import Link from "../../components/ChecksContextLink";
import ConfirmDialog from "../../components/ConfirmDialog";
import Dropdown from "../../components/Dropdown";
import SearchField from "../../components/SearchField";
import { sharedLessonDraftsService } from "../../data/sharedLessonDraftsStore";
import { teachingAudiencesService } from "../../data/teachingAudiencesStore";
import { matchesSearchText } from "../../domain/search";
import type { SharedLessonDraft } from "../../domain/sharedLessonDraftTypes";
import SharedDraftSnapshot from "./SharedDraftSnapshot";
import SharedDraftHistory from "./SharedDraftHistory";
import SharedProjectionPanel from "./SharedProjectionPanel";
import SharedJournalPanel from "./SharedJournalPanel";
import styles from "./index.module.scss";

type Listed = ReturnType<typeof sharedLessonDraftsService.read>;
export default function SharedDrafts({ actorId, audienceId, groups, names }: { actorId: string; audienceId: string; groups: ReadonlyMap<string, string>; names: ReadonlyMap<string, string> }) {
  const [source, setSource] = useState<Listed>(), [error, setError] = useState(""), [q, setQ] = useState(""), [status, setStatus] = useState("all"), [page, setPage] = useState(1), [retry, setRetry] = useState(0);
  const [archive, setArchive] = useState<{ draft: SharedLessonDraft; revision: number }>(), [busy, setBusy] = useState(false), [writeError, setWriteError] = useState("");
  const mounted = useRef(false), pending = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const load = () => { try { setSource(sharedLessonDraftsService.read(actorId, audienceId)); setError(""); } catch (error) { console.error("Не удалось показать проекты состава:", error); setSource(undefined); setError(error instanceof Error ? error.message : "Проекты недоступны."); } };
    load(); const stops = [sharedLessonDraftsService.subscribe(load), teachingAudiencesService.subscribe(load)];
    return () => { mounted.current = false; stops.forEach(stop => stop()); };
  }, [actorId, audienceId, retry]);
  const rows = (source?.drafts ?? []).filter(row => (status === "all" || row.status === status) && matchesSearchText([row.id, row.lesson.date, row.lesson.subjectId, row.lesson.teacherName, row.audience.name].join(" "), q)), pages = Math.max(1, Math.ceil(rows.length / 20)), current = Math.min(page, pages);
  const runArchive = async () => {
    if (!archive || pending.current) return;
    pending.current = true; setBusy(true); setWriteError("");
    try { await sharedLessonDraftsService.archive({ actorId, expectedRevision: archive.revision, draftId: archive.draft.id, draftRevision: archive.draft.revision }); if (mounted.current) setArchive(undefined); }
    catch (error) { console.error("Не удалось архивировать выбранный проект:", error); if (mounted.current) setWriteError(error instanceof Error ? error.message : "Проект не архивирован."); }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  };
  return <div className={styles.stack}>
    <p className={styles.note}>Здесь проекты, когда-либо связанные с этим составом. Для обновления выберите исходную пару в «Проверить состав для пары», выполните проверку и явно обновите проект. Повторное сохранение использует тот же ID.</p>
    <SearchField label="Поиск проекта" value={q} onChange={value => { setQ(value); setPage(1); }} placeholder="Дата, ID, преподаватель или состав" />
    <Dropdown label="Состояние проекта" value={status} options={[{ value: "all", label: "Все проекты" }, { value: "draft", label: "Проекты" }, { value: "archived", label: "Архив" }]} onChange={value => { setStatus(value); setPage(1); }} />
    {error && <p className={styles.error} role="alert">{error}</p>}<div className={styles.actions}><button type="button" onClick={() => setRetry(value => value + 1)}>Обновить проекты</button></div>
    {source && !rows.length && <p>Подходящих проектов нет.</p>}
    {rows.slice((current - 1) * 20, current * 20).map(row => <section className={styles.panel} key={row.id}>
      {row.audience.id !== audienceId && <p className={styles.note}>Проект сейчас связан с другим составом: «{row.audience.name}».</p>}
      <SharedDraftSnapshot draft={row} groups={groups} names={names} />
      <div className={styles.actions}><Link to={`/admin/schedule?group=${encodeURIComponent(row.reference.groupId)}&date=${encodeURIComponent(row.lesson.date)}`}>Исходная неделя</Link>{row.status === "draft" && <button type="button" disabled={busy} onClick={() => { if (source) { setArchive({ draft: row, revision: source.revision }); setWriteError(""); } }}>В архив</button>}</div>
      <SharedDraftHistory actorId={actorId} draftId={row.id} revision={row.revision} groups={groups} names={names} />
      {row.status === "draft" && <SharedProjectionPanel actorId={actorId} draftId={row.id} draftRevision={row.revision} />}
      {row.status === "draft" && <SharedJournalPanel actorId={actorId} draftId={row.id} draftRevision={row.revision} />}
    </section>)}
    {pages > 1 && <nav className={styles.actions} aria-label="Страницы проектов"><button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>Назад</button><span>{current} / {pages}</span><button type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>Далее</button></nav>}
    {archive && <ConfirmDialog title="Архивировать проект общего занятия?" confirmLabel="В архив" busy={busy} confirmDisabled={!source || source.revision !== archive.revision} error={writeError || (source && source.revision !== archive.revision ? "Проекты изменились. Закройте окно и выберите актуальную карточку." : undefined)} onCancel={() => { if (!busy) setArchive(undefined); }} onConfirm={() => void runArchive()}><p>Проект {archive.draft.id} сохранится вместе с историей. Расписание не изменится.</p></ConfirmDialog>}
  </div>;
}
