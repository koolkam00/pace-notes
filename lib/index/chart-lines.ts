/**
 * The one line under each chart's title on /charts (December 22, 2026: a list of a hundred titles alone made a reader
 * open a chart to learn how much). A short form of the chart's own takeaway (lib/charts/text): one or two of its
 * figures in a line a row can hold, with the reading's *…* accent. It is shown only while that takeaway's guard holds;
 * otherwise the row prints a neutral count (NEUTRAL_LINES; AGENTS rule 13).
 *
 * Every number is read from the chart's values, as the takeaway reads it. scripts/verify-index.cjs holds each line to
 * its takeaway: a number here that neither the takeaway nor the chart's table states fails the check, and scripts/verify-charts.cjs recounts
 * the takeaways. A line names its subject unless the title over it does ("had one" after a title with no "slowdown" in it
 * was a first-time reader's puzzle: December 23, 2026). Kept outside lib/charts, whose words the share cards print.
 */
import { shareText } from '@/lib/charts/share';
import { count, countWord, pct, ratio } from '@/lib/nuggets/format';

type V = Record<string, number | string>;
const n = (v: number | string) => Number(v);
const min = (seconds: number | string) => String(Math.round(Math.abs(n(seconds)) / 60));
const pts = (share: number | string) => String(Math.round(Math.abs(n(share)) * 100));

/** At most this many characters: two lines under the title on a phone and in a desktop column (December 22, 2026: 72 cut the
 *  words that said what the figures were of). */
export const CHART_LINE_MAX = 84;

