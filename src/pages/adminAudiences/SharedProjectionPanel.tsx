import { lazy, Suspense, useState } from "react";
import styles from "./index.module.scss";
const SharedProjection = lazy(() => import("./SharedProjection"));
export default function SharedProjectionPanel(props: { actorId: string; draftId: string; draftRevision: number }) {
  const [open, setOpen] = useState(false);
  return <details className={styles.panel} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}><summary>Предпросмотр общего занятия</summary>{open && <Suspense fallback={<p role="status">Загрузка предпросмотра…</p>}><SharedProjection {...props} /></Suspense>}</details>;
}
