import { useCallback, useEffect, useRef, useState } from "react";
import Dropdown from "../../components/Dropdown";
import TemporalField from "../../components/DateTimePicker/Field";
import { audienceLessonReviewService } from "../../data/audienceLessonReviewService";
import { audienceLessonReferenceKey, type AudienceLessonReview } from "../../domain/audienceLessonReviewTypes";
import { getManagedWeekKey } from "../../domain/scheduleManagement";
import { getMoscowDateKey } from "../../domain/studentEducationEvent";
import type { AudienceContext, TeachingAudience } from "../../domain/teachingAudienceTypes";
import LessonReviewResults from "./LessonReviewResults";
import SaveSharedDraft from "./SaveSharedDraft";
import styles from "./index.module.scss";

type Listed = Awaited<ReturnType<typeof audienceLessonReviewService.list>>;
export default function LessonReview({ context, audience, groups }: { context: AudienceContext; audience: TeachingAudience; groups: ReadonlyMap<string, string> }) {
  const [weekStart, setWeekStart] = useState(() => getManagedWeekKey(getMoscowDateKey())), [groupId, setGroupId] = useState(""), [selected, setSelected] = useState(""), [retry, setRetry] = useState(0);
  const [listed, setListed] = useState<{ key: string; data?: Listed; error?: string }>({ key: "" });
  const [review, setReview] = useState<{ key: string; busy?: boolean; result?: AudienceLessonReview; error?: string }>();
  const operation = useRef<AbortController | null>(null);
  const cancel = useCallback(() => { operation.current?.abort(); operation.current = null; }, []);
  const key = JSON.stringify([context, audience.id, audience.revision, weekStart, groupId, retry]), reviewKey = JSON.stringify([key, selected]);
  useEffect(() => {
    const controller = new AbortController(); let cancelled = false;
    void audienceLessonReviewService.list({ context, audienceId: audience.id, audienceRevision: audience.revision, weekStart, ...(groupId ? { groupId } : {}), signal: controller.signal }).then(data => { if (!cancelled) setListed({ key, data }); }).catch(error => {
      if (cancelled || controller.signal.aborted) return;
      console.error("Не удалось показать пары для проверки состава:", error);
      setListed({ key, error: error instanceof Error ? error.message : "Список пар недоступен." });
    });
    return () => { cancelled = true; controller.abort(); };
  }, [context, audience.id, audience.revision, weekStart, groupId, retry, key]);
  useEffect(() => { cancel(); return cancel; }, [cancel, reviewKey]);
  useEffect(() => {
    return audienceLessonReviewService.subscribe(() => { cancel(); setReview(undefined); setRetry(value => value + 1); });
  }, [cancel]);
  const current = listed.key === key ? listed : undefined, currentReview = review?.key === reviewKey ? review : undefined;
  const option = current?.data?.options.find(row => audienceLessonReferenceKey(row.reference) === selected);
  const run = async () => {
    if (!current?.data || !option || currentReview?.busy || operation.current) return;
    cancel(); const controller = new AbortController(); operation.current = controller;
    setReview({ key: reviewKey, busy: true });
    try {
      const result = await audienceLessonReviewService.review({ context: current.data.context, audienceId: audience.id, audienceRevision: audience.revision, reference: option.reference, signal: controller.signal });
      if (operation.current === controller && !controller.signal.aborted) setReview({ key: reviewKey, result });
    } catch (error) {
      if (operation.current !== controller || controller.signal.aborted) return;
      console.error("Не удалось показать результат проверки состава:", error);
      setReview({ key: reviewKey, error: error instanceof Error ? error.message : "Проверка недоступна." });
    } finally { if (operation.current === controller) operation.current = null; }
  };
  return <div className={styles.stack}>
    <p className={styles.note}>Выберите сохранённую пару одной из групп. Проверяются предполагаемый состав, назначения, календари и пересечения; расписание пока не меняется.</p>
    <TemporalField label="Неделя" value={weekStart} required onChange={value => { setWeekStart(getManagedWeekKey(value) || value); setSelected(""); }} hint="Можно выбрать любой день — будет показана его неделя." />
    <Dropdown label="Группа исходной пары" value={groupId} options={[{ value: "", label: "Все группы состава" }, ...audience.groupIds.map(id => ({ value: id, label: groups.get(id) ?? id }))]} onChange={value => { setGroupId(value); setSelected(""); }} />
    {!current && <p role="status">Читаем сохранённые пары…</p>}{current?.error && <p className={styles.error} role="alert">{current.error}</p>}
    {current?.data && <>{!current.data.options.length ? <p>На этой неделе у выбранных групп нет сохранённых пар. Сначала сохраните черновик в редакторе расписания.</p> : <Dropdown searchable label="Пара для проверки" value={selected} options={[{ value: "", label: "Выберите пару" }, ...current.data.options.map(option => ({ value: audienceLessonReferenceKey(option.reference), label: option.label })), ...(selected && !option ? [{ value: selected, label: "Ранее выбранная пара недоступна — выберите заново" }] : [])]} onChange={setSelected} />}</>}
    <div className={styles.actions}><button type="button" disabled={Boolean(currentReview?.busy)} onClick={() => { cancel(); setReview(undefined); setRetry(value => value + 1); }}>Обновить пары</button><button type="button" className={styles.primary} disabled={!option || Boolean(currentReview?.busy)} onClick={() => void run()}>{currentReview?.busy ? "Проверяем…" : "Проверить назначение"}</button>{currentReview?.busy && <button type="button" onClick={() => { cancel(); setReview(undefined); }}>Отменить проверку</button>}</div>
    {currentReview?.error && <p className={styles.error} role="alert">{currentReview.error}</p>}{currentReview?.result && <><LessonReviewResults key={reviewKey} result={currentReview.result} /><SaveSharedDraft key={`save:${reviewKey}`} result={currentReview.result} /></>}
  </div>;
}
