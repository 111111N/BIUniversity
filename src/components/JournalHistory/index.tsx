import { useId, useState } from "react";
import type { AcademicLesson } from "../../domain/academic";
import type { JournalChange } from "../../data/journalStore";
import { createHistoryCsv, formatJournalChangeValue, getJournalHistoryRange, groupJournalChanges, journalFieldLabels } from "../../domain/journalHistory";
import { JOURNAL_HISTORY_LIMIT, JOURNAL_HISTORY_SCOPE_NOTICE } from "../../domain/journalHistoryRetention";
import { downloadJournalCsv } from "../../domain/journalExport";
import { matchesSearchText } from "../../domain/search";
import { useHistoryView } from "../../hooks/useLibraryView";
import SearchField from "../SearchField";
import Card from "../Card";
import ChangeBatch from "./ChangeBatch";
import styles from "./index.module.scss";

const FILTERS = [["all", "Все"], ["attendance", "Посещаемость"], ["grade", "Оценки"], ["roster", "Состав группы"], ["demo", "Демоданные"]] as const;
interface Props { changes: JournalChange[]; lessons: AcademicLesson[]; error?: string }

const JournalHistory = ({ changes, lessons, error = "" }: Props) => {
  const headingId = useId();
  const scopeId = useId();
  const { query, filter, limit, change: changeView } = useHistoryView();
  const [exportMessage, setExportMessage] = useState("");
  const lessonsById = new Map(lessons.map((lesson) => [lesson.id, lesson]));
  const searched = changes.filter((change) => {
    const lesson = change.lessonId ? lessonsById.get(change.lessonId) : undefined;
    return matchesSearchText(`${change.studentName} ${change.actor.name} ${journalFieldLabels[change.field]} ${lesson?.date ?? ""} ${lesson?.topic ?? ""} ${formatJournalChangeValue(change.previousValue, change.field)} ${formatJournalChangeValue(change.nextValue, change.field)}`, query);
  });
  const filtered = searched.filter((change) => filter === "all" || change.field === filter);
  const batches = groupJournalChanges(filtered);
  const hasFilters = Boolean(query.trim() || filter !== "all");
  const range = getJournalHistoryRange(changes);
  const formatRangeDate = (value: string) => new Date(value).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const resetFilters = () => changeView({ query: "", filter: "all", limit: 8 });
  const exportHistory = () => {
    if (error) { setExportMessage("CSV недоступен: сначала восстановите чтение истории."); return; }
    try { downloadJournalCsv(createHistoryCsv(filtered, lessons, hasFilters ? "filtered" : "all-saved"), hasFilters ? "journal-history-local-filtered.csv" : "journal-history-local.csv"); setExportMessage(`CSV подготовлен: ${hasFilters ? "выборка" : "доступная локальная история"}, изменений ${filtered.length}. Полнота за всё время не подтверждена.`); }
    catch (error) { console.error("Не удалось экспортировать историю журнала:", error); setExportMessage("Не удалось подготовить CSV. Попробуйте ещё раз."); }
  };

  return <Card as="section" className={styles.history} aria-labelledby={headingId}>
    <header><div><span>Локальные изменения</span><h2 id={headingId}>История журнала</h2><p>Кто, когда и что изменил. Записи сгруппированы по автору и времени.</p></div><button type="button" aria-describedby={scopeId} disabled={!filtered.length || Boolean(error)} onClick={exportHistory}>{hasFilters ? "Экспорт выборки CSV" : "Экспорт CSV"} <span aria-hidden="true">↓</span></button></header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <div className={styles.coverage}>
      <p id={scopeId}>{JOURNAL_HISTORY_SCOPE_NOTICE}</p>
      {changes.length >= JOURNAL_HISTORY_LIMIT && <p>Предел хранения достигнут. Более ранние изменения могли не сохраниться.</p>}
      {range && <p>Даты доступных изменений: <time dateTime={range.first}>{formatRangeDate(range.first)}</time> — <time dateTime={range.last}>{formatRangeDate(range.last)}</time> (местное время устройства).</p>}
      {error && changes.length > 0 && <p>Показана только читаемая часть источника. Экспорт приостановлен.</p>}
    </div>
    {exportMessage && <p className={styles.notice} role="status">{exportMessage}</p>}
    {(changes.length > 0 || query || filter !== "all") && <div className={styles.tools}><SearchField label="Поиск в истории" value={query} onChange={(query) => changeView({ query, limit: 8 })} placeholder="Студент, автор, тема или дата занятия" /><div className={styles.filters} role="group" aria-label="Тип изменения">{FILTERS.map(([value, label]) => <button type="button" key={value} aria-pressed={filter === value} className={filter === value ? styles.activeFilter : ""} onClick={() => changeView({ filter: value, limit: 8 })}>{label}<span>{searched.filter((change) => value === "all" || change.field === value).length}</span></button>)}</div></div>}
    <div className={styles.resultLine}><span role="status">{error ? "В читаемой части" : hasFilters ? "В выборке" : "Доступно"}: {filtered.length} из {changes.length} изменений · групп: {batches.length}</span>{hasFilters && <button type="button" onClick={resetFilters}>Сбросить фильтры</button>}</div>
    {batches.length ? <div className={styles.batchList}>{batches.slice(0, limit).map((batch, index) => <ChangeBatch key={batch.id} batch={batch} lessonsById={lessonsById} initiallyOpen={index === 0} />)}</div> : <div className={styles.empty}><strong>{error && !changes.length ? "История недоступна" : changes.length ? "Совпадений нет" : "Сохранённых изменений нет"}</strong><p>{error && !changes.length ? "Записи в хранилище не изменялись. Сообщение выше поможет понять причину." : changes.length ? "Измените поиск или сбросьте фильтры." : "В локальном источнике нет записей. Это не подтверждает отсутствие правок за всё время."}</p>{changes.length > 0 && <button type="button" onClick={resetFilters}>Показать доступные записи</button>}</div>}
    {batches.length > limit && <button type="button" className={styles.loadMore} onClick={() => changeView({ limit: Math.min(JOURNAL_HISTORY_LIMIT, limit + 8) })}>Показать ещё группы изменений · осталось {batches.length - limit}</button>}
    <p className={styles.footnote}>CSV включает {hasFilters ? "все найденные записи по текущим поиску и фильтрам" : "все доступные записи локальной истории"}, включая свёрнутые группы и записи за кнопкой «Показать ещё». Границы истории и вид выборки указаны также в самом файле.</p>
  </Card>;
};

export default JournalHistory;
