import type { AcademicLesson } from "./academic";
import type { Student } from "../components/Attendance/data/students";
import type { SharedLessonProjection, SharedLessonPreviewAccount } from "./sharedLessonProjectionTypes";
import type { SharedLessonJournalPlan } from "./sharedLessonJournalTypes";
import { createBackupInspectionWork } from "./backupIssueCollector";
import { academicLessonInstant } from "./academicTime";
import { assertCompatibleSharedJournalViews, createJournalParticipationIndex } from "./journalParticipation";

export interface SharedJournalView { groupId: string; groupName: string; lesson: AcademicLesson; students: Student[]; outsiders: number; planned: number; unresolvedIds: string[] }

/** Project a read-only journal: only exact transfer candidates supply values for included participants. */
export async function projectSharedJournalViews(projection: SharedLessonProjection, plan: SharedLessonJournalPlan, accounts: readonly SharedLessonPreviewAccount[], signal?: AbortSignal): Promise<SharedJournalView[]> {
  try {
    const work = createBackupInspectionWork("представлений журнала общего занятия", signal), canonical = projection.lesson;
    if (plan.sharedId !== canonical.sharedId || plan.draftRevision !== canonical.draftRevision || plan.sourceLessonId !== canonical.sourceLessonId || plan.canApply !== false) throw new Error("План сохранения отметок не соответствует выбранной версии общего занятия.");
    const names = new Map(accounts.map(row => [row.id, row.name])), participants = new Map(projection.participants.map(row => [row.accountId, row]));
    const candidates = new Map<string, SharedLessonJournalPlan["cells"][number]>(), outsiders = new Map<string, Map<string, Student>>();
    const groupIds = new Set(projection.groups.map(row => row.groupId));
    const unresolved = new Set<string>();
    const areas = new Map(plan.sources.map(row => [row.journalKey, row.area]));
    for (const cell of plan.cells) {
      await work.step();
      if (cell.decision === "candidate") {
        if (!participants.has(cell.studentId) || candidates.has(cell.studentId) || cell.target?.sharedId !== canonical.sharedId || cell.target.accountId !== cell.studentId) throw new Error("Неоднозначная ячейка кандидата. Журнал предпросмотра не создан.");
        candidates.set(cell.studentId, cell); continue;
      }
      if (participants.has(cell.studentId)) unresolved.add(cell.studentId);
      const area = areas.get(cell.sourceKey);
      if (area?.status !== "matched" || area.subjectId !== canonical.subjectId || participants.get(cell.studentId)?.groupId === area.groupId || !groupIds.has(area.groupId)) continue;
      const group = outsiders.get(area.groupId) ?? new Map<string, Student>();
      if (group.has(cell.studentId)) throw new Error("У студента вне состава несколько источников ячейки. Журнал предпросмотра не создан.");
      group.set(cell.studentId, { id: cell.studentId, name: cell.savedName, attendance: cell.attendance.present ? { [canonical.sourceLessonId]: cell.attendance.value } : {}, grades: cell.grade.present ? { [canonical.sourceLessonId]: cell.grade.value } : {} });
      outsiders.set(area.groupId, group);
    }
    const result: SharedJournalView[] = []; let rows = 0;
    for (const group of projection.groups) {
      await work.step();
      const students: Student[] = []; let planned = 0;
      for (const id of group.participantIds) {
        await work.step();
        const participant = participants.get(id), candidate = candidates.get(id);
        if (!participant || participant.groupId !== group.groupId) throw new Error("Участник не соответствует групповому представлению общего занятия.");
        if (participant.basis === "current-planning") planned++;
        const name = names.get(id) ?? id; work.addText(name);
        students.push({ id, name, attendance: candidate?.attendance.present ? { [canonical.sourceLessonId]: candidate.attendance.value } : {}, grades: candidate?.grade.present ? { [canonical.sourceLessonId]: candidate.grade.value } : {} });
      }
      const outside = [...(outsiders.get(group.groupId)?.values() ?? [])];
      for (const student of outside) { await work.step(); work.addText(student.name); students.push(student); }
      rows += students.length; work.assertRecords(rows);
      const lesson: AcademicLesson = { id: canonical.sourceLessonId, subjectId: canonical.subjectId, groupId: group.groupId,
        semesterId: `${canonical.date.slice(0, 4)}-${Number(canonical.date.slice(5, 7)) >= 8 ? "fall" : "spring"}`, date: canonical.date, startsAt: canonical.startsAt,
        type: canonical.type, topic: "Проект общего занятия", room: canonical.roomBuilding ? `${canonical.roomBuilding} · ${canonical.room}` : canonical.room,
        state: academicLessonInstant(canonical.date, canonical.endsAt) <= Date.parse(plan.computedAt) ? "completed" : "scheduled",
        participation: { sharedId: canonical.sharedId, draftRevision: canonical.draftRevision, sourceLessonId: canonical.sourceLessonId, participantIds: [...group.participantIds] } };
      createJournalParticipationIndex([lesson]);
      result.push({ groupId: group.groupId, groupName: group.groupName, lesson, students, outsiders: outside.length, planned, unresolvedIds: group.participantIds.filter(id => unresolved.has(id)) });
    }
    assertCompatibleSharedJournalViews(result.map(row => row.lesson));
    return result;
  } catch (error) { if (!(error instanceof Error && error.name === "AbortError")) console.error("Не удалось рассчитать журнал с фиксированным составом:", error); throw error; }
}
