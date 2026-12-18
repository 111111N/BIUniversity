import { useState } from "react";
import Checkbox from "../../components/Checkbox";
import Dropdown from "../../components/Dropdown";
import SearchField from "../../components/SearchField";
import TemporalField from "../../components/DateTimePicker/Field";
import type { AudienceDraft } from "../../domain/teachingAudienceTypes";
import type { TeachingAudiencesSnapshot } from "../../data/teachingAudiencesStore";
import { getMoscowDateKey } from "../../domain/studentEducationEvent";
import { matchesSearchText } from "../../domain/search";
import styles from "./index.module.scss";

export default function EditorFields({ value, snapshot, existing, disabled, onChange }: { value: AudienceDraft; snapshot: TeachingAudiencesSnapshot; existing: boolean; disabled: boolean; onChange(value: AudienceDraft): void }) {
  const [q, setQ] = useState(""), [page, setPage] = useState(1);
  const groups = snapshot.groups.filter(group => group.active && matchesSearchText(group.name, q));
  const students = snapshot.students.filter(student => value.groupIds.includes(student.groupId ?? "") && matchesSearchText(`${student.name} ${student.login}`, q));
  const rows = value.kind === "stream" ? groups : students;
  const pages = Math.max(1, Math.ceil(rows.length / 20)), currentPage = Math.min(page, pages);
  const known = new Set((value.kind === "stream" ? snapshot.groups.filter(group => group.active) : snapshot.students.filter(student => value.groupIds.includes(student.groupId ?? ""))).map(row => row.id));
  const selectedIds = value.kind === "stream" ? value.groupIds : value.memberIds;
  const missing = selectedIds.filter(id => !known.has(id));
  const toggle = (id: string, checked: boolean) => { const selected = checked ? [...selectedIds, id].sort() : selectedIds.filter(value => value !== id); onChange(value.kind === "stream" ? { ...value, groupIds: selected } : { ...value, memberIds: selected }); };
  return <>
    <Dropdown label="Вид" value={value.kind} disabled={disabled || existing} options={[{ value: "subgroup", label: "Подгруппа" }, { value: "stream", label: "Поток" }]} onChange={kind => { if (kind === "subgroup" || kind === "stream") { onChange({ ...value, kind, groupIds: [], memberIds: [] }); setPage(1); setQ(""); } }} />
    <label className={styles.field}>Название<input value={value.name} maxLength={120} required disabled={disabled} onChange={event => onChange({ ...value, name: event.target.value })} /></label>
    <div className={styles.dates}><TemporalField label="Действует с" value={value.startsOn} min={getMoscowDateKey()} required disabled={disabled} onChange={startsOn => onChange({ ...value, startsOn })} /><TemporalField label="По дату включительно" value={value.endsOn} min={value.startsOn || getMoscowDateKey()} required disabled={disabled} onChange={endsOn => onChange({ ...value, endsOn })} /></div>
    {value.kind === "subgroup" && <Dropdown label="Группа" value={value.groupIds[0] ?? ""} disabled={disabled} options={[{ value: "", label: "Выберите группу" }, ...snapshot.groups.filter(group => group.active).map(group => ({ value: group.id, label: group.name })), ...value.groupIds.filter(id => !snapshot.groups.some(group => group.id === id && group.active)).map(id => ({ value: id, label: `Недоступная группа (${id})` }))]} onChange={id => { onChange({ ...value, groupIds: id ? [id] : [], memberIds: [] }); setQ(""); setPage(1); }} />}
    <fieldset className={styles.selection} disabled={disabled}><legend>{value.kind === "stream" ? "Группы потока" : "Студенты подгруппы"} · выбрано {selectedIds.length}</legend>
      <SearchField label={value.kind === "stream" ? "Поиск группы" : "Поиск студента"} value={q} onChange={next => { if (!disabled) { setQ(next.slice(0, 256)); setPage(1); } }} />
      <div className={styles.choices}>{(value.kind === "stream" ? groups.slice((currentPage - 1) * 20, currentPage * 20).map(group => <Checkbox key={group.id} label={group.name} checked={value.groupIds.includes(group.id)} disabled={disabled} onChange={checked => toggle(group.id, checked)} />) : students.slice((currentPage - 1) * 20, currentPage * 20).map(student => <Checkbox key={student.id} label={<>{student.name}<small className={styles.note}>{student.login}</small></>} checked={value.memberIds.includes(student.id)} disabled={disabled} onChange={checked => toggle(student.id, checked)} />))}</div>
      {!rows.length && <p>{value.kind === "subgroup" && !value.groupIds.length ? "Сначала выберите группу." : "Ничего не найдено."}</p>}
      {pages > 1 && <nav className={styles.actions} aria-label="Страницы выбора состава"><button type="button" disabled={disabled || currentPage === 1} onClick={() => setPage(currentPage - 1)}>Назад</button><span>{currentPage} / {pages}</span><button type="button" disabled={disabled || currentPage === pages} onClick={() => setPage(currentPage + 1)}>Далее</button></nav>}
      {missing.length > 0 && <div className={styles.error}><p>Выбранные записи больше не доступны в этом составе: {missing.length}. Удалите их явно перед сохранением.</p>{missing.map(id => <button key={id} type="button" disabled={disabled} onClick={() => toggle(id, false)}>Убрать {id}</button>)}</div>}
    </fieldset>
    <label className={styles.field}>Основание<textarea value={value.reason} minLength={3} maxLength={1000} rows={3} required disabled={disabled} onChange={event => onChange({ ...value, reason: event.target.value })} /></label>
    <p className={styles.note}>Выбор фиксируется по текущим карточкам. Перед использованием в занятии потребуется отдельная проверка состава на его дату.</p>
  </>;
}
