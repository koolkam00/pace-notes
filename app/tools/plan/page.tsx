import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import RacePlan, { type PlanCourse, type PlanExample } from '@/components/tools/RacePlan';
import { EXAMPLE_PROFILE } from '@/lib/analysis-profile';
import PageFeedback from '@/components/PageFeedback';
import { ToolHeader } from '@/components/tools/ToolShell';
import { getInsightsManifest, readInsight } from '@/lib/insights-server';
import { pageMetadata } from '@/lib/seo';
import type { CourseGoal, PaceBandIndex } from '@/lib/tools/data';
import { PACE_BAND_INDEX } from '@/lib/tools/pace-band-data';
import { groupKey, noneFaster } from '@/lib/tools/compare';
import { readCompare } from '@/lib/tools/compare-server';
import { COURSE_GOAL_FILE, PLAN_GOAL_MIN_S, goalShare } from '@/lib/tools/plan';
import { goalSpread } from '@/lib/tools/goal-strip';
import { TERRAIN_FILE, terrainProps, type TerrainIndex } from '@/lib/tools/terrain-data';
import { optionalInsight, planCourses } from '@/lib/tools/plan-courses';

export const metadata = pageMetadata({
  title: 'Marathon Race Planner: Goal Pace by Course | Pace Notes',
  description: 'Plan a marathon goal on your course: splits for every 5K, with its climbs and bridges where the route is checked, how that pace held up there, and a pace band to print.',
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

/** The first whole minute that some recorded marathon is faster than, from the crowd /tools/compare counts: a goal under it is a half's. */
function firstBeaten(): number {
  const everyone = readCompare().groups[groupKey('all', 'all')];
  let minute = PLAN_GOAL_MIN_S / 60;
  while (noneFaster(everyone, minute, null, 'all', 'all')) minute += 1;
  return minute;
}

export default function PlanPage() {
  const manifest = getInsightsManifest();
  const courseGoalSha = manifest.files[COURSE_GOAL_FILE]?.sha256 ?? null;
  const paceBandSha = manifest.files[PACE_BAND_INDEX]?.sha256 ?? null;
  const goal = optional<CourseGoal>(COURSE_GOAL_FILE);
  const band = optional<PaceBandIndex>(PACE_BAND_INDEX);
  const terrainIndex = optional<TerrainIndex>(TERRAIN_FILE);
  const courses = planCourses(goal, band, terrainIndex);
  // The corrected route profile under the splits (the ground slivers).
  const { strips = {} } = terrainProps(terrainIndex, true);

  return (
    <div className="tool-page plan-page">
      <ToolHeader slug="plan" dek={null} />
      <RacePlan courseGoalSha={courseGoalSha} paceBandSha={paceBandSha} courses={courses} strips={strips} example={courseGoalSha ? planExample(goal) : null} halfUnder={firstBeaten()} how="/methodology#tools-plan" end={<>
        <p className="chapter-end-links"><Link href="/tools" className="chapter-prev"><Arrow dir="left" /><span>All tools</span></Link></p>
        <PageFeedback />
      </>} />
      {/* No closing stack (December 19, 2026): the planner ends on its own row of doors and "Was this useful?" (RacePlan). */}
    </div>
  );
}
