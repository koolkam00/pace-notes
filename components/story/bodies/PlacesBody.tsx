import type { Positions } from '@/lib/insights';
import { readInsight } from '@/lib/insights-server';
import { STORIES } from '@/lib/stories';
import { getNugget } from '@/lib/nuggets';
import { ms, pct } from '@/lib/nuggets/format';
import LineProfile from '@/components/viz/LineProfile';
import PlaceShift from '../charts/PlaceShift';
import Values from '@/components/ui/Values';
import { Beat, Say, StoryHero, StoryPage } from '../StoryPage';

const PATH = '/stories/places';
const MINUS = '−';
const signed = (v: number, digits = 1) => `${v > 0 ? '+' : v < 0 ? MINUS : ''}${Math.abs(v).toFixed(digits)}`;

/**
 * Pass or be passed (the redesign spec, section 7.6, under section 00): the reading (a minute back at 30K against the
 * same gap at 40K), then three beats: how far back at 30K matched a minute back at 40K (the gap scrubbed from both
 * mats), how much slowing after 30K still gained places, and big drops against big gains after 30K as two bars on
 * one scale. The women-against-men editions are cut (chapter 07
 * is about recorded gender); every band and crossing comes from positions.json.
 */
export default function PlacesBody() {
  const data = readInsight<Positions>('positions.json');
  const story = STORIES.find((s) => s.slug === 'places')!;
  const gap = getNugget('places.gap'), coin = getNugget('places.coin'), breakeven = getNugget('places.breakeven'), shuffle = getNugget('places.shuffle');

  // The gap behind, from 0 to past the band places.coin names, from 30K and from 40K (the same 30-second bands at both mats).
  const r30 = data.coin_flip['30'].filter((r) => r.gap_lo_s < Math.max(300, Number(coin.values.gap30_s) + 60 || 0));
  const step = Number(gap.values.step_s) || 30;
  const r40 = new Map(data.coin_flip['40'].map((r) => [r.gap_lo_s, r.share]));
  const gx = r30.map((r) => r.gap_lo_s + step / 2);
  const g40 = r30.map((r) => r40.get(r.gap_lo_s) ?? NaN);
  // The beat opens on the 30K band places.coin names (as often as a minute back at 40K); the minute back at 40K is ringed.
  const farBand = Math.max(0, r30.findIndex((r) => r.gap_lo_s === coin.values.gap30_s));
  const minuteBand = Math.max(0, r30.findIndex((r) => r.gap_lo_s === coin.values.gap40_s));
  const span = [0, r30[r30.length - 1].gap_lo_s + step] as [number, number];

  // Break-even: the 30–40K pace against a finish's own 5–20K pace, from 10% quicker to 40% slower.
  const be = data.breakeven.filter((b) => b.x >= -11 && b.x <= 41);
  const crossing = Number(breakeven.values.crossing);
  // The headline's pace: the bin nearest the rounded crossing, so the readout opens on the figure the H2 names.
  const beAt = be.reduce((best, b, i) => (Math.abs(b.x - Math.round(crossing)) < Math.abs(be[best].x - Math.round(crossing)) ? i : best), 0);
  const beTop = Math.ceil(Math.max(...be.map((b) => b.median)) / 5) * 5, beBottom = Math.floor(Math.min(...be.map((b) => b.median)) / 5) * 5;
  const slower = (x: number) => (x < 0 ? `${Math.abs(x)}% quicker` : `${x}% slower`);
  /** Median places per 100 of the field after 30K, signed and whole ("−2 places per 100"), short enough for the readout's
   *  one line at 320 px. Under one place it keeps the table's decimal ("+0.3 places per 100" at 15% slower), so a pace
   *  just short of break-even never reads as no change. */
  const placesPer100 = (m: number) => {
    if (Math.abs(m) < 0.05) return 'No change in places';
    const whole = Math.abs(m) >= 0.95;
    return `${signed(m, whole ? 0 : 1)} place${whole && Math.round(Math.abs(m)) === 1 ? '' : 's'} per 100`;
  };


  return (
    <StoryPage path={PATH} numbers={[
      <Values key="pl-gap" bare id="pl-gap" caption="Beat the runner ahead to the line, by the gap behind"
        columns={[{ key: 'g', label: 'Behind by' }, { key: 'a', label: 'From 30K' }, { key: 'b', label: 'From 40K' }]}
        rows={r30.map((r, i) => [`${ms(r.gap_lo_s)}–${ms(r.gap_lo_s + step)}`, pct(r.share), pct(g40[i])])} reading={farBand} />,
      <Values key="pl-breakeven" bare id="pl-breakeven" caption="Median places gained per 100 after 30K, and the share that moved up, by 30–40K pace"
        columns={[{ key: 'x', label: '30–40K pace' }, { key: 'm', label: 'Places per 100' }, { key: 'g', label: 'Moved up' }]}
        rows={be.map((b) => [slower(b.x), signed(b.median), pct(b.gained)])} reading={beAt} />,
      <Values key="pl-tail" bare id="pl-tail" caption="Share of finishes by places gained per 100 after 30K"
        columns={[{ key: 'p', label: 'Places per 100' }, { key: 's', label: 'Share of finishes' }]}
        // Each row is a one-place bin from its lower edge up to the next (the builder's [lo, lo + 1), clipped at −30 and
        // +15), so it is labelled as that range (October 22, 2026: '−10' held losses of 9 to 10 places and '0' the gains
        // under one, so neither side added up to the shares above the table).
        rows={data.histogram.map((h) => [h.lo <= -30 ? 'More than 29 lost' : h.lo >= 14 ? '+14 or more' : `${signed(h.lo, 0)} to ${signed(h.lo + 1, 0)}`, pct(h.share, 1)])} />,
    ]}>
      {/* The H1 says the comparison (twice as often), so the reading is the figure and what it counts, and the ruler
          draws the H1: the same gap from 30K (the figure's dot) against from 40K, on a scale that ends at a coin flip.
          With no figure, the sentence stands in. */}
      <StoryHero path={PATH} title={story.heading ?? story.title}
        figure={gap.figure ? { ...gap.figure } : undefined} unitLine={gap.figure ? gap.key : undefined} fallback={!gap.guard}
        sentence={gap.figure ? undefined : <Say nugget={gap} />}
        instrument={Number.isFinite(Number(gap.values.at30)) && Number.isFinite(Number(gap.values.at40)) ? (
          <PlaceShift
            rows={[
              { id: 'at30', label: 'From 30K', share: Number(gap.values.at30), display: pct(Number(gap.values.at30)), tone: gap.guard ? 'signal' : 'ink' },
              { id: 'at40', label: 'From 40K', share: Number(gap.values.at40), display: pct(Number(gap.values.at40)), tone: 'ink' },
            ]}
            label={`Beat the runner ahead to the line from the same gap: ${pct(Number(gap.values.at30))} from 30K, ${pct(Number(gap.values.at40))} from 40K.`} />
        ) : undefined} />

      <Beat id="gap" track="chapter-1" label="How far back" title={coin} className={coin.guard ? 'pl-pair' : undefined}
        dek="How often a finish beat the runner ahead to the line, by how far back it was.">
        <LineProfile x={gx} xDomain={span} yDomain={[0, 0.55]}
          // The H2's equality drawn: the 30K band (signal, under the needle) level with a minute back at 40K (a small ink
          // dot), joined at that level. The 30K line is the subject in ink; the 40K line is the quiet comparison. Once
          // the needle leaves the H2's band, the pair, its connector and the 40K row of the readout step back (story.css),
          // so the readout and the marks never describe two different comparisons.
          layers={[{ id: 'gap', label: 'Beat the runner ahead', series: [{ id: '40', values: g40, tone: 'quiet' }, { id: '30', values: r30.map((r) => r.share) }],
            points: coin.guard ? [{ x: gx[minuteBand], y: g40[minuteBand], kind: 'compare' }, { x: gx[farBand], y: r30[farBand].share, kind: 'reading' }] : [],
            links: coin.guard ? [{ x0: gx[minuteBand], x1: gx[farBand], y: g40[minuteBand] }] : [],
            labels: [
              // Both lines named in the open middle, clear of the needle at the far band.
              { x: gx[Math.min(gx.length - 1, 4)], y: r30[Math.min(gx.length - 1, 4)].share, text: 'From 30K', tone: 'ink', priority: 3, prefer: 'above' },
              { x: gx[Math.min(gx.length - 1, 6)], y: g40[Math.min(g40.length - 1, 6)], text: 'From 40K', tone: 'quiet', priority: 2, prefer: 'above' },
            ] }]}
          refs={[{ value: 0.5, label: 'A coin flip', dashed: true }]}
          xTicks={[0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600].filter((s) => s <= span[1] && (span[1] <= 300 || s % 120 === 0)).map((s) => ({ value: s, label: s ? `${s / 60} min` : '0' }))}
          yTicks={[{ value: 0.5, label: '50%' }]}
          axisTitle={{ start: 'Close behind', end: 'Further back' }}
          scrub={{ label: 'Gap behind at the mat',
            points: { x: gx.map((v) => (v - span[0]) / (span[1] - span[0])), keys: r30.map((r) => `${ms(r.gap_lo_s)}–${ms(r.gap_lo_s + step)} behind at 30K, beat the runner ahead`),
              values: r30.map((r) => pct(r.share)),
              // At the H2's band the side value is its comparison (a minute back at 40K); scrubbed away, the same row reads
              // the 40K line at the needle's gap (story.css shows one of the two), so the readout never leaves a gap.
              side: coin.guard
                ? [{ label: `${ms(Number(coin.values.gap40_s))}–${ms(Number(coin.values.gap40_s) + step)} behind at 40K`, values: r30.map(() => pct(Number(coin.values.at40))) }, { label: 'From 40K, same gap', values: g40.map((v) => pct(v)) }]
                : [{ label: 'From 40K, same gap', values: g40.map((v) => pct(v)) }] },
            initial: coin.guard ? farBand : minuteBand, detents: [...new Set([minuteBand, farBand])], follow: '30' }}
          label={`How often a trailing finish beat the runner ahead to the line, by how far behind it was, from 30K and from 40K: ${pct(r30[farBand].share)} from ${ms(r30[farBand].gap_lo_s)} back at 30K, ${pct(g40[minuteBand])} from ${ms(r30[minuteBand].gap_lo_s)} back at 40K.`} />
      </Beat>

      <Beat id="break-even" track="chapter-2" label="Slowing and still gaining" title={breakeven} dek="Pace from 30K to 40K, against the finish’s own 5–20K pace.">
        <LineProfile x={be.map((b) => b.x)} xDomain={[be[0].x, be[be.length - 1].x]} yDomain={[beBottom, beTop]}
          // The side that still gained places in the sand wash, so orange stays the needle's and its crossing's (round 5).
          layers={[{ id: 'be', label: 'Places', series: [{ id: 'median', values: be.map((b) => b.median), fillAbove: 0, fillTone: 'quiet' }],
            points: [{ x: be[beAt].x, y: be[beAt].median, kind: 'reading' }] }]}
          refs={[{ value: 0, label: 'No places gained' }]}
          // Even pace always shows; a slower tick near the needle's opening crossing is left out, so the eye never reads
          // "20%" under a needle at the H2's 17%.
          xTicks={[0, 20, 40].filter((v) => v >= be[0].x && v <= be[be.length - 1].x && (v === 0 || Math.abs(v - be[beAt].x) > 6)).map((v) => ({ value: v, label: v === 0 ? 'Even' : `${v}% slower`, priority: v === 0 ? 3 : 1 }))}
          // The top of the scale only: a gridline at the bottom of the domain would double the axis rule.
          yTicks={[{ value: beTop, label: `+${beTop} per 100 runners` }]}
          // The key always names where the needle is. It opens on the H2's point, the break-even pace, as its value
          // ("17% slower", against 5–20K in the key); scrubbed away, the key is the pace and the value what it did to places
          // (round 6: "30–40K pace: no places gained" glued two clauses and never said "break-even").
          scrub={{ label: '30–40K pace against the 5–20K pace',
            points: { x: be.map((b) => (b.x - be[0].x) / (be[be.length - 1].x - be[0].x)),
              keys: be.map((b, i) => (i === beAt ? 'Break-even 30–40K pace, against 5–20K' : b.x === 0 ? 'At even pace' : `At ${slower(b.x)}`)),
              values: be.map((b, i) => (i === beAt ? (b.x === 0 ? 'Even' : slower(b.x)) : placesPer100(b.median))) },
            initial: beAt, detents: [beAt], follow: 'median' }}
          label={`Median places gained per 100 of the field after 30K, by 30–40K pace against the 5–20K pace; the line crosses zero near ${Math.round(crossing)}% slower.`} />
      </Beat>

      {/* The H2's "3 to 1" as length: two bars on one scale, big drops (its subject, the one orange mark) against big
          gains (ink), each with its share at its end. The dek names the unit once. */}
      <Beat id="shuffle" track="chapter-3" label="Up and down" title={shuffle} aliases={['gains', 'women']}
        dek="Finishes that moved 10 or more places per 100 runners in their race, from 30K to the line.">
        <PlaceShift
          rows={[
            { id: 'lost10', label: 'Dropped 10+ places', share: data.sinker_share, display: pct(data.sinker_share, 1), tone: 'signal' },
            { id: 'gained10', label: 'Gained 10+ places', share: data.surger_share, display: pct(data.surger_share, 1), tone: 'ink' },
          ]}
          label={`Places gained or lost per 100 of the field from 30K to the finish: ${pct(data.sinker_share, 1)} lost 10 or more, ${pct(data.surger_share, 1)} gained 10 or more (${pct(data.gained_share)} moved up at all).`} />
      </Beat>
    </StoryPage>
  );
}
