export const ADMINISTRATIVE_DOCUMENTS_KEY = "bi-university-administrative-documents-v1";
export const DOCUMENT_KIND_LABELS = { order: "Приказ", decision: "Решение", certificate: "Справка", other: "Другой документ" } as const;
export type AdministrativeDocumentKind = keyof typeof DOCUMENT_KIND_LABELS;
export interface DocumentSubjectSnapshot { accountId: string; personId: string | null; accountRevision: number; name: string }
export interface DocumentEducationLink { eventId: string; accountId: string }
export interface AdministrativeDocument {
  id: string; revision: number; kind: AdministrativeDocumentKind; number: string; issuedOn: string;
  issuer: string; title: string; description: string; status: "registered" | "annulled"; subjects: DocumentSubjectSnapshot[];
  educationLinks?: DocumentEducationLink[];
}
export interface AdministrativeDocumentEvent {
  id: string; actorId: string; occurredAt: string; action: "register" | "correct" | "annul" | "link-education" | "unlink-education"; reason: string;
  before: AdministrativeDocument | null; after: AdministrativeDocument;
  /** Delta events omit educationLinks in requisites snapshots; replay restores the complete record. */
  educationLink?: DocumentEducationLink;
}
export interface AdministrativeDocumentsDocument { version: 1; revision: number; documents: AdministrativeDocument[]; history: AdministrativeDocumentEvent[] }
export interface AdministrativeDocumentContext { actorId: string; actorRevision: number; expectedRevision: number; accountsRevision: number }
export interface AdministrativeDocumentDraft { kind: AdministrativeDocumentKind; number: string; issuedOn: string; issuer: string; title: string; description: string; subjectAccountIds: string[] }
export type AdministrativeDocumentCommand = AdministrativeDocumentContext & (
  | { type: "register"; draft: AdministrativeDocumentDraft }
  | { type: "correct"; documentId: string; documentRevision: number; draft: AdministrativeDocumentDraft; reason: string }
  | { type: "annul"; documentId: string; documentRevision: number; reason: string }
  | { type: "link-education" | "unlink-education"; documentId: string; documentRevision: number; educationEventId: string; reason: string }
);
