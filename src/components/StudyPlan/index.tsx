import { useRole } from "../RoleContext";
import TeachingWorkload from "../TeachingWorkload";
import StudentPlan from "./StudentPlan";

export default function StudyPlan({ teacher = false }: { teacher?: boolean }) {
  const { currentUser } = useRole();
  return teacher ? <TeachingWorkload key={currentUser.id} teacherId={currentUser.id} /> : <StudentPlan key={currentUser.id} />;
}
