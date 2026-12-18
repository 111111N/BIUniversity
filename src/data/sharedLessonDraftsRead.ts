import { decodeSharedLessonDrafts, emptySharedLessonDrafts } from "../domain/sharedLessonDrafts";
import { SHARED_LESSON_DRAFTS_KEY } from "../domain/sharedLessonDraftTypes";

export const SHARED_LESSON_DRAFTS_CHANGE = "bi-university-shared-lesson-drafts-change";
export const readSharedLessonDraftsDocument = () => {
  const raw = localStorage.getItem(SHARED_LESSON_DRAFTS_KEY);
  return raw === null ? emptySharedLessonDrafts() : decodeSharedLessonDrafts(raw);
};
export const subscribeSharedLessonDrafts = (listener: () => void) => {
  const storage = (event: StorageEvent) => { if (event.key === null || event.key === SHARED_LESSON_DRAFTS_KEY) listener(); };
  window.addEventListener(SHARED_LESSON_DRAFTS_CHANGE, listener); window.addEventListener("storage", storage);
  return () => { window.removeEventListener(SHARED_LESSON_DRAFTS_CHANGE, listener); window.removeEventListener("storage", storage); };
};
