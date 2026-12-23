import Receipt from '@/components/ui/Receipt';
import DotGrid from '@/components/viz/DotGrid';
import AnalysisExplorer from '@/components/AnalysisExplorer';
import AnalysisShell, { Beat, ExploreBeat } from '../Shell';
import ByUnits from '@/components/ui/ByUnits.client';
import { analysisBySlug } from '@/lib/ten-analyses';
import { getAnalysisStart } from '@/lib/analysis-server';
import { getNugget } from '@/lib/nuggets';
import { hm, ms, pct, spokenTime } from '@/lib/nuggets/format';
import { MARATHON_KM, type UnitSystem } from '@/lib/units';

const PATH = '/analyses/finding-improvement';
const BLOCKS: [string, number][] = [['0–10K', 10], ['10–30K', 20], ['30K–finish', 12.195]];

/** Chapter 11, page 1: where improving finishes found their time, what followed a sustained slowdown, then Make it yours. */
export default function FindingImprovement() {
  const definition = analysisBySlug('finding-improvement')!;
  const { summary, answers } = getAnalysisStart();
  const gains = getNugget('gains.final'), next = getNugget('kick.recurrence');
  const g = gains.values as { goal_min: number; open_min: number; middle_min: number; final_min: number; total_min: number };
  const mins = [g.open_min, g.middle_min, g.final_min];
  // Seconds per mile or km in the site's one style ("28 s/mi"), as the pacing pages write it; each line says its
  // direction ("28 s/mi faster"), so its time never reads as a split.
  const per = (s: number, km: number, u: UnitSystem) => `${Math.round((s / km) * (u === 'mi' ? 1.609344 : 1))} s/${u}`;
  // Each block in whole seconds, rounded so the three add up to the total (largest remainder).
  const exact = mins.map((m) => m * 60), whole = exact.map(Math.round);
  for (let left = Math.round(g.total_min * 60) - whole.reduce((a, b) => a + b, 0), guard = 0; left !== 0 && guard < 3; guard++) {
    const i = exact.map((e, k) => ({ k, gap: (e - whole[k]) * Math.sign(left) })).sort((a, b) => b.gap - a.gap)[0].k;
    whole[i] += Math.sign(left); left -= Math.sign(left);
  }
  // The figure is the share of the minutes found after 30K; beside it the three parts it comes from, each a bar on one
  // scale, the last (the H1's) in signal, and the total they add up to.
  const total = whole.reduce((a, b) => a + b, 0), widest = Math.max(...whole);
  const receipt = (u: UnitSystem) => (
    <Receipt kicker="Time found against an earlier best"
      lines={BLOCKS.map(([label, km], i) => ({ label, key: `${per(whole[i], km, u)} faster`, value: ms(whole[i]), sr: `${spokenTime(whole[i])} faster`, part: whole[i] / widest, signal: gains.guard && i === 2 }))}
      result={gains.guard && gains.figure ? { label: gains.key ?? '', value: `${gains.figure.value}${gains.figure.unit ?? ''}`, sr: gains.figure.sr } : { label: 'faster in all', value: ms(total), sr: spokenTime(total) }}
      extra={{ label: 'In all', value: ms(total), sr: `${spokenTime(total)} faster in all` }} />
  );
  // The stretch the H1 names against its share of the distance, in where-time-is-gained's phrasing (critic round 5).
  const stretch = `Only ${pct((MARATHON_KM - 30) / MARATHON_KM)} of the distance is left after 30K.`;
  const r = next.values as { observed: number; expected: number };
  const lit = (s: number) => Math.round(s * 100);
  return (
    <AnalysisShell path={PATH} title={gains} beside answer={Number.isFinite(g.total_min) ? <ByUnits mi={receipt('mi')} km={receipt('km')} /> : null}
      // The stretch the H1 names, as a distance against its share of the race (its share of the time found is larger).
      dek={gains.guard ? stretch : definition.title}>
      <Beat id="next-race" track="chapter-1" label="The next race" title={next} term>
        <div className="beat-grids">
          <DotGrid lit={lit(r.observed)} label={`${lit(r.observed)} of 100 next races had a sustained slowdown after one`} caption={<><strong>{lit(r.observed)} of 100</strong> after a sustained slowdown</>} />
          <DotGrid lit={lit(r.expected)} compare label={`${lit(r.expected)} of 100 at the same race and pace`} caption={<><strong>{lit(r.expected)} of 100</strong> at the same race and pace</>} />
        </div>
      </Beat>
      <ExploreBeat track="chapter-2">
        <AnalysisExplorer definition={definition} summary={summary} initialAnswer={answers.find((a) => a.id === definition.id)!} untouched="none" />
      </ExploreBeat>
    </AnalysisShell>
  );
}
