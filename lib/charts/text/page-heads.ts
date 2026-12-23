/**
 * A chart page's headline and the line under it (December 23, 2026, review round 4 of the site-ten programme). The
 * takeaway (lib/charts/text/charts_*.ts) says everything at once: two or three figures and their conditions, for a card
 * and a caption that travel alone. In the page's 36 px serif it ran to four to seven lines. Here the headline is one
 * claim with one figure, at most HEAD_MAX characters (three lines at every width), and `dek` holds the second figure
 * and the conditions in small text. Shown only while the takeaway's guard holds; a chart in its fallback state shows
 * the fallback sentence alone (AGENTS rule 13).
 *
 * No number is new here: scripts/verify-charts.cjs checks that every number in a headline and its dek stands in the
 * chart's takeaway, which it recounts, that the headline has one accent and that it keeps to the length. "Records
 * linked by name" stays with every linked chart, in the headline or the dek.
 */
import { shareText } from '../share';
import { raceCount } from '../fmt';
import { approxWords, count, countWord, pct, ratio, time } from '@/lib/nuggets/format';

export const HEAD_MAX = 72;
export type PageHead = { headline: string; dek?: string };
type V = Record<string, number | string>;

const n = (v: number | string) => Number(v);
const min = (s: number | string) => Math.round(Math.abs(n(s)) / 60);
const at = (s: number | string) => time(n(s), 'h:mm');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const gap = (s: number | string) => { const t = Math.round(Math.abs(n(s))); return t < 60 ? `${t} seconds` : `${Math.floor(t / 60)} min${t % 60 ? ` ${t % 60} s` : ''}`; };
const halfMinutes = (s: number | string) => { const h = Math.round(n(s) / 30); return `${Math.floor(h / 2)}${h % 2 ? '½' : ''} minutes`; };
const races = (v: V) => `${raceCount(v.races)} races`;

