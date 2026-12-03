import { useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useRole } from "../../components/RoleContext";
import TodaySchedule from "../../components/TodaySchedule";
import Card from "../../components/Card";
import Search from "../../components/SearchWidget";
import ArrowCircle from "../../components/ArrowCircle";
import { getStudentDashboard, useDashboardRefresh } from "../../data/studentDashboard";
import { formatDashboardValue } from "../../domain/dashboard";
import { formatCount } from "../../domain/formatCount";
import { toLocalDateKey } from "../../domain/schedule";
import StudentTaskCard from "./StudentTaskCard";
import StudentTaskSection from "./StudentTaskSection";
import DashboardReadError from "../../components/DashboardReadError";
import dashboardStyles from "../home/index.module.scss";
import styles from "./index.module.scss";

const StudentHome = () => {
  const { currentUser } = useRole();
  const { now, refresh } = useDashboardRefresh();
  const navigate = useNavigate();
  const [searchMode, setSearchMode] = useState<"group" | "auditorium">("auditorium");
  const [query, setQuery] = useState("");
  const tasksHeading = useId();
  const summaryHeading = useId();
  const tasksHeadingRef = useRef<HTMLHeadingElement>(null);
  const summaryHeadingRef = useRef<HTMLHeadingElement>(null);
  const dashboard = getStudentDashboard({ studentId: currentUser.id, memberships: currentUser.memberships, studentGroupId: currentUser.studentGroupId, now });
  const { actionable: activeTasks, awaitingReview, admissionClosed, graded } = dashboard.taskGroups;

  return <div className="pageContainer">
    <div className={dashboardStyles.dashboardGrid}>
      <div className={dashboardStyles.leftColumn}>
        <Search searchMode={searchMode} setSearchMode={setSearchMode} query={query} setQuery={setQuery} onSearch={() => {
          const params = new URLSearchParams({ date: toLocalDateKey(now) });
          if (query.trim()) { params.set("type", searchMode === "auditorium" ? "auditory" : "group"); params.set("query", query.trim()); }
          navigate(`/schedule?${params}`);
        }} />
        <Card className={dashboardStyles.scheduleCard}><TodaySchedule unavailableReason={dashboard.errors.schedule} onRetry={refresh} /></Card>
      </div>

      <div className={dashboardStyles.rightColumn}>
        <Card as="section" className={dashboardStyles.focusCard} aria-labelledby={tasksHeading}>
          <div className={dashboardStyles.focusHeader}><div><span>Задания</span><h2 id={tasksHeading} ref={tasksHeadingRef} tabIndex={-1} className={dashboardStyles.cardTitle}>Что требует внимания</h2></div><strong>{dashboard.errors.assignments ? "—" : activeTasks.length}</strong></div>
          {dashboard.errors.assignments ? <DashboardReadError messages={[dashboard.errors.assignments]} onRetry={refresh} recoveryTarget={tasksHeadingRef} /> : <>
            {activeTasks.length ? <>
              <div className={`${dashboardStyles.focusList} ${styles.tasks}`}>{activeTasks.slice(0, 3).map((task) => <StudentTaskCard key={task.id} task={task} now={now} recommended={dashboard.nextAction?.href === task.href} />)}</div>
              {activeTasks.length > 3 && <p className={styles.sectionDescription}>Показано 3 из {activeTasks.length} заданий для ответа. Остальные доступны в журнале.</p>}
            </> : <div className={dashboardStyles.emptyState}><strong>{dashboard.tasks.length ? "Нет заданий для ответа" : "Всё под контролем"}</strong><span>{!dashboard.tasks.length ? "Актуальных заданий нет." : admissionClosed.length ? "Работы с завершённым приёмом доступны ниже." : awaitingReview.length ? "Ответы отправлены. Работы на проверке доступны ниже." : "Проверенные работы доступны ниже."}</span></div>}
            <StudentTaskSection title="На проверке" description="Ответы уже отправлены. Здесь можно посмотреть свою работу и статус проверки." tasks={awaitingReview} now={now} />
            <StudentTaskSection title="Приём завершён" description="Сейчас отправить ответ нельзя. Откройте задание, чтобы посмотреть условия и сохранённый ответ." tasks={admissionClosed} now={now} />
            <StudentTaskSection title="Проверено" description="Проверенные работы, оценки и комментарии преподавателя." tasks={graded} now={now} />
          </>}
          <Link className={styles.journalLink} to="/journal">В журнал<ArrowCircle hoverBackground="transparent" hoverColor="inherit" /></Link>
        </Card>
      </div>

        <Card as="section" className={styles.summary} aria-labelledby={summaryHeading}>
          <h2 id={summaryHeading} ref={summaryHeadingRef} tabIndex={-1} className={dashboardStyles.cardTitle}>Учебный обзор</h2>
          <DashboardReadError messages={[dashboard.errors.journal, dashboard.errors.schedule]} onRetry={refresh} recoveryTarget={summaryHeadingRef} />
          <dl className={styles.metrics}>
            <div className={styles.metric}><dt>Пар на этой неделе</dt><dd><strong>{dashboard.weekLessons ?? "—"}</strong><span>{dashboard.errors.schedule ? "Расписание недоступно" : dashboard.groupName}</span></dd></div>
            <div className={styles.metric}><dt>Ждут ответа</dt><dd><strong>{dashboard.activeAssignments ?? "—"}</strong><span>{dashboard.errors.assignments ? "Задания недоступны" : dashboard.activeAssignments ? "Можно отправить работу" : dashboard.awaitingReview ? `На проверке: ${dashboard.awaitingReview}` : "Новых действий нет"}</span></dd></div>
            <div className={styles.metric}><dt>Посещаемость</dt><dd><strong>{dashboard.attendance === null ? "—" : `${formatDashboardValue(dashboard.attendance)}%`}</strong><span>{dashboard.errors.journal ? "Журнал недоступен" : dashboard.attendance === null ? "Отметок пока нет" : "По отмеченным занятиям"}</span></dd></div>
            <div className={styles.metric}><dt>Средний балл</dt><dd><strong>{formatDashboardValue(dashboard.averageGrade, 2)}</strong><span>{dashboard.errors.journal ? "Журнал недоступен" : dashboard.gradesCount ? `${formatCount(dashboard.gradesCount, ["оценка", "оценки", "оценок"])} в журнале` : "Оценок пока нет"}</span></dd></div>
          </dl>
        </Card>
    </div>
  </div>;
};

export default StudentHome;
