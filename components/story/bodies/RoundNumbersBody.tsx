import type { FinishTimes } from '@/lib/insights';
import { readInsight } from '@/lib/insights-server';
import { STORIES } from '@/lib/stories';
import { getNugget, sentenceOf } from '@/lib/nuggets';
import { count, hm } from '@/lib/nuggets/format';
import Histogram from '@/components/viz/Histogram';
import Ruler from '@/components/viz/Ruler';
import Scrolly from '@/components/ui/Scrolly.client';
import GuessFirst from '@/components/ui/GuessFirst.client';
import Values from '@/components/ui/Values';
import { Beat, Say, StoryHero, StoryPage } from '../StoryPage';
import ScrollyLens from '../ScrollyLens.client';

const PATH = '/stories/round-numbers';
const LO = 140, HI = 380;
const LENS = { count: 'Finishes per minute', ratio: 'Against expected' };

/**
 * The round-number effect (the redesign spec, section 7.8, under section 00): the reading (the minute that stands
 * tallest against the curve; the H1 is named for it), then the towers as the story's one step-by-step reveal: its H2
 * widens the H1 to every hour and half-hour, its steps open on the busiest minute, turn the chart against the curve,
 * show a quarter-hour that stays level, and end on the H1's own minute, the tallest tower (2:59). Under reduced motion the
 * chart shows the end state's lens with its needle on that minute and the steps that are true of it. Then the page's one guess (the final stretch to a
 * round mark). The scoreboard of marks is in All numbers; the reader's own finish lookup is cut (the next page, Your
 * target in context, is that lookup), so the beat has one control.
 */
