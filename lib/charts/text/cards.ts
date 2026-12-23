/**
 * The words of the Top 100 charts' share cards (the site-ten spec, section 6): the figure, then a sentence that begins
 * where the figure stops and never says it again ("1.73×" / "as many finishes in the minute before 3:00 as in the
 * minute after."). A card is read alone, small, in a message, so its sentence is shorter and plainer than the page's
 * takeaway, but it says no more than the takeaway does: it is used only while the takeaway's guard holds, every number
 * in it comes from the chart's values through the same formats, and scripts/verify-share.cjs fails a sentence that
 * repeats its figure or holds a number the takeaway does not. It has one subject and one comparison: a second clause
 * ("After none, 15%") goes where the drawing shows the same number (the site-ten review, round 4, December 23, 2026).
 *
 * `figure` replaces the takeaway's accent where the accent is a phrase that cannot stand alone on a card. A chart with
 * no entry here opens its takeaway on the accent, and the card prints the rest of it (lib/share-card.ts).
 */
import { count, countWord, pct, ratio, time } from '@/lib/nuggets/format';
import type { ChartSpec, Note } from '../spec';
import type { CardWide, ShareFigure } from '@/lib/share-card';

type V = Record<string, number | string>;
export type ChartCardWords = {
  figure?: ShareFigure; sentence: string; wide?: CardWide;
  /** What both of the card's drawings change from the page's: shorter row names, a note left out or moved clear of a mark. */
  plot?: (spec: ChartSpec) => ChartSpec;
};

const n = (v: number | string) => Number(v);
const mins = (s: number | string) => Math.round(Math.abs(n(s)) / 60);
const hm = (s: number | string) => time(n(s), 'h:mm');
const big = (text: string, small?: string): ShareFigure => ({ big: text, ...(small ? { small } : {}) });
/** "2 min 13 s", as the takeaway of chart 50 writes a gap. */
const gap = (s: number | string) => { const t = Math.round(Math.abs(n(s))), m = Math.floor(t / 60); return m ? `${m} min ${t % 60}\u00a0s` : `${t} seconds`; };
const six = (v: V) => `in the ${countWord(n(v.races_n))} races compared`;

/** The spec with its notes rewritten (a note mapped to null goes). */
const notes = (say: (n: Note, i: number) => Note | null) => (spec: ChartSpec): ChartSpec => ({ ...spec, notes: spec.notes?.flatMap((note, i) => say(note, i) ?? []) }) as ChartSpec;

