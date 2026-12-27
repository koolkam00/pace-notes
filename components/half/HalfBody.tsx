import { getNugget, sentenceOf } from '@/lib/nuggets';
import { halfDeks, womenBandsPublished, halfPacing } from '@/lib/nuggets/half';
import { count, hm, pct, ratio } from '@/lib/nuggets/format';
import { readHalf } from '@/lib/half-server';
import { Beat, StoryHero } from '@/components/story/StoryPage';
import Cdf from '@/components/viz/Cdf';
import Dumbbell from '@/components/viz/Dumbbell';
import Values, { tablesNote } from '@/components/ui/Values';
import ArrowTail from '@/components/ui/ArrowTail';
import { UnitLink as Link } from '@/components/UnitsProvider';
import FollowRow from '@/components/FollowRow';
import { STORIES, storyHref, storyPublished } from '@/lib/stories';
import HalfPage, { HALF_NAME, HALF_PATH, HalfCrumbs } from './HalfPage';
import HalfPacing, { HalfPacingTable } from './HalfPacing';
import { HalfActions } from './HalfActions';
import { FieldHistogram, ExtraColumns, ShareColumns, extraFinishes } from './HalfCharts';
import HalfTools from './HalfTools';

/** The round time the reading names (2:00) and the one beat 1's readout opens on (1:45), in minutes. */
const READING_MARK = 120;
const OPEN_MARK = 105;
/** The beat-1 readout's detents: the half's round times. */
const DETENTS = [90, 105, 120, 135, 150];
/**
 * The readout's side labels name each share's denominator: each is that sex's own finishes under the time. Bare
 * ("Recorded women’s 33%, Recorded men’s 67%" beside "Under 2:00 55%") the pair added up to 100 at 2:00 and read as a
 * split of the finishes under 2:00, of which women's were 22% (post-merge review, round 3, October 31, 2026; the card
 * and the pace chart's panel name them the same way).
 */
const W = ' of recorded women’s,', M = ' of recorded men’s.';
/** A readout share in whole percent, but never "0%" or "100%" for a share that is neither (the site's "<1%" rule). */
const readPct = (share: number) => (share > 0 && share < 0.005 ? '<1%' : share < 1 && share >= 0.995 ? '>99%' : pct(share));
/** A share for a spoken label: one decimal within a point of one half (2:00's 49.6% is not "50%" beside "most from 2:15"). */
const nearHalf = (share: number) => pct(share, Math.abs(share - 0.5) < 0.01 ? 1 : 0);
/** A women's share of the recorded finishes on one side of a same-city pair. */
const womenShare = (side: { F: number; M: number }) => side.F / (side.F + side.M);
// A pair's gap in points from the two shares as the row prints them (one decimal each), so Half minus Marathon adds up
// on screen: from the unrounded shares Berlin 2016 printed 25.7%, 38.6% and +13.0 (round 4 review, October 31, 2026).
const tenths = (share: number) => Math.round(Number((share * 100).toFixed(1)) * 10);
const gapPoints = (half: number, marathon: number) => { const d = tenths(half) - tenths(marathon); return `${d < 0 ? '−' : '+'}${(Math.abs(d) / 10).toFixed(1)}`; };

/**
 * /half, "The half marathon": where half marathon finish times sit, from half finishes in verified results (field.json,
 * women.json; no scope chip). Off the chapter chain like the Top 100 charts: no rail and no reading bar. Every sentence
 * and every figure is a half nugget or a dek built with them (lib/nuggets/half.ts); the charts draw the same files. The
 * page types no number.
 * The medians were a figure larger than the headline's own share until December 22, 2026: two answers on one screen, and
 * neither said which was the page's (review round 2 of the site-ten programme).
 *
 * The reading (the share under 2:00, drawn as the filled part of a histogram of every minute, the medians one line under
 * the H1, the action row), the half's tools, then four beats: where any time
 * sits (the share under it, scrubbable), the crowd in the minute before 2:00, women the majority of finishes from 2:15,
 * and the same city's half and marathon. One All numbers fold at the foot holds every chart's table. After it, on a
 * surface of its own with its own scope and chip, how halves are paced (HalfPacing; every usable result). Then, before the
 * tables, the way to @run_with_kam on Instagram (FollowRow, December 26, 2026).
 *
 * Beat 3 and its table are drawn only while women.json publishes the band medians (at least 20 editions; 15 qualify since
 * the stamp correction, October 30, 2026, so the page has three beats and the others keep their track ids). A beat whose
 * heading falls back states nothing anywhere else either: no dek, no caption and no table reading that says a direction.
 */
