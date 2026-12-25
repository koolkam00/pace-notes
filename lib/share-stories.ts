/**
 * What a story's share card says and draws (the site-ten spec, section 6). A card is read alone, in a message, so each
 * story has a sentence written for it: it begins where the figure stops and explains the page's own terms ("held nearly
 * the same pace or slowed only a little late on", not "were Gentle faders or Metronomes"). The figure stays the page's
 * nugget's, the card stands under the same guard (lib/share-card.ts returns no card while it fails), every number comes
 * from the nugget's values, and a reading from linked records says "linked by name".
 *
 * The drawing is the story's own chart as a chart spec: few marks, each named directly, the reading in the signal and
 * its comparison in ink. No square grid stands in for a share; the one grid left counts 53 real races.
 */
import { readInsight } from './insights-server';
import type { Archetypes, Courses, Demographics, FinishTimes, Kick, Positions } from './insights';
import { readLinked } from './linked-server';
import type { LinkedAge, LinkedBests } from './nuggets/linked';
import { readHalf } from './half-server';
import type { ChartSpec, Tone } from './charts/spec';
import type { Nugget } from './nuggets/types';
import type { CardWide, ShareArt, ShareFigure } from './share-card';
import { shortRace } from '@/lib/race-names';

export type StoryCard = { sentence: string; art: ShareArt; /** Two figures side by side, each with its own name ("21% women", "45% men"). */ figure?: ShareFigure; second?: ShareFigure; wide?: CardWide };

const chart = (label: string, spec: ChartSpec): ShareArt => ({ kind: 'chart', label, spec });
const v = (n: Nugget, key: string) => Number(n.values[key]);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const minutes = (from: number, to: number, step: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => (from + i * step) * 60);