export const PAGE_HEADS: Record<string, (v: V) => PageHead> = {
  // Finish times
  'same-second-different-20k': (v) => ({ headline: `Finishes in the same second were a median *${min(v.gap)} minutes* apart at 20K.`, dek: 'Pairs recorded in the same second of the same edition.' }),
  'every-race-has-its-minute': (v) => ({ headline: `Berlin's busiest finish minute fell *just before ${at(v.bmark)}*.`, dek: `In ${n(v.bk)} of ${n(v.bn)} editions. Valencia's fell just before ${at(v.vmark)} in ${n(v.vk)} of ${n(v.vn)}.` }),
  'same-four-hours-different-place': (v) => ({ headline: `A 4:00 finish was ahead of *${pct(n(v.wash))}* of Washington's finishes.`, dek: `And of only ${pct(n(v.val))} of Valencia's.` }),
  'only-1-in-20-under-3': (v) => ({ headline: `*${pct(n(v.sub3))}* of finishes came in under 3:00.`, dek: `Another ${pct(n(v.sub3to4))} finished in 3:00–4:00.` }),
  'shared-second': (v) => ({ headline: `In fields of ${count(n(v.big_min))}+, *${pct(n(v.big))}* shared their exact second with another.`, dek: `In fields under ${count(n(v.small_max))}, ${pct(n(v.small))} of finishes did.` }),
  'mens-median-on-the-mark': (v) => ({ headline: `*${pct(n(v.men_under4), 1)}* of men's finishes came in under 4:00.`, dek: `Of all finishes, ${pct(n(v.all_under4), 1)}.` }),
  'how-spread-out-each-race-is': (v) => ({ headline: `In ${v.top}, the middle half of finishes spanned *${min(v.top_iqr)} minutes*.`, dek: `In the typical edition. In ${v.low}, only ${min(v.low_iqr)}.` }),
  'long-back-of-the-field': (v) => ({ headline: `The slowest 1% trailed the median by *${min(v.back)} minutes*.`, dek: `In the typical edition. The quickest 1% beat it by ${min(v.front)} minutes.` }),
  'kick-just-under-the-mark': (v) => ({ headline: `*${pct(n(v.a))}* of 2:59 finishes sped up after 40K.`, dek: `A quicker pace than over 35–40K. Of 3:00 finishes, ${pct(n(v.b))}.` }),
  'ten-minutes-many-places': (v) => ({ headline: `The ten minutes around 4:00 held *${count(n(v.w4))}* of every ${count(n(v.scale))} finishes.`, dek: `Around 2:30, just ${count(n(v.w230))}. In the typical edition of ${count(n(v.size_min))}+ finishes.` }),
  'seconds-before-the-mark': (v) => ({ headline: `The last ten seconds before 3:00 held *${pct(n(v.drop))} fewer* finishes.`, dek: 'Against the first ten seconds of 2:59.' }),
  'a-year-apart': (v) => ({ headline: `A year apart, only *${pct(n(v.within))}* came within ${Math.round(n(v.tol) / 60)} minutes of the one before.`, dek: 'Finishes about a year apart, in records linked by name.' }),
  'even-ten-minute-marks': (v) => ({ headline: `Finishes dropped *${ratio(n(v.ten), 2)}* as sharply across marks like 3:10.`, dek: `Against nearby minutes. From 4:10 to 5:50, ${ratio(n(v.ten_late), 2)}.` }),
  'men-bunch-at-round-marks': (v) => ({ headline: `The minute before 3:00 had *${ratio(n(v.men), 2)}* as many men's finishes.`, dek: `Against the minute after. Women's, ${ratio(n(v.women), 2)}.` }),
  'fields-stretching-out': (v) => ({ headline: `Berlin's middle 80% of finishes widened by *${min(v.berlin)} minutes*.`, dek: `All ${n(v.races)} races compared spread out.` }),
  'quick-double-mostly-slower': (v) => ({ headline: `A second marathon within three weeks was quicker *${pct(n(v.dbl))}* of the time.`, dek: `After a first under 3:30. A year on, ${pct(n(v.yr))}. Records linked by name.` }),

  // Pacing
  'where-slowdowns-began': (v) => ({ headline: `*${pct(n(v.late))}* of sustained slowdowns began at 30K or 35K.`, dek: `The other ${pct(n(v.early))} began at 20K or 25K.` }),
  'rarely-back-to-early-pace': (v) => ({ headline: `After a sustained slowdown, only *${pct(n(v.back), 1)}* got back near early pace.`, dek: `A later 5K within ${pct(n(v.thr))} of 5–20K pace, after a slowdown that began before 35K.` }),
  'same-20k-different-finish': (v) => ({ headline: `A first 5K ${pct(n(v.cut))}+ quicker went with a finish *${min(v.gap)} minutes later*.`, dek: `The median, against steady starts. All went through 20K in ${at(v.t20_lo)}–${at(v.t20_hi)}.` }),
  'quickest-and-slowest-5k': (v) => ({ headline: `*${cap(approxWords(n(v.slow), 'finishes'))}* ran their slowest 5K at 35–40K.`, dek: `${cap(approxWords(n(v.quick)))} ran their quickest before 15K.` }),
  'even-pace-1-in-13': (v) => ({ headline: `*${shareText(n(v.sub3))}* of finishes under 3:00 kept an even pace.`, dek: `Every 5K within ${pct(n(v.tol))} of their average pace. Of all finishes, ${pct(n(v.share), 1)}; at 6:00+, ${pct(n(v.slow), 1)}.` }),
  'later-slowdowns-up-front': (v) => ({ headline: `In the front fifth, *${pct(n(v.front35))}* of sustained slowdowns began only at 35K.`, dek: `By place at 20K. In the back fifth, ${pct(n(v.back35))}.` }),
  'middle-split-orders-the-field': (v) => ({ headline: `The 25–30K split alone put *${pct(n(v.s25))}* near their final place.`, dek: `Within 5 places per 100 of where they finished. The 35–40K split alone, ${pct(n(v.s35))}.` }),
  'bigger-fade-later-finish': (v) => ({ headline: `${at(v.slow_lo)}–${at(n(v.slow_lo) + n(v.band))} finishes ran 35–40K *${pct(n(v.slow))} slower* than 5–20K.`, dek: `The median. For ${at(v.fast_lo)}–${at(n(v.fast_lo) + n(v.band))} finishes, ${pct(n(v.fast))}.` }),
  'slowed-in-every-5k': (v) => ({ headline: `*${pct(n(v.peak))}* of ${at(v.peak_lo)}–${at(v.peak_hi)} finishes kept slowing, 5K after 5K.`, dek: `Each 5K from 20–25K to 35–40K slower than the one before. Of all finishes, ${pct(n(v.share))}; at 6:00+, ${pct(n(v.slow6))}.` }),
  'two-ways-to-run-359': (v) => ({ headline: `3:59 finishes that slowed down ran the first 15K about *${pct(n(v.early))} quicker*.`, dek: 'Against their own average pace, in finishes with a sustained slowdown.' }),
  'kick-but-not-early-pace': (v) => ({ headline: `*${pct(n(v.kick))}* of finishes sped up after 40K.`, dek: `A quicker pace than over 35–40K. Only ${pct(n(v.early))} got back under their 5–20K pace.` }),
  'steady-before-20k': (v) => ({ headline: `Of finishes that slowed before 20K, *${pct(n(v.drift))}* had a sustained slowdown.`, dek: `15–20K 6%+ slower than 5–10K. When within 2%, ${pct(n(v.steady))}.` }),
  'where-the-slow-day-happened': (v) => ({ headline: `*${pct(n(v.pooled))}* of a slow day's gap opened after 20K.`, dek: `The last ${pct(n(v.even))} of the distance. A record's quickest finish against its slowest, linked by name.` }),
  'slowest-5k-after-20k': (v) => ({ headline: `After 20K, the typical finish's slowest 5K was *${pct(n(v.med))}* slower.`, dek: 'Against its own 5–20K pace.' }),
  'most-ran-second-5k-quicker': (v) => ({ headline: `Only *${pct(n(v.slow))}* of 6:00+ finishes ran the second 5K quicker.`, dek: `Against the first 5K. Of 3:00–3:30 finishes, ${pct(n(v.peak))}.` }),

  // Racing
  'late-climber-came-in-first': (v) => ({ headline: `Level at 40K, the one behind at 30K finished ahead *${pct(n(v.share))}* of the time.`, dek: 'Pairs of finishes, in the typical edition.' }),
  'ahead-at-20k-gone-by-40k': (v) => ({ headline: `At ${v.peak_mat}, 3:59 finishes were *${min(v.peak)} minutes* ahead of 4:00 splits.`, dek: `The median. By 40K, only ${Math.round(n(v.ahead40))} seconds.` }),
  'matched-at-every-mat': (v) => ({ headline: `*${shareText(n(v.slow))}* of 5:30–6:00 finishes were in step with another all race.`, dek: `Within 5 seconds at every mat. Under 3:00, ${shareText(n(v.fast))}.` }),
  'when-the-front-1-percent-finish': (v) => ({ headline: `When the quickest 1% finished, only *${pct(n(v.past30))}* had reached 30K.` }),
  'pairs-in-step-split-up': (v) => ({ headline: `*${shareText(n(v.apart25))}* of pairs in step through 20K were apart by 25K.`, dek: `Within 5 seconds, on 2:45–3:15 splits. ${pct(n(v.fast), 1)} stayed in step to the finish.` }),
  'leads-overturned': (v) => ({ headline: `*${pct(n(v.p20))}* of pairs 5–10 minutes apart at 20K finished in reverse order.`, dek: `Under 1 minute apart, ${pct(n(v.p20_1))}.` }),
  'time-in-hand-for-4': (v) => ({ headline: `On 4:00 splits at 20K, only *${pct(n(v.on))}* finished under 4:00.`, dek: `Of finishes ${halfMinutes(v.half20)} ahead, half did.` }),
  'three-hour-crowd-at-20k': (v) => ({ headline: `At 20K, *${pct(n(v.r20p))} more* finishes were on 2:59 splits than on 3:00.`, dek: 'The bulge at the line is bigger.' }),
  'front-settles-early': (v) => ({ headline: `At 20K, only *${pct(n(v.d20))}* of mid-field finishes were near their final place.`, dek: `By 35K, ${pct(n(v.d35))} were.` }),
  'slowing-that-still-gained': (v) => ({ headline: `From the back tenth, slowing by up to *${shareText(n(v.back))}* still gained places.`, dek: `The second 20K against the first, at the median, by place at 20K. From the front tenth, ${pct(n(v.front), 1)}.` }),
  'in-step-and-close-in-age': (v) => ({ headline: `Pairs in step all race were close in age *${ratio(n(v.ratio), 1)}* as often.`, dek: 'Within two years in recorded age, against pairs level only at the finish.' }),
  'women-move-up-after-20k': (v) => ({ headline: `At the finish, the woman was ahead in *${pct(n(v.sfin))}* of pairs.`, dek: `Any woman and any man in a field. At 20K, ${pct(n(v.s20))}.` }),
  'in-step-once-in-step-again': (v) => ({ headline: `Pairs in step once were in step again *${pct(n(v.again))}* of the time.`, dek: 'Within 5 seconds at every mat, in the later editions both finished. Records linked by name.' }),
  'steady-climbers-twice-fallers': (v) => ({ headline: `*${pct(n(v.up))}* of finishes gained places at every mat after 20K.`, dek: `In the typical edition. ${pct(n(v.down))} lost places at every mat.` }),
  'order-shuffled-faster-after-20k': (v) => ({ headline: `Places changed least in 15–20K, then *${ratio(n(v.ratio), 1)}* as much in 30–35K.`, dek: `More in ${n(v.above1)} of ${n(v.eds)} editions.` }),
  'how-a-race-spreads-out': (v) => ({ headline: `By 40K, the field had spread *${min(v.extra)} minutes more* than its early rate.`, dek: `Against the first-5K rate. The middle 80% of finishes spanned ${min(v.spread40)} minutes.` }),
  'warm-mornings-reshuffle': (v) => ({ headline: `In *${n(v.warm_count)} of ${n(v.cities)}* races, the order changed more on the warmest morning.`, dek: 'After 20K, against the coolest morning.' }),

  // Courses and weather
  'same-race-warmer-return': (v) => ({ headline: `Back at a race on a much warmer morning, 35–40K was *${pct(n(v.warm_late), 0)} slower*.`, dek: 'After starting as quickly. Records linked by name.' }),
  'downhill-start-quick-first-5k': (v) => ({ headline: `On steep climbing starts, at most *${pct(n(v.uphill_max))}* ran their quickest 5K first.`, dek: `Finishes in the races with the steepest climbing starts. On the steepest downhill ones, ${pct(n(v.falling_median))}.` }),
  'boston-packed-front-long-back': (v) => ({ headline: `In Boston, the back trails the median *${ratio(n(v.ratio), 1)} as far* as the front leads.`, dek: `The 90th percentile finish against the 10th. Elsewhere, ${ratio(n(v.typ_ed), 1)}.` }),
  'races-that-warmed-up': (v) => ({ headline: `On days warming most, sustained slowdown ran *${Math.round(n(v.most) * 100)} points above* usual.`, dek: `The race's usual share, at similar start temperatures. On days warming least, ${Math.round(Math.abs(n(v.least)) * 100)} below.` }),
  'boston-slowest-before-35k': (v) => ({ headline: `In Boston, *${pct(n(v.b))}* ran their slowest 5K from 30K to 35K.`, dek: `Across all races, ${pct(n(v.typ))} of finishes did.` }),
  'where-each-race-slows': (v) => ({ headline: `New York finishes ran 20–25K *${pct(n(v.ny), 1)} slower* than 5–20K.`, dek: `At the same early pace. In ${v.next_city}, ${pct(n(v.next), 1)}.` }),
  'each-race-keeps-its-profile': (v) => ({ headline: `*${pct(n(v.share))}* of editions paced most like another of the same race.`, dek: `A random pick would give ${pct(n(v.chance))}.` }),
  'cooler-mornings-more-even-pacing': (v) => ({ headline: `In *${count(n(v.lower_clear))} of ${count(n(v.races))}* races, fewer held an even pace on warmer mornings.`, dek: 'A smaller share of finishes than on cooler ones.' }),
  'finishing-kick-by-city': (v) => ({ headline: `In Boston, *${pct(n(v.bos))}* of finishes sped up after 40K.`, dek: `In the typical edition. In Chicago, ${pct(n(v.chi))}.` }),
  'wind-about-the-same': (v) => ({ headline: `Warmer mornings had *${Math.round(n(v.warm) * 100)} points more* sustained slowdown share.`, dek: "Against the race's usual. Windier ones were within a point of it." }),
  'same-race-different-year': (v) => ({ headline: `${v.race}'s sustained slowdown share ran *from ${pct(n(v.lo))} to ${pct(n(v.hi))}*.`, dek: `Across editions: highest in ${v.hi_year}, lowest in ${v.lo_year}.` }),
  'mornings-vary-by-year': (v) => ({ headline: `In *${n(v.wider) === n(v.races) ? 'each' : count(n(v.wider))} of ${count(n(v.races))} races*, mornings varied more by year than by race.`, dek: "Start temperatures across a race's editions, against the gap between the races' typical mornings." }),
  'climb-a-loose-guide': (v) => ({ headline: `Hilly Boston's slowdown share was *${Math.round(n(v.gap) * 100)} points below* flat Gold Coast's.`, dek: 'Sustained slowdowns, at the same early pace.' }),
  'new-york-sped-up-at-25k': (v) => ({ headline: `In New York, *${pct(n(v.ny))}* of finishes sped up at 25–30K.`, dek: `At least ${pct(n(v.margin))} quicker than 20–25K. In the typical race, ${pct(n(v.typ))}.` }),
  'second-20k-quicker-by-city': (v) => ({ headline: `In Valencia, *${pct(n(v.top))}* of finishes ran 20–40K quicker than 0–20K.`, dek: `On average across editions. That is ${ratio(n(v.ratio), 1)} the share in New York.` }),

  // Who runs
  'women-slow-down-less': () => ({ headline: "Men's finishes slowed down *more than twice as often* as women's.", dek: 'Sustained slowdowns, at the same finish time.' }),
  'big-birthday-bulge': (v) => ({ headline: `In New York, ages 40, 50, 60 and 70 hold *${pct(n(v.lo))} to ${pct(n(v.hi))} more* finishes.`, dek: 'Each against the average of the ages either side.' }),
  'women-outnumber-men-mid-20s': (v) => ({ headline: `Women's share of finishes peaked at *${pct(n(v.peak))}*, at age ${n(v.peak_age)}.`, dek: `Under half from ${n(v.first_under)} to ${n(v.last_age)}, in the ${races(v)} compared.` }),
  'age-barely-shows-until-45': (v) => ({ headline: `At 45, men's median finish was *${min(v.d1)} minutes* slower than at 25.`, dek: `By 65, ${min(v.d2)} more. In ${races(v)}.` }),
  'women-median-matches-older-men': (v) => ({ headline: `Men's median at 50–54 beat women's at 30–34 in *all ${count(n(v.eds))} editions*.`, dek: `At 55–59, in ${count(n(v.eds_m55_ahead))}.` }),
  'sixties-beat-the-young-median': (v) => ({ headline: `*${pct(n(v.m6064))}* of men's 60–64 finishes beat the men's 25–34 median.`, dek: `Recorded ages, in ${races(v)}.` }),
  'seventy-plus-under-four': (v) => ({ headline: `*${count(n(v.u4))}* finishes at 70 or older came in under 4:00.`, dek: `Of ${count(n(v.n70))} at that age; ${count(n(v.u5))} came in under 5:00.` }),
  'sub-3-not-only-for-the-young': (v) => ({ headline: `*${pct(n(v.m40))}* of men's finishes under 3:00 came at 40 or older.`, dek: `Recorded ages, in ${races(v)}.` }),
  'women-beat-the-median-man': (v) => ({ headline: `*${pct(n(v.share))}* of women's finishes beat the median men's finish.`, dek: 'In the typical edition.' }),
  'older-finishes-draw-level': (v) => ({ headline: `At 40K, finishes at 60–69 were *${gap(v.g40)} ahead* of those at 18–29.`, dek: `At the same finish minute. At 20K they were ${gap(v.g20)} behind.` }),
  'younger-finishes-slowed-more': (v) => ({ headline: `At 70–79, *${pct(n(v.old))}* of men's 4:00–4:30 finishes slowed down.`, dek: `With a sustained slowdown. Under 30, ${pct(n(v.young))}.` }),
  // The two ends in plain words; the chart names the same two ends of its scale (December 23, 2026: "at the 5th
  // percentile" told a first-time reader nothing about which end is quick).
  'gap-widest-at-the-front': (v) => ({ headline: `Near the front, women's finishes were *${pct(n(v.front), 1)}* slower than men's.`, dek: `Near the back, ${pct(n(v.back), 1)}. In the typical edition.` }),
  'front-of-the-field-is-younger': (v) => ({ headline: `The quickest 1% of men's finishes had a median age of *${count(n(v.top1))}*.`, dek: `All men's, ${count(n(v.all))}. Recorded ages, in ${races(v)}.` }),
  'new-york-2006-vs-2025': (v) => ({ headline: "At 53 or older, women's share of New York finishes *doubled*.", dek: `From ${pct(n(v.a53))} in 2006 to ${pct(n(v.b53))} in 2025.` }),
  'even-pace-paradox': (v) => ({ headline: `At the same finish time, *${pct(n(v.women), 1)}* of women's finishes were even-paced.`, dek: `Of men's, ${pct(n(v.men), 1)}.` }),
  'womens-share-by-finish-time': (v) => ({ headline: `Under 3:00, *${pct(n(v.sub3))}* of finishes were women's.`, dek: `In the typical edition. From ${at(v.cross)} to ${at(v.last_end)}, women's were over half.` }),
  'womens-share-by-city': (v) => ({ headline: `*${pct(n(v.top), 1)}* of ${v.top_city}'s finishes under 4:00 were women's.`, dek: `Each race's latest edition. In ${v.low_city}, ${pct(n(v.low), 1)}.` }),

  // Over the years
  'slowdowns-run-in-streaks': (v) => ({ headline: `After three sustained slowdowns, a 4th finish had one *${pct(n(v.three))}* of the time.`, dek: `After none, ${pct(n(v.none))}. Records linked by name.` }),
  'fields-halved-in-2021': (v) => ({ headline: `In 2021, New York recorded *${pct(n(v.ny21))}* of its 2019 finishes.`, dek: `In ${n(v.ny_year)}, ${pct(n(v.ny_latest))}. All ${countWord(n(v.races))} races shown have since topped 2019.` }),
  'sub-3-went-mainstream': (v) => ({ headline: `Men's finishes under 3:00 rose to *${ratio(n(v.ratio), 1)}* their 2013–19 share.`, dek: `The median of ${countWord(n(v.races))} big races in 2022–25. The share rose in all ${countWord(n(v.races))}.` }),
  'most-records-appear-once': (v) => ({ headline: `Names with three or more finishes hold *${pct(n(v.held3), 1)}* of all finishes.`, dek: `${pct(n(v.rec3), 1)} of records linked by name.` }),
  'new-york-2021-returners': (v) => ({ headline: `*${pct(n(v.r21))}* of New York 2021 finishes were by recent returners.`, dek: `Records linked by name to a New York finish in the five years before. Typically, ${pct(n(v.usual))}.` }),
  'place-in-the-field-sticks': (v) => ({ headline: `*${pct(n(v.front))}* of quickest-fifth finishes were followed by another.`, dek: 'The next finish was in the quickest fifth too. Records linked by name.' }),
  'quicker-every-time': (v) => ({ headline: `Getting quicker every time was *${ratio(n(v.vs_random), 1)}* as common as in random order.`, dek: `${pct(n(v.dec), 1)} of records linked by name, over their first five finishes.` }),
  'even-pacing-rose-since-2019': (v) => ({ headline: `In Amsterdam, *${pct(n(v.a1))}* paced evenly in 2022–25, up from ${pct(n(v.a0))}.`, dek: `Against 2013–19. Even pacing was more common in ${countWord(n(v.up))} of ${countWord(n(v.races))} big races.` }),
  'just-over-3-then-next': (v) => ({ headline: 'After 2:59 or 3:00, the next finish shows *no jump at the mark*.', dek: `Under 3:00 next time: ${pct(n(v.under))} after a 2:59, ${pct(n(v.over))} after a 3:00. Records linked by name.` }),
  'quicker-second-20k-again': (v) => ({ headline: `After a quicker second 20K, another came *${ratio(n(v.ratio), 1)}* as often.`, dek: '20–40K quicker than 0–20K, against after a slower one. Records linked by name.' }),
  'women-at-the-front-grew': (v) => ({ headline: `Under 3:30 in Berlin, women's share of finishes rose to *${shareText(n(v.last))}*.`, dek: `In ${v.y1}, from ${pct(n(v.first), 1)} in ${v.y0}.` }),
  'new-york-got-younger': (v) => ({ headline: `The under-30s' share of New York finishes rose to *${pct(n(v.u25))}*.`, dek: `In 2025, from ${pct(n(v.u06))} in 2006. The over-60s' rose from ${pct(n(v.o06))} to ${pct(n(v.o25))}.` }),
  'quicker-finishes-more-repeatable': (v) => ({ headline: `After a finish under 3:00, *${pct(n(v.fast))}* came within 2% of it next time.`, dek: `After 5:00–6:00, ${pct(n(v.slow))}. Records linked by name.` }),
  'womens-share-rose-in-most-races': (v) => ({ headline: `In Copenhagen, women's share of finishes rose to *${pct(n(v.c1))}*.`, dek: `In ${n(v.c1_year)}, from ${pct(n(v.c0))} in ${n(v.c0_year)}. It rose in ${count(n(v.up))} of ${count(n(v.races))} races whose editions span 10+ years.` }),
  'same-records-years-later': (v) => ({ headline: `Eight years on, records first seen at 50–59 were *${min(v.fifties)} minutes* slower.`, dek: `At 18–29, ${min(v.young)} minutes quicker. Records linked by name.` }),
  'five-races-in-same-share': (v) => ({ headline: `Sustained slowdowns were as common at a fifth finish: *${shareText(n(v.fifth))}*.`, dek: `Of first finishes, ${shareText(n(v.first))}. Records linked by name.` }),
  'every-new-york-in-the-data': (v) => ({ headline: `*${count(n(v.all16))}* records finished ${count(n(v.top))}+ of ${count(n(v.n_eds))} New York editions.`, dek: `Linked by name. ${count(n(v.ten))} finished at least 10.` }),
};
