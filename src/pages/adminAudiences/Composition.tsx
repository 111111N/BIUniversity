import { useEffect, useState } from "react";
import TemporalField from "../../components/DateTimePicker/Field";
import SearchField from "../../components/SearchField";
import Link from "../../components/ChecksContextLink";
import { teachingAudiencesService } from "../../data/teachingAudiencesStore";
import { getMoscowDateKey } from "../../domain/studentEducationEvent";
import { STUDENT_ENROLLMENT_LABELS } from "../../domain/studentEnrollment";
import type { AudienceContext, TeachingAudience } from "../../domain/teachingAudienceTypes";
import type { AudienceCompositionResult, AudienceMembershipKnowledge } from "../../domain/teachingAudienceComposition";
import { audienceDate } from "./Details";
import styles from "./index.module.scss";

const labels: Record<AudienceMembershipKnowledge, string> = { confirmed: "Учится в выбранной группе", outside: "Вне выбранного состава на эту дату", unknown: "Принадлежность на дату не подтверждена", missing: "Учётная запись отсутствует" };
export default function AudienceComposition({ context, audience, groups }: { context: AudienceContext; audience: TeachingAudience; groups: ReadonlyMap<string, string> }) {
  const [open, setOpen] = useState(false), [date, setDate] = useState(getMoscowDateKey), [q, setQ] = useState(""), [page, setPage] = useState(1), [retry, setRetry] = useState(0);
  const [draftQ, setDraftQ] = useState("");
  const [state, setState] = useState<{ key: string; result?: AudienceCompositionResult; error?: string }>({ key: "" });
  const key = JSON.stringify([context, audience.id, audience.revision, date, q, page, retry]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void teachingAudiencesService.composition(context, audience.id, audience.revision, { date, q, page }).then(result => { if (!cancelled) setState({ key, result }); }).catch(error => {
      console.error("Не удалось показать состав на дату:", error);
      if (!cancelled) setState({ key, error: error instanceof Error ? error.message : "Состав недоступен." });
    });
    return () => { cancelled = true; };
  }, [open, context, audience.id, audience.revision, date, q, page, retry, key]);
  const current = state.key === key ? state : undefined, result = current?.result;
  return <details className={styles.panel} onToggle={event => setOpen(event.currentTarget.open)}><summary>Проверить участие на дату</summary>{open && <div className={styles.stack}>
    <p className={styles.note}>Проверка выбранной версии по событиям обучения. Это просмотр, права доступа и расписание он не меняет.</p>
    <TemporalField label="Дата проверки" value={date} max={getMoscowDateKey()} required onChange={next => { setDate(next); setPage(1); }} />
    <SearchField label="Поиск участника" value={draftQ} onChange={next => setDraftQ(next.slice(0, 256))} onSearch={() => { setQ(draftQ); setPage(1); }} />
    {!current && <p role="status">Проверка состава…</p>}{current?.error && <p className={styles.error} role="alert">{current.error} <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить</button></p>}
    {result && <>{!result.withinPeriod && <p className={styles.error}>Дата вне периода действия выбранной версии. Показаны сведения об обучении, участие в занятии этим не подтверждается.</p>}
      <p>Подтверждено: {result.counts.confirmed} · вне состава: {result.counts.outside} · без достаточной истории: {result.counts.unknown} · отсутствует: {result.counts.missing}</p>
      {audience.kind === "stream" && <p className={styles.note}>Ранние участники без событий обучения могут отсутствовать в списке. Текущий состав групп не подставляется как полный исторический.</p>}
      {!result.rows.length && <p>Участники по этим параметрам не найдены.</p>}
      <ul className={styles.composition}>{result.rows.map(row => <li key={row.accountId}><strong>{row.name}</strong>{row.login && <small className={styles.note}>{row.login}</small>}<p>{labels[row.knowledge]}</p>{row.groupId && <p>{groups.get(row.groupId) ?? row.groupId} · {row.enrollment && STUDENT_ENROLLMENT_LABELS[row.enrollment]}</p>}{row.eventId && <Link to={`/admin/students/${encodeURIComponent(row.accountId)}/education?event=${encodeURIComponent(row.eventId)}`}>Событие обучения · {row.effectiveDate && audienceDate(row.effectiveDate)}</Link>}</li>)}</ul>
      {result.pages > 1 && <nav className={styles.actions} aria-label="Страницы проверки состава"><button type="button" disabled={result.page === 1} onClick={() => setPage(result.page - 1)}>Назад</button><span>{result.page} / {result.pages} · найдено {result.total}</span><button type="button" disabled={result.page === result.pages} onClick={() => setPage(result.page + 1)}>Далее</button></nav>}
    </>}
  </div>}</details>;
}
