import AnalysisExplorer from '@/components/AnalysisExplorer';
import AnalysisShell, { AnswerCard, ExploreBeat } from '../Shell';
import { explorerParts } from '../ExplorerChart';
import HeroSwap from '../HeroSwap.client';
import { analysisBySlug } from '@/lib/ten-analyses';
import { getAnalysisStart } from '@/lib/analysis-server';
import { getNugget } from '@/lib/nuggets';
import { hm, ms, pct } from '@/lib/nuggets/format';
import { MARATHON_KM } from '@/lib/units';
import { howWeKnowOf } from '@/lib/chapters';
import { withHow } from '@/components/ui/Values';

const PATH = '/analyses/where-time-is-gained';
/** The page's methods, at the foot of its All numbers (the closing row is the way back alone). */
const HOW = howWeKnowOf(PATH) ?? undefined;

/**
 * Chapter 05, page 3: finishes just under and just over 4:00, the gap between them built section by section as a
 * waterfall (the H1 gives the total and the share after 20K), then Make it yours, whose selection redraws this card
 * (HeroSwap), never a second waterfall under the form.
 */
export default function WhereTime() {
  const definition = analysisBySlug('where-time-is-gained')!;
  const { summary, answers } = getAnalysisStart();
  const n = getNugget('sections.split');
  const goal = Number(n.values.goal_min);
  const initialAnswer = answers.find((a) => a.id === definition.id)!;
  // The dek says whose gap the H1 means and how wide it is, then the share's base in plain words. The two five-minute
  // groups are the chart's axis title.
  const dek = `Finishes just over ${hm(goal)} were ${ms(Number(n.values.gap_s))} behind those just under it. Only ${pct((MARATHON_KM - 20) / MARATHON_KM)} of the distance is left after 20K.`;
  const parts = explorerParts({ id: 'sections', answer: initialAnswer, goal, units: 'mi', valuesId: 'wt-answer', example: true, apart: true });
  const answer = parts ? (
    <AnswerCard values={<HeroSwap slot="values" how={HOW}>{withHow(parts.values, HOW)}</HeroSwap>}
      explore={<ExploreBeat track="chapter-1" inCard><AnalysisExplorer definition={definition} summary={summary} initialAnswer={initialAnswer} untouched="none" hero /></ExploreBeat>}>
      <HeroSwap kicker={`How the gap built: finishes at ${hm(goal)}–${hm(goal + 5)} against ${hm(goal - 5)}–${hm(goal)}`}>{parts.chart}</HeroSwap>
    </AnswerCard>
  ) : null;
  return (
    // The share's base (the guard holds the share above it) shows only with the finding; a fallback H1 gives the gap itself.
    <AnalysisShell path={PATH} title={n} answer={answer} dek={n.guard ? dek : definition.title} />
  );
}
