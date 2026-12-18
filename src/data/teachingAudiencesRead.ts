import { decodeTeachingAudiences, emptyTeachingAudiences } from "../domain/teachingAudiences";
import { TEACHING_AUDIENCES_KEY } from "../domain/teachingAudienceTypes";
export const TEACHING_AUDIENCES_CHANGE_EVENT = "bi-university-teaching-audiences-change";
export const readTeachingAudiencesDocument = () => { const raw = localStorage.getItem(TEACHING_AUDIENCES_KEY); return raw === null ? emptyTeachingAudiences() : decodeTeachingAudiences(raw); };
export const subscribeTeachingAudiences = (listener: () => void) => {
  const storage = (event: StorageEvent) => { if (event.key === null || event.key === TEACHING_AUDIENCES_KEY) listener(); };
  window.addEventListener(TEACHING_AUDIENCES_CHANGE_EVENT, listener); window.addEventListener("storage", storage);
  return () => { window.removeEventListener(TEACHING_AUDIENCES_CHANGE_EVENT, listener); window.removeEventListener("storage", storage); };
};
