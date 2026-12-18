import type { Student } from "../components/Attendance/data/students";
import { isPerformanceGrade, PERFORMANCE_GRADES } from "./gradeDistribution";
import { createJournalParticipationIndex } from "./journalParticipation";
import type { AcademicLesson } from "./academic";

export const getJournalMetrics = (students: Student[], dates: string[], gradeDates = dates, lessons?: readonly AcademicLesson[]) => {
  const index = lessons ? createJournalParticipationIndex(lessons) : null;
  index?.assertMatrix(students.length, dates.length + gradeDates.length);
  if (index && [...dates, ...gradeDates].some(id => !index.hasColumn(id))) { const error = new Error("Для показателей передан ID вне выбранного источника занятий."); console.error("Не удалось рассчитать показатели журнала:", error); throw error; }
  if (index?.hasFixedRosters && new Set(students.map(student => student.id)).size !== students.length) { const error = new Error("В журнале с фиксированным составом повторяются ID студентов."); console.error("Не удалось рассчитать показатели журнала:", error); throw error; }
  const grades = students.flatMap((student) => gradeDates.filter(date => !index || index.allows(student.id, date)).map((date) => student.grades[date])).filter(isPerformanceGrade);
  const attendance = students.flatMap((student) => dates.filter(date => !index || index.allows(student.id, date)).map((date) => student.attendance[date])).filter((status) => status && status !== "unmarked");
  const present = attendance.filter((status) => status === "present").length;
  const total = index ? students.reduce((sum, student) => sum + dates.filter(date => index.allows(student.id, date)).length, 0) : students.length * dates.length;
  return {
    average: grades.length ? grades.reduce((sum, grade) => sum + grade, 0) / grades.length : null,
    attendance: attendance.length ? present / attendance.length * 100 : null,
    marked: attendance.length,
    total,
    unmarked: Math.max(total - attendance.length, 0),
    completion: total ? attendance.length / total * 100 : 0,
    gradesCount: grades.length,
    distribution: PERFORMANCE_GRADES.map((grade) => ({ grade, count: grades.filter((value) => value === grade).length })),
  };
};
