import { compareIndex } from '@/lib/tools/compare-server';
import { getInsightsManifest, readInsight } from '@/lib/insights-server';

/**
 * What each tool with a Pace Notes data badge counts (/methodology#totals, #evidence and #tools-data), read from the
 * file the tool itself reads. The build stops when a tool the page puts under the shared total counts another one, so
 * no sentence there can state a total a tool does not use. scripts/verify-tools.cjs recounts every figure from the
 * marathon cohort and the raw files.
 */
export function toolBases() {
  const eligible = getInsightsManifest().analysis_n;
  const base = (file: string) => readInsight<{ cohort_n: number }>(file).cohort_n;
  const shared = base('tools/pace-band.json');
  for (const file of ['tools/course-goal.json', 'tools/projector.json', 'tools/weather-match.json']) {
    if (base(file) !== shared) throw new Error(`${file} counts ${base(file)} finishes, not the ${shared} /methodology says the tools share.`);
  }
  const weather = readInsight<{ editions: { finishes: number }[] }>('tools/weather-match.json').editions;
  const compare = compareIndex().analysis_n, bunching = readInsight<{ analysis_n: number }>('finish-times.json').analysis_n;
  if (compare !== eligible || bunching !== eligible) throw new Error('Compare your finish and the goal pages’ finish-time data must count every eligible finish, as /methodology says.');
  return {
    eligible, shared,
    weather: { n: weather.reduce((sum, e) => sum + e.finishes, 0), editions: weather.length },
    types: readInsight<{ cohort_n: number }>('archetypes.json').cohort_n,
  };
}
