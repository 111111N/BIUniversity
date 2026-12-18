export type LessonType = "lecture" | "practice" | "laboratory";
export type LessonState = "scheduled" | "completed" | "cancelled" | "rescheduled";

/** Fixed roster of one group view; the common owner keeps the original managed lesson ID. */
export interface LessonParticipation {
  sharedId: string;
  draftRevision: number;
  sourceLessonId: string;
  participantIds: readonly string[];
}

export const isPerformanceLesson = (lesson: Pick<AcademicLesson, "type">) =>
  lesson.type === "practice" || lesson.type === "laboratory";

export type AcademicLesson = {
  id: string;
  subjectId: string;
  groupId: string;
  semesterId: string;
  date: string;
  startsAt: string;
  type: LessonType;
  topic: string;
  room: string;
  state: LessonState;
  participation?: LessonParticipation;
};

export const lessonTypeLabels: Record<LessonType, string> = {
  lecture: "Лекция",
  practice: "Практика",
  laboratory: "Лабораторная",
};