export default function HalfBody() {
  const field = readHalf('field.json');
  const women = readHalf('women.json');
  const deks = halfDeks();
  const reading = getNugget('half.field'), under = getNugget('half.under'), crowd = getNugget('half.crowd');
  const roundStory = STORIES.find((st) => st.slug === 'round-numbers');
  const roundNumbers = roundStory && storyPublished(roundStory) ? roundStory : null;
  const pacing = halfPacing();
  const womenN = getNugget('half.women'), cities = getNugget('half.cities');
  const at = (s: number) => field.under.find((u) => u.s === s)!;
  const total = field.cohort.finishes;

  // The share under every whole minute from the first mark (1:15) to 3:00, from the minute histogram (finishes under
  // minute m are the tail under its first minute and every minute before m), and the scrubber's five-minute marks.
  const { lo, counts, under_lo: tail } = field.minutes;
  const first = field.under[0].s / 60, last = field.under[field.under.length - 1].s / 60;
  const curve = Array.from({ length: last - first + 1 }, (_, i) => first + i).map((m) => ({
    x: m, share: (tail + counts.slice(0, m - lo).reduce((a, b) => a + b, 0)) / total,
  }));
  const marks = field.under;
  const markIndex = (minutes: number) => marks.findIndex((u) => u.s === minutes * 60);
  const span = last - first;

  // Beat 3: the band whose median share first passes one half and stays over it, while the medians are published.
  const bands = womenBandsPublished(women);
  const cross = women.bands.findIndex((b) => b.lo_s === women.cross_s);
  const sc = women.same_city;

  const histLabel = `Half marathon finishes in each minute from ${hm(lo)} to ${hm(field.minutes.hi - 1)}: the median ${hm(Math.floor(field.quantiles.all.p50 / 60))}, ${pct(at(READING_MARK * 60).all)} under ${hm(READING_MARK)}.`;
  const numbers = [
    <Values key="under" bare id="hf-under" caption="Half finishes under each time: all, recorded women’s and recorded men’s"
      columns={[{ key: 't', label: 'Under' }, { key: 'a', label: 'All' }, { key: 'f', label: 'Women’s' }, { key: 'm', label: 'Men’s' }]}
      rows={marks.map((u) => [hm(u.s / 60), pct(u.all, 1), pct(u.F, 1), pct(u.M, 1)])} reading={markIndex(OPEN_MARK)} />,
    <Values key="crowd" bare id="hf-crowd" caption="The minute before each round time, against what the minutes around it suggest"
      columns={[{ key: 'k', label: 'Before' }, { key: 'r', label: 'Ratio' }, { key: 'b', label: 'Minute before' }, { key: 'e', label: 'Suggested' }, { key: 'a', label: 'Minute after' }, { key: 'c', label: '95% interval' }]}
      rows={field.marks.map((m) => [m.mark, ratio(m.ratio, 2), count(m.minute_before), count(m.expected_minute_before), count(m.minute_after), `${ratio(m.ratio_ci95[0], 2)} to ${ratio(m.ratio_ci95[1], 2)}`])}
      reading={field.marks.findIndex((m) => m.minutes === READING_MARK)} />,
    ...(bands ? [
      <Values key="women" bare id="hf-women" caption={`Women’s share of recorded half finishes in each band: the median of ${women.band_editions.length} editions`}
        columns={[{ key: 'b', label: 'Finish band' }, { key: 's', label: 'Women’s share' }]}
        rows={women.bands.map((b, i) => [b.hi_s === null ? `${hm(b.lo_s / 60)} and over` : b.lo_s === 0 ? `Under ${hm(b.hi_s / 60)}` : `${hm(b.lo_s / 60)} to ${hm(b.hi_s / 60 - 1)}:59`, pct(women.median_share[i], 1)])}
        reading={womenN.guard ? cross : undefined} />,
    ] : []),
    // Marathon then half, the order the dumbbell's key and every row print the pair in. Each pair's gap in points, and, while the beat's heading holds, the typical gap within a pair in the caption (the
    // dumbbell's Typical row joins the two medians, whose gap is wider than the typical pair's). Under the plain heading
    // the caption says what the columns are and states no direction (review, October 30, 2026).
    <Values key="cities" bare id="hf-cities" caption={cities.guard
      ? `Women’s share of recorded finishes, the same city and year: within a pair, the half’s share was typically ${sc.summary.diff_median_points.toFixed(1)} points higher`
      : 'Women’s share of recorded finishes, the same city and year, and the gap within each pair in points'}
      columns={[{ key: 'c', label: 'City', text: true }, { key: 'y', label: 'Year' }, { key: 'm', label: 'Marathon' }, { key: 'h', label: 'Half' }, { key: 'd', label: 'Gap, points' }]}
      rows={[...sc.pairs].sort((a, b) => a.city.localeCompare(b.city) || a.year - b.year).map((p) => [p.city, String(p.year), pct(womenShare(p.marathon), 1), pct(womenShare(p.half), 1),
        gapPoints(womenShare(p.half), womenShare(p.marathon))])} />,
    ...(pacing ? [<HalfPacingTable key="pace" />] : []),
  ];
  return (
    <HalfPage scope="verified" how="/methodology#half-field" numbers={numbers}>
      <StoryHero path={HALF_PATH} crumbs={<HalfCrumbs />} title={sentenceOf(reading)} id="finish-times" label="Finish times" stacked fallback={!reading.guard}
        dek={reading.guard ? deks.fieldUnit.replace(/ (?=\d)/g, '\u00a0') : undefined}
        instrument={(
          // One idea: the H1's share is the filled area, and the medians are one plain line under it. Until December 22,
          // 2026 the median stood over the plot as a giant figure, a second number beside the H1's.
          <>
            <FieldHistogram field={field} mark={READING_MARK} share={reading.guard ? pct(at(READING_MARK * 60).all) : null} label={histLabel} />
            <HalfActions slug="half-under-2" title={HALF_NAME} tables={tablesNote(numbers)} />
          </>
        )} />

      <HalfTools />

      {/* The dek says how to use the chart, step included (the needle stops on the published marks only), and only with
          JavaScript (Beat how; round 5 review): the recorded women's and men's shares are the readout's own side rows,
          so the dek's version of them (deks.under) would put the same two numbers twice on one screen. */}
      <Beat id="your-time" track="chapter-1" label="Your time" title={under} how={deks.slide}>
        {/* Ticks on the half hours to the scale's end (1:30, 2:00, 2:30, 3:00), evenly at every width. Until December 19,
            2026 the quarters showed wherever they fit, and at 390 px "1:15 1:30" and "2:45 3:00" crowded the two ends. */}
        <Cdf points={curve} reading={under.guard ? OPEN_MARK : undefined} axisTitle="Share of half finishes under each time" ticks={Array.from({ length: Math.floor((last - 90) / 30) + 1 }, (_, i) => 90 + i * 30).map((m) => ({ value: m, label: hm(m) }))}
          scrub={{
            label: `Half finish time, ${hm(first)} to ${hm(last)}`,
            points: {
              x: marks.map((u) => (u.s / 60 - first) / span),
              // Where the needle meets the curve, on Cdf's own scale (yScale(0, 1, { top: 0.06 })).
              dot: marks.map((u) => 1 - u.all * 0.94),
              keys: marks.map((u) => `Under ${hm(u.s / 60)}`),
              values: marks.map((u) => readPct(u.all)),
              unit: 'of half finishes',
              side: [{ label: 'Women’s', values: marks.map((u) => readPct(u.F)), after: W }, { label: 'Men’s', values: marks.map((u) => readPct(u.M)), after: M }],
              spoken: marks.map((u) => `Under ${hm(u.s / 60)}: ${readPct(u.all)} of half finishes, ${readPct(u.F)} of recorded women’s, ${readPct(u.M)} of recorded men’s`),
            },
            initial: markIndex(OPEN_MARK), detents: DETENTS.map(markIndex).filter((i) => i >= 0),
          }}
          label={`The share of half finishes under each time from ${hm(first)} to ${hm(last)}: ${pct(at(OPEN_MARK * 60).all)} under ${hm(OPEN_MARK)}, ${pct(at(READING_MARK * 60).all)} under ${hm(READING_MARK)}.`} />
      </Beat>

      <Beat id="crowd" track="chapter-2" label="Round times" title={crowd} dek={deks.crowd ?? undefined}>
        <ExtraColumns marks={field.marks} signal={crowd.guard ? READING_MARK : -1}
          label={`Finishes in the minute before each round time, over what the minutes around it suggest: ${field.marks.map((m) => `${m.mark} ${count(extraFinishes(m))}`).join(', ')}.`} />
        {/* The way on to the marathon's round times, a pointer with no figure of its own (spec 3.4), as the half story's
            line to this page is (post-merge review, round 3, October 31, 2026: a marathoner asking "is 2:00 like 4:00?"
            had no way there but the menu). */}
        {roundNumbers ? <p className="story-way arrow-line"><Link href={storyHref(roundNumbers)}><ArrowTail text="Round numbers in the marathon" /></Link></p> : null}
      </Beat>

      {bands ? (
        <Beat id="women" track="chapter-3" label="Women and men" title={womenN} dek={deks.women ?? undefined}>
          <ShareColumns bands={women.bands} shares={women.median_share} signal={womenN.guard ? cross : -1} format={(s) => pct(s)}
            label={`Women’s share of recorded half finishes by finish band, the median of ${women.band_editions.length} editions: ${women.bands.map((b, i) => `${b.label} ${nearHalf(women.median_share[i])}`).join(', ')}.`} />
        </Beat>
      ) : null}

      <Beat id="two-distances" track="chapter-4" label="Two distances" title={cities} dek={deks.cities ?? 'Races held in the same city in the same year.'}>
        {/* The first row's two marks are named on the plot ("marathon", "half") and every mark carries its own share
            beside it; until December 19, 2026 a key stood over the rows and each row printed an unlabelled pair
            ("23% · 43%") in a column at the right. While the beat's heading holds,
            the two typical shares (the dek's two medians across the pairs, worded as two) as the one signal row, as the
            share card draws it, then each city by its name alone. How many years a city's row pools is coverage, so it
            is said on /methodology#half-field only (AGENTS.md rule 15; November 4, 2026: round 2 of October 31 had put
            "6 years" under each city and "over 6 years" in the label).
            While the heading falls back (too few pairs or cities for a direction,
            October 30, 2026) the typical row and its "typically" in the label are left out with the dek: two medians
            side by side state the direction the heading withdrew (review, October 30, 2026: the row and the label
            still did). The cities stay, as a chart keeps its values. A value column sized to its pairs, and none on a
            zoomed-in screen (half.css). */}
        <div className="half-cities">
          <Dumbbell keyFirst rows={[
            ...(cities.guard ? [{ id: 'typical', label: 'Typical', a: sc.summary.marathon_median, b: sc.summary.half_median, display: `${pct(sc.summary.marathon_median)} · ${pct(sc.summary.half_median)}`, aText: pct(sc.summary.marathon_median), bText: pct(sc.summary.half_median), highlight: true }] : []),
            ...sc.cities.map((c) => ({ id: c.city, label: c.city, a: c.marathon, b: c.half, display: `${pct(c.marathon)} · ${pct(c.half)}`, aText: pct(c.marathon), bText: pct(c.half) })),
          ]}
            axisTitle="Women’s share of finishes" direct domain={[0, 0.6]} ticks={[0, 0.2, 0.4, 0.6].map((v) => ({ value: v, label: pct(v) }))} keyLabels={{ a: 'marathon', b: 'half' }}
            label={`Women’s share of recorded finishes in the same city and year, marathon then half: ${cities.guard ? `typically ${pct(sc.summary.marathon_median)} and ${pct(sc.summary.half_median)}; ` : ''}${sc.cities.map((c) => `${c.city} ${pct(c.marathon)} and ${pct(c.half)}`).join('; ')}.`} />
        </div>
      </Beat>

      {/* The last finding before the page's tables (December 22, 2026, round 3: it stood under them, so "Tables 4" and the
          methods link came in the middle of the page and a second table fold after them). */}
      <HalfPacing />
      <FollowRow ruled />
    </HalfPage>
  );
}
