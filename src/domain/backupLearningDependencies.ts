import type { SavedAssignment, SavedSubmission } from "./assignmentStorage";
import { getSubmissionConsistencyIssues } from "./submissionConsistency";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";
import { checkBackupAbort } from "./localBackup";
import { isCanonicalBackupInstant } from "./backupHistoryTime";

interface LearningSources {
  accountIds?: ReadonlySet<string>; subjectIds?: ReadonlySet<string>; groupIds?: ReadonlySet<string>;
  referenceAssignment?(target: "subject" | "group", id: string): void;
  unconfirmedAttachments?: boolean;
}

/** Inspect decoded saved rows. Missing histories, people and files are never filled from live stores. */
export async function inspectLearningDependencies(assignments: readonly SavedAssignment[] | undefined, submissions: readonly SavedSubmission[] | undefined, sources: LearningSources, completedAt: string, signal?: AbortSignal) {
  const { issues, add } = createBackupIssueCollector("заданиям и ответам");
  const cutoff = Date.parse(completedAt), workflows = new Set<string>();
  const assignmentById = assignments && new Map<string, SavedAssignment>();
  const work = createBackupInspectionWork("заданий и ответов", signal);
  let records = 0;
  const step = async () => {
    work.assertRecords(++records);
    await work.step();
  };
  const dates = (kind: "assignments" | "submissions", recordId: string, value: object, fields: readonly string[]) => {
    for (const field of fields) {
      const time = (value as Record<string, unknown>)[field];
      if (typeof time === "string" && Date.parse(time) > cutoff) add({ kind, level: "error", code: `learning-${field}-after-cutoff`, recordId, message: "Сохранённая дата создания, отправки, проверки или изменения позже завершения архива. Будущие даты занятия и дедлайна не ограничиваются этой проверкой." });
    }
  };
  const attachment = (kind: "assignments" | "submissions", recordId: string, value: { attachmentId?: string; attachmentName?: string }) => {
    if (sources.unconfirmedAttachments && (value.attachmentId || value.attachmentName)) add({ kind, level: "review", code: "unchecked-selected-learning-attachment", recordId, referenceId: value.attachmentId, message: "Вложение выбранной записи требует согласованного файлового источника, схемы и принадлежности. Файлы исходного архива и браузера не подставлялись друг вместо друга." });
  };
  const checkSendTime = (assignment: SavedAssignment | undefined, recordId: string, sentAt: string) => {
    if (!assignment) return;
    // Compare saved operation instants, never the mutable lesson date or deadline.
    if (!assignment.createdAt || !isCanonicalBackupInstant(assignment.createdAt) || !isCanonicalBackupInstant(sentAt)) {
      add({ kind: "submissions", level: "review", code: "unchecked-send-after-assignment-creation", recordId, referenceId: assignment.id, message: "Порядок создания задания и отправки ответа не подтверждён точными сохранёнными датами операций. Дата занятия, дедлайн и текущие часы не подставлялись." });
    } else if (Date.parse(sentAt) < Date.parse(assignment.createdAt)) {
      add({ kind: "submissions", level: "error", code: "send-before-assignment-creation", recordId, referenceId: assignment.id, message: "Сохранённая отправка ответа раньше создания связанного задания. Нужно проверить исходные даты операций; ответ и история не изменены." });
    }
  };
  try {
    checkBackupAbort(signal);
    work.assertRecords(assignments?.length ?? 0);
    work.assertRecords(submissions?.length ?? 0);
    for (const [kind, rows] of [["assignments", assignments], ["submissions", submissions]] as const) if (rows?.length && !Number.isFinite(cutoff)) add({ kind, level: "review", code: "unchecked-learning-cutoff", message: "Время завершения архива не подтверждено для проверки дат заданий, ответов и попыток. Текущие часы не подставлялись." });
    for (const assignment of assignments ?? []) {
      await step();
      work.addText(assignment.id);
      assignmentById?.set(assignment.id, assignment);
      for (const [target, id, ids] of [["subject", assignment.subjectId, sources.subjectIds], ["group", assignment.groupId, sources.groupIds]] as const) {
        if (!id) continue;
        if (sources.referenceAssignment) sources.referenceAssignment(target, id);
        else if (!ids) add({ kind: "assignments", level: "review", code: `unchecked-${target}`, message: "Учебная область заданий не проверена: соответствующий выбранный справочник отсутствует или не согласован." });
        else if (!ids.has(id)) add({ kind: "assignments", level: "error", code: `missing-${target}`, referenceId: id, message: "Задание ссылается на отсутствующую дисциплину или группу в проверяемом наборе." });
      }
      if (!assignment.subjectId || !assignment.groupId) add({ kind: "assignments", level: "review", code: "legacy-identifiers", referenceId: assignment.id, message: "У старого задания отсутствует ID дисциплины или группы. Названия не заменяются данными браузера; соответствие требует отдельной проверки." });
      dates("assignments", assignment.id, assignment, ["createdAt", "updatedAt"]);
      if (assignment.createdAt && assignment.updatedAt && Date.parse(assignment.updatedAt) < Date.parse(assignment.createdAt)) add({ kind: "assignments", level: "error", code: "learning-update-before-creation", recordId: assignment.id, message: "Дата изменения задания раньше даты его создания. Даты не исправлялись." });
      attachment("assignments", assignment.id, assignment);
    }
    for (const submission of submissions ?? []) {
      await step();
      // Bound nested history before the synchronous consistency reader traverses it.
      work.assertRecords(records + (submission.attempts?.length ?? 0));
      for (const finding of getSubmissionConsistencyIssues(submission)) add({ ...finding, kind: "submissions", referenceId: submission.id });
      const assignment = assignmentById?.get(submission.assignmentId);
      if (!assignmentById) add({ level: "review", kind: "submissions", code: "unchecked-assignment", message: "Связи ответов с заданиями не проверены: список заданий отсутствует или не читается." });
      else if (!assignment) add({ level: "error", kind: "submissions", code: "missing-assignment", referenceId: submission.assignmentId, message: "Ответ ссылается на задание, которого нет в архиве." });
      checkSendTime(assignment, submission.id, submission.sentAt);
      if (!sources.accountIds) add({ level: "review", kind: "submissions", code: "unchecked-student", message: "Владельцы ответов не проверены: учётные записи отсутствуют или не читаются." });
      else if (!sources.accountIds.has(submission.studentId)) add({ level: "error", kind: "submissions", code: "missing-student", referenceId: submission.studentId, message: "Ответ ссылается на учётную запись студента, которой нет в архиве." });
      const workflow = JSON.stringify([submission.assignmentId, submission.studentId]);
      work.addText(workflow);
      if (workflows.has(workflow)) add({ level: "review", kind: "submissions", code: "duplicate-workflow", referenceId: submission.id, message: "Для одного студента и задания найдено несколько карточек ответа. Нужно проверить, как сохранить их истории; записи не объединены." });
      workflows.add(workflow);
      dates("submissions", submission.id, submission, ["sentAt", "updatedAt"]);
      attachment("submissions", submission.id, submission);
      for (const attempt of submission.attempts ?? []) {
        await step();
        const recordId = JSON.stringify([submission.id, attempt.id]);
        checkSendTime(assignment, recordId, attempt.sentAt);
        dates("submissions", recordId, attempt, ["sentAt", "updatedAt", "reviewedAt"]);
        attachment("submissions", recordId, attempt);
      }
    }
    checkBackupAbort(signal);
    return issues;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    console.error("Не удалось проверить зависимости заданий и ответов архива:", error);
    throw error;
  }
}
