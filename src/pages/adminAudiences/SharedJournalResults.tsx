import { useState } from "react";
import Dropdown from "../../components/Dropdown";
import SearchField from "../../components/SearchField";
import { matchesSearchText } from "../../domain/search";
import { JOURNAL_HISTORY_SCOPE_NOTICE } from "../../domain/journalHistoryRetention";
import type { SharedJournalCell, SharedLessonJournalPlan } from "../../domain/sharedLessonJournalTypes";
import styles from "./index.module.scss";
import type { SharedJournalView } from "../../domain/sharedJournalViews";
import SharedJournalViewsPanel from "./SharedJournalViewsPanel";

const decisionLabels = { candidate: "Точное совпадение для будущего переноса", retain: "Сохранить в прежнем источнике", conflict: "Конфликт источников" };
const attendanceLabels = { present: "Присутствовал", sick: "Болел", absent: "Отсутствовал", unmarked: "Сохранено «нет отметки»" };
function Pages({ page, pages, setPage, label }: { page: number; pages: number; setPage(value: number): void; label: string }) {
  return pages > 1 ? <nav className={styles.actions} aria-label={label}><button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Назад</button><span>{page} / {pages}</span><button type="button" disabled={page === pages} onClick={() => setPage(page + 1)}>Далее</button></nav> : null;
}
function Cell({ cell }: { cell: SharedJournalCell }) {
  return <li><strong>{cell.savedName || cell.studentId}</strong><small className={styles.note}>Сохранённое имя · ID {cell.studentId}<br />{cell.sourceKey}</small>
    <p>{decisionLabels[cell.decision]}</p>
    <p>Посещаемость: {cell.attendance.present ? attendanceLabels[cell.attendance.value] : "ключ отсутствует"}. Оценка: {cell.grade.present ? cell.grade.value ?? "сохранена пустая оценка" : "ключ отсутствует"}.</p>
    {!!cell.reasons.length && <ul>{cell.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
    {cell.target && <small className={styles.note}>Предполагаемая ячейка: {cell.target.sharedId} / {cell.target.accountId}. Перенос не выполнен.</small>}
  </li>;
}
export default function SharedJournalResults({ plan, views }: { plan: SharedLessonJournalPlan; views: SharedJournalView[] }) {
  const [q, setQ] = useState(""), [status, setStatus] = useState("all"), [page, setPage] = useState(1), [sourcePage, setSourcePage] = useState(1), [issuePage, setIssuePage] = useState(1);
  const cells = plan.cells.filter(row => (status === "all" || row.decision === status) && matchesSearchText(`${row.savedName} ${row.studentId} ${row.sourceKey}`, q));
  const pages = Math.max(1, Math.ceil(cells.length / 20)), current = Math.min(page, pages), sourcePages = Math.max(1, Math.ceil(plan.sources.length / 20)), issuePages = Math.max(1, Math.ceil(plan.issues.length / 20));
  return <div className={styles.stack}>
    <p>Точных совпадений: {plan.totals.candidates} · сохранить отдельно: {plan.totals.retained} · конфликтующих строк: {plan.totals.conflicts}.</p>
    <p className={styles.note}>Проверено документов: {plan.scannedDocuments}. Найдено ячеек посещаемости: {plan.totals.attendance}, оценок: {plan.totals.grades}; событий с точным ID пары: {plan.totals.historyEvents}. Пустые сохранённые значения включены в эти количества.</p>
    <p className={styles.note}>Пара: {plan.sourceLessonId}. Расчёт: {new Date(plan.computedAt).toLocaleString("ru-RU")}. Это подготовка интеграции: даже точное совпадение не разрешает перенос. Все исходные журналы и история сохраняются.</p>
    <SharedJournalViewsPanel views={views} />
    <SearchField label="Поиск сохранённых ячеек" value={q} onChange={value => { setQ(value); setPage(1); }} placeholder="Сохранённое имя, ID или ключ источника" />
    <Dropdown label="Результат сверки" value={status} onChange={value => { setStatus(value); setPage(1); }} options={[{ value: "all", label: "Все ячейки" }, ...Object.entries(decisionLabels).map(([value, label]) => ({ value, label }))]} />
    {!cells.length && <p>{plan.cells.length ? "Подходящих ячеек нет." : "Сохранённых ячеек с точным ID исходной пары нет. Демо-отметки и пустые ячейки не создавались."}</p>}
    <ul className={styles.composition}>{cells.slice((current - 1) * 20, current * 20).map(cell => <Cell key={JSON.stringify([cell.sourceKey, cell.studentId])} cell={cell} />)}</ul>
    <Pages page={current} pages={pages} setPage={setPage} label="Страницы сохранённых ячеек" />
    <details className={styles.panel}><summary>Источники и границы истории · {plan.sources.length}</summary><p className={styles.note}>{JOURNAL_HISTORY_SCOPE_NOTICE} События сохраняют своих авторов и старые ID; проверка не подтверждает прежние полномочия автора или подлинность источника.</p>
      {!plan.sources.length && <p>Источников с ячейками или событиями точного ID пары нет.</p>}
      <ul className={styles.composition}>{plan.sources.slice((sourcePage - 1) * 20, sourcePage * 20).map(source => <li key={source.journalKey}><strong>{source.area.status === "matched" ? `${source.area.subjectId} / ${source.area.groupId}` : "Учебная область не определена однозначно"}</strong><small className={styles.note}>{source.journalKey}<br />{source.historyKey}</small><p>Журнал: {source.journalPresent ? "сохранён" : "отсутствует"}; история: {source.historyPresent ? "сохранена" : "отсутствует"}. Строк с ячейками пары: {source.cells}. Удержано событий всей области: {source.retainedHistoryEvents}; событий пары: {source.targetHistoryIds.length}. Сверено последних ячеек всей области: {source.comparedHistoryCells}; соседних событий: {source.comparedHistoryPairs}.</p></li>)}</ul>
      <Pages page={sourcePage} pages={sourcePages} setPage={setSourcePage} label="Страницы источников журналов" />
    </details>
    {!!plan.issues.length && <details className={styles.panel}><summary>Замечания к сохранённой истории · {plan.issues.length}</summary><ul className={styles.composition}>{plan.issues.slice((issuePage - 1) * 20, issuePage * 20).map((issue, i) => <li key={`${issuePage}:${i}`}>{issue.level === "error" ? "Ошибка: " : "Проверить: "}{issue.message}<small className={styles.note}>{issue.sourceKey}</small></li>)}</ul><Pages page={issuePage} pages={issuePages} setPage={setIssuePage} label="Страницы замечаний к истории" /></details>}
  </div>;
}
