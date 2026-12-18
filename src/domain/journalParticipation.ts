import type { AcademicLesson, LessonParticipation } from "./academic";
import type { Student } from "../components/Attendance/data/students";

type LessonColumn = Pick<AcademicLesson, "id" | "participation">;
const text = (value: unknown): value is string => typeof value === "string" && Boolean(value.trim()) && value.length <= 160;

export function createJournalParticipationIndex(lessons: readonly LessonColumn[]) {
  try {
    if (lessons.length > 25000) throw new Error("В журнале больше 25 000 занятий. Проверка состава остановлена.");
    const columns = new Map<string, ReadonlySet<string> | null>(), owners = new Map<string, LessonParticipation>();
    const sharedIds = new Set<string>();
    let members = 0, bytes = 0;
    for (const lesson of lessons) {
      if (typeof lesson.id !== "string" || !lesson.id.trim() || lesson.id.length > 4096 || columns.has(lesson.id)) throw new Error("Некорректный или повторяющийся ID столбца журнала.");
      const roster = lesson.participation;
      if (roster === undefined) { columns.set(lesson.id, null); continue; }
      if (!roster || typeof roster !== "object" || Object.keys(roster).length !== 4
        || !text(roster.sharedId) || !roster.sharedId.startsWith("shared:") || roster.sourceLessonId !== lesson.id || !lesson.id.startsWith("managed:")
        || !Number.isSafeInteger(roster.draftRevision) || roster.draftRevision < 1 || !Array.isArray(roster.participantIds) || roster.participantIds.length > 5000) throw new Error("Не читается фиксированный состав общего занятия. Вся группа вместо него не подставлялась.");
      if (sharedIds.has(roster.sharedId)) throw new Error("Общее занятие повторяется в столбцах одной группы.");
      sharedIds.add(roster.sharedId);
      members += roster.participantIds.length;
      if (members > 100000) throw new Error("Составы журнала содержат больше 100 000 ссылок на участников.");
      const ids = new Set<string>();
      for (const id of roster.participantIds) {
        if (!text(id) || ids.has(id)) throw new Error("Состав общего занятия содержит некорректный или повторяющийся ID участника.");
        bytes += id.length * 2;
        if (bytes > 8 * 1024 * 1024) throw new Error("Текст составов журнала превышает 8 МиБ.");
        ids.add(id);
      }
      columns.set(lesson.id, ids); owners.set(lesson.id, roster);
    }
    return {
      hasFixedRosters: owners.size > 0,
      hasColumn(lessonId: string) { return columns.has(lessonId); },
      assertMatrix(studentCount: number, columnCount = columns.size) {
        if (owners.size && (!Number.isSafeInteger(studentCount) || studentCount < 0 || !Number.isSafeInteger(columnCount) || columnCount < 0 || studentCount * columnCount > 500000)) {
          const error = new Error("Матрица журнала с фиксированным составом превышает 500 000 ячеек."); console.error("Не удалось обработать матрицу журнала:", error); throw error;
        }
      },
      allows(studentId: string, lessonId: string) { const ids = columns.get(lessonId); return ids === null || ids?.has(studentId) === true; },
      cellKey(studentId: string, lessonId: string) { const owner = owners.get(lessonId); return owner ? JSON.stringify(["shared", owner.sharedId, studentId]) : null; },
    };
  } catch (error) { console.error("Не удалось определить состав столбцов журнала:", error); throw error; }
}

