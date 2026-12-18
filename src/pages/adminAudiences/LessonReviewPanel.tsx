import { lazy, Suspense, useState } from "react";
import type { AudienceContext, TeachingAudience } from "../../domain/teachingAudienceTypes";
import styles from "./index.module.scss";

const LessonReview = lazy(() => import("./LessonReview"));
export default function LessonReviewPanel({ context, audience, groups }: { context: AudienceContext; audience: TeachingAudience; groups: ReadonlyMap<string, string> }) {
  const [open, setOpen] = useState(false);
  return <details className={styles.panel} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}><summary>Проверить состав для пары</summary>{open && <Suspense fallback={<p role="status">Загрузка проверки пары…</p>}><LessonReview context={context} audience={audience} groups={groups} /></Suspense>}</details>;
}
