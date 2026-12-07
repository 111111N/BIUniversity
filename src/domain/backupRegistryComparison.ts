import { ADMINISTRATIVE_DOCUMENTS_KEY, type AdministrativeDocumentsDocument } from "./administrativeDocumentTypes";
import { IDENTITY_ATTESTATIONS_KEY, type IdentityAttestationsDocument } from "./identityAttestationTypes";
import { decodeAdministrativeDocuments } from "./administrativeDocuments";
import { decodeIdentityAttestations } from "./identityAttestations";
import { assertCompleteBackupRecordComparison, compareBackupRecords, type BackupRecordComparison, type BackupRecordDefinition, type BackupRecordEntries } from "./backupRecordComparison";

export const REGISTRY_COMPARISON_LABELS = {
  revision: "Ревизия", kind: "Вид", number: "Номер", issuedOn: "Дата документа", issuer: "Организация", title: "Название", description: "Описание",
  status: "Состояние", subjects: "Связанные учётные записи и снимки", educationLinks: "Связи с учебными событиями", actorId: "ID автора",
  actorRevision: "Ревизия автора", occurredAt: "Время события документа", recordedAt: "Время регистрации сведений", action: "Действие", reason: "Причина",
  before: "Прежний снимок", after: "Новый снимок", educationLink: "Изменённая связь", targetId: "ID карточки сведений", targetRevision: "Ревизия карточки при регистрации",
  value: "Значение по документу", asOfDate: "Сведения на дату", locator: "Страница или пункт", source: "Снимок версии основания", recordId: "ID отзываемой записи", other: "Дополнительные поля",
};
export type RegistryComparedField = keyof typeof REGISTRY_COMPARISON_LABELS;
export const REGISTRY_COMPARISON_SECTIONS = ["documents", "documentHistory", "attestations"] as const;
export type RegistryComparisonSection = typeof REGISTRY_COMPARISON_SECTIONS[number];
export type BackupRegistryComparison = { comparisonVersion: 1 } & Record<RegistryComparisonSection, BackupRecordComparison<RegistryComparedField>>;
interface Readers { documents(raw: string): AdministrativeDocumentsDocument; attestations(raw: string): IdentityAttestationsDocument }
const readers = (): Readers => ({ documents: decodeAdministrativeDocuments, attestations: decodeIdentityAttestations });
const definition = (section: RegistryComparisonSection, read = readers()): BackupRecordDefinition<RegistryComparedField> => {
  const documentSource = { matchesKey: (key: string) => key.startsWith("bi-university-administrative-documents-"), supportsKey: (key: string) => key === ADMINISTRATIVE_DOCUMENTS_KEY };
  if (section === "documents") return { ...documentSource, collection: "administrative-documents", label: "Документы и приказы", fields: ["revision", "kind", "number", "issuedOn", "issuer", "title", "description", "status", "subjects", "educationLinks"], decode: raw => read.documents(raw).documents };
  if (section === "documentHistory") return { ...documentSource, collection: "administrative-document-history", label: "История документов и связей", fields: ["actorId", "occurredAt", "action", "reason", "before", "after", "educationLink"], decode: raw => read.documents(raw).history };
  return { matchesKey: key => key.startsWith("bi-university-identity-attestations-"), supportsKey: key => key === IDENTITY_ATTESTATIONS_KEY,
    collection: "identity-attestation-events", label: "Внесение и отзыв ФИО/почты по документам", fields: ["action", "actorId", "actorRevision", "recordedAt", "reason", "kind", "targetId", "targetRevision", "value", "asOfDate", "locator", "source", "recordId"], decode: raw => read.attestations(raw).events };
};
const definitions = REGISTRY_COMPARISON_SECTIONS.map(section => ({ section, definition: definition(section) }));
const cached = <T,>(decode: (raw: string) => T) => {
  const cache = new Map<string, T | null>();
  return (raw: string) => {
    if (!cache.has(raw)) { try { cache.set(raw, decode(raw)); } catch { cache.set(raw, null); } }
    const result = cache.get(raw);
    if (!result) throw new Error("Полная схема реестра и его история не читаются.");
    return result;
  };
};
export async function compareBackupRegistryRecords(archive: BackupRecordEntries, browser: BackupRecordEntries, signal?: AbortSignal): Promise<BackupRegistryComparison> {
  const read = { documents: cached(decodeAdministrativeDocuments), attestations: cached(decodeIdentityAttestations) }, result = { comparisonVersion: 1 } as BackupRegistryComparison;
  for (const section of REGISTRY_COMPARISON_SECTIONS) result[section] = await compareBackupRecords(archive, browser, definition(section, read), signal);
  return result;
}
export function assertCompleteRegistryComparison(review: BackupRegistryComparison) {
  if (review.comparisonVersion !== 1) throw new Error("Сравнение реестров несовместимо. Проверьте архив заново.");
  for (const item of definitions) assertCompleteBackupRecordComparison(review[item.section], item.definition);
  for (const field of ["documents", "comparedDocuments", "uncheckedDocuments"] as const) {
    if (review.documents.counts[field] !== review.documentHistory.counts[field]) throw new Error("Карточки документов и их история сравнены не полностью. Неполный отчёт не скачан.");
  }
}
export const getUncheckedRegistryDocuments = (review: BackupRegistryComparison) => new Set(REGISTRY_COMPARISON_SECTIONS.flatMap(section => review[section].uncompared.map(item => item.key))).size;
export const getRegistryBackupDefinition = (collection: string): BackupRecordDefinition<string> | undefined => definitions.find(item => item.definition.collection === collection)?.definition;
