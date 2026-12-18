import { useState } from "react";
import Link from "../../components/ChecksContextLink";
import Dropdown from "../../components/Dropdown";
import SearchField from "../../components/SearchField";
import { matchesSearchText } from "../../domain/search";
import type { AudienceLessonParticipant, AudienceLessonReview } from "../../domain/audienceLessonReviewTypes";
import { audienceDate } from "./Details";
import styles from "./index.module.scss";

const basisLabels: Record<AudienceLessonParticipant["basis"], string> = { "education-event": "Подтверждено событием обучения", "current-planning": "Планируется по текущей карточке", unknown: "Недостаточно истории обучения", outside: "Вне выбранного состава", missing: "Учётная запись отсутствует" };
const sourceLabels = { draft: "Сохранённый черновик", published: "Опубликованная пара", demo: "Встроенное расписание" };
export default function LessonReviewResults({ result }: { result: AudienceLessonReview }) {
  const [issuePage, setIssuePage] = useState(1), [level, setLevel] = useState("all"), [participantPage, setParticipantPage] = useState(1), [q, setQ] = useState("");
  const groups = new Map(result.groups.map(group => [group.id, group.name]));
  const issues = result.issues.filter(issue => level === "all" || issue.level === level), issuePages = Math.max(1, Math.ceil(issues.length / 20)), currentIssuePage = Math.min(issuePage, issuePages);
  const participants = result.participants.filter(row => matchesSearchText(`${row.name} ${row.login}`, q)), participantPages = Math.max(1, Math.ceil(participants.length / 20)), currentParticipantPage = Math.min(participantPage, participantPages);
  return <section className={styles.stack} aria-label="Результат проверки назначения состава">
    <h3>{result.status === "blocked" ? "Есть препятствия для назначения" : result.status === "review" ? "Нужна дополнительная проверка" : "Проверки текущих данных пройдены"}</h3>
    <p>{result.subjectName} · {audienceDate(result.lesson.date)} · {result.lesson.startsAt}–{result.lesson.endsAt}</p>
    <p className={styles.note}>Проверено {new Date(result.checkedAt).toLocaleString("ru-RU", { timeZone: "Europe/Moscow" })} (МСК) · версия состава {result.audience.revision}. Проверка не назначает состав на пару.</p>
    <p>Препятствий: {result.counts.errors} · требуют проверки: {result.counts.reviews}</p>
    <details className={styles.panel}><summary>Группы и назначения · {result.groups.length}</summary><ul className={styles.composition}>{result.groups.map(group => <li key={group.id}><strong>{group.name}</strong><p>Календарей на дату: {group.calendarIds.length}{!group.teachingAllowed ? " · назначение преподавателя не подтверждено" : group.teachingAssignmentRevision !== undefined ? ` · версия назначения преподавателя ${group.teachingAssignmentRevision}` : " · общее назначение преподавателя"}</p><Link to={`/admin/schedule?${new URLSearchParams({ group: group.id, date: result.lesson.date })}`}>Открыть неделю группы</Link></li>)}</ul><p className={styles.note}>Наличие назначения и календаря само по себе не означает успешную проверку. Препятствия перечислены отдельно.</p></details>
    <details className={styles.panel} open={result.issues.length > 0}><summary>Замечания · {result.issues.length}</summary><div className={styles.stack}>
      <Dropdown label="Показать замечания" value={level} options={[{ value: "all", label: "Все" }, { value: "error", label: "Препятствия" }, { value: "review", label: "Требуют проверки" }]} onChange={value => { setLevel(value); setIssuePage(1); }} />
      {!issues.length && <p>Замечаний по выбранному фильтру нет.</p>}
      <ul className={styles.composition}>{issues.slice((currentIssuePage - 1) * 20, currentIssuePage * 20).map(issue => <li key={JSON.stringify([issue.code, issue.groupId, issue.accountId, issue.lessonId, issue.source])}><strong className={issue.level === "error" ? styles.error : undefined}>{issue.level === "error" ? "Препятствие" : "Проверить"}</strong><p>{issue.message}</p>{issue.groupId && <p>{groups.get(issue.groupId) ?? issue.groupId}</p>}{issue.source && <small className={styles.note}>{sourceLabels[issue.source]}</small>}{issue.lessonId && issue.groupId && <Link to={`/admin/schedule?${new URLSearchParams({ group: issue.groupId, date: result.lesson.date })}`}>Посмотреть пересекающуюся неделю</Link>}{issue.accountId && <Link to={`/admin/students/${encodeURIComponent(issue.accountId)}/education`}>Открыть историю участника</Link>}</li>)}</ul>
      {issuePages > 1 && <nav className={styles.actions} aria-label="Страницы замечаний"><button type="button" disabled={currentIssuePage === 1} onClick={() => setIssuePage(currentIssuePage - 1)}>Назад</button><span>{currentIssuePage} / {issuePages}</span><button type="button" disabled={currentIssuePage === issuePages} onClick={() => setIssuePage(currentIssuePage + 1)}>Далее</button></nav>}
    </div></details>
    <details className={styles.panel}><summary>Участники · {result.counts.participants}</summary><div className={styles.stack}>
      <p>По событиям обучения: {result.counts.confirmed} · планируется: {result.counts.planned} · не подтверждено: {result.counts.unresolved}</p><p className={styles.note}>Имена и логины показаны по текущим карточкам. Планируемый будущий состав отделён от подтверждённого обучения на прошедшую дату.</p>
      <SearchField label="Поиск в проверенном списке участников" value={q} onChange={value => { setQ(value.slice(0, 256)); setParticipantPage(1); }} />
      {!participants.length && <p>Участники по этим параметрам не найдены.</p>}
      <ul className={styles.composition}>{participants.slice((currentParticipantPage - 1) * 20, currentParticipantPage * 20).map(row => <li key={row.accountId}><strong>{row.name}</strong>{row.login && <small className={styles.note}>{row.login}</small>}<p>{basisLabels[row.basis]}</p>{row.groupId && <p>{groups.get(row.groupId) ?? row.groupId}</p>}{row.eventId && <Link to={`/admin/students/${encodeURIComponent(row.accountId)}/education?event=${encodeURIComponent(row.eventId)}`}>Открыть событие обучения</Link>}</li>)}</ul>
      {participantPages > 1 && <nav className={styles.actions} aria-label="Страницы проверенных участников"><button type="button" disabled={currentParticipantPage === 1} onClick={() => setParticipantPage(currentParticipantPage - 1)}>Назад</button><span>{currentParticipantPage} / {participantPages}</span><button type="button" disabled={currentParticipantPage === participantPages} onClick={() => setParticipantPage(currentParticipantPage + 1)}>Далее</button></nav>}
    </div></details>
  </section>;
}
