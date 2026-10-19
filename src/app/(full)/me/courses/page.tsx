import { getMe } from "@/lib/me";
import { myCourses, courseStats } from "@/lib/courses";
import CourseList from "./CourseList";

export default async function MyCourses() {
  const { supabase, user } = await getMe();
  const stats = await courseStats(supabase, user.id, await myCourses(supabase, user.id));
  return <CourseList initial={stats} />;
}
