import { lazy, Suspense, useState } from "react";
import styles from "./index.module.scss";
const SharedDrafts = lazy(() => import("./SharedDrafts"));
export default function SharedDraftsPanel(props: { actorId: string; audienceId: string; groups: ReadonlyMap<string, string>; names: ReadonlyMap<string, string> }) {
  const [open, setOpen] = useState(false);
  return <details className={styles.panel} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}><summary>Проекты общих занятий</summary>{open && <Suspense fallback={<p role="status">Загрузка проектов…</p>}><SharedDrafts {...props} /></Suspense>}</details>;
}