/** Validate common ownership across group views before aggregating any values. */
export function assertCompatibleSharedJournalViews(lessons: readonly AcademicLesson[]) {
  try {
    if (lessons.length > 25000) throw new Error("Для общей статистики передано больше 25 000 представлений занятий.");
    const owners = new Map<string, { signature: string; groups: Map<string, string>; rosters: Map<string, string> }>(), sources = new Map<string, string>();
    let members = 0, bytes = 0;
    const kinds = new Map<string, boolean>();
    for (const lesson of lessons) {
      if (lesson.state === "cancelled" || lesson.state === "rescheduled") continue;
      const roster = lesson.participation;
      if (kinds.has(lesson.id) && kinds.get(lesson.id) !== (roster !== undefined)) throw new Error("Одна исходная пара представлена одновременно общим и обычным занятием. Статистика не объединялась.");
      kinds.set(lesson.id, roster !== undefined);
      if (roster === undefined) continue;
      createJournalParticipationIndex([lesson]);
      members += roster.participantIds.length;
      if (members > 100000) throw new Error("Общая статистика содержит больше 100 000 ссылок на участников занятий.");
      const signature = JSON.stringify([roster.draftRevision, roster.sourceLessonId, lesson.subjectId, lesson.date, lesson.startsAt, lesson.type, lesson.state, lesson.room]);
      const owner = owners.get(roster.sharedId) ?? { signature, groups: new Map<string, string>(), rosters: new Map<string, string>() };
      if (signature !== owner.signature || sources.has(roster.sourceLessonId) && sources.get(roster.sourceLessonId) !== roster.sharedId) throw new Error("Представления общего занятия имеют несовместимую версию или идентичность. Статистика не объединялась.");
      const ids = JSON.stringify([...roster.participantIds].sort());
      if (owner.rosters.has(lesson.groupId) && owner.rosters.get(lesson.groupId) !== ids) throw new Error("У одной группы расходятся составы общего занятия. Статистика не объединялась.");
      for (const id of roster.participantIds) {
        bytes += id.length * 2;
        if (bytes > 8 * 1024 * 1024) throw new Error("Текст составов общей статистики превышает 8 МиБ.");
        if (owner.groups.has(id) && owner.groups.get(id) !== lesson.groupId) throw new Error("Участник общего занятия одновременно находится в разных групповых представлениях.");
        owner.groups.set(id, lesson.groupId);
      }
      owner.rosters.set(lesson.groupId, ids); owners.set(roster.sharedId, owner); sources.set(roster.sourceLessonId, roster.sharedId);
    }
  } catch (error) { console.error("Не удалось сверить идентичность общих занятий статистики:", error); throw error; }
}

/** Count a shared cell once; equal copies are skipped, conflicting saved values fail explicitly. */
export function createSharedJournalCellLedger() {
  const cells = new Map<string, string>();
  return (student: Student, lesson: AcademicLesson) => {
    try {
    if (lesson.participation === undefined) return true;
    const key = JSON.stringify([lesson.participation.sharedId, student.id]);
    const value = JSON.stringify([Object.hasOwn(student.attendance, lesson.id), student.attendance[lesson.id] ?? null, Object.hasOwn(student.grades, lesson.id), student.grades[lesson.id] ?? null]);
    if (cells.has(key)) {
      if (cells.get(key) !== value) throw new Error("Копии ячейки общего занятия содержат разные сохранённые значения. Статистика не рассчитана.");
      return false;
    }
    if (cells.size >= 100000) throw new Error("Общая статистика превышает 100 000 уникальных ячеек.");
    cells.set(key, value); return true;
    } catch (error) { console.error("Не удалось объединить ячейки общей статистики:", error); throw error; }
  };
}

export function assertJournalParticipationChanges(previous: readonly Student[], next: readonly Student[], lessons: readonly AcademicLesson[]) {
  try {
    const index = createJournalParticipationIndex(lessons);
    if (!index.hasFixedRosters) return;
    const before = new Map(previous.map(row => [row.id, row])), after = new Map(next.map(row => [row.id, row]));
    if (before.size !== previous.length || after.size !== next.length) throw new Error("В журнале повторяются ID студентов. Изменения не сохранены.");
    if (previous.length > 25000 || next.length > 25000 || (previous.length + next.length) * lessons.filter(row => row.participation !== undefined).length > 500000) throw new Error("Проверка ячеек состава превышает предел записей или 500 000 операций.");
    for (const lesson of lessons) {
      if (lesson.participation === undefined) continue;
      for (const id of new Set([...before.keys(), ...after.keys()])) {
        const old = before.get(id), row = after.get(id);
        if (old && !row && index.allows(id, lesson.id)) throw new Error("Нельзя удалить из журнала участника фиксированного состава общего занятия. Состав изменяет настройщик отдельной операцией.");
        if (index.allows(id, lesson.id)) continue;
        for (const field of ["attendance", "grades"] as const) {
          const oldCells = old?.[field], newCells = row?.[field];
          const had = oldCells !== undefined && Object.hasOwn(oldCells, lesson.id), has = newCells !== undefined && Object.hasOwn(newCells, lesson.id);
          if (had !== has || had && oldCells?.[lesson.id] !== newCells?.[lesson.id]) throw new Error("Изменена ячейка студента вне фиксированного состава занятия. Старое значение сохранено; обновите журнал.");
        }
      }
    }
  } catch (error) { console.error("Не удалось проверить состав перед сохранением журнала:", error); throw error; }
}
