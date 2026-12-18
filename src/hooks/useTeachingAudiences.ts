import { useCallback, useEffect, useRef, useState } from "react";
import { teachingAudiencesService, type TeachingAudiencesSnapshot } from "../data/teachingAudiencesStore";

export default function useTeachingAudiences(actorId: string) {
  const [state, setState] = useState<{ actorId: string; snapshot?: TeachingAudiencesSnapshot; loading: boolean; error: string }>({ actorId, loading: true, error: "" });
  const generation = useRef(0);
  const invalidate = useCallback(() => { generation.current++; }, []);
  const refresh = useCallback(() => {
    const request = ++generation.current;
    setState(previous => previous.actorId === actorId ? { ...previous, loading: true } : { actorId, loading: true, error: "" });
    void teachingAudiencesService.read(actorId).then(snapshot => {
      if (request === generation.current) setState({ actorId, snapshot, loading: false, error: "" });
    }).catch(error => {
      console.error("Не удалось обновить составы:", error);
      if (request === generation.current) setState({ actorId, loading: false, error: error instanceof Error ? error.message : "Составы недоступны." });
    });
  }, [actorId]);
  useEffect(() => { refresh(); const stop = teachingAudiencesService.subscribe(refresh); return () => { invalidate(); stop(); }; }, [refresh, invalidate]);
  return { ...(state.actorId === actorId ? state : { actorId, loading: true, error: "" }), refresh };
}
