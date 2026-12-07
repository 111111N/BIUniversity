import { useEffect, useMemo, useState } from "react";
import { administrativeDocumentsService } from "../../data/administrativeDocumentsStore";

export type EducationDocumentGroup = Awaited<ReturnType<typeof administrativeDocumentsService.documentsForEducation>>[number];
export default function useEducationDocuments(actorId: string | undefined, accountId: string | undefined, eventIds: string[]) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ key: string; result?: EducationDocumentGroup[]; error?: string }>({ key: "" });
  const idsKey = JSON.stringify(eventIds), key = JSON.stringify([actorId, accountId, idsKey, retry]);
  const enabled = Boolean(actorId && accountId && eventIds.length);
  useEffect(() => {
    if (!actorId || !accountId || !enabled) return;
    let cancelled = false;
    void administrativeDocumentsService.documentsForEducation(actorId, accountId, JSON.parse(idsKey) as string[]).then(result => {
      if (!cancelled) setState({ key, result });
    }).catch(error => {
      console.error("Не удалось обновить документы в истории обучения:", error);
      if (!cancelled) setState({ key, error: error instanceof Error ? error.message : "Связи документов недоступны." });
    });
    const stop = administrativeDocumentsService.subscribe(() => setRetry(value => value + 1));
    return () => { cancelled = true; stop(); };
  }, [actorId, accountId, enabled, idsKey, key]);
  const current = state.key === key ? state : undefined;
  const byEvent = useMemo(() => new Map(current?.result?.map(row => [row.eventId, row])), [current]);
  return { enabled, loading: enabled && !current, error: enabled ? current?.error : undefined, byEvent, retry: () => setRetry(value => value + 1) };
}
