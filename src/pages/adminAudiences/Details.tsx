import { useState } from "react";
import type { TeachingAudience } from "../../domain/teachingAudienceTypes";
import styles from "./index.module.scss";

export const audienceDate = (value: string) => value.split("-").reverse().join(".");
export default function AudienceDetails({ audience, groups, names }: { audience: TeachingAudience; groups: ReadonlyMap<string, string>; names: ReadonlyMap<string, string> }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(audience.members.length / 20)), currentPage = Math.min(page, pages);
  return <div className={styles.stack}>
    <p>{audience.kind === "subgroup" ? "Подгруппа" : "Поток"} · {audienceDate(audience.startsOn)} — {audienceDate(audience.endsOn)} · версия {audience.revision}{audience.status === "archived" ? " · архив" : ""}</p>
    <p>Группы: {audience.groupIds.map(id => groups.get(id) ?? `Недоступна (${id})`).join(", ")}</p><p className={styles.note}>Названия групп показаны по текущему справочнику.</p>
    {audience.kind === "stream" ? <p className={styles.note}>Включены группы целиком. Состав студентов определяется отдельно для даты занятия.</p> : <details className={styles.panel}>
      <summary>Участники · {audience.members.length}</summary>
      <p className={styles.note}>Имена показаны по текущим карточкам. Связи и версии учёток сохранены на момент выбора.</p>
      <ul>{audience.members.slice((currentPage - 1) * 20, currentPage * 20).map(member => <li key={member.accountId}>{names.get(member.accountId) ?? "Учётная запись недоступна"}<small className={styles.note}>ID: {member.accountId} · версия {member.accountRevision}</small></li>)}</ul>
      {pages > 1 && <nav className={styles.actions} aria-label="Страницы сохранённого состава"><button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Назад</button><span>{currentPage} / {pages}</span><button type="button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Далее</button></nav>}
    </details>}
  </div>;
}
