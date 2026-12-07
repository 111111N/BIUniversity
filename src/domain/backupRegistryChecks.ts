import type { AccountsDocument } from "./accounts";
import type { BackupDocumentIssue } from "./localBackupDocuments";
import { decodeAdministrativeDocuments } from "./administrativeDocuments";
import { inspectArchivedAdministrativeDocuments } from "./backupAdministrativeDocuments";
import { decodeIdentityAttestations } from "./identityAttestations";
import { inspectArchivedIdentityAttestations } from "./backupIdentityAttestations";

type RegistryKind = "administrativeDocuments" | "identityAttestations";
type Reader = <T>(kind: RegistryKind, decode: (raw: string) => T) => Promise<T | undefined>;
/** Registry inspectors load together on demand; limits and cancellation propagate to the caller. */
export async function inspectBackupRegistries(read: Reader, records: (kind: RegistryKind, count: number) => void,
  report: (issue: BackupDocumentIssue) => void, accounts: AccountsDocument | undefined, completedAt: string, signal?: AbortSignal) {
  const registry = await read("administrativeDocuments", decodeAdministrativeDocuments);
  if (registry) {
    records("administrativeDocuments", registry.documents.length);
    for (const finding of await inspectArchivedAdministrativeDocuments(registry, accounts, completedAt, signal)) report(finding);
  }
  const attestations = await read("identityAttestations", decodeIdentityAttestations);
  if (attestations) {
    records("identityAttestations", attestations.events.length);
    for (const finding of await inspectArchivedIdentityAttestations(attestations, accounts, registry, completedAt, signal)) report(finding);
  }
}
