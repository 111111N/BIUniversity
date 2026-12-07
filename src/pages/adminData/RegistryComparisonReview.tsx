import { REGISTRY_COMPARISON_LABELS, REGISTRY_COMPARISON_SECTIONS, getUncheckedRegistryDocuments, type BackupRegistryComparison, type RegistryComparisonSection } from "../../domain/backupRegistryComparison";
import RecordComparisonReview from "./RecordComparisonReview";
import styles from "./index.module.scss";

const labels: Record<RegistryComparisonSection, string> = { documents: "Документы и приказы", documentHistory: "История документов и учебных связей", attestations: "Внесение и отзыв ФИО/почты по документам" };
export default function RegistryComparisonReview({ review }: { review: BackupRegistryComparison }) {
  const documents = review.documents.counts.documents + review.attestations.counts.documents;
  if (!documents) return null;
  const unchecked = getUncheckedRegistryDocuments(review);
  return <details className={styles.details}><summary>Документы и ранние сведения по ID · документов {documents}{unchecked ? ` · не сравнено ${unchecked}` : ""}</summary><div className={styles.catalogComparisonBody}>
    <p className={styles.hint}>Сравниваются карточки, полные события и снимки оснований. Аннулирования, отзывы и записи только из браузера сохраняются при проверке выбранного набора. Совпадение ID не подтверждает подлинность документа или прежние полномочия; расходящиеся ветви истории автоматически не объединяются.</p>
    {REGISTRY_COMPARISON_SECTIONS.map(section => <RecordComparisonReview key={section} review={review[section]} fieldLabels={REGISTRY_COMPARISON_LABELS} title={labels[section]} recordName="Записи" documentName="Документы" documentsCountLabel="документов" description={section === "documents" ? "Текущая карточка включает связанные учётки и учебные события. Она проверяется вместе с историей того же реестра." : section === "attestations" ? "События внесения и отзыва сравниваются по собственному ID. Дата сведений и время регистрации не заменяют друг друга; снимок основания сверяется с выбранной версией документа." : "Сравниваются исходные события, включая дельты связей и полные снимки. Представление аудита не преобразуется в другой формат."} noChanges="В сравнимых реестрах различий записей не найдено." unavailable="Нет реестров, для которых полностью прочитана схема и история." listLabel={labels[section]} skippedLabel="Несравнённые реестры" />)}
  </div></details>;
}