export const CHART_CARD_TEXT: Record<string, (v: V) => ChartCardWords> = {
  // Finish times
  // `mark`: another of the marks the page lets a reader pick (lib/share-card.ts markShareCards); the chart's own is 3:00.
  'minute-before-the-hour': (v) => ({ sentence: `as many finishes in the minute before ${v.mark ?? '3:00'} as in the minute after.` }),
  'shared-second': (v) => ({ sentence: `of finishes in fields of ${count(n(v.big_min))}+ shared their exact recorded second with another.` }),
  'seconds-before-the-mark': () => ({ sentence: 'finishes in the last ten seconds before 3:00 than in the first ten seconds of 2:59.' }),
  'a-year-apart': (v) => ({ sentence: `of finishes came within ${mins(v.tol)} minutes of the one about a year before, in records linked by name.`, wide: { notes: [0], xTitle: '← quicker · slower →' },
    // The second value stands a line lower, clear of the first.
    plot: notes((note, i) => (i === 1 ? { ...note, y: 0.044 } : note)) }),
  'ten-minutes-many-places': (v) => ({ sentence: `of every ${count(n(v.scale))} finishes in a big field came in the ten minutes around 4:00. Around 2:30, just ${count(n(v.w230))}.` }),
  'same-four-hours-different-place': (v) => ({ sentence: `of Washington’s finishes were behind a 4:00. In Valencia, only ${pct(n(v.val))} were.` }),
  'only-1-in-20-under-3': (v) => ({ sentence: `of finishes came in under 3:00, and another ${pct(n(v.sub3to4))} under 4:00.` }),
  'men-bunch-at-round-marks': (v) => ({ sentence: `as many men’s finishes in the minute before 3:00 as in the minute after. For women’s, ${ratio(n(v.women), 2)}.`, wide: { xTitle: 'minute before over minute after' } }),
  'long-back-of-the-field': (v) => ({ sentence: `behind the median: the slowest 1% of a typical edition. The quickest 1% were ${mins(v.front)} minutes ahead.` }),
  'kick-just-under-the-mark': (v) => ({ sentence: `of 2:59 finishes ran 40K to the finish quicker than 35–40K, against ${pct(n(v.b))} of 3:00 finishes.`, wide: { notes: [0, 3], yTicks: [0.5, 0.8] } }),
  'even-ten-minute-marks': () => ({ sentence: 'as sharp a drop in finishes across marks like 3:10 as across the minutes nearby.', wide: { xTitle: 'drop across the mark' },
    // The mark's name sat on its own dots.
    plot: notes((note) => (note.mark ? note : null)) }),
  'fields-stretching-out': (v) => ({ sentence: `added to the spread of Berlin’s middle 80% of finishes. All ${n(v.races)} races compared spread out.` }),
  'quick-double-mostly-slower': (v) => ({ sentence: 'of second marathons within 3 weeks were quicker: pairs under 3:30, in records linked by name.', wide: { xTitle: 'second finish quicker' } }),

  // Pacing
  'same-20k-different-finish': (v) => ({ sentence: `at the finish after a first 5K ${pct(n(v.cut))}+ quicker than the pace to 20K that followed, on the same 20K split.` }),
  'second-20k-rarely-quicker': () => ({ sentence: 'of finishes ran the second 20K quicker than the first.' }),
  'two-ways-to-run-359': () => ({ sentence: 'than their own average pace for the first 15K: finishes of 3:59 with a sustained slowdown.', wide: { yTitle: 'slower', notes: [] },
    // A band under the lowest point holds its label, clear of the axis.
    plot: (spec) => (spec.form === 'lines' ? { ...spec, y: { ...spec.y, min: -0.26 } } : spec) }),
  'rarely-back-to-early-pace': (v) => ({ sentence: `of sustained slowdowns that began before 35K had a later 5K within ${pct(n(v.thr))} of the early pace.` }),
  'bigger-fade-later-finish': (v) => ({ sentence: `over 35–40K than over 5–20K: the median ${hm(v.slow_lo)}–${hm(n(v.slow_lo) + n(v.band))} finish. For ${hm(v.fast_lo)}–${hm(n(v.fast_lo) + n(v.band))}, ${pct(n(v.fast))}.`, wide: { colTitle: 'against 5–20K pace' } }),
  // The figure is a share of one gap, so the small card draws that gap as one bar; the page's nine rows stay on the tall one.
  'where-the-slow-day-happened': (v) => ({ sentence: 'of the gap between quickest and slowest finish opened after 20K, in records linked by name.',
    wide: { spec: { form: 'stacked', fmt: 'share', parts: [{ label: 'by 20K', tone: 'quiet' }, { label: 'after 20K', tone: 'signal' }], rows: [{ label: 'Where the gap opened', parts: [1 - n(v.pooled), n(v.pooled)] }] } } }),
  'slowest-5k-after-20k': () => ({ sentence: 'slower than the pace over 5–20K: the slowest 5K after 20K in the typical finish.', wide: { xTitle: 'slowest 5K, against 5–20K pace', notes: [] } }),
  'steady-before-20k': (v) => ({ sentence: 'of finishes had a sustained slowdown when 15–20K was 6%+ slower than 5–10K.' }),
  'most-ran-second-5k-quicker': (v) => ({ sentence: `of 6:00+ finishes ran the second 5K quicker than the first, against ${pct(n(v.peak))} at 3:00–3:30.` }),
  'kick-but-not-early-pace': () => ({ sentence: 'of finishes ran 40K to the finish at a quicker pace than 35–40K.',
    // The sentence says what the shares are; the heads over the two marks say against which pace.
    plot: (spec) => (spec.form === 'dumbbell' ? { ...spec, a: 'vs 5–20K', b: 'vs 35–40K' } : spec) }),
  'later-slowdowns-up-front': (v) => ({ sentence: 'of sustained slowdowns in the front fifth at 20K began only at 35K.' }),
  'middle-split-orders-the-field': () => ({ sentence: 'of finishes were placed within 5 per 100 of their final spot by the 25–30K split alone.' }),

  // Courses and weather
  'same-race-warmer-return': () => ({ sentence: 'over 35–40K, after an equal first 5K: the same race on a much warmer morning, in records linked by name.',
    plot: notes((note) => (note.text === 'same start' ? null : note)) }),
  'every-race-has-its-minute': (v) => ({ sentence: `is when Berlin’s busiest finish minute fell in ${n(v.bk)} of ${n(v.bn)} editions.` }),
  'where-each-race-slows': (v) => ({ sentence: `over 20–25K than over 5–20K in New York, against ${pct(n(v.next), 1)} in ${v.next_city}, at the same early pace.`, wide: { notes: [] } }),
  'how-spread-out-each-race-is': (v) => ({ sentence: `covered the middle half of ${v.top}’s finishes in a typical edition, against ${mins(v.low_iqr)} for ${v.low}’s.` }),
  'races-that-warmed-up': () => ({ sentence: 'the race’s usual sustained slowdown share, on the mornings that warmed most after the start.', wide: { yTitle: 'against the race’s usual', w: 300 } }),
  // The gap between the two is the card's figure already.
  'climb-a-loose-guide': (v) => ({ figure: big(`${Math.round(n(v.gap) * 100)}`, 'points less'), sentence: 'sustained slowdown in hilly Boston than in flat Gold Coast, at the same early pace.', plot: notes((note) => (note.value === undefined ? { ...note, dy: 6 } : null)) }),
  'finishing-kick-by-city': (v) => ({ sentence: `of finishes sped up after 40K in the typical Boston edition, against ${pct(n(v.chi))} in Chicago.` }),
  'downhill-start-quick-first-5k': (v) => ({ figure: big(pct(n(v.uphill_max)), 'or less'), sentence: 'of finishes ran their quickest 5K first on the steepest uphill starts.', wide: { xTitle: '← downhill · first 5K · uphill →', notes: [] },
    // The value alone, clear of the dots around its own: the figure says "or less".
    plot: notes((note) => ({ ...note, text: '{v}', anchor: 'middle', dx: 2, dy: 22 })) }),
  'boston-slowest-before-35k': (v) => ({ sentence: `of Boston’s finishes ran their slowest 5K from 30K to 35K. Across all races, ${pct(n(v.typ))} did.` }),
  'wind-about-the-same': (v) => ({ figure: big(`${Math.round(n(v.warm) * 100)}`, 'points more'), sentence: 'sustained slowdown on warmer mornings than usual. Windier ones were within a point of usual.',
    // "Warmer than usual" took half the plot: the sentence says what against, and the bars get the room.
    plot: (spec) => (spec.form === 'bars' ? { ...spec, rows: spec.rows.map((r) => ({ ...r, label: r.label.replace(' than usual', '') })), x: { ...spec.x, min: Math.min(...spec.rows.map((r) => r.value)), max: Math.max(...spec.rows.map((r) => r.value)) } } : spec) }),
  'cooler-mornings-more-even-pacing': () => ({ sentence: 'races had a smaller share of even-paced finishes on warmer mornings than on cooler ones.', wide: { xTitle: 'even-paced share, warmer − cooler' } }),
  'new-york-sped-up-at-25k': (v) => ({ sentence: `of New York’s finishes ran 25–30K at least ${pct(n(v.margin))} quicker than 20–25K. In the typical race, ${pct(n(v.typ))} did.`, wide: { xTitle: 'finishes quicker over 25–30K' } }),
  'boston-packed-front-long-back': () => ({ sentence: 'from Boston’s median to its slow end as to its fast end.', wide: { xTicks: [] } }),
  'mornings-vary-by-year': () => ({ sentence: 'had a wider range of start temperatures over the years than there is from race to race.' }),

  // Racing
  'when-the-front-1-percent-finish': () => ({ sentence: 'of finishes had reached 30K in the time the quickest 1% took to finish.' }),
  'women-move-up-after-20k': (v) => ({ sentence: `of woman–man pairs had the woman’s finish ahead at the line, up from ${pct(n(v.s20))} at 20K.` }),
  'pairs-in-step-split-up': () => ({ sentence: 'of pairs in step through 20K, on splits for a 2:45–3:15 finish, were apart by 25K.' }),
  'leads-overturned': () => ({ sentence: 'of pairs 5–\u206010 minutes apart at 20K finished in the reverse order, in the typical edition.' }),
  'time-in-hand-for-4': () => ({ sentence: 'of finishes on 4:00 splits at 20K came in under 4:00.', wide: { yTitle: '' },
    // A band under 0% for the value beside the line's foot, clear of the axis.
    plot: (spec) => (spec.form === 'lines' ? { ...spec, y: { ...spec.y, min: -0.14 } } : spec) }),
  'slowing-that-still-gained': (v) => ({ figure: big(pct(n(v.back)), 'slower'), sentence: 'over the second 20K, the median finish from the back tenth still gained places.' }),
  'ahead-at-20k-gone-by-40k': (v) => ({ figure: big(`${mins(v.peak)}`, 'minutes ahead'), sentence: `of even 4:00 pace at ${v.peak_mat}: the typical 3:59 finish.`,
    // The names under the even-pace line keep a band of their own over the axis; the small card leaves 40K to the drawing.
    wide: { notes: [0, 2, 3] },
    plot: (spec) => (spec.form === 'lines' ? { ...spec, y: { ...spec.y, min: -190 }, notes: spec.notes?.map((note) => (note.text === 'median {v}' ? { ...note, text: '{v}' } : note)) } : spec) }),
  'front-settles-early': (v) => ({ sentence: `of mid-field finishes were already near their final place at 20K. By 35K, ${pct(n(v.d35))} were.` }),
  'same-second-different-20k': () => ({ sentence: 'apart at 20K: the median for two finishes recorded in the same second of one race.' }),
  'three-hour-crowd-at-20k': () => ({ sentence: 'finishes were on 2:59 splits than on 3:00 splits at 20K, long before the line.' }),
  'order-shuffled-faster-after-20k': () => ({ sentence: 'as many place changes during 30–35K as during 15–20K, where they were fewest.' }),
  'how-a-race-spreads-out': () => ({ sentence: 'separated the middle 80% of the field at 40K than its first 5K pointed to.' }),
  'warm-mornings-reshuffle': () => ({ sentence: 'races had more of the order change after 20K on their warmest morning than on their coolest.', wide: { xTitle: 'change, warmest − coolest', w: 285 } }),
  'late-climber-came-in-first': () => ({ sentence: 'of the time, the one behind at 30K finished ahead, when two finishes were level at 40K.' }),
  'steady-climbers-twice-fallers': (v) => ({ sentence: `of finishes gained places at every mat after 20K. ${pct(n(v.down))} lost places at every mat.` }),

  // Who runs
  'big-birthday-bulge': (v) => ({ figure: big(`${pct(n(v.lo))} to ${pct(n(v.hi))}`), sentence: 'more New York finishes at ages 40, 50, 60 and 70 than the average of the ages either side.' }),
  'age-barely-shows-until-45': (v) => ({ sentence: `slower at 43–47 than at 23–27: the men’s median, ${six(v)}. By 63–67, ${Math.round(n(v.d2) / 60)} more.`, wide: { notes: [] },
    // Each stretch of the men's line has its minutes right under itself, clear of the axis; the value labels stand in a
    // gutter on a card, so the room the page keeps for them at the left goes to the lines.
    plot: (spec) => (spec.form === 'lines' ? { ...spec, x: { ...spec.x, min: 19 }, y: { ...spec.y, min: 12300 }, notes: spec.notes?.map((note, i) => ({ ...note, text: '{v}', anchor: 'middle', dx: 0, ...(i === 0 ? { x: 35, dy: 23 } : { x: 61, y: 14850, dy: 0 }) })) } : spec) }),
  'women-outnumber-men-mid-20s': (v) => ({ sentence: `of finishes at age ${n(v.peak_age)} were women’s, ${six(v)}. From ${n(v.first_under)} on, under half.`, wide: { yTitle: '' } }),
  'older-finishes-draw-level': (v) => ({ sentence: `at 40K, after ${gap(v.g20)} behind at 20K: ages 60–69 against 18–29, in the same finish minute.` }),
  'women-slow-down-less': (v) => ({ figure: big(pct(n(v.m))), sentence: `of men’s finishes had a sustained slowdown, against ${pct(n(v.w))} of women’s in the same finish minute.` }),
  'sub-3-not-only-for-the-young': (v) => ({ sentence: `of men’s finishes under 3:00 came at age 40 or older, ${six(v)}.`, wide: { yTitle: '' } }),
  'women-beat-the-median-man': () => ({ sentence: 'of women’s finishes beat the median men’s finish, in the typical edition.' }),
  'new-york-2006-vs-2025': (v) => ({ figure: big(pct(n(v.b53))), sentence: `of New York’s finishes at 53 or older were women’s in 2025, about double the ${pct(n(v.a53))} of 2006.` }),
  'gap-widest-at-the-front': (v) => ({ figure: big(pct(n(v.front), 1), 'slower'), sentence: 'than men’s: women’s finishes, 5% of the way into the field of a typical edition.' }),
  'younger-finishes-slowed-more': (v) => ({ sentence: `of men’s 4:00–4:30 finishes at ages 70–79 had a sustained slowdown. Under 30, ${pct(n(v.young))} did.`,
    // The first share stands over its point and the last over the line's name, in the line's colour.
    plot: notes((note) => (note.value === undefined ? note : { ...note, tone: 'signal', anchor: 'start', dx: note.x === 0 ? 4 : 6, dy: note.x === 0 ? -12 : -13 })) }),
  'womens-share-by-finish-time': (v) => ({ sentence: `of finishes under 3:00 were women’s. From ${hm(v.cross)} to ${hm(v.last_end)}, over half were.` }),
  'sixties-beat-the-young-median': (v) => ({ sentence: `of men’s 60–64 finishes came in under the men’s 25–34 median, ${six(v)}.` }),
  'even-pace-paradox': (v) => ({ sentence: `of women’s finishes were even-paced, against ${pct(n(v.men), 1)} of men’s at the same finish time.` }),
  'front-of-the-field-is-younger': (v) => ({ sentence: `is the median age of men’s quickest 1% of finishes, ${six(v)}. For all men’s, ${count(n(v.all))}.` }),
  'women-median-matches-older-men': () => ({ sentence: 'compared had a men’s median at 50–54 ahead of the women’s at 30–34.' }),
  'in-step-and-close-in-age': () => ({ sentence: 'as often within two years in age: pairs in step at every mat, against pairs level only at the finish.' }),

  // Over the years
  'sub-3-went-mainstream': () => ({ sentence: 'as large a share of men’s finishes under 3:00 in 2022–25 as in 2013–19, at the median big race.' }),
  'slowdowns-run-in-streaks': (v) => ({ sentence: 'of fourth finishes had a sustained slowdown after three with one, in records linked by name.' }),
  'place-in-the-field-sticks': () => ({ sentence: 'of next finishes after one in the quickest fifth were there again, in records linked by name.' }),
  'fields-halved-in-2021': (v) => ({ sentence: `as many finishes in New York in 2021 as in 2019. In ${n(v.ny_year)}, ${pct(n(v.ny_latest))}.`, wide: { xTicks: [1] } }),
  'even-pacing-rose-since-2019': (v) => ({ sentence: `of Amsterdam’s finishes kept an even pace in 2022–25, up from ${pct(n(v.a0))} in 2013–19.` }),
  'quicker-every-time': () => ({ sentence: 'as often as a random order would give: five finishes in a row, each quicker, in records linked by name.' }),
  // The takeaway's guard asks the first and the fifth to be close; the card says "the same" only while they print the
  // same, and states the fifth against the first otherwise.
  'five-races-in-same-share': (v) => (pct(n(v.first), 1) === pct(n(v.fifth), 1)
    ? { figure: { big: 'The same share', words: true }, sentence: `of first and of fifth finishes had a sustained slowdown, ${pct(n(v.fifth), 1)} of each, in records linked by name.` }
    : { sentence: `of fifth finishes had a sustained slowdown, against ${pct(n(v.first), 1)} of first ones, in records linked by name.` }),
  'new-york-got-younger': (v) => ({ sentence: `of New York’s finishes had a recorded age under 30 in ${n(v.y1)}, up from ${pct(n(v.u0))} in ${n(v.y0)}.`,
    // The last 60+ figure sits closer under its dot, clear of the axis.
    plot: notes((note, i) => (i === 3 ? { ...note, dy: 18 } : note)) }),
  'women-at-the-front-grew': (v) => ({ sentence: `of Berlin’s finishes under 3:30 were women’s in ${v.y1}, up from ${pct(n(v.first), 1)} in ${v.y0}.`,
    plot: notes((note, i) => (i === 0 ? { ...note, dy: -9 } : note)) }),
  'quicker-finishes-more-repeatable': (v) => ({ sentence: 'of finishes after one under 3:00 came within 2% of it, in records linked by name.' }),
  'same-race-different-year': (v) => ({ figure: big(`${pct(n(v.lo))} to ${pct(n(v.hi))}`), sentence: `is the range of ${v.race}’s sustained slowdown share, lowest in ${v.lo_year} and highest in ${v.hi_year}.` }),
  'just-over-3-then-next': (v) => ({ figure: { big: 'No jump at 3:00', words: true }, sentence: `The next finish was under 3:00 after ${pct(n(v.under))} of 2:59s and ${pct(n(v.over))} of 3:00s, in records linked by name.`, wide: { yTitle: '' } }),
  'quicker-second-20k-again': () => ({ sentence: 'as often, records linked by name ran 20–40K quicker than 0–20K when they had done so the time before.' }),
  'same-records-years-later': () => ({ sentence: 'behind their first finish, eight years on: records linked by name first seen at 50–59.', wide: { xTicks: [2, 10] },
    // Room under the lowest line for its value.
    plot: (spec) => (spec.form === 'lines' ? { ...spec, y: { ...spec.y, min: -1400 } } : spec) }),
  'in-step-once-in-step-again': () => ({ sentence: 'of the time, two records linked by name that ran in step once did so again when they met again.', wide: { w: 310, yTicks: [] } }),
};
