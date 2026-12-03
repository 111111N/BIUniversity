import { useCallback, useEffect, useState } from "react";
import { readGroupPreparation, subscribeGroupPreparation } from "../data/groupPreparation";

const read = (actorId: string, groupId: string) => {
  try { return { actorId, groupId, snapshot: readGroupPreparation(actorId, groupId), error: "" }; }
  catch (error) {
    console.error("Не удалось обновить обзор подготовки группы:", error);
    return { actorId, groupId, snapshot: null, error: error instanceof Error ? error.message : "Обзор группы недоступен." };
  }
};

export default function useGroupPreparation(actorId: string, groupId: string) {
  const [source, setSource] = useState(() => read(actorId, groupId));
  const refresh = useCallback(() => setSource(read(actorId, groupId)), [actorId, groupId]);
  useEffect(() => { refresh(); return subscribeGroupPreparation(refresh); }, [refresh]);
  const current = source.actorId === actorId && source.groupId === groupId ? source : read(actorId, groupId);
  return { ...current, refresh };
}
