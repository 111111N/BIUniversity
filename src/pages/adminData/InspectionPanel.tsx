import type { BackupInspection } from "../../data/localBackupInspectionService";
import styles from "./index.module.scss";
import DocumentReview from "./DocumentReview";
import DifferenceReview from "./DifferenceReview";
import PlannerComparisonReview from "./PlannerComparisonReview";
import CatalogComparisonReview from "./CatalogComparisonReview";
import { getUncheckedCatalogDocuments } from "../../domain/backupCatalogComparison";
import AccountComparisonReview from "./AccountComparisonReview";
import { getUncheckedAccountDocuments } from "../../domain/backupAccountComparison";
import LearningComparisonReview from "./LearningComparisonReview";
import { getUncheckedLearningDocuments } from "../../domain/backupLearningComparison";
import ScheduleComparisonReview from "./ScheduleComparisonReview";
import { getUncheckedScheduleDocuments } from "../../domain/backupScheduleComparison";
import JournalComparisonReview from "./JournalComparisonReview";
import JournalSnapshotComparisonReview from "./JournalSnapshotComparisonReview";
import RestoreAdmissionReview from "./RestoreAdmissionReview";
import NotificationComparisonReview from "./NotificationComparisonReview";
import AssessmentComparisonReview from "./AssessmentComparisonReview";
import RegistryComparisonReview from "./RegistryComparisonReview";
import { getUncheckedRegistryDocuments } from "../../domain/backupRegistryComparison";
import { getUncheckedAssessmentDocuments } from "../../domain/backupAssessmentComparison";
import ScheduleCatalogComparisonReview from "./ScheduleCatalogComparisonReview";
import { getUncheckedScheduleCatalogDocuments } from "../../domain/backupScheduleCatalogComparison";
import AcademicComparisonReview from "./AcademicComparisonReview";
import { getUncheckedAcademicDocuments } from "../../domain/backupAcademicComparison";
import DocumentSelectionReview from "./DocumentSelectionReview";

export interface InspectionPanelProps {
  file: File | null; busy: boolean; progress: string; error: string; result: BackupInspection | null; unavailable: boolean;
  reportMessage: string; reportError: string;
  onFile(file: File | null): void; onInspect(): void; onCancel(): void; onReport(): void;
}
const when = (value: string) => new Date(value).toLocaleString("ru-RU");

