import { getStudentGroupId, isAccountActive } from "../domain/accounts";
import { decodeCurricula } from "../domain/curricula";
import { CURRICULA_KEY, emptyCurricula, type CurriculaDocument } from "../domain/curriculumTypes";
import { readAccountsState, subscribeAccounts } from "./accountStore";
import { readGroupCatalogState, subscribeGroupCatalog } from "./groupCatalogStore";

let cachedRaw: string | null | undefined;
let cachedDocument: CurriculaDocument | undefined;
const readDocument = () => {
  const raw = localStorage.getItem(CURRICULA_KEY);
  if (cachedDocument && raw === cachedRaw) return cachedDocument;
  const document = raw === null ? emptyCurricula() : decodeCurricula(raw);
  cachedRaw = raw; cachedDocument = document;
  return document;
};

export function readStudentCurriculum(studentId: string) {
  const accounts = readAccountsState(), groups = readGroupCatalogState();
  if (accounts.error || groups.error) throw new Error(accounts.error || groups.error);
  const student = accounts.accounts.find(row => row.id === studentId);
  if (!student || student.role !== "student" || !isAccountActive(student)) throw new Error("Учебный план доступен только из действующей учётной записи студента.");
  const groupId = getStudentGroupId(student);
  if (groupId && !groups.groups.some(row => row.id === groupId)) throw new Error("Учебная группа недоступна. План не удалось проверить.");
  const source = readDocument();
  const binding = source.bindings.find(row => row.group.id === groupId) ?? null;
  const plan = binding ? source.plans.find(row => row.id === binding.planId && row.state === "published") ?? null : null;
  if (binding && !plan) throw new Error("Назначенная опубликованная версия плана недоступна. Обратитесь к настройщику.");
  return { plan, binding };
}

export function subscribeStudentCurriculum(listener: () => void) {
  const storage = (event: StorageEvent) => { if (event.key === null || event.key === CURRICULA_KEY) listener(); };
  window.addEventListener("storage", storage);
  window.addEventListener("bi-university-curricula-change", listener);
  window.addEventListener("focus", listener);
  const stops = [subscribeAccounts(listener), subscribeGroupCatalog(listener)];
  return () => { stops.forEach(stop => stop()); window.removeEventListener("storage", storage); window.removeEventListener("bi-university-curricula-change", listener); window.removeEventListener("focus", listener); };
}
