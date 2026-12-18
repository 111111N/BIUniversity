import { useId, useMemo, useState } from "react";
import Dropdown from "../../components/Dropdown";
import SearchField from "../../components/SearchField";
import { matchesSearchText } from "../../domain/search";
import { previewSharedLessonForAccount } from "../../domain/sharedLessonProjection";
import type { SharedLessonProjection, SharedLessonPreviewAccount, SharedLessonViewerResult } from "../../domain/sharedLessonProjectionTypes";
import type { SharedLessonParticipant } from "../../domain/sharedLessonDraftTypes";
import { audienceDate } from "./Details";
import styles from "./index.module.scss";

const basisLabels: Record<SharedLessonParticipant["basis"], string> = { "education-event": "Подтверждено событием обучения", "current-planning": "Планируется по нынешней карточке", unknown: "Недостаточно истории обучения", outside: "Вне состава на дату пары", missing: "Учётная запись отсутствует" };
const Pagination = ({ page, pages, setPage, label }: { page: number; pages: number; setPage(value: number): void; label: string }) => pages > 1 ? <nav className={styles.actions} aria-label={label}><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</button><span>{page} / {pages}</span><button type="button" disabled={page === pages} onClick={() => setPage(page + 1)}>Далее</button></nav> : null;
function Roster({ rows, names, groups }: { rows: { accountId: string; groupId: string | null; basis: SharedLessonParticipant["basis"] }[]; names: ReadonlyMap<string, string>; groups: ReadonlyMap<string, string> }) {
  const [q, setQ] = useState(""), [page, setPage] = useState(1);
  const filtered = rows.filter(row => matchesSearchText(`${names.get(row.accountId) ?? ""} ${row.accountId}`, q)), pages = Math.max(1, Math.ceil(filtered.length / 20)), current = Math.min(page, pages);
  return <div className={styles.stack}><SearchField label="Найти участника" value={q} onChange={value => { setQ(value); setPage(1); }} placeholder="Имя или ID" /><p className={styles.note}>Найдено: {filtered.length}. Имена и названия групп показаны по нынешним карточкам.</p>
    {!filtered.length && <p>Подходящих участников нет.</p>}<ul className={styles.composition}>{filtered.slice((current - 1) * 20, current * 20).map(row => <li key={row.accountId}>{names.get(row.accountId) ?? "Учётная запись недоступна"}<small className={styles.note}>{basisLabels[row.basis]} · {row.groupId ? groups.get(row.groupId) ?? row.groupId : "Группа не подтверждена"}<br />ID: {row.accountId}</small></li>)}</ul>
    <Pagination page={current} pages={pages} setPage={setPage} label="Страницы состава предпросмотра" />
  </div>;
}
function Findings({ issues }: { issues: SharedLessonProjection["issues"] }) {
  const [page, setPage] = useState(1), pages = Math.max(1, Math.ceil(issues.length / 20)), current = Math.min(page, pages);
  return <details className={styles.panel}><summary>Свежая проверка · ошибок {issues.filter(row => row.level === "error").length} · уточнений {issues.filter(row => row.level === "review").length}</summary>
    {!issues.length && <p>В текущих источниках препятствий не найдено. Возможность публикации на этом этапе не включена.</p>}
    <ul>{issues.slice((current - 1) * 20, current * 20).map((row, index) => <li key={index}>{row.level === "error" ? "Ошибка" : "Уточнение"}: {row.message}<small className={styles.note}>{row.groupId ? `Группа ${row.groupId}` : ""}{row.accountId ? ` · учётка ${row.accountId}` : ""}</small></li>)}</ul>
    <Pagination page={current} pages={pages} setPage={setPage} label="Страницы проверки проекций" />
  </details>;
}
function ViewerCard({ result, subjectName, teacherName, groups }: { result: SharedLessonViewerResult; subjectName: string; teacherName: string; groups: ReadonlyMap<string, string> }) {
  if (!result.visible) return <p role="status">Занятие не показано: {result.reason}</p>;
  return <div className={styles.panel}>
    <p>{subjectName} · {audienceDate(result.lesson.date)} · {result.lesson.startsAt}–{result.lesson.endsAt}</p>
    <p>{teacherName} · {result.lesson.roomBuilding ? `${result.lesson.roomBuilding} · ` : ""}{result.lesson.room}</p>
    {result.role === "student" ? <><p>Группа: {groups.get(result.ownParticipation.groupId) ?? result.ownParticipation.groupId}</p><p className={styles.note}>{basisLabels[result.ownParticipation.basis]}. В данные студенческого просмотра входит только собственное участие.</p></> : <><p>Группы: {result.groupIds.map(id => groups.get(id) ?? id).join(", ")}</p><p>Участников в предполагаемом журнале: {result.participantIds.length}</p></>}
    <p className={styles.note}>Предпросмотр. Изменение журнала недоступно.</p>
  </div>;
}
function Viewer({ projection, accounts, subjectName, teacherName, groups, actorId }: { projection: SharedLessonProjection; accounts: SharedLessonPreviewAccount[]; subjectName: string; teacherName: string; groups: ReadonlyMap<string, string>; actorId: string }) {
  const radioGroup = useId();
  const [role, setRole] = useState("configurator"), [studentId, setStudentId] = useState(""), [teacherId, setTeacherId] = useState(projection.lesson.teacherId), [q, setQ] = useState(""), [page, setPage] = useState(1);
  const byId = useMemo(() => new Map(accounts.map(row => [row.id, row])), [accounts]);
  const viewerOptions = useMemo(() => {
    if (role === "configurator") return [];
    const options = new Map(accounts.filter(row => row.role === role).map(row => [row.id, { id: row.id, name: row.name }]));
    const requiredIds = role === "student" ? [...projection.participants, ...projection.excluded].map(row => row.accountId) : [projection.lesson.teacherId];
    for (const id of requiredIds) if (!options.has(id)) options.set(id, { id, name: byId.get(id)?.name ?? "Учётная запись недоступна" });
    return [...options.values()].sort((a, b) => a.name.localeCompare(b.name, "ru", { numeric: true }) || a.id.localeCompare(b.id));
  }, [accounts, projection, byId, role]);
  const filtered = viewerOptions.filter(row => matchesSearchText(`${row.name} ${row.id}`, q)), pages = Math.max(1, Math.ceil(filtered.length / 20)), current = Math.min(page, pages);
  const selectedId = role === "student" ? studentId : teacherId;
  const viewer = byId.get(role === "configurator" ? actorId : selectedId);
  const result: SharedLessonViewerResult = viewer && viewer.role !== role ? { visible: false, reason: "Нынешняя роль учётной записи отличается от выбранного примера просмотра." } : previewSharedLessonForAccount(projection, viewer);
  return <details className={styles.panel}><summary>Посмотреть по ролям</summary><div className={styles.stack}>
    <p className={styles.note}>Расчёт предполагаемой видимости доступен настройщику. Текущий вход и действующие права не меняются.</p>
    <Dropdown label="Пример просмотра" value={role} onChange={value => { setRole(value); setPage(1); setQ(""); }} options={[{ value: "configurator", label: "Настройщик" }, { value: "teacher", label: "Преподаватель" }, { value: "student", label: "Студент" }]} />
    {role !== "configurator" && <><SearchField label={role === "student" ? "Учётная запись студента" : "Учётная запись преподавателя"} value={q} onChange={value => { setQ(value); setPage(1); }} placeholder="Имя или ID" /><p className={styles.note}>Текущие имена · найдено {filtered.length}. {role === "student" ? "Можно выбрать студента вне состава и проверить отсутствие занятия." : "Другой преподаватель не должен получать пару и её состав."}</p>
      <div className={styles.choices} role="radiogroup" aria-label="Учётная запись для примера просмотра">{filtered.slice((current - 1) * 20, current * 20).map(row => <label className={styles.previewChoice} key={row.id}><input type="radio" name={`preview-account:${radioGroup}:${role}`} checked={selectedId === row.id} onChange={() => { if (role === "student") setStudentId(row.id); else setTeacherId(row.id); }} /><span>{row.name}<small className={styles.note}>{row.id}{byId.get(row.id)?.active === false ? " · вход недоступен" : ""}</small></span></label>)}</div>
      <Pagination page={current} pages={pages} setPage={setPage} label="Страницы учёток для предпросмотра" />
      {selectedId && <p className={styles.note}>Выбрано: {byId.get(selectedId)?.name ?? selectedId}</p>}
    </>}
    {role === "configurator" || selectedId ? <ViewerCard result={result} subjectName={subjectName} teacherName={teacherName} groups={groups} /> : <p>Выберите учётную запись для примера просмотра.</p>}
  </div></details>;
}
export default function ProjectionResults({ projection, accounts, subjectName, teacherName, actorId }: { projection: SharedLessonProjection; accounts: SharedLessonPreviewAccount[]; subjectName: string; teacherName: string; actorId: string }) {
  const [groupId, setGroupId] = useState(projection.groups[0]?.groupId ?? "");
  const groups = new Map(projection.groups.map(row => [row.groupId, row.groupName])), names = new Map(accounts.map(row => [row.id, row.name]));
  const group = projection.groups.find(row => row.groupId === groupId);
  const participants = useMemo(() => { const byGroup = new Map<string, SharedLessonProjection["participants"]>(); for (const row of projection.participants) { const rows = byGroup.get(row.groupId) ?? []; rows.push(row); byGroup.set(row.groupId, rows); } return byGroup; }, [projection]);
  return <div className={styles.stack}>
    <p>Одно общее занятие · {projection.totals.durationMinutes} мин · представлений для групп: {projection.totals.groupViews}</p>
    <p className={styles.note}>Преподавателю предполагается {projection.totals.uniqueLessons} запись расписания. Состав журнала: подтверждено {projection.totals.confirmed}, планируется {projection.totals.planned}; не включено {projection.totals.excluded}. Длительность указана в минутах интервала, без пересчёта в академические часы.</p>
    <p className={styles.note}>Рассчитано: {new Date(projection.computedAt).toLocaleString("ru-RU")}. Это предпросмотр: публикация и действующие права ещё не изменяются.</p>
    <details className={styles.panel}><summary>Единая идентичность и учёт</summary><p className={styles.note}>ID общего занятия: {projection.lesson.sharedId}<br />Исходная пара: {projection.lesson.sourceLessonId} · номер {projection.lesson.scheduleId} · версия проекта {projection.lesson.draftRevision}</p><p>Все представления ссылаются на одно занятие. Для каждого участника предусмотрена одна ячейка посещаемости/оценки этого занятия, независимо от числа групповых представлений. Отметки и знаменатели статистики сейчас не создаются; перенос прежних отметок будет отдельным шагом.</p></details>
    <details className={styles.panel}><summary>Предполагаемый журнал по группам</summary><div className={styles.stack}>
      <Dropdown label="Группа представления" value={groupId} onChange={setGroupId} options={projection.groups.map(row => ({ value: row.groupId, label: `${row.groupName} · ${row.participantIds.length}` }))} />
      {group && <p className={styles.note}>Назначение преподавателя: {group.teachingAllowed ? "подтверждено текущими источниками" : "не подтверждено"}. Включены только участники выбранного состава; журнал всей группы сюда не подставляется.</p>}
      <Roster key={groupId} rows={participants.get(groupId) ?? []} names={names} groups={groups} />
    </div></details>
    {!!projection.excluded.length && <details className={styles.panel}><summary>Не включены в предполагаемый журнал · {projection.excluded.length}</summary><Roster rows={projection.excluded} names={names} groups={groups} /></details>}
    <Viewer projection={projection} accounts={accounts} subjectName={subjectName} teacherName={teacherName} groups={groups} actorId={actorId} />
    <Findings issues={projection.issues} />
  </div>;
}
