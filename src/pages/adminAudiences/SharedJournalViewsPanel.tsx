import { lazy, Suspense, useState } from "react";
import type { SharedJournalView } from "../../domain/sharedJournalViews";
import styles from "./index.module.scss";
const SharedJournalViews = lazy(() => import("./SharedJournalViews"));
export default function SharedJournalViewsPanel({ views }: { views: SharedJournalView[] }) {
  const [open, setOpen] = useState(false);
  return <details className={styles.panel} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}><summary>Журнал и показатели по составу</summary>{open && <Suspense fallback={<p role="status">Загрузка журнала по составу…</p>}><SharedJournalViews views={views} /></Suspense>}</details>;
}
