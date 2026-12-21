import RacePlan, { type PlanCourse, type PlanExample } from '@/components/tools/RacePlan';
import { EXAMPLE_PROFILE } from '@/lib/analysis-profile';
import PageFeedback from '@/components/PageFeedback';
import { ToolHeader } from '@/components/tools/ToolShell';
import { getInsightsManifest, readInsight } from '@/lib/insights-server';
import { pageMetadata } from '@/lib/seo';
import type { CourseGoal, PaceBandIndex } from '@/lib/tools/data';
import { PACE_BAND_INDEX } from '@/lib/tools/pace-band-data';
import { courseOutlines } from '@/lib/tools/course-outline';
import { COURSE_GOAL_FILE, goalShare, goalSpread } from '@/lib/tools/plan';
import { TERRAIN_FILE, terrainProps, type TerrainIndex } from '@/lib/tools/terrain-data';
import { optionalInsight, planCourses } from '@/lib/tools/plan-courses';

export const metadata = pageMetadata({
  title: 'Marathon Race Planner: Goal Pace by Course | Pace Notes',
  description: 'Plan a marathon goal on your course: splits for every mat, with its climbs and bridges where the route is checked, how that pace held up there, and a pace band to print.',
  path: '/tools/plan',
});

/** Read one optional insight file; null when it is not in this build or cannot be read (lib/tools/plan-courses.ts). */
const optional = optionalInsight;

/**
 * The example's lead (4:00 on every course), read here from the verified course-goal file the page loads in the browser,
 * so the first paint opens on it: the pooled share and every listed course with 100 such finishes, lowest first (goalSpread).
 */
function planExample(goal: CourseGoal | null): PlanExample | null {
  if (!goal) return null;
  const minutes = EXAMPLE_PROFILE.goal;
  const share = goalShare(goal.rows, minutes);
  if (!share) return null;
  return { minutes, tolerance: goal.tolerance, n: share.n, under: share.under, courses: share.courses, spread: goalSpread(goal.rows, goal.courses.map((c) => c.city), minutes, null) };
}

export default function PlanPage() {
  const manifest = getInsightsManifest();
  const courseGoalSha = manifest.files[COURSE_GOAL_FILE]?.sha256 ?? null;
  const paceBandSha = manifest.files[PACE_BAND_INDEX]?.sha256 ?? null;
  const goal = optional<CourseGoal>(COURSE_GOAL_FILE);
  const band = optional<PaceBandIndex>(PACE_BAND_INDEX);
  const terrainIndex = optional<TerrainIndex>(TERRAIN_FILE);
  const courses = planCourses(goal, band, terrainIndex);
  // The corrected route profile under the splits (the ground slivers), and each course's route outline for the course box.
  const { strips = {} } = terrainProps(terrainIndex, true);
  const outlines = courseOutlines(optional<{ courses: { city: string; route?: number[][] }[] }>('course-geometry.json')?.courses);

  return (
    <div className="tool-page plan-page">
      <ToolHeader slug="plan" dek={null} crumbs={false} />
      <RacePlan courseGoalSha={courseGoalSha} paceBandSha={paceBandSha} courses={courses} strips={strips} outlines={outlines} example={courseGoalSha ? planExample(goal) : null} how="/methodology#tools-plan" feedback={<PageFeedback />} />
      {/* No closing stack (December 19, 2026): the planner ends on its own row of doors and "Was this useful?" (RacePlan). */}
    </div>
  );
}