export const CHART_LINES: Record<string, (v: V) => string> = {
  'minute-before-the-hour': (v) => `The minute before 3:00 has *${ratio(n(v.ratio), 2)}* as many as the minute after`,
  'women-slow-down-less': (v) => `Sustained slowdowns at the same finish times: *${pct(n(v.w))}* of women’s finishes, ${pct(n(v.m))} of men’s`,
  'second-20k-rarely-quicker': (v) => `*${shareText(n(v.all))}* of finishes ran the second 20K quicker than the first; under 3:00, ${shareText(n(v.sub3))}`,
  'same-second-different-20k': (v) => `Level at the finish, a median *${min(v.gap)} minutes* apart at 20K`,
  'slowdowns-run-in-streaks': (v) => `Linked by name: after three slowdowns, *${pct(n(v.three))}* had a fourth; after none, ${pct(n(v.none))}`,
  'every-race-has-its-minute': (v) => `Berlin’s busiest minute was just before 4:00 in *${n(v.bk)} of ${n(v.bn)}* editions`,
  'big-birthday-bulge': (v) => `*${pct(n(v.lo))} to ${pct(n(v.hi))} more* finishes than at the ages either side`,
  'where-slowdowns-began': (v) => `*${pct(n(v.late))}* began at 30K or 35K, ${pct(n(v.early))} at 20K or 25K`,
  'same-race-warmer-return': (v) => `On a much warmer morning, 35–40K was *${pct(n(v.warm_late))} slower*`,
  'same-four-hours-different-place': (v) => `A 4:00 was ahead of *${pct(n(v.wash))}* of the Marine Corps Marathon’s field, ${pct(n(v.val))} of Valencia’s`,
  'late-climber-came-in-first': (v) => `The one who was behind at 30K finished ahead *${pct(n(v.share))}* of the time`,
  'women-outnumber-men-mid-20s': (v) => `Women’s share peaked at *${pct(n(v.peak))}*, at ${n(v.peak_age)}`,
  'fields-halved-in-2021': (v) => `New York: *${pct(n(v.ny21))}* of its 2019 finishes in 2021, ${pct(n(v.ny_latest))} in ${v.ny_year}`,
  'ahead-at-20k-gone-by-40k': (v) => `They were *${min(v.peak)} minutes* ahead of 4:00 pace at 25K and ${Math.round(n(v.ahead40))} seconds at 40K`,
  'rarely-back-to-early-pace': (v) => `After one began, only *${pct(n(v.back), 1)}* ran a later 5K within 10% of early pace`,
  'one-hour-holds-half': (v) => `*${pct(n(v.share))}* landed between 3:34 and 4:34`,
  'downhill-start-quick-first-5k': (v) => `It was quickest for *${pct(n(v.uphill_max))}* at most; on downhill starts, for ${pct(n(v.falling_median))}`,
  'sub-3-went-mainstream': (v) => `Up in all eight big races, to a median *${ratio(n(v.ratio), 1)}* the 2013–19 share`,
  'age-barely-shows-until-45': (v) => `The median was *${min(v.d1)} minutes* slower at 43–47 than 23–27, ${min(v.d2)} more by 63–67`,
  'same-20k-different-finish': (v) => `Those who ran the first 5K 8%+ quicker finished *${min(v.gap)} minutes later*`,
  'matched-at-every-mat': (v) => `Within 5 seconds of another at every 5K: *${shareText(n(v.slow))}* at 5:30–6:00, ${shareText(n(v.fast))} under 3:00`,
  'only-1-in-20-under-3': (v) => `*${pct(n(v.sub3))}* under 3:00, and another ${pct(n(v.sub3to4))} from 3:00 to 4:00`,
  'most-records-appear-once': (v) => `They are ${pct(n(v.rec3), 1)} of records linked by name, *${pct(n(v.held3), 1)}* of finishes`,
  'boston-packed-front-long-back': (v) => `The back of the field is *${ratio(n(v.ratio), 1)} as far* from the median as the front`,
  'sixties-beat-the-young-median': (v) => `*${pct(n(v.m6064))}* came in under the younger men’s median`,
  'when-the-front-1-percent-finish': (v) => `When the quickest 1% had finished, only *${pct(n(v.past30))}* had reached 30K`,
  'quickest-and-slowest-5k': (v) => `*About ${Math.round(n(v.slow) * 10)} in 10* ran it there; about ${Math.round(n(v.quick) * 10)} in 10 ran their quickest before 15K`,
  'new-york-2021-returners': (v) => `Linked by name: *${pct(n(v.r21))}* had been back within five years; in a typical year, ${pct(n(v.usual))}`,
  'seventy-plus-under-four': (v) => `*${count(n(v.u4))}* of ${count(n(v.n70))} finishes at 70 or older, and ${count(n(v.u5))} under 5:00`,
  'shared-second': (v) => `*${pct(n(v.big))}* share their exact second in fields of 35,000+, ${pct(n(v.small))} in fields under 5,000`,
  'races-that-warmed-up': (v) => `On days warming most, *${pts(v.most)} points above* the race’s usual share; warming least, ${pts(v.least)} below`,
  'place-in-the-field-sticks': (v) => `Linked by name: *${pct(n(v.front))}* of the quickest fifth repeated, ${pct(n(v.back))} of the slowest`,
  'mens-median-on-the-mark': (v) => `*${pct(n(v.men_under4), 1)}* of men’s finishes, ${pct(n(v.all_under4), 1)} of all`,
  'even-pace-1-in-13': (v) => `*${shareText(n(v.sub3))}* of finishes under 3:00 kept an even pace; of all finishes, ${shareText(n(v.share))}`,
  'how-spread-out-each-race-is': (v) => `The middle half of its finishes spanned *${min(v.top_iqr)} minutes*; in ${v.low}, ${min(v.low_iqr)}`,
  'pairs-in-step-split-up': (v) => `Of quick pairs within 5 seconds through 20K, *${shareText(n(v.apart25))}* were apart by 25K`,
  'sub-3-not-only-for-the-young': (v) => `*${pct(n(v.m40))}* of men’s came at a recorded age of 40+`,
  'quicker-every-time': (v) => `${pct(n(v.dec), 1)} of records linked by name did it, *${ratio(n(v.vs_random), 1)}* as many as in a random order`,
  'later-slowdowns-up-front': (v) => `In the front fifth of the field, *${pct(n(v.front35))}* began only at 35K; in the back fifth, ${pct(n(v.back35))}`,
  'leads-overturned': (v) => `*${pct(n(v.p20))}* of pairs that far apart at 20K finished in reverse; under 1 minute apart, ${pct(n(v.p20_1))}`,
  'women-median-matches-older-men': (v) => `The median man of 50–54 was ahead of the median woman of 30–34 in *all ${count(n(v.eds))} editions*`,
  'quick-double-mostly-slower': (v) => `Under 3:30, linked by name: *${pct(n(v.dbl))}* ran the second quicker; a year on, ${pct(n(v.yr))}`,
  'boston-slowest-before-35k': (v) => `*${pct(n(v.b))}* of Boston’s finishes, against ${pct(n(v.typ))} across all races`,
  'time-in-hand-for-4': (v) => `Only *${pct(n(v.on))}* finished under 4:00; of those 4½ minutes ahead, half did`,
  'even-pacing-rose-since-2019': (v) => `Up in ${countWord(n(v.up))} of ${countWord(n(v.races))} big races; in Amsterdam, from ${pct(n(v.a0))} to *${pct(n(v.a1))}*`,
  'women-beat-the-median-man': (v) => `*${pct(n(v.share))}* of women’s finishes were ahead of the median man, in the typical edition`,
  'middle-split-orders-the-field': (v) => `That split alone put *${pct(n(v.s25))}* within 5 places per 100 of their finish; 35–40K, ${pct(n(v.s35))}`,
  'just-over-3-then-next': (v) => `Linked by name: *${pct(n(v.under))}* of 2:59s were under 3:00 next time, ${pct(n(v.over))} of 3:00s`,
  'where-each-race-slows': (v) => `Its 20–25K was *${pct(n(v.ny), 1)} slower* than 5–20K; in ${v.next_city}, ${pct(n(v.ny_next), 1)} slower`,
  'older-finishes-draw-level': (v) => `At 60–69, ${Math.floor(n(v.g20) / 60)} min ${n(v.g20) % 60} s behind 18–29 at 20K and *${n(v.g40)} seconds ahead* at 40K`,
  'fields-stretching-out': (v) => `Berlin’s middle 80% of finishes widened by *${min(v.berlin)} minutes*`,
  'bigger-fade-later-finish': (v) => `35–40K was *${pct(n(v.slow))} slower* than early pace at 5:00–5:30, ${pct(n(v.fast))} at 2:30–3:00`,
  'quicker-second-20k-again': (v) => `Linked by name: *${ratio(n(v.ratio), 1)}* as often after a quicker one as after a slower one`,
  'three-hour-crowd-at-20k': (v) => `At 20K, *${pct(n(v.r20p))} more* finishes were on 2:59 pace than on 3:00 pace`,
  'each-race-keeps-its-profile': (v) => `*${pct(n(v.share))}* did; a random pick would give ${pct(n(v.chance))}`,
  'long-back-of-the-field': (v) => `They came *${min(v.back)} minutes* after the median; the quickest 1%, ${min(v.front)} before it`,
  'women-at-the-front-grew': (v) => `From ${shareText(n(v.first))} of those finishes in ${v.y0} to *${shareText(n(v.last))}* in ${v.y1}`,
  'slowed-in-every-5k': (v) => `*${pct(n(v.peak))}* of 4:00–4:30 finishes did, and ${pct(n(v.slow6))} at 6:00+`,
  'younger-finishes-slowed-more': (v) => `At 4:00–4:30, ${pct(n(v.young))} of men’s finishes under 30 slowed down, *${pct(n(v.old))}* at 70–79`,
  'front-settles-early': (v) => `Only *${pct(n(v.d20))}* were near their final place at 20K; by 35K, ${pct(n(v.d35))} were`,
  'kick-just-under-the-mark': (v) => `*${pct(n(v.a))}* of 2:59 finishes sped up after 40K, ${pct(n(v.b))} of 3:00 finishes`,
  'cooler-mornings-more-even-pacing': (v) => `Fewer finishes held an even pace on warmer mornings in *${count(n(v.lower_clear))} of ${count(n(v.races))}* races`,
  'new-york-got-younger': (v) => `Under 30, ${pct(n(v.u0))} to *${pct(n(v.u1))}*; at 60+, ${pct(n(v.o0))} to ${pct(n(v.o1))}`,
  'gap-widest-at-the-front': (v) => `Women’s finishes were *${shareText(n(v.front))} slower* than men’s near the front, ${shareText(n(v.back))} near the back`,
  'two-ways-to-run-359': (v) => `Those that slowed ran their first 15K about *${pct(n(v.early))} quicker* than their average`,
  'slowing-that-still-gained': (v) => `Up to *${shareText(n(v.back))}* slower after 20K from the back tenth; from the front tenth, ${shareText(n(v.front))}`,
  'finishing-kick-by-city': (v) => `*${pct(n(v.bos))}* of its finishes sped up after 40K; in ${v.top_city}, ${pct(n(v.chi))}`,
  'quicker-finishes-more-repeatable': (v) => `After under 3:00, *${pct(n(v.fast))}* came within 2% next time; after 5:00–6:00, ${pct(n(v.slow))}`,
  'ten-minutes-many-places': (v) => `Of every 40,000 finishes, *${count(n(v.w4))}* came around 4:00 and ${count(n(v.w230))} around 2:30`,
  'in-step-and-close-in-age': (v) => `Within two years *${ratio(n(v.ratio), 1)}* as often as pairs level only at the finish`,
  'kick-but-not-early-pace': (v) => `*${pct(n(v.kick))}* sped up after 40K; ${pct(n(v.early))} got back under their 5–20K pace`,
  'women-move-up-after-20k': (v) => `The woman was ahead in ${pct(n(v.s20))} of woman–man pairs at 20K, *${pct(n(v.sfin))}* at the finish`,
  'wind-about-the-same': (v) => `The share was *${pts(v.warm)} points higher* on warmer mornings; on windier ones, within a point`,
  'in-step-once-in-step-again': (v) => `Linked by name: again within 5 seconds all race in *${pct(n(v.again))}* of later editions`,
  'front-of-the-field-is-younger': (v) => `The quickest 1% had a median recorded age of *${n(v.top1)}*; all men’s, ${n(v.all)}`,
  'seconds-before-the-mark': (v) => `The last ten seconds held *${pct(n(v.drop))} fewer* finishes than the first ten of 2:59`,
  'steady-before-20k': (v) => `15–20K 6%+ slower than 5–10K: *${pct(n(v.drift))}* slowed down later; within 2%, ${pct(n(v.steady))}`,
  'new-york-2006-vs-2025': (v) => `Women’s share at 53 or older doubled, *from ${pct(n(v.a53))} to ${pct(n(v.b53))}*`,
  'steady-climbers-twice-fallers': (v) => `*${pct(n(v.up))}* gained places at every mat after 20K; ${pct(n(v.down))} lost places at each`,
  'same-race-different-year': (v) => `${v.race}’s share ran *from ${pct(n(v.lo))} to ${pct(n(v.hi))}* across editions`,
  'mornings-vary-by-year': (v) => `Start temperatures spread wider between years in *${n(v.wider) === n(v.races) ? `each of ${count(n(v.races))}` : `${count(n(v.wider))} of ${count(n(v.races))}`} races*`,
  'a-year-apart': (v) => `Only *${pct(n(v.within))}* came within 5 minutes of the finish before, in records linked by name`,
  'order-shuffled-faster-after-20k': (v) => `30–35K saw *${ratio(n(v.ratio), 1)}* as many place changes as 15–20K`,
  'womens-share-rose-in-most-races': (v) => `Up in *${n(v.up)} of ${n(v.races)}* races`,
  'climb-a-loose-guide': (v) => `Hilly Boston’s share of slowdowns was *${pts(v.gap)} points below* flat Gold Coast’s`,
  'where-the-slow-day-happened': (v) => `Linked by name: *${pct(n(v.pooled))}* of the gap to a slowest finish opened after 20K`,
  'even-ten-minute-marks': (v) => `Finishes fell *${ratio(n(v.ten), 2)}* as sharply past marks like 3:10 as past nearby minutes`,
  'even-pace-paradox': (v) => `At the same finish times, *${pct(n(v.women), 1)}* of women’s finishes were even-paced, ${pct(n(v.men), 1)} of men’s`,
  'new-york-sped-up-at-25k': (v) => `*${pct(n(v.ny))}* ran it at least 2% quicker than 20–25K; in the typical race, ${pct(n(v.typ))}`,
  'same-records-years-later': (v) => `Linked by name, first seen at 50–59: *${min(v.fifties)} minutes* slower; at 18–29, ${min(v.young)} quicker`,
  'slowest-5k-after-20k': (v) => `The slowest 5K after 20K was typically *${pct(n(v.med))} slower* than early pace`,
  'womens-share-by-finish-time': (v) => `*${pct(n(v.sub3))}* of finishes under 3:00 were women’s, and over half from 5:15 to 6:15`,
  'how-a-race-spreads-out': (v) => `By 40K the middle 80% spanned *${min(v.extra)} minutes more* than the first-5K rate would give`,
  'men-bunch-at-round-marks': (v) => `For each man just after 3:00, *${n(v.men).toFixed(2)}* came in the minute before; for women, ${n(v.women).toFixed(2)}`,
  'five-races-in-same-share': (v) => `Linked by name: ${shareText(n(v.first))} of first finishes had a sustained slowdown, *${shareText(n(v.fifth))}* of fifth`,
  'womens-share-by-city': (v) => `*${pct(n(v.top))}* in ${v.top_city}, ${pct(n(v.low))} in ${v.low_city}`,
  'warm-mornings-reshuffle': (v) => `The order changed more after 20K on the warmest than the coolest in *${count(n(v.warm_count))} of ${count(n(v.cities))}* races`,
  'most-ran-second-5k-quicker': (v) => `Only *${pct(n(v.slow))}* of 6:00+ finishes ran a quicker second 5K; at 3:00–3:30, ${pct(n(v.peak))} did`,
  'second-20k-quicker-by-city': (v) => `*${pct(n(v.top))}* in ${v.top_city}, ${pct(n(v.ny))} in New York`,
  'every-new-york-in-the-data': (v) => `*${count(n(v.all16))}* records linked by name finished ${n(v.top)}+ of ${n(v.n_eds)}`,
};

/**
 * The line of a chart in the fallback state (its takeaway's guard does not hold): how much the drawing shows, counted
 * from the chart's file, and no reading (AGENTS rule 13). Until December 22, 2026 the row printed the fallback sentence,
 * which said the title again.
 */
export const NEUTRAL_LINES: Record<string, (v: V, marks: number) => string> = {
  'most-records-appear-once': (v) => `${count(n(v.records))} records linked by name`,
  'mens-median-on-the-mark': () => 'Two shares: of men’s finishes, and of all finishes',
  'each-race-keeps-its-profile': (v) => `${count(n(v.eds))} editions of ${count(n(v.races))} races`,
  'womens-share-rose-in-most-races': (_, marks) => `${count(marks)} races, two years of each`,
  'womens-share-by-city': (_, marks) => `${count(marks)} races, one bar each`,
  'second-20k-quicker-by-city': (_, marks) => `${count(marks)} races, one dot each`,
};
