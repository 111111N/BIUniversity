import { DOCUMENT_KIND_LABELS, type AdministrativeDocument } from "../../domain/administrativeDocuments";
import styles from "./index.module.scss";

export default function DocumentDetails({ document }: { document: AdministrativeDocument }) {
  return <div className={styles.details}>
    <dl><div><dt>Вид</dt><dd>{DOCUMENT_KIND_LABELS[document.kind]}</dd></div><div><dt>Номер и дата</dt><dd>№ {document.number} от {document.issuedOn.split("-").reverse().join(".")}</dd></div>
      <div><dt>Издатель</dt><dd>{document.issuer}</dd></div><div><dt>Название</dt><dd>{document.title}</dd></div>
      <div><dt>Состояние</dt><dd>{document.status === "registered" ? "Зарегистрирован" : "Аннулирован"}</dd></div>{document.description && <div><dt>Примечание</dt><dd>{document.description}</dd></div>}</dl>
    {document.subjects.length > 0 && <div><h3>Связанные учётные записи</h3><p className={styles.note}>Имена сохранены при добавлении связи с документом.</p><ul>{document.subjects.map(subject => <li key={subject.accountId}>{subject.name} <span className={styles.note}>· {subject.accountId}</span></li>)}</ul></div>}
  </div>;
}