export const STORY_CARD: Record<string, (nugget: Nugget) => StoryCard> = {
  'pacing-types': (n) => {
    const { archetypes } = readInsight<Archetypes>('archetypes.json');
    const lit = [String(n.values.first), String(n.values.second)];
    const line = (name: string) => archetypes.find((a) => a.name === name)!.profile.map((p, i) => [i, p / 100] as [number, number]);
    return {
      sentence: `of finishes ${n.key}.`,
      art: chart('Pace through the race for the six pacing types, against each finish’s own average pace', {
        form: 'lines',
        series: [
          ...archetypes.filter((a) => !lit.includes(a.name)).map((a) => ({ label: a.name, points: line(a.name), tone: 'quiet' as Tone, labelAt: 'none' as const })),
          ...lit.map((name) => ({ label: name, points: line(name), tone: 'signal' as Tone, labelAt: 'none' as const })),
        ],
        x: { min: 0, max: 8, fmt: 'int', cats: ['0–5K', '', '', '', '20–25K', '', '', '', 'Finish'], ticks: [0, 4, 8] },
        y: { min: -0.2, max: 0.45, fmt: 'dpct', ticks: [0, 0.2, 0.4] },
        notes: [{ x: 7, y: 0.415, text: 'the other four', tone: 'quiet', anchor: 'end', dx: -10, dy: 4 }, { x: 0, y: 0.4, text: 'slower', tone: 'quiet', anchor: 'start', dx: 4, dy: -5 }, { x: 8, y: -0.09, text: 'these finishes', tone: 'signal', anchor: 'end', dy: 6 }],
      }),
    };
  },
  'round-numbers': (n) => {
    const { histogram, expected_curve } = readInsight<FinishTimes>('finish-times.json');
    const at = v(n, 'minutes'), top = v(n, 'n');
    const bins = histogram.filter((h) => h.minute >= at - 10 && h.minute < at + 10);
    return {
      sentence: `as many finishes as expected in the minute before ${n.values.mark}.`,
      art: chart(`Finishes in each minute around ${n.values.mark}`, {
        form: 'histogram',
        bins: bins.map((h) => ({ x0: h.minute * 60, x1: (h.minute + 1) * 60, v: h.all, tone: h.minute === at - 1 ? 'signal' as const : 'quiet' as const })),
        x: { min: (at - 10) * 60, max: (at + 10) * 60, fmt: 'hm', ticks: minutes(at - 10, at + 10, 10) },
        y: { min: 0, max: Math.max(...bins.map((h) => h.all)) * 1.12, fmt: 'count', ticks: [] },
        notes: [{ x: (at - 0.5) * 60, y: top, text: '{v} finishes', value: top, fmt: 'count', tone: 'signal', dy: -10 }, { x: at * 60, y: v(n, 'expected'), text: 'expected {v}', value: v(n, 'expected'), fmt: 'count', tone: 'ink', anchor: 'start', dx: 6, dy: -34 }],
        // The smooth count the figure is measured against, over every bar.
        overlay: { points: expected_curve.filter((c) => c.minute >= at - 10 && c.minute < at + 10).map((c) => [(c.minute + 0.5) * 60, c.expected]), tone: 'ink', solid: true },
      }),
    };
  },
  'race-replay': (n) => {
    const replay = readInsight<{ editions: { slug: string; finishes: number; moments?: { not_past_20_at_first: number; past_30_at_first: number } }[] }>('replay.json');
    const e = replay.editions.find((x) => x.slug === n.values.slug)!, m = e.moments!;
    const rows = [
      { label: 'Not at 20K yet', value: m.not_past_20_at_first / e.finishes, tone: 'signal' as Tone },
      { label: '20K to 30K', value: (e.finishes - m.not_past_20_at_first - m.past_30_at_first) / e.finishes, tone: 'ink2' as Tone },
      { label: 'Past 30K', value: m.past_30_at_first / e.finishes, tone: 'ink2' as Tone },
    ];
    return {
      sentence: `of ${shortRace(String(n.values.city))} ${n.values.year}’s field had not reached 20K when the first runner finished.`,
      art: chart('Where the field was when the first runner finished', { form: 'bars', rows, x: { min: 0, max: 0.6, fmt: 'share' }, fmt: 'share' }),
    };
  },
  places: (n) => {
    const { coin_flip } = readInsight<Positions>('positions.json');
    const step = v(n, 'step_s'), at = v(n, 'gap_lo_s'), cut = 600;
    const points = (mat: '30' | '40') => coin_flip[mat].filter((c) => c.gap_lo_s < cut).map((c) => [c.gap_lo_s + step / 2, c.share] as [number, number]);
    return {
      sentence: `of finishes ${at} to ${at + step} seconds behind another at 30K were ahead of it at the line.`,
      art: chart('Share of finishes that ended ahead, by how far behind they were at 30K and at 40K', {
        form: 'lines',
        series: [{ label: 'at 40K', points: points('40'), tone: 'ink', labelAt: 'none' }, { label: 'at 30K', points: points('30'), tone: 'signal', labelAt: 'none' }],
        x: { min: 0, max: cut, fmt: 'mins', ticks: [0, 300, 600], title: 'Behind by' },
        y: { min: 0, max: 0.5, fmt: 'share', ticks: [0, 0.5] },
        notes: [
          { x: at + step / 2, y: v(n, 'at30'), text: `30K: {v}`, value: v(n, 'at30'), fmt: 'share', tone: 'signal', anchor: 'start', dx: 9, dy: -3 },
          { x: at + step / 2, y: v(n, 'at40'), text: `40K: {v}`, value: v(n, 'at40'), fmt: 'share', tone: 'ink', anchor: 'start', dx: 9, dy: 8 },
        ],
      }),
    };
  },
  // The page's own chart (components/story/bodies/KickBody.tsx): the minutes later at every pace through 20K, and the
  // figure as the one orange line across them. Until December 23, 2026 the card drew two finish times a row whose
  // printed gaps (16, 18, 21 and 23 minutes) contradicted the 20 over them (the site-ten review, round 4).
  'final-kick': (n) => {
    const { cost } = readInsight<Kick>('kick.json');
    const bands = cost.bands.filter((b) => b.slowdown_n >= 100 && b.other_n >= 100), half = (bands[1].lo_min - bands[0].lo_min) / 2;
    const points = bands.map((b) => [(b.lo_min + half) * 60, b.slowdown_finish_s - b.other_finish_s] as [number, number]);
    const all = v(n, 'median_gap_s'), top = Math.max(600, Math.ceil(Math.max(...points.map((p) => p[1])) / 600) * 600);
    const x = { min: points[0][0], max: points[points.length - 1][0] };
    const byGap = [...points].sort((a, b) => a[1] - b[1]), ends = [byGap[0], byGap[byGap.length - 1]];
    return {
      sentence: 'later at the finish with a sustained slowdown than without one, after the same pace through 20K.',
      art: chart('Minutes later at the finish after a sustained slowdown, by the pace held through 20K, and across every pace', {
        form: 'lines',
        series: [{ label: 'Minutes later', points, tone: 'ink', area: true, labelAt: 'none' }, ...ends.map((p) => ({ label: 'End of the range', points: [p], tone: 'ink' as const, labelAt: 'none' as const, dots: true }))],
        x: { ...x, fmt: 'hm', ticks: [10800, 14400, 18000, 21600].filter((t) => t >= x.min && t <= x.max), title: 'Pace through 20K, as a finish time' },
        y: { min: 0, max: top, fmt: 'mins', ticks: Array.from({ length: top / 600 + 1 }, (_, i) => i * 600).filter((t) => Math.abs(t - all) > 120) },
        // The range's two ends, each on its own point, as on the page.
        notes: ends.map(([px, py], i) => ({ x: px, y: py, text: `+${Math.round(py / 60)}`, tone: 'ink' as 'ink' | 'signal', anchor: i ? 'middle' as 'middle' | 'end' : 'start' as 'middle' | 'end' | 'start', dx: i ? 0 : 6, dy: i ? -10 : 18 }))
          // The line's name stands under it at the right, where the curve is above it.
          .concat([{ x: x.max, y: all, text: `+${Math.round(all / 60)} min overall`, tone: 'signal', anchor: 'end', dx: -4, dy: 17 }]),
        refs: [{ axis: 'y', value: all, tone: 'signal' }],
      }),
      wide: { xTitle: 'Pace through 20K' },
    };
  },
  'who-holds-pace': (n) => {
    const { bands } = readInsight<Demographics>('demographics.json');
    const series = (key: 'women_slowdown' | 'men_slowdown') => bands.map((b) => [(b.lo_min + 5) * 60, b[key]] as [number, number]);
    return {
      figure: { big: pct(v(n, 'women')), small: 'women' }, second: { big: pct(v(n, 'men')), small: 'men' },
      sentence: 'had a sustained slowdown, at the same finish times.',
      art: chart('Share of women’s and men’s finishes with a sustained slowdown, by finish time', {
        form: 'lines',
        series: [{ label: 'Men', points: series('men_slowdown'), tone: 'ink' }, { label: 'Women', points: series('women_slowdown'), tone: 'signal' }],
        x: { min: 7200, max: 21600, fmt: 'hm', ticks: [10800, 14400, 18000], title: 'Finish time' },
        y: { min: 0, max: 0.75, fmt: 'share', ticks: [0, 0.25, 0.5, 0.75] },
      }),
    };
  },
  courses: (n) => ({
    sentence: 'of race editions could be matched to the right course from their pacing alone.',
    art: chart('Editions matched to the right course, from pacing and by chance', {
      form: 'bars', rows: [{ label: 'From pacing', value: v(n, 'share'), tone: 'signal' }, { label: 'By chance', value: v(n, 'chance'), tone: 'ink2' }], x: { min: 0, max: 0.75, fmt: 'share' }, fmt: 'share',
    }),
  }),
  'race-morning': () => {
    const { pairs } = readInsight<Courses>('courses.json').weather;
    const points = pairs.list.map((p) => ({ x: p.hot_temp - p.cool_temp, y: p.hot_slowdown - p.cool_slowdown, tone: (p.hotter_slowed_more ? 'signal' : 'ink') as Tone, r: 3 }));
    return {
      sentence: 'pairs of editions of one course had more sustained slowdowns in the warmer year.',
      art: chart('Each pair of editions: how much warmer one started, and the change in its sustained slowdown share', {
        form: 'scatter', points,
        x: { min: Math.min(...points.map((p) => p.x)), max: Math.max(...points.map((p) => p.x)), fmt: 'dtemp', ticks: [50 / 9, 100 / 9, 150 / 9], title: 'Warmer at the start by' },
        y: { min: Math.min(...points.map((p) => p.y)), max: Math.max(...points.map((p) => p.y)), fmt: 'dpts', ticks: [] }, refs: [{ axis: 'y', value: 0, tone: 'quiet' }],
        notes: [
          { x: Math.max(...points.map((p) => p.x)), y: Math.max(...points.map((p) => p.y)), text: 'more in the warmer year', tone: 'signal', anchor: 'end', dy: -8 },
          { x: 150 / 9, y: 0, text: 'fewer', tone: 'ink', anchor: 'middle', dy: 24 },
        ],
      }),
    };
  },
  'fast-and-slow-years': (n) => ({
    sentence: 'of the race years compared were clearly fast or slow against the same race’s other years, in records linked by name.',
    art: chart('Race years by reading', {
      form: 'bars', x: { min: 0, max: Math.max(v(n, 'no_verdict'), v(n, 'fast')), fmt: 'count' }, fmt: 'count',
      rows: [{ label: 'Fast', value: v(n, 'fast'), tone: 'signal' }, { label: 'Slow', value: v(n, 'slow'), tone: 'signal' }, { label: 'Usual', value: v(n, 'usual'), tone: 'ink2' }, { label: 'Not clear', value: v(n, 'no_verdict'), tone: 'quiet' }],
    }),
  }),
  'race-to-race': (n) => ({
    sentence: 'races had faster finishes than other races of the same years, in records linked by name.',
    art: { kind: 'units', cols: 9, parts: [
      { n: v(n, 'faster'), tone: 'signal', label: 'faster' }, { n: v(n, 'slower'), tone: 'ink', label: 'slower' },
      { n: v(n, 'about_the_same') + v(n, 'no_verdict'), tone: 'quiet', label: 'about the same or not clear' },
    ] },
  }),
  'recorded-bests': (n) => {
    const { by_recorded_attempt } = readLinked<LinkedBests>('bests.json').data;
    const rows = by_recorded_attempt.filter((r) => r.recorded_attempt <= 10), at = v(n, 'from_attempt');
    return {
      sentence: `of ${at === 5 ? 'fifth' : `${at}th`} recorded marathons were a recorded best, against ${pct(v(n, 'shuffled'))} in random order, in records linked by name.`,
      art: chart('Share of recorded marathons that were a recorded best, by attempt', {
        form: 'lines',
        series: [
          { label: 'in random order', points: rows.map((r) => [r.recorded_attempt, r.shuffled_share]), tone: 'ink', dash: true, labelAt: 'none' },
          { label: 'recorded', points: rows.map((r) => [r.recorded_attempt, r.share]), tone: 'signal', dots: true, labelAt: 'none' },
        ],
        x: { min: 2, max: 10, fmt: 'int', ticks: [2, 5, 10], title: 'Recorded marathon number' },
        y: { min: 0, max: 0.6, fmt: 'share', ticks: [0, 0.6] },
        notes: [
          { x: 7, y: rows.find((r) => r.recorded_attempt === 7)!.shuffled_share, text: 'in random order', tone: 'ink', anchor: 'start', dx: 2, dy: -14 },
          { x: 5, y: v(n, 'share'), text: '{v}', value: v(n, 'share'), fmt: 'share', tone: 'signal', anchor: 'end', dx: -4, dy: 20 },
        ],
      }),
    };
  },
  'getting-older': (n) => {
    // Only the ages the page states a rate for: a band without a verdict has no dot on its card either (December 25, 2026:
    // the ages 18 to 24 lost theirs on the new release; the page left them out and this card still drew them).
    const bands = readLinked<LinkedAge>('age.json').data.bands.filter((b) => b.verdict === 'stated');
    const points = bands.map((b) => [(b.age_from + Math.min(b.age_to, b.age_from + 4)) / 2, b.median_pct_per_year / 100] as [number, number]);
    const at = (v(n, 'age_from') + v(n, 'age_to')) / 2;
    return {
      figure: { big: `${n.figure!.value}${(n.figure!.unit ?? '').trim()}`, small: 'slower' },
      sentence: 'each year: the typical next marathon at ages 50 to 54, in records linked by name.',
      art: chart('How much slower a year the next recorded marathon was, by age', {
        form: 'lines',
        series: [{ label: 'All ages', points, tone: 'ink', dots: true, labelAt: 'none' }, { label: 'Ages 50 to 54', points: points.filter(([x]) => x === at), tone: 'signal', dots: true, labelAt: 'none' }],
        x: { min: points[0][0] - 1, max: points[points.length - 1][0] + 1, fmt: 'int', ticks: [30, 50, 70], title: 'Age' },
        y: { min: -0.015, max: 0.03, fmt: 'dpct', ticks: [0, 0.01, 0.02] },
        notes: [{ x: at, y: v(n, 'median_pct') / 100, text: 'ages 50 to 54', tone: 'signal', anchor: 'end', dx: -6, dy: -10 }],
      }),
    };
  },
  'half-to-full': () => {
    const { under_double_plus_min: under } = readHalf('linked.json').overall;
    const steps = [0, 10, 20, 30, 40];
    return {
      sentence: 'of marathons came in under double the half marathon before them, in records linked by name.',
      art: chart('Marathons under double the half before them, and under double plus 10 to 40 minutes', {
        form: 'bars', x: { min: 0, max: 1, fmt: 'share' }, fmt: 'share',
        rows: steps.map((m) => ({ label: m ? `+ ${m} min` : 'Under double', value: under[String(m) as keyof typeof under], tone: (m ? 'ink2' : 'signal') as Tone })),
      }),
    };
  },
};
