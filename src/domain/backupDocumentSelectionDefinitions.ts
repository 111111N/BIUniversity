import { decodeEducationDirectories, EDUCATION_DIRECTORIES_KEY } from "./educationDirectories";
import { decodeCurricula } from "./curricula";
import { CURRICULA_KEY, type GroupCurriculum } from "./curriculumTypes";
import { decodeGroupCalendars } from "./groupCalendars";
import { GROUP_CALENDARS_KEY } from "./groupCalendarTypes";
import { decodeTeachingAssignments, TEACHING_ASSIGNMENTS_KEY } from "./teachingAssignments";
import { decodeRooms, ROOMS_KEY } from "./rooms";
import { decodeScheduleTemplates, SCHEDULE_TEMPLATES_KEY } from "./scheduleTemplates";
import type { DocumentSelectionDefinition } from "./backupDocumentSelection";
import type { BackupDocumentKind } from "./localBackupDocuments";
import { ADMINISTRATIVE_DOCUMENTS_KEY } from "./administrativeDocumentTypes";
import { IDENTITY_ATTESTATIONS_KEY } from "./identityAttestationTypes";
import { decodeAdministrativeDocuments } from "./administrativeDocuments";
import { decodeIdentityAttestations } from "./identityAttestations";
import { decodeTeachingAudiences } from "./teachingAudiences";
import { TEACHING_AUDIENCES_KEY } from "./teachingAudienceTypes";
import { SHARED_LESSON_DRAFTS_KEY } from "./sharedLessonDraftTypes";
import { decodeSharedLessonDrafts } from "./sharedLessonDrafts";

const KINDS = new Map<string, BackupDocumentKind>([[EDUCATION_DIRECTORIES_KEY, "educationDirectories"], [CURRICULA_KEY, "curricula"], [GROUP_CALENDARS_KEY, "groupCalendars"], [TEACHING_ASSIGNMENTS_KEY, "teachingAssignments"], [ROOMS_KEY, "rooms"], [SCHEDULE_TEMPLATES_KEY, "scheduleTemplates"]]);
export const getBackupSelectionDocumentKind = (key: string) => KINDS.get(key);
KINDS.set(ADMINISTRATIVE_DOCUMENTS_KEY, "administrativeDocuments");
KINDS.set(IDENTITY_ATTESTATIONS_KEY, "identityAttestations");
KINDS.set(TEACHING_AUDIENCES_KEY, "teachingAudiences");
KINDS.set(SHARED_LESSON_DRAFTS_KEY, "sharedLessonDrafts");

export const BACKUP_SELECTION_DOCUMENTS: readonly DocumentSelectionDefinition[] = [
  { key: SHARED_LESSON_DRAFTS_KEY, prefix: "bi-university-shared-lesson-drafts-", label: "Проекты общих занятий и их история", decode: decodeSharedLessonDrafts, collections: [{ name: "drafts", recordCollection: "shared-lesson-drafts" }, { name: "history", recordCollection: "shared-lesson-draft-history" }] },
  { key: TEACHING_AUDIENCES_KEY, prefix: "bi-university-teaching-audiences-", label: "Подгруппы, потоки и их история", decode: decodeTeachingAudiences, collections: [{ name: "audiences", recordCollection: "teaching-audiences" }, { name: "history", recordCollection: "teaching-audience-history" }] },
  { key: ADMINISTRATIVE_DOCUMENTS_KEY, prefix: "bi-university-administrative-documents-", label: "Документы, приказы и их история", decode: decodeAdministrativeDocuments, collections: [{ name: "documents", recordCollection: "administrative-documents" }, { name: "history", recordCollection: "administrative-document-history" }] },
  { key: IDENTITY_ATTESTATIONS_KEY, prefix: "bi-university-identity-attestations-", label: "Сведения о ФИО/почте по документам", decode: decodeIdentityAttestations, historyName: "events", collections: [{ name: "events", recordCollection: "identity-attestation-events" }] },
  { key: EDUCATION_DIRECTORIES_KEY, prefix: "bi-university-education-directories-", label: "Программы и формы обучения", decode: decodeEducationDirectories, collections: [{ name: "programs", recordCollection: "education-programs" }, { name: "forms", recordCollection: "study-forms" }, { name: "history", recordCollection: "education-directory-history" }] },
  { key: CURRICULA_KEY, prefix: "bi-university-curricula-", label: "Планы и назначения групп", decode: decodeCurricula, collections: [{ name: "plans", recordCollection: "curriculum-plans" }, { name: "bindings", recordCollection: "group-curricula", id: row => (row as GroupCurriculum).group.id }, { name: "history", recordCollection: "curriculum-history" }] },
  { key: GROUP_CALENDARS_KEY, prefix: "bi-university-group-calendars-", label: "Календари групп", decode: decodeGroupCalendars, collections: [{ name: "calendars", recordCollection: "group-calendars" }, { name: "history", recordCollection: "group-calendar-history" }] },
  { key: TEACHING_ASSIGNMENTS_KEY, prefix: "bi-university-teaching-assignments-", label: "Назначения преподавателей", decode: decodeTeachingAssignments, collections: [{ name: "assignments", recordCollection: "teaching-assignments" }, { name: "history", recordCollection: "teaching-assignment-history" }] },
  { key: ROOMS_KEY, prefix: "bi-university-rooms-", label: "Аудитории", decode: decodeRooms, collections: [{ name: "rooms", recordCollection: "rooms" }, { name: "history", recordCollection: "room-history" }] },
  { key: SCHEDULE_TEMPLATES_KEY, prefix: "bi-university-schedule-templates-", label: "Шаблоны расписания", decode: decodeScheduleTemplates, collections: [{ name: "templates", recordCollection: "schedule-templates" }, { name: "history", recordCollection: "schedule-template-history" }] },
];
