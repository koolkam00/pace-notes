import { ToolHandoffs } from '@/components/tools/Handoffs';
import { readHalf } from '@/lib/half-server';
import { floorHM } from '@/lib/tools/half-to-full';
import { HALF_CHART, goalLabel } from '@/lib/tools/pace-chart';

/**
 * /half's ways to use it: the half's tools as plain rows (no figures and no badges: the tools carry their own), right
 * under the opening chart. Until December 22, 2026 they closed the page, seven phone screens down, and a first-time
 * visitor who came to plan a half found nothing to do on the first ones (review round 2 of the site-ten programme).
 *
 * The pace calculator and the predictor open on the page's median half (field.json) at its whole minute, the form every
 * cross-tool time takes: without a time the calculator fell back to its marathon default and showed a half marathon in
 * 4:00:00, at walking pace and outside the predictor's half range (post-merge review, round 2, October 31, 2026), and
 * the predictor its own 1:55 example without the example's label (round 3).
 */
export default function HalfTools() {
  const median = readHalf('field.json').quantiles.all.p50;
  return (
    <ToolHandoffs label="For your half" links={[
      // The chart's rows are goals 5 minutes apart, so the row says "goal" and reads the chart's own range, as the chart's
      // dek and the tools hub do ("Every time" promised a 1:52 row the chart does not have; post-merge review, round 3,
      // October 31, 2026).
      { href: '/tools/half-marathon-pace-chart', title: 'Half marathon pace chart', text: `Every goal from ${goalLabel(HALF_CHART.goals[0])} to ${goalLabel(HALF_CHART.goals[HALF_CHART.goals.length - 1])}` },
      { href: `/tools/pace-calculator?d=half&t=${floorHM(median)}:00`, title: 'Pace calculator', text: 'Splits for any half time' },
      { href: `/tools/predictor?d=half&t=${floorHM(median)}:00`, title: 'Finish-time predictor', text: 'A marathon range from a half' },
    ]} />
  );
}
