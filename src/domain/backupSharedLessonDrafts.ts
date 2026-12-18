import type { AccountsDocument } from "./accounts";
import type { TeachingAudiencesDocument } from "./teachingAudienceTypes";
import type { SharedLessonDraftsDocument } from "./sharedLessonDraftTypes";
import type { ManagedScheduleSnapshot } from "./scheduleManagement";
import { sameSharedLessonSnapshot } from "./sharedLessonDrafts";
import { createBackupInspectionWork, createBackupIssueCollector } from "./backupIssueCollector";
import { isCanonicalBackupInstant } from "./backupHistoryTime";

/** A saved review is evidence of a draft operation, never permission to publish or proof of old access. */
export async function inspectArchivedSharedLessonDrafts(document: SharedLessonDraftsDocument, source: { accounts?: AccountsDocument; audiences?: TeachingAudiencesDocument; schedule?: ManagedScheduleSnapshot }, completedAt: string, signal?: AbortSignal) {
  try {
    const { issues, add } = createBackupIssueCollector("проектам общих занятий"), work = createBackupInspectionWork("проверки проектов общих занятий", signal);
    const issue = (level: "error" | "review", code: string, message: string, recordId?: string, referenceId?: string) => add({ kind: "sharedLessonDrafts", level, code, message, recordId, referenceId });
    work.assertRecords(document.drafts.length + document.history.length); work.assertRecords(source.accounts?.accounts.length ?? 0);
    const accounts = new Map<string, NonNullable<AccountsDocument["accounts"]>[number]>(), events = new Map<string, NonNullable<AccountsDocument["educationEvents"]>[number]>(), audienceEvents = new Map<string, NonNullable<typeof source.audiences>["history"][number]>();
    for (const row of source.accounts?.accounts ?? []) { await work.step(); work.addText(row.id); accounts.set(row.id, row); }
    for (const row of source.accounts?.educationEvents ?? []) { await work.step(); work.addText(row.id); events.set(row.id, row); }
    for (const row of source.audiences?.history ?? []) { await work.step(); work.addText(row.id); audienceEvents.set(row.id, row); }
    const lessons = new Map<string, ManagedScheduleSnapshot["drafts"][number]["lessons"][number]>();
    for (const kind of ["drafts", "published"] as const) for (const week of source.schedule?.[kind] ?? []) for (const lesson of week.lessons) { await work.step(); lessons.set(JSON.stringify([kind, lesson.id]), lesson); }
    const cutoff = isCanonicalBackupInstant(completedAt);
    for (const event of document.history) {
      await work.step(); work.addText(event.id); work.addText(event.actorId);
      const actor = accounts.get(event.actorId);
      if (!source.accounts) issue("review", "unchecked-shared-author", "Источник учёток отсутствует или повреждён; автор проекта не проверен.", event.id);
      else if (!actor) issue("error", "missing-shared-author", "Автор изменения проекта отсутствует в архиве.", event.id, event.actorId);
      else if (actor.revision < event.actorRevision) issue("error", "shared-author-ahead", "Сохранённая версия автора проекта новее его учётки в архиве.", event.id, event.actorId);
      if (cutoff && event.occurredAt > completedAt) issue("error", "shared-event-after-backup", "Проект изменён после завершения архива.", event.id);
      if (event.action === "archive") continue;
      const row = event.after, audienceEvent = audienceEvents.get(row.audienceEventId), context = row.review.context;
      const snapshotText = JSON.stringify(row.audience); work.addText(snapshotText); await work.step(row.audience.members.length + row.audience.groupIds.length);
      if (!source.audiences) issue("review", "unchecked-shared-audience", "Источник составов отсутствует или повреждён. Сохранённая версия состава проекта не подтверждена.", event.id, row.audience.id);
      else if (!audienceEvent || !sameSharedLessonSnapshot(audienceEvent.after, row.audience) || audienceEvent.occurredAt > row.review.checkedAt) issue("error", "incompatible-shared-audience", "Снимок состава проекта не совпадает с указанным событием его истории либо создан позже проверки.", event.id, row.audienceEventId);
      if (source.accounts && context.accountsRevision > source.accounts.revision || source.audiences && context.expectedRevision > source.audiences.revision || source.schedule && context.scheduleRevision > source.schedule.revision) issue("error", "shared-context-ahead", "Сохранённая ревизия источника проверки новее соответствующего документа архива.", event.id);
      if (!source.schedule) issue("review", "unchecked-shared-lesson", "Источник расписания отсутствует или повреждён. Исходная пара проекта не подтверждена.", event.id, row.lesson.id);
      else if (context.scheduleRevision === source.schedule.revision && !sameSharedLessonSnapshot(lessons.get(JSON.stringify([row.reference.source, row.lesson.id])), row.lesson)) issue("error", "incompatible-shared-lesson", "При одинаковой ревизии расписания исходная пара проекта отсутствует или имеет другой снимок.", event.id, row.lesson.id);
      else if (context.scheduleRevision < source.schedule.revision) issue("review", "older-shared-schedule", "Проверка проекта относится к прежней ревизии расписания; её актуальность не подтверждена текущими парами.", event.id, row.lesson.id);
      for (const member of row.participants) {
        await work.step(); work.addText(member.accountId);
        const account = accounts.get(member.accountId), education = member.eventId ? events.get(member.eventId) : undefined;
        if (source.accounts && member.accountRevision !== null && (!account || account.revision < member.accountRevision)) issue("error", "incompatible-shared-participant", "Участник или сохранённая версия его учётки не подтверждены архивом.", event.id, member.accountId);
        if (source.accounts && member.eventId && (!education || education.accountId !== member.accountId || education.effectiveDate > row.lesson.date || education.registeredAt > row.review.checkedAt)) issue("error", "incompatible-shared-education-event", "Событие обучения участника отсутствует, относится к другому человеку или датировано позже проверки/пары.", event.id, member.eventId);
      }
    }
    if (document.history.length) {
      issue("review", "shared-review-is-not-publication", "Проверены сохранённые ссылки и версии проекта. Полнота участников, исторические полномочия и остальные справочники проверки требуют отдельного подтверждения. Проект не является опубликованным общим занятием и не даёт права менять журнал.");
      if (!cutoff) issue("review", "unchecked-shared-cutoff", "Время завершения архива не подтверждено; граница истории проектов не проверена.");
    }
    await work.step(0); return issues;
  } catch (error) { console.error("Не удалось полностью проверить проекты общих занятий архива:", error); throw error; }
}
