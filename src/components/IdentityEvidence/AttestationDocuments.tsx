import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import SearchField from "../SearchField";
import { identityAttestationsService } from "../../data/identityAttestationsStore";
import type { IdentityAttestationContext } from "../../domain/identityAttestations";
import styles from "./index.module.scss";

export type SourceChoice = Awaited<ReturnType<typeof identityAttestationsService.findDocuments>>["items"][number];
export default function AttestationDocuments({ context, disabled, selected, onSelect }: { context: IdentityAttestationContext; disabled: boolean; selected?: SourceChoice; onSelect(source: SourceChoice): void }) {
  const [query, setQuery] = useState(""), [page, setPage] = useState(1), [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ key: string; result?: Awaited<ReturnType<typeof identityAttestationsService.findDocuments>>; error: string }>({ key: "", error: "" });
  const key = JSON.stringify([context, query, page, retry]);
  useEffect(() => {
    if (disabled) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void identityAttestationsService.findDocuments(context, query, page).then(result => {
        if (!cancelled) setState({ key, result, error: "" });
      }).catch(error => {
        console.error("Не удалось прочитать основания исторических сведений:", error);
        if (!cancelled) setState({ key, error: error instanceof Error ? error.message : "Документы временно недоступны." });
      });
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [context, query, page, retry, key, disabled]);
  const visible = state.key === key ? state : undefined;
  const result = visible?.result;
  return <fieldset className={styles.documentPicker} disabled={disabled}>
    <legend>Документ-основание</legend>
    <p className={styles.note}>Доступны зарегистрированные документы, явно связанные с этой карточкой. <Link to="/admin/documents">Открыть реестр</Link></p>
    {selected && <p>Выбран: № {selected.number} от {selected.issuedOn} · {selected.title}</p>}
    <SearchField label="Поиск основания" value={query} onChange={value => { setQuery(value.slice(0, 256)); setPage(1); }} onSearch={() => setRetry(value => value + 1)} placeholder="Номер, название или организация" />
    {!disabled && !visible && <p role="status">Ищем документы…</p>}
    {visible?.error && <p className={styles.error} role="alert">{visible.error} <button type="button" onClick={() => setRetry(value => value + 1)}>Повторить</button></p>}
    {result && <><div className={styles.choices}>{result.items.map(source => <button type="button" key={source.id} aria-pressed={selected?.id === source.id && selected.revision === source.revision} onClick={() => onSelect(source)}><strong>№ {source.number} · {source.issuedOn}</strong><span>{source.title}</span></button>)}</div>
      {!result.total && <p className={styles.note}>Подходящих оснований нет. Зарегистрируйте документ и явно свяжите его с карточкой, затем перепроверьте данные.</p>}
      {result.pages > 1 && <nav className={styles.pagination} aria-label="Страницы документов-оснований"><button type="button" disabled={disabled || result.page <= 1} onClick={() => setPage(result.page - 1)}>Назад</button><span>{result.page} / {result.pages}</span><button type="button" disabled={disabled || result.page >= result.pages} onClick={() => setPage(result.page + 1)}>Далее</button></nav>}
    </>}
  </fieldset>;
}
