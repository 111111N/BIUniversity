import type { AccountsDocument } from "./accounts";

/** Expose only recorded receipt metadata; replaying a receipt does not create another historical action. */
export function* archivedStudentReceiptEvents(document: AccountsDocument | undefined, kind: "imports" | "operations") {
  if (kind === "imports") {
    for (const receipt of document?.studentImports ?? []) yield { id: receipt.id, actorId: receipt.actorId, occurredAt: receipt.createdAt };
  } else {
    for (const receipt of document?.studentOperations ?? []) yield { id: receipt.id, actorId: receipt.actorId, occurredAt: receipt.occurredAt };
  }
}

/** Registration is distinct from the educational effective date. */
export function* archivedEducationEvents(document: AccountsDocument | undefined) {
  for (const event of document?.educationEvents ?? []) yield { id: event.id, actorId: event.actorId, occurredAt: event.registeredAt, batchId: event.batchId };
}
