import { useEffect, useState } from "react";
import SearchField from "../../components/SearchField";
import { administrativeDocumentsService } from "../../data/administrativeDocumentsStore";
import type { AdministrativeDocumentContext } from "../../domain/administrativeDocuments";
import styles from "./index.module.scss";

export interface SelectedDocumentSubject { id: string; name: string }
type Results = Awaited<ReturnType<typeof administrativeDocumentsService.findAccounts>>;
const roleLabels = { student: "Студент", teacher: "Преподаватель", configurator: "Настройщик" };
export default function DocumentSubjects({ context, selected, disabled, onChange }: { context: AdministrativeDocumentContext; selected: SelectedDocumentSubject[]; disabled: boolean; onChange(value: SelectedDocumentSubject[]): void }) {
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [page, setPage] = useState(1), [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ key: string; result?: Results; error?: string }>({ key: "" });
  const key = JSON.stringify([context, query, page, retry]);
  useEffect(() => {
    if (!open || disabled) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void administrativeDocumentsService.findAccounts(context, query, page).then(result => {
        if (!cancelled) setState({ key, result });
      }).catch(error => {
        console.error("Не удалось обновить поиск связей документа:", error);
        if (!cancelled) setState({ key, error: error instanceof Error ? error.message : "Поиск недоступен." });
      });
    }, 180);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [context, disabled, open, page, query, retry, key]);
  const current = state.key === key ? state : undefined;
  return <details onToggle={event => setOpen(event.currentTarget.open)} className={styles.panel}>
    <summary>Связанные учётные записи · {selected.length} / 100</summary>
    {open && <div className={styles.stack}>
      <p className={styles.note}>Связи необязательны. Регистрация документа сама по себе не выполняет зачисление, перевод или другое учебное действие.</p>
      {selected.length > 0 && <ul className={styles.subjects}>{selected.map(subject => <li key={subject.id}><span>{subject.name}</span><button type="button" disabled={disabled} aria-label={`Убрать связь: ${subject.name}`} onClick={() => onChange(selected.filter(row => row.id !== subject.id))}>Убрать</button></li>)}</ul>}
      <SearchField label="Поиск по имени, логину или ID" value={query} onChange={value => { setQuery(value.slice(0, 256)); setPage(1); }} onSearch={() => setRetry(value => value + 1)} />
      {!disabled && !current && <p role="status">Поиск учётных записей…</p>}
      {current?.error && <p role="alert">{current.error} <button type="button" disabled={disabled} onClick={() => setRetry(value => value + 1)}>Повторить</button></p>}
      {current?.result && <><ul className={styles.subjects}>{current.result.items.map(account => <li key={account.id}><span>{account.name}<small>{account.login} · {roleLabels[account.role]}</small></span><button type="button" disabled={disabled || selected.length >= 100 || selected.some(row => row.id === account.id)} onClick={() => onChange([...selected, { id: account.id, name: account.name }])}>{selected.some(row => row.id === account.id) ? "Добавлено" : "Добавить"}</button></li>)}</ul>
        {current.result.total === 0 && <p>Учётные записи не найдены.</p>}
        {current.result.pages > 1 && <nav className={styles.actions} aria-label="Страницы поиска учётных записей"><button type="button" disabled={disabled || current.result.page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>Назад</button><span>{current.result.page} / {current.result.pages}</span><button type="button" disabled={disabled || current.result.page >= current.result.pages} onClick={() => setPage(value => value + 1)}>Далее</button></nav>}
      </>}
    </div>}
  </details>;
}