export default function InspectionPanel({ file, busy, progress, error, result, unavailable, reportMessage, reportError, onFile, onInspect, onCancel, onReport }: InspectionPanelProps) {
  const uncheckedCatalogs = result?.catalogComparison ? getUncheckedCatalogDocuments(result.catalogComparison) : 0;
  const uncheckedAccounts = result?.accountComparison ? getUncheckedAccountDocuments(result.accountComparison) : 0;
  const uncheckedLearning = result?.learningComparison ? getUncheckedLearningDocuments(result.learningComparison) : 0;
  const incompleteStatus = [
    { count: result?.comparison.differences.filter(item => item.fileDifference?.materialArea?.relation === "unresolved").length ?? 0, label: "Области материалов не сопоставлены" },
    { count: result?.comparison.differences.filter(item => item.fileDifference && item.fileDifference.status !== "compared").length ?? 0, label: "Файлы с неполным разбором различий" },
    { count: result?.plannerComparison?.counts.uncheckedDocuments ?? 0, label: "Списки планировщика не сравнены" },
    { count: uncheckedCatalogs, label: "Каталоги не сравнены" },
    { count: result?.scheduleCatalogComparison ? getUncheckedScheduleCatalogDocuments(result.scheduleCatalogComparison) : 0, label: "Аудитории, шаблоны или архив публикаций не сравнены" },
    { count: result?.academicComparison ? getUncheckedAcademicDocuments(result.academicComparison) : 0, label: "Учебные справочники или их история не сравнены" },
    { count: result?.registryComparison ? getUncheckedRegistryDocuments(result.registryComparison) : 0, label: "Документы или ранние сведения не сравнены" },
    { count: uncheckedAccounts, label: "Документы учёток не сравнены" },
    { count: uncheckedLearning, label: "Списки заданий и ответов сравнены не полностью" },
    { count: result?.scheduleComparison ? getUncheckedScheduleDocuments(result.scheduleComparison) : 0, label: "Документы расписания не сравнены" },
    { count: result?.journalComparison?.counts.uncheckedDocuments ?? 0, label: "Источники истории журналов не сравнены" },
    { count: result?.journalSnapshotComparison?.counts.uncheckedDocuments ?? 0, label: "Снимки журналов не сравнены" },
    { count: result?.notificationComparison?.counts.uncheckedDocuments ?? 0, label: "Списки уведомлений не сравнены" },
    { count: result?.assessmentComparison ? getUncheckedAssessmentDocuments(result.assessmentComparison) : 0, label: "Документы аттестаций не сравнены" },
  ].filter(({ count }) => count > 0).map(({ count, label }) => `${label}: ${count}.`).join(" ");
  const completedStatus = result ? `Проверка завершена. Ошибки в документах: ${result.documents.counts.errors}. Требуют проверки: ${result.documents.counts.reviews}. Сравнение с браузером готово.${incompleteStatus ? ` ${incompleteStatus}` : ""}` : "";
  return <section className={styles.card} aria-labelledby="inspection-title">
    <h1 id="inspection-title" className={styles.title}>Проверить резервную копию</h1>
    <p className={styles.intro}>Выберите ранее скачанный JSON. Файл проверяется на этом устройстве, без отправки на сервер. Данные портала не изменяются.</p>
    <label className={styles.fileLabel} htmlFor="backup-file">Файл резервной копии · до 128 МиБ</label>
    <input id="backup-file" className={styles.fileInput} type="file" accept=".json,application/json" disabled={busy || unavailable} onChange={(event) => onFile(event.target.files?.[0] ?? null)} aria-describedby="backup-inspect-hint" />
    {file && <p className={styles.filename}>Выбран: {file.name}</p>}
    <p id="backup-inspect-hint" className={styles.hint}>Восстановление пока недоступно. Сравнение показывает различия на момент проверки; оно не выбирает записи для перезаписи или удаления.</p>
    <div className={styles.actions}>
      <button type="button" className={styles.primary} disabled={!file || busy || unavailable} onClick={onInspect}>{busy ? "Проверяем…" : "Проверить файл"}</button>
      {busy && <button type="button" onClick={onCancel}>Отменить</button>}
    </div>
    <p role="status" aria-live="polite" aria-atomic="true" className={styles.status}>{busy ? progress : completedStatus}</p>
    {unavailable && <p className={styles.error} role="alert">Проверка доступна только действующему настройщику.</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    {result && <div className={styles.inspection}>
      <div className={styles.reportHeading}>
        <h2>Отчёт проверки</h2>
        <p>Все найденные замечания и различия доступны ниже по страницам и в одном файле JSON. Отчёт содержит идентификаторы записей; передавайте его только людям с доступом к данным портала.</p>
        <div className={styles.actions}><button type="button" disabled={busy || unavailable} onClick={onReport}>Скачать полный отчёт</button></div>
        <p className={styles.hint}>Файл содержит результаты на момент проверки и отпечаток исходного архива. Исходные документы и вложения в него не включаются. Это не резервная копия для восстановления.</p>
        <p className={styles.status} role="status" aria-live="polite">{reportMessage}</p>
        {reportError && <p className={styles.error} role="alert">{reportError}</p>}
      </div>
      <RestoreAdmissionReview review={result.documents} />
      <DocumentReview key={`${result.sha256}:${result.inspectedAt}`} review={result.documents} />
      <div className={styles.reportHeading}><h2>Сравнение с этим браузером</h2><p>{result.filename} · архив от {when(result.completedAt)}</p></div>
      <dl className={styles.statistics}>
        <div><dt>Совпадают</dt><dd>{result.comparison.same}</dd></div>
        <div><dt>Только в архиве</dt><dd>{result.comparison.new}</dd></div>
        <div><dt>Отличаются</dt><dd>{result.comparison.different}</dd></div>
        <div><dt>Только в браузере</dt><dd>{result.comparison.currentOnly}</dd></div>
        <div><dt>Различия структуры</dt><dd>{result.comparison.schema}</dd></div>
      </dl>
      <p className={styles.hint}>Подсчитаны сохранённые локальные записи и файловые записи по ID, а не студенты или дисциплины внутри документов. Совпадение ID с другим содержимым отмечено как различие. Записи только в браузере сохраняются: этот просмотр ничего не удаляет.</p>
      <div className={styles.notice}><strong>Это предпросмотр, данные не восстановлены.</strong><p>Общий моментальный снимок разных хранилищ не гарантирован. Проверки учебных связей пока частичные; для восстановления ещё нужны проверки прав, владельцев файлов и совместимости всех документов.</p></div>
      <DifferenceReview key={`${result.sha256}:${result.inspectedAt}`} differences={result.comparison.differences} />
      {result.plannerComparison && <PlannerComparisonReview key={`planner:${result.sha256}:${result.inspectedAt}`} review={result.plannerComparison} />}
      {result.catalogComparison && <CatalogComparisonReview key={`catalog:${result.sha256}:${result.inspectedAt}`} review={result.catalogComparison} />}
      {result.accountComparison && <AccountComparisonReview key={`account:${result.sha256}:${result.inspectedAt}`} review={result.accountComparison} />}
      {result.learningComparison && <LearningComparisonReview key={`learning:${result.sha256}:${result.inspectedAt}`} review={result.learningComparison} />}
      {result.scheduleComparison && <ScheduleComparisonReview key={`schedule:${result.sha256}:${result.inspectedAt}`} review={result.scheduleComparison} />}
      {result.scheduleCatalogComparison && <ScheduleCatalogComparisonReview key={`schedule-catalog:${result.sha256}:${result.inspectedAt}`} review={result.scheduleCatalogComparison} />}
      {result.academicComparison && <AcademicComparisonReview key={`academic:${result.sha256}:${result.inspectedAt}`} review={result.academicComparison} inspection={result} />}
      {result.registryComparison && <RegistryComparisonReview key={`registry:${result.sha256}:${result.inspectedAt}`} review={result.registryComparison} />}
      {(result.academicComparison && [result.academicComparison.programs, result.academicComparison.plans, result.academicComparison.calendars, result.academicComparison.teaching].some(section => section.counts.documents > 0) || result.scheduleCatalogComparison && [result.scheduleCatalogComparison.rooms, result.scheduleCatalogComparison.templates, result.scheduleCatalogComparison.audiences, result.scheduleCatalogComparison.sharedDrafts].some(section => section.counts.documents > 0) || result.registryComparison && [result.registryComparison.documents, result.registryComparison.attestations].some(section => section.counts.documents > 0)) && <DocumentSelectionReview key={`document-selection:${result.sha256}:${result.inspectedAt}`} inspection={result} />}
      {result.journalComparison && <JournalComparisonReview key={`journal:${result.sha256}:${result.inspectedAt}`} review={result.journalComparison} />}
      {result.journalSnapshotComparison && <JournalSnapshotComparisonReview key={`journal-snapshot:${result.sha256}:${result.inspectedAt}`} review={result.journalSnapshotComparison} />}
      {result.notificationComparison && <NotificationComparisonReview key={`notifications:${result.sha256}:${result.inspectedAt}`} review={result.notificationComparison} />}
      {result.assessmentComparison && <AssessmentComparisonReview key={`assessments:${result.sha256}:${result.inspectedAt}`} review={result.assessmentComparison} inspection={result} />}
      <details className={styles.details}><summary>Что проверено и какие есть ограничения</summary><div>
        {result.warnings.map((warning) => <p key={warning}>{warning}</p>)}
        <p>Источник: {result.source.origin}{result.source.basePath}. Сравнение выполнено {when(result.inspectedAt)}. Если данные изменились после проверки, результат нужно получить заново.</p>
        <p>В архиве: локальных записей — {result.totals.storageEntries}, файловых записей — {result.totals.databaseRecords}, вложений — {result.totals.files}.</p>
        <p className={styles.filename}>SHA-256 файла: {result.sha256}</p>
      </div></details>
    </div>}
  </section>;
}
