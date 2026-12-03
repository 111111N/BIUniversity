import { useId } from "react";
import { Link } from "react-router-dom";
import Card from "../../components/Card";
import ArrowCircle from "../../components/ArrowCircle";
import useGroupPreparation from "../../hooks/useGroupPreparation";
import type { CurriculumSnapshot } from "../../data/curriculaStore";
import styles from "./GroupPreparation.module.scss";

interface Props {
  actorId: string; groupId: string; curriculum?: CurriculumSnapshot; loading: boolean; error: string; onRefresh(): void;
}
interface Item { key: string; title: string; value: string; detail: string; href: string; state: "present" | "empty" | "partial" | "unavailable"; label?: string }
const badges = { present: "Есть данные", empty: "Не заполнено", partial: "Частично", unavailable: "Недоступно" };

export default function GroupPreparation({ actorId, groupId, curriculum, loading, error: curriculumError, onRefresh }: Props) {
  const heading = useId();
  const source = useGroupPreparation(actorId, groupId), data = source.snapshot;
  const refresh = () => { source.refresh(); onRefresh(); };
  if (!data || source.error) return <Card as="section" className={styles.overview} aria-labelledby={heading}><h2 id={heading}>Подготовка группы</h2><p role="alert">{source.error || "Обзор группы недоступен."}</p><button type="button" onClick={refresh}>Повторить чтение</button></Card>;
  const groupQuery = `group=${encodeURIComponent(groupId)}`;
  const binding = curriculum?.bindings.find(row => row.group.id === groupId);
  const plan = curriculum?.plans.find(row => row.id === binding?.planId && row.state === "published");
  const semesters = new Set(plan?.entries.map(row => row.semester) ?? []);
  const periods = binding?.periods.filter(row => semesters.has(row.semester)) ?? [];
  const subjects = new Set(plan?.entries.map(row => row.subject.id) ?? []);
  const assignedSubjects = data.teaching.value?.subjectIds.filter(id => subjects.has(id)).length ?? 0;
  const calendarIds = new Set(data.calendars.value?.map(row => row.termId) ?? []);
  const covered = periods.filter(row => calendarIds.has(row.period.term.id)).length;
  const closed = data.calendars.value?.filter(row => row.state === "closed").length ?? 0;
  const curriculumUnavailable = Boolean(curriculumError || !curriculum);
  const currentPeriod = periods.find(row => row.period.term.startsOn <= data.today && row.period.term.endsOn >= data.today);
  const items: Item[] = [
    { key: "students", title: "Студенты", value: `Сейчас учатся: ${data.students.studying}`, detail: `В академическом отпуске: ${data.students.leave}. Учатся без зачетки: ${data.students.withoutNumber}.`, href: `/admin/students?${groupQuery}`, state: !data.students.total ? "empty" : data.students.withoutNumber ? "partial" : "present", label: data.students.total && !data.students.studying ? "Нет учащихся" : undefined },
    { key: "plan", title: "Учебный план", value: loading ? "Обновляем назначение…" : curriculumUnavailable ? "Не удалось прочитать" : plan ? `${plan.name} · версия ${plan.number}` : "Не назначен", detail: curriculumError || (plan ? `${plan.program.name} · ${plan.form.name}` : "Назначьте группе опубликованную версию плана."), href: "#group-curriculum", state: loading ? "unavailable" : curriculumUnavailable ? "unavailable" : plan ? "present" : "empty", label: loading ? "Обновляется" : undefined },
    { key: "periods", title: "Календарные семестры", value: loading ? "Обновляем периоды…" : curriculumUnavailable ? "Не удалось прочитать" : plan ? `${periods.length} из ${semesters.size} семестров` : "Сначала назначьте план", detail: plan ? "Соответствие семестров плана учебным периодам группы." : "Периоды назначаются вместе с версией плана группы.", href: "#group-curriculum", state: loading || curriculumUnavailable ? "unavailable" : !plan || !periods.length ? "empty" : periods.length < semesters.size ? "partial" : "present", label: loading ? "Обновляется" : undefined },
    { key: "calendars", title: "Учебные календари", value: data.calendars.error ? "Не удалось прочитать" : `Календарей: ${calendarIds.size}`, detail: data.calendars.error || `${!loading && !curriculumUnavailable && plan ? `Для назначенных периодов: ${covered} из ${periods.length}. ` : ""}Закрытых периодов: ${closed}.`, href: `/admin/calendars?${groupQuery}${currentPeriod ? `&term=${encodeURIComponent(currentPeriod.period.term.id)}` : ""}`, state: data.calendars.error ? "unavailable" : !calendarIds.size ? "empty" : !loading && !curriculumUnavailable && covered < periods.length ? "partial" : "present" },
    { key: "teachers", title: "Преподаватели", value: data.teaching.error ? "Не удалось прочитать" : `Действующих преподавателей: ${data.teaching.value?.teachers ?? 0}`, detail: data.teaching.error || `${!loading && !curriculumUnavailable && plan ? `С назначениями: ${assignedSubjects} из ${subjects.size} дисциплин плана. ` : ""}Назначений по типам и периодам: ${data.teaching.value?.detailed ?? 0}.`, href: `/admin/teaching?${groupQuery}`, state: data.teaching.error ? "unavailable" : !data.teaching.value?.teachers ? "empty" : !loading && !curriculumUnavailable && assignedSubjects < subjects.size ? "partial" : "present" },
    { key: "schedule", title: "Расписание", value: data.schedule.error ? "Не удалось прочитать" : `Предстоящих и текущих пар: ${data.schedule.value?.future ?? 0}`, detail: data.schedule.error || `Пар в сохранённых черновиках: ${data.schedule.value?.drafts ?? 0}.`, href: `/admin/schedule?${groupQuery}&date=${data.today}`, state: data.schedule.error ? "unavailable" : data.schedule.value?.future ? "present" : data.schedule.value?.drafts ? "partial" : "empty" },
  ];
  return <Card as="section" className={styles.overview} aria-labelledby={heading}>
    <header className={styles.header}><div><h2 id={heading}>Подготовка группы</h2><p>{data.archived ? "Группа в архиве. Сохранённые назначения и история доступны для просмотра." : "Состав, учебные назначения и расписание в одном месте."}</p></div><button type="button" disabled={loading} onClick={refresh}>Обновить</button></header>
    <ul className={styles.grid}>{items.map(item => <li key={item.key}><article className={styles.item}><div className={styles.topline}><h3>{item.title}</h3><span className={styles.badge} data-state={item.state}>{item.label || badges[item.state]}</span></div><strong>{item.value}</strong><p role={item.state === "unavailable" && !loading ? "status" : undefined}>{item.detail}</p>{item.href.startsWith("#") ? <a href={item.href}>Перейти к назначению<ArrowCircle /></a> : <Link to={item.href}>Открыть раздел<ArrowCircle /></Link>}</article></li>)}</ul>
    <p className={styles.note}>Обновлено: {new Date(data.checkedAt).toLocaleTimeString("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" })} (Москва). Наличие записей показано для всей группы; даты и совместимость пар проверяются при публикации.</p>
  </Card>;
}
