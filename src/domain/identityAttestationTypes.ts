import type { IdentityEvidenceKind } from "./identityEvidence";

export const IDENTITY_ATTESTATIONS_KEY = "bi-university-identity-attestations-v1";
export interface IdentityAttestationSource {
  documentId: string; revision: number; eventId: string; recordedAt: string;
  number: string; issuedOn: string; issuer: string; title: string;
  subjectAccountId: string; subjectPersonId: string | null;
}
interface EventBase { id: string; actorId: string; actorRevision: number; recordedAt: string; reason: string }
export interface IdentityAttestation extends EventBase {
  action: "register"; kind: IdentityEvidenceKind; targetId: string; targetRevision: number;
  value: string; asOfDate: string; locator: string; source: IdentityAttestationSource;
}
export interface IdentityAttestationWithdrawal extends EventBase { action: "withdraw"; recordId: string }
export type IdentityAttestationEvent = IdentityAttestation | IdentityAttestationWithdrawal;
export interface IdentityAttestationsDocument { version: 1; revision: number; events: IdentityAttestationEvent[] }
export interface IdentityAttestationContext {
  actorId: string; actorRevision: number; accountsRevision: number; registryRevision: number;
  expectedRevision: number; kind: IdentityEvidenceKind; targetId: string; targetRevision: number;
}
export interface IdentityAttestationDraft { value: string; asOfDate: string; locator: string; reason: string; sourceId: string; sourceRevision: number }
