import { useState } from "react";
import type { SharedLessonDraft } from "../../domain/sharedLessonDraftTypes";
import AudienceDetails, { audienceDate } from "./Details";
import styles from "./index.module.scss";

const basis = { "education-event": "Событие обучения", "current-planning": "Планируется по текущей карточке", unknown: "Недостаточно истории", outside: "Вне состава", missing: "Учётка отсутствует" };
export default function SharedDraftSnapshot({ draft, groups, names }: { draft: SharedLessonDraft; groups: ReadonlyMap<string, string>; names: ReadonlyMap<string, string> }) {
  const [page, setPage] = useState(1), [issuePage, setIssuePage] = useState(1);
  const pages = Math.max(1, Math.ceil(draft.participants.length / 20)), current = Math.min(page, pages), issuePages = Math.max(1, Math.ceil(draft.review.issues.length / 20)), currentIssue = Math.min(issuePage, issuePages);
  return <div className={styles.stack}>
    <p>{audienceDate(draft.lesson.date)} · {draft.lesson.startsAt}–{draft.lesson.endsAt} · {draft.reference.source === "draft" ? "Черновик" : "Публикация"} · {draft.status === "archived" ? "Архив" : "Проект"} · версия {draft.revision}</p>
    <small className={styles.note}>ID проекта: {draft.id} · ID пары: {draft.lesson.id} · номер: {draft.lesson.scheduleId}<br />Дисциплина: {draft.lesson.subjectId} · группа: {groups.get(draft.lesson.groupId) ?? draft.lesson.groupId}<br />Преподаватель по исходной паре: {draft.lesson.teacherName} ({draft.lesson.teacherId}) · аудитория: {draft.lesson.room}</small>
    <p>Состав «{draft.audience.name}» · версия {draft.audience.revision} · событие {draft.audienceEventId}</p>
    <details className={styles.panel}><summary>Сохранённый состав</summary><AudienceDetails audience={draft.audience} groups={groups} names={names} /></details>
    <details className={styles.panel}><summary>Участники · {draft.participants.length}</summary><p className={styles.note}>Имена показаны по нынешним карточкам. ID, версии и основания ниже сохранены на момент проверки.</p>
      <ul className={styles.composition}>{draft.participants.slice((current - 1) * 20, current * 20).map(row => <li key={row.accountId}>{names.get(row.accountId) ?? "Учётная запись недоступна"}<small className={styles.note}>{row.accountId} · версия {row.accountRevision ?? "неизвестна"} · {basis[row.basis]}<br />Группа: {row.groupId ?? "не подтверждена"} · событие: {row.eventId ?? "не подтверждено"}</small></li>)}</ul>
      {pages > 1 && <nav className={styles.actions} aria-label="Страницы участников проекта"><button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>Назад</button><span>{current} / {pages}</span><button type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>Далее</button></nav>}
    </details>
    <details className={styles.panel}><summary>Проверка · {draft.review.status === "blocked" ? "есть ошибки" : draft.review.status === "review" ? "требует уточнений" : "выполнена"} · замечаний {draft.review.issues.length}</summary>
      <p className={styles.note}>Проверено: {new Date(draft.review.checkedAt).toLocaleString("ru-RU")} · автор: {draft.review.context.actorId} · версия {draft.review.context.actorRevision}. Это сохранённый результат; актуальность проверяется заново при обновлении.</p>
      <ul>{draft.review.issues.slice((currentIssue - 1) * 20, currentIssue * 20).map((row, index) => <li key={index}>{row.level === "error" ? "Ошибка" : "Уточнение"}: {row.message}<small className={styles.note}>{row.code}{row.groupId ? ` · группа ${row.groupId}` : ""}{row.accountId ? ` · учётка ${row.accountId}` : ""}{row.lessonId ? ` · пара ${row.lessonId}` : ""}{row.source ? ` · источник ${row.source}` : ""}</small></li>)}</ul>
      {issuePages > 1 && <nav className={styles.actions} aria-label="Страницы замечаний проекта"><button type="button" disabled={currentIssue === 1} onClick={() => setIssuePage(currentIssue - 1)}>Назад</button><span>{currentIssue} / {issuePages}</span><button type="button" disabled={currentIssue === issuePages} onClick={() => setIssuePage(currentIssue + 1)}>Далее</button></nav>}
      <small className={styles.note}>Версии источников: учётки {draft.review.context.accountsRevision}, группы {draft.review.context.groupsRevision}, составы {draft.review.context.expectedRevision}, расписание {draft.review.context.scheduleRevision}, календари {draft.review.context.calendarsRevision}, назначения {draft.review.context.teachingRevision}, аудитории {draft.review.context.roomsRevision}, дисциплины {draft.review.context.subjectsRevision}.</small>
    </details>
  </div>;
}
