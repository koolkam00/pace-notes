import CompareFinish from '@/components/tools/CompareFinish';
import { ToolEnd, ToolPageHeader } from '@/components/tools/ToolShell';
import { EXAMPLE_PROFILE } from '@/lib/analysis-profile';
import { pageMetadata } from '@/lib/seo';
import { COMPARE_ALL, courseLine, groupKey } from '@/lib/tools/compare';
import { compareIndex, readCompare } from '@/lib/tools/compare-server';
import { plannerCourses } from '@/lib/tools/plan-courses';

const PATH = '/tools/compare';
const TITLE = 'Compare your finish';

export const metadata = pageMetadata({
  title: 'Marathon Finish Time Percentile: Compare Your Time | Pace Notes',
  description: 'Type a marathon finish time and see the share of recorded finishes it is faster than, across every race or by race, sex and age.',
  path: PATH,
});

export default function ComparePage() {
  const index = compareIndex();
  const all = readCompare();
  const minute = EXAMPLE_PROFILE.goal;
  const planned = new Set(plannerCourses().map((c) => c.slug));
  return (
    <div className="tool-page cmp-page">
      <ToolPageHeader path={PATH} title={TITLE} trail={[[TITLE]]} />
      <CompareFinish initial={{ sha: index.files[COMPARE_ALL].sha256, dist: all.groups[groupKey('all', 'all')], example: { minute, line: courseLine(all, minute) }, unplanned: all.races.filter((r) => !planned.has(r.id)).map((r) => r.id) }} />
      <ToolEnd path={PATH} />
    </div>
  );
}
