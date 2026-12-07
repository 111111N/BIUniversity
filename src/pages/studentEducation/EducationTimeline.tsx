import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EDUCATION_EVENT_LABELS, type EducationState, type StudentEducationEvent } from "../../domain/studentEducationEvent";
import { STUDENT_ENROLLMENT_LABELS } from "../../domain/studentEnrollment";
import { EducationEventSummary, educationDateLabel } from "../../components/EducationEventFields";
import styles from "./index.module.scss";
import useEducationDocuments, { type EducationDocumentGroup } from "./useEducationDocuments";

const stateLabel = (state: EducationState) => `${state.groupName} · ${STUDENT_ENROLLMENT_LABELS[state.enrollment]}`;
function EventCard({ event, author, linked, documents }: { event: StudentEducationEvent; author: string; linked: boolean; documents?: EducationDocumentGroup }) {
  const [expanded, setExpanded] = useState(linked);
  useEffect(() => { if (linked) setExpanded(true); }, [linked]);
  return <article className={`${styles.card} ${linked ? styles.linkedEvent : ""}`} id={event.id} aria-current={linked ? "true" : undefined}>
    <header className={styles.eventHeader}><h4>{EDUCATION_EVENT_LABELS[event.kind]}</h4><time dateTime={event.effectiveDate}>{educationDateLabel(event.effectiveDate)}</time></header>
    <div className={styles.states}>{event.before && <div><span>Было</span><p>{stateLabel(event.before)}</p></div>}<div><span>Стало</span><p>{stateLabel(event.after)}</p></div></div>
    <details className={styles.eventDetails} open={expanded} onToggle={(event) => setExpanded(event.currentTarget.open)}><summary>Основание и реквизиты</summary><div>
      <EducationEventSummary value={event} />
      {documents && <div><h5>Связанные документы</h5><ul>{documents.items.map(document => <li key={document.documentId}><Link to={`/admin/documents?document=${encodeURIComponent(document.documentId)}`}>{document.title} · № {document.number} от {educationDateLabel(document.issuedOn)}</Link>{document.annulled && <span> · Аннулирован в реестре</span>}</li>)}</ul>
        <p className={styles.note}>Показаны текущие реквизиты реестра. Изменения и причины связей сохранены в истории документа.</p>
        {documents.total > documents.items.length && <Link to={`/admin/documents?event=${encodeURIComponent(event.id)}`}>Все документы события · {documents.total}</Link>}
      </div>}
      <p className={styles.note}>Внесено: <time dateTime={event.registeredAt}>{new Date(event.registeredAt).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })} мск</time> · {author}</p>
      {event.batchId && <Link to={`/admin/students?batch=${encodeURIComponent(event.batchId)}`}>Открыть массовое действие</Link>}
    </div></details>
  </article>;
}

interface Props { events: StudentEducationEvent[]; accounts: { id: string; name: string }[]; linkedId?: string; remaining: number; total: number; onMore(): void; actorId?: string; accountId?: string }
export default function EducationTimeline({ events, accounts, linkedId, remaining, total, onMore, actorId, accountId }: Props) {
  const authors = useMemo(() => new Map(accounts.map((account) => [account.id, account.name])), [accounts]);
  const documents = useEducationDocuments(actorId, accountId, events.map(event => event.id));
  return <section className={styles.timeline} aria-label="События обучения">
    <p className={styles.note} role="status">{total ? `Показано: ${events.length} из ${total}` : "Событий обучения пока нет."}</p>
    {documents.loading && <p className={styles.note} role="status">Загрузка связанных документов…</p>}
    {documents.error && <p role="alert">{documents.error} <button type="button" onClick={documents.retry}>Повторить чтение документов</button></p>}
    {events.map((event) => <EventCard key={event.id} event={event} author={authors.get(event.actorId) ?? event.actorId} linked={linkedId === event.id} documents={documents.byEvent.get(event.id)} />)}
    {!total && <p className={styles.note}>Подтверждённые зачисление, перевод, выпуск и отчисление появятся здесь после оформления.</p>}
    {remaining > 0 && <button type="button" onClick={onMore}>Показать ещё события</button>}
  </section>;
}
