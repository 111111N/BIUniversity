import { useEffect, useState } from "react";
import { readStudentCurriculum, subscribeStudentCurriculum } from "../data/studentCurriculum";

const read = (studentId: string) => {
  try { return { ...readStudentCurriculum(studentId), error: "" }; }
  catch (error) { console.error("Не удалось прочитать назначенный учебный план студента:", error); return { plan: null, binding: null, error: error instanceof Error ? error.message : "Учебный план недоступен." }; }
};
export default function useStudentCurriculum(studentId: string) {
  const [source, setSource] = useState(() => ({ studentId, ...read(studentId) }));
  const refresh = () => setSource({ studentId, ...read(studentId) });
  useEffect(() => {
    const update = () => setSource({ studentId, ...read(studentId) });
    update();
    return subscribeStudentCurriculum(update);
  }, [studentId]);
  return { ...(source.studentId === studentId ? source : read(studentId)), refresh };
}