export default function RoundNumbersBody() {
  const ft = readInsight<FinishTimes>('finish-times.json');
  const story = STORIES.find((s) => s.slug === 'round-numbers')!;
  const top = getNugget('round.top'), busiest = getNugget('finish.busiest'), marksNugget = getNugget('round.marks'), quarter = getNugget('round.quarter'), rescue = getNugget('round.rescue');
  const topMinute = Number(top.values.minutes) - 1;

  const bins = ft.histogram.filter((h) => h.minute >= LO && h.minute < HI).map((h) => ({ x: h.minute, n: h.all }));
  const curve = ft.expected_curve.filter((c) => c.minute >= LO && c.minute < HI).map((c) => ({ x: c.minute, v: c.expected }));
  const marks = ft.marks.filter((m) => m.kind !== 'quarter' && m.minutes - 1 >= LO && m.minutes - 1 < HI);
  // Every mark's published ratio (the quarter-hours' too), so the needle's readout at a quarter-hour agrees with Values.
  const ratioAt = Object.fromEntries(ft.marks.filter((m) => m.minutes - 1 >= LO && m.minutes - 1 < HI).map((m) => [m.minutes - 1, m.ratio]));
  const expected = new Map(ft.expected_curve.map((c) => [c.minute, c.expected]));
  const ratio = (b: { x: number; n: number }) => ratioAt[b.x] ?? (expected.get(b.x) ? b.n / expected.get(b.x)! : NaN);
  const xs = bins.map((b) => (b.x - LO + 0.5) / (HI - LO));
  const detents = marks.map((m) => bins.findIndex((b) => b.x === m.minutes - 1)).filter((i) => i >= 0);
  const busiestAt = Math.max(0, bins.findIndex((b) => b.x === Number(busiest.values.minute)));
  const topAt = Math.max(0, bins.findIndex((b) => b.x === topMinute));
  const quarterAt = bins.findIndex((b) => b.x === Number(quarter.values.minutes) - 1);
  const hasQuarter = quarter.guard && quarterAt >= 0;

  // The first two steps describe the per-minute view, so the static list (reduced motion) leaves them out: it shows the
  // chart against the curve with the steps true of it. The steps then turn the chart against the curve, show a
  // quarter-hour that stays level (the contrast), and end where the H1 is: the minute before its mark, the tallest
  // tower, so the animated reading closes the loop with the headline as the static one does.
  // The curve is defined once, in the chart's key, which shows in every mode (round 6: the static list dropped the step
  // that said what the curve was, so "Against the curve" was never explained under reduced motion).
  const steps = [
    { text: sentenceOf(busiest), still: false },
    ...(hasQuarter ? [{ text: sentenceOf(quarter) }] : []),
    { text: top.guard ? `Furthest above expected: the minute before ${top.values.mark}.` : `The minute before ${top.values.mark}, against what the minutes around it suggest.` },
  ];
  const last = steps.length - 1;
  const ratioFrom = hasQuarter ? last - 1 : last;
  // A one-minute bin named as the minute it is ("Finishes in 3:58"), and the minute before a round mark by that mark
  // (round 6: "from 3:58 to 3:59" read as two minutes of finishes).
  const before = new Map(ft.marks.map((m) => [m.minutes - 1, m.mark]));
  const binKey = (minute: number) => (before.has(minute) ? `In the minute before ${before.get(minute)}` : `At ${hm(minute)}`);

  const bubbleMark = String(rescue.values.mark);
  // The opener's instrument: the sentence's own comparison, the minute before the mark and the minute after it, as two
  // marks on one count scale (December 23, 2026: it showed the expected count, a second comparison that is 1.73× too).
  const topRow = ft.marks.find((m) => m.mark === top.values.mark);
  const after = Number(top.values.after);
  const scaleTop = topRow ? Math.ceil(Math.max(topRow.minute_before, after) / 5000) * 5000 : 0;
  const instrument = top.guard && topRow && scaleTop > 0 ? (
    <Ruler min={0} max={scaleTop} ticks={[0, scaleTop / 2, scaleTop].map((v) => ({ value: v, label: count(v) }))}
      marks={[{ value: after, kind: 'compare', label: `${count(after)} at ${top.values.mark}` },
        { value: topRow.minute_before, kind: 'reading', label: `${count(topRow.minute_before)} at ${hm(topMinute)}` }]}
      label={`${binKey(topMinute)}: ${count(topRow.minute_before)} finishes, against ${count(after)} in the minute after.`} />
  ) : undefined;

  return (
    <StoryPage path={PATH} numbers={[
      <Values key="marks" bare id="rn-marks" caption="The minute before each round mark, against what the minutes around it suggest"
        columns={[{ key: 'm', label: 'Mark' }, { key: 'r', label: 'Times expected' }, { key: 'n', label: 'Finishes' }, { key: 'e', label: 'Expected' }]}
        rows={ft.marks.map((m) => [m.mark, `${m.ratio.toFixed(2)}×`, count(m.minute_before), count(m.expected_minute_before)])}
        reading={ft.marks.findIndex((m) => m.mark === top.values.mark)} />,
    ]}>
      {/* The story opens on the count (December 22, 2026: the ratio to the expected count read "1.73×", the number that
          chart 1, the home page and this story's rows give for another comparison, the minute after the mark). Its
          sentence is that comparison, 1.73×, and the axis draws its two minutes. */}
      <StoryHero path={PATH} title={story.heading ?? story.title}
        figure={top.figure ? { value: count(Number(top.values.n)), sr: count(Number(top.values.n)) } : undefined} unitLine={top.figure ? <>{`finishes in the minute before ${top.values.mark}`}{top.guard ? <span className="unit-more">{`${Number(top.values.times_after).toFixed(2)}× as many as in the minute after it.`}</span> : null}</> : undefined} fallback={!top.guard}
        sentence={!top.figure ? <Say nugget={top} /> : undefined} instrument={instrument} />

      <Beat id="towers" track="chapter-1" label="The towers" aliases={['scoreboard', 'seconds', 'my-finish']} title={marksNugget}>
        <Scrolly className="towers-scrolly" steps={steps} graphic={(
          <>
            <Histogram bins={bins} curve={curve} marks={marks.map((m) => m.minutes - 1)} reading={topMinute}
              ticks={[180, 240, 300, 360].map((m) => ({ x: m, label: hm(m) }))}
              label={`Finishes in each minute from ${hm(LO)} to ${hm(HI)}. ${sentenceOf(top).replace(/\*/g, '')}`}
              // The steps turn the lens (ScrollyLens), so the beat draws no lens control of its own (round 5: a lens, a
              // scrubber and four steps were three controls on one beat).
              lens={{ label: 'Show', ...LENS }} lensControl={false} ratioAt={ratioAt}
              // Named on the plot, no key (the site-ten spec, 0.5): the reading's minute and the busiest one by their
              // marks, the curve on its own line. No name says a colour: "Dark:" named the light bars at night (2026-12-22).
              axisTitle="Finishes in each minute" ratioTitle={'Finishes in each minute, against what is expected'}
              labels={[{ x: topMinute, text: `minute before ${top.values.mark}`, tone: 'signal', lines: ['minute', `before ${top.values.mark}`] },
                ...(before.has(bins[busiestAt].x) && busiestAt !== topAt ? [{ x: bins[busiestAt].x, text: `minute before ${before.get(bins[busiestAt].x)}`, tone: 'ink' as const }] : [])]}
              curveLabel={{ x: 316, text: 'expected' }}
              ratioBase="1×"
              scrub={{
                label: `Finish minute, ${hm(LO)} to ${hm(HI)}`,
                points: { x: xs, keys: bins.map((b) => binKey(b.x)), values: bins.map((b) => count(b.n)), unit: 'finishes',
                  // Two decimals, as the figure above it and All numbers say it (2026-12-19, the site-ten spec 0.4).
                  side: [{ label: 'Against expected', values: bins.map((b) => (Number.isFinite(ratio(b)) ? `${ratio(b).toFixed(2)}×` : '—')), after: ' as many as expected' }] },
                // The chart opens on step one (the busiest minute), so its first readout adds to the reading above;
                // the reading's minute is its home, the tower that stays orange.
                initial: busiestAt, home: topAt, detents, stepName: 'minute',
              }} />
            <ScrollyLens lens={{ 0: LENS.count, [ratioFrom]: LENS.ratio }} values={{ [LENS.count]: 'count', [LENS.ratio]: 'ratio' }}
              needle={{ 0: busiestAt, ...(hasQuarter ? { [ratioFrom]: quarterAt } : {}), [last]: topAt }} stillAt={topAt} />
          </>
        )} />
      </Beat>

      <Beat id="rescue" track="chapter-2" label="The last stretch"
        // Where the question under it starts, never its answer (December 22, 2026: "The pull works late, too." gave a cause).
        title={bubbleMark ? `Just over ${bubbleMark} at 40K.` : 'Just over a round mark at 40K.'}>
        <GuessFirst marks="ruler" min={0} max={100} step={1} unit="%"
          question={`At 40K, a finish is on course for just over ${bubbleMark}. What share still got under ${bubbleMark}?`}
          truth={Number(rescue.values.under) * 100} truthLabel="got under"
          compare={{ value: Number(rescue.values.expected) * 100, label: 'Away from a round mark' }}
          answer={sentenceOf(rescue)} initial={50} />
      </Beat>
    </StoryPage>
  );
}
