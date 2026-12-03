import type { StudentDashboardTask } from "../../domain/dashboardAssignments";
import ChevronIcon from "../../components/ChevronIcon";
import StudentTaskCard from "./StudentTaskCard";
import dashboardStyles from "../home/index.module.scss";
import styles from "./index.module.scss";

interface Props { title: string; description: string; tasks: StudentDashboardTask[]; now: Date }

export default function StudentTaskSection({ title, description, tasks, now }: Props) {
  if (!tasks.length) return null;
  return <details className={styles.taskSection}>
    <summary><span>{title}</span><strong>{tasks.length}</strong><ChevronIcon className={styles.sectionChevron} /></summary>
    <p className={styles.sectionDescription}>{description}</p>
    <div className={`${dashboardStyles.focusList} ${styles.tasks}`}>{tasks.slice(0, 3).map(task => <StudentTaskCard key={task.id} task={task} now={now} />)}</div>
    {tasks.length > 3 && <p className={styles.sectionDescription}>Показано 3 из {tasks.length}. Остальные работы доступны в журнале.</p>}
  </details>;
}
