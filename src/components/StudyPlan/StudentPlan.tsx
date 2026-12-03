import { Link, useSearchParams } from "react-router-dom";
import { useRole } from "../RoleContext";
import useStudentCurriculum from "../../hooks/useStudentCurriculum";
import { CURRICULUM_CONTROLS, CURRICULUM_HOURS, curriculumContact, curriculumTotal } from "../../domain/curriculumTypes";
import { getJournalHrefById } from "../../data/academicCatalog";
import { getStudentGroupId } from "../../domain/accounts";
import Dropdown from "../Dropdown";
import styles from "./index.module.scss";

export default function StudentPlan() {
  const { currentUser, canAccessJournal } = useRole();
  const { plan, binding, error, refresh } = useStudentCurriculum(currentUser.id);
  const [params, setParams] = useSearchParams();
  if (error) return <section className={styles.plan} role="alert"><h2>Учебный план недоступен</h2><p>{error}</p><button type="button" onClick={refresh}>Повторить чтение</button></section>;
  if (!plan || !binding) return <section className={styles.plan}><h2>Учебный план пока не назначен</h2><p>Дисциплины, часы и формы контроля появятся после назначения опубликованной версии плана вашей группе.</p></section>;
  const semesters = [...new Set(plan.entries.map(row => row.semester))].sort((a, b) => a - b);
  const semester = semesters.find(value => String(value) === params.get("semester")) ?? semesters[0];
  const entries = plan.entries.filter(row => row.semester === semester);
  const total = entries.reduce((sum, row) => sum + curriculumTotal(row.hours), 0);
  const contact = entries.reduce((sum, row) => sum + curriculumContact(row.hours), 0);
  const independent = entries.reduce((sum, row) => sum + row.hours.independent, 0);
  const mainHours = entries.filter(row => row.category !== "optional").reduce((sum, row) => sum + Math.round(curriculumTotal(row.hours) * 100), 0) / 100;
  const period = binding.periods.find(row => row.semester === semester)?.period;
  const groupId = getStudentGroupId(currentUser) ?? "";
  const hours = (value: number) => value.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
  return <section className={styles.plan} aria-labelledby="study-plan-title">
    <header className={styles.header}><div><span>{plan.program.name} · {plan.form.name}</span><h2 id="study-plan-title">{plan.name}</h2><p>Версия {plan.number} · {binding.group.name}</p>{period && <p>{period.year.name} · {period.term.name}</p>}</div>
      <Dropdown label="Семестр плана" value={String(semester ?? "")} options={semesters.map(value => ({ value: String(value), label: `${value} семестр` }))} onChange={value => setParams(current => { const next = new URLSearchParams(current); next.set("semester", value); return next; })} />
    </header>
    <div className={styles.summary}><div><span>Дисциплины</span><strong>{entries.length}</strong></div><div><span>Всего часов</span><strong>{hours(total)}</strong></div><div><span>Контактная работа</span><strong>{hours(contact)}</strong></div><div><span>Самостоятельная работа</span><strong>{hours(independent)}</strong></div></div>
    <div className={styles.tableWrap}><table><caption className={styles.note}>Академический час: {plan.academicHourMinutes} мин · {plan.hoursPerCredit} ч на зачётную единицу</caption><thead><tr><th scope="col">Дисциплина</th>{Object.entries(CURRICULUM_HOURS).map(([key, label]) => <th scope="col" key={key}>{label}</th>)}<th scope="col">Всего</th><th scope="col">Контроль</th></tr></thead><tbody>{entries.map(row => <tr key={row.id}><td data-label="Дисциплина">{canAccessJournal(row.subject.id, groupId) ? <Link to={getJournalHrefById(row.subject.id, groupId)}><strong>{row.subject.name}</strong></Link> : <strong>{row.subject.name}</strong>}</td>{Object.entries(CURRICULUM_HOURS).map(([key, label]) => <td data-label={label} key={key}>{hours(row.hours[key as keyof typeof row.hours])}</td>)}<td data-label="Всего"><strong>{hours(curriculumTotal(row.hours))}</strong></td><td data-label="Контроль">{row.controls.map(control => CURRICULUM_CONTROLS[control]).join(", ") || "Не предусмотрен"}</td></tr>)}</tbody></table></div>
    {!period && <p className={styles.note}>Календарный период этого семестра пока не назначен.</p>}
    <p className={styles.note}>Объём без факультативов: {hours(mainHours)} ак. ч. · {hours(mainHours / plan.hoursPerCredit)} з.е.</p>
  </section>;
}
