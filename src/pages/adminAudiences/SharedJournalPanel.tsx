import { lazy, Suspense, useState } from "react";
import styles from "./index.module.scss";
const SharedJournal = lazy(() => import("./SharedJournal"));
export default function SharedJournalPanel(props: { actorId: string; draftId: string; draftRevision: number }) {
  const [open, setOpen] = useState(false);
  return <details className={styles.panel} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}><summary>Сохранение прежних отметок</summary>{open && <Suspense fallback={<p role="status">Загрузка сверки журналов…</p>}><SharedJournal {...props} /></Suspense>}</details>;
}
