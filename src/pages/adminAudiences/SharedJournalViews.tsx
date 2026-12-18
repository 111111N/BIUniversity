import { useMemo, useState } from "react";
import Dropdown from "../../components/Dropdown";
import SearchField from "../../components/SearchField";
import JournalSummary from "../../components/JournalSummary";
import { createJournalParticipationIndex } from "../../domain/journalParticipation";
import { calculateTeacherAnalytics } from "../../domain/teacherAnalytics";
import { matchesSearchText } from "../../domain/search";
import type { SharedJournalView } from "../../domain/sharedJournalViews";
import styles from "./index.module.scss";

const attendance = { present: "Присутствовал", sick: "Уважительная причина", absent: "Пропуск", unmarked: "Нет отметки" };
export default function SharedJournalViews({ views }: { views: SharedJournalView[] }) {
  const [groupId, setGroupId] = useState(views[0]?.groupId ?? ""), [q, setQ] = useState(""), [page, setPage] = useState(1);
  const group = views.find(row => row.groupId === groupId);
  const index = useMemo(() => createJournalParticipationIndex(group ? [group.lesson] : []), [group]);
  const totals = useMemo(() => {
    if (!views[0] || views.some(view => view.unresolvedIds.length)) return null;
    const date = views[0].lesson.date;
    return calculateTeacherAnalytics(views.map(view => ({ subjectId: view.lesson.subjectId, subjectName: view.lesson.subjectId, subjectShortName: view.lesson.subjectId, groupId: view.groupId, groupName: view.groupName, lessons: [view.lesson], students: view.students })), [], [], { start: new Date(`${date}T00:00:00`), end: new Date(`${date}T23:59:59.999`) });
  }, [views]);
  const rows = group?.students.filter(student => matchesSearchText(`${student.name} ${student.id}`, q)) ?? [], pages = Math.max(1, Math.ceil(rows.length / 20)), current = Math.min(page, pages);
  return <div className={styles.stack}>
    <p className={styles.note}>Расчёт проекта, без записи в действующий журнал. Для включённых участников используются только точные кандидаты переноса. Сомнительные и конфликтующие значения остаются в списке источников выше и в показатели не подставляются. Строки прежнего журнала вне состава показаны отдельно от незаполненных ячеек.</p>
    {totals && <p>Все представления: {totals.marked} из {totals.cells} отметок · посещаемость {totals.attendance === null ? "—" : `${Math.round(totals.attendance)}%`} · оценок {totals.gradesCount}. Одна общая ячейка учитывается один раз.</p>}
    {views.some(view => view.unresolvedIds.length) && <p className={styles.error}>Общие показатели не рассчитаны: у включённых участников есть неподтверждённые или конфликтующие источники. Проверьте строки исходных журналов выше.</p>}
    <Dropdown label="Представление журнала" value={groupId} onChange={value => { setGroupId(value); setPage(1); setQ(""); }} options={views.map(view => ({ value: view.groupId, label: view.groupName }))} />
    {group && <><p className={styles.note}>Планируемых участников: {group.planned}; сохранённых строк вне состава этой группы: {group.outsiders}. Имена включённых участников показаны по нынешним карточкам; имена строк вне состава — по сохранённому журналу. Будущая пара не входит в показатели проведённых занятий.</p>
      {group.unresolvedIds.length ? <p className={styles.note}>Показатели группы не рассчитаны: требуют проверки источники у {group.unresolvedIds.length} участников. Их значения не заменены пустыми отметками.</p> : <JournalSummary students={group.students} lessons={[group.lesson]} period="Проект общего занятия" />}
      <SearchField label="Поиск в журнале проекта" value={q} onChange={value => { setQ(value); setPage(1); }} placeholder="Имя или ID" />
      {!rows.length && <p>Подходящих строк нет.</p>}
      <ul className={styles.composition}>{rows.slice((current - 1) * 20, current * 20).map(student => {
        const included = index.allows(student.id, group.lesson.id);
        return <li key={student.id}><strong>{student.name || student.id}</strong><small className={styles.note}>{student.id}</small>{group.unresolvedIds.includes(student.id) ? <p className={styles.note}>Источник отметок требует проверки. Значения не подставлялись; причины показаны в исходных ячейках выше.</p> : included ? <p>Посещаемость: {attendance[student.attendance[group.lesson.id] ?? "unmarked"]}. Оценка: {group.lesson.type === "lecture" ? "не предусмотрена" : student.grades[group.lesson.id] ?? "не выставлена"}.</p> : <p className={styles.note}>— · Не входит в состав занятия. Сохранённые значения остаются в прежнем источнике и не включаются в показатели.</p>}</li>;
      })}</ul>
      {pages > 1 && <nav className={styles.actions} aria-label="Страницы журнала проекта"><button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}>Назад</button><span>{current} / {pages}</span><button type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>Далее</button></nav>}
    </>}
  </div>;
}
