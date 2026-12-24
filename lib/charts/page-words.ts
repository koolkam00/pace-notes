/**
 * The words a chart's page sets around its plot (the site-ten spec, sections 0.5 and 4; added December 22, 2026): the
 * axis title every chart carries above its plot, the names of its table's columns, and, for a chart whose marks a reader
 * steps through, what its readout says at a mark. A readout line is a phrase, never a bare label: "15.0% slower than
 * men's", "7.3% at the 90th percentile". Phrases name quantities and state no reading, so they stay in the fallback
 * state, and they hold no figure of the data: every number in a line comes from the chart's file (lib/charts/walk.ts).
 *
 * `{}` in a phrase is the name of the mark it speaks about (a comparison's other mark, a line's other series), as the
 * drawing prints it, with a leading word in lower case. scripts/verify-charts.cjs fails on a chart without an axis title
 * and on a readout without its phrases.
 */
export type ReadWords = {
  /** The line over the figure, around the mark's name ("Recorded age {}"); the name alone when absent. */
  label?: string;
  /** What the figure is a figure of ("of men's finishes"). */
  unit: string;
  /** The comparison line after its number ("of women's", "at the {} percentile"). */
  other?: string;
  /** A comparison made with an interval: the words before it ("middle half"). */
  before?: string;
  /** The x a line chart's readout opens on, where its marks name none the headline is about. */
  start?: number;
};
export type PageWords = {
  /** What the plot shows, in words with its unit: above the plot, left-aligned, and the caption of its table. */
  axis: string;
  /** The axis title and the table's columns while the takeaway's guard does not hold, where the drawing then shows another quantity (lib/charts/registry.ts). */
  plain?: { axis: string; value: string; group?: string };
  /** The two ends of a chart whose rows run along a scale, said over its first row and under its last. */
  ends?: [string, string];
  /** The table's first column, where its cells name groups. */
  group?: string;
  /** The table's value column, where the spec has no name for it. */
  value?: string;
  read?: ReadWords;
  /** The names of a line chart's stops in order, where its axis names only some of them (a blank tick, the finish). */
  stops?: string[];
  /** Marks whose names need words of their own in the readout ("Same finish" reads "At the same finish time"). */
  names?: Record<string, string>;
  /** The same for a name inside a comparison ("Finish" reads "the finish"). */
  says?: Record<string, string>;
};

export const PAGE_WORDS: Record<string, PageWords> = {
  'minute-before-the-hour': { axis: 'Marathon finishes in each minute', read: { label: 'Finished in {}', unit: 'finishes', other: 'in the next minute' } },
  'women-slow-down-less': { axis: 'Share of finishes with a sustained slowdown, by finish time', group: 'Finish time', read: { label: 'Finished in {}', unit: 'of men’s finishes', other: 'of women’s' }, names: { 'Same finish': 'At the same finish time' } },
  'second-20k-rarely-quicker': { axis: 'Share of finishes with a quicker second 20K', group: 'Finishes', value: 'Second 20K quicker' },
  'same-second-different-20k': { axis: 'Share of pairs, by the gap between their 20K splits (minutes:seconds)', read: { label: '20K splits {} apart', unit: 'of pairs' } },
  'slowdowns-run-in-streaks': { axis: 'Share of 4th finishes with a sustained slowdown, by how many of the first three had one', group: 'First three finishes', value: '4th with a sustained slowdown' },
  'every-race-has-its-minute': { axis: 'Share of editions, by the minute with the most finishes', group: 'Race' },
  'big-birthday-bulge': { axis: 'New York finishes at each recorded age', read: { label: 'Recorded age {}', unit: 'finishes', other: 'at the next age' } },
  'where-slowdowns-began': { axis: 'Sustained slowdowns, by the mat where they began: each square is 1 in 100', group: 'Where it began', value: 'Share of slowdowns' },
  'same-race-warmer-return': { axis: 'Slower (+) or quicker (−) than the same record’s last visit, in each section', read: { unit: 'on a much warmer morning', other: 'when about the same' } },
  'same-four-hours-different-place': { axis: 'Share of each city’s finishes that came after 4:00', group: 'City', value: 'Finished after 4:00', read: { unit: 'finished after 4:00', other: 'in {}' } },
  'late-climber-came-in-first': { axis: 'How often the one behind at 30K finished ahead, by minutes behind at 30K', group: 'Minutes behind at 30K', value: 'Finished ahead' },
  'women-outnumber-men-mid-20s': { axis: 'Women’s share of finishes at each recorded age', read: { label: 'Recorded age {}', unit: 'women' } },
  'fields-halved-in-2021': { axis: 'Finishes as a share of the race’s 2019 finishes', group: 'Race', read: { unit: 'of its 2019 finishes', other: 'in 2021' } },
  'ahead-at-20k-gone-by-40k': { axis: 'How far 3:59 finishes were ahead of 4:00 splits at each mat (minutes:seconds)', read: { label: 'At {}', unit: 'at the median', other: 'at the upper quartile', start: 5 }, stops: ['Start', '5K', '10K', '15K', '20K', '25K', '30K', '35K', '40K', 'Finish'], names: { Start: 'At the start', Finish: 'At the finish' } },
  'rarely-back-to-early-pace': { axis: 'Share of finishes, by their quickest later 5K against their 5–20K pace', group: 'Later 5Ks', value: 'Share of finishes' },
  'one-hour-holds-half': { axis: 'Finishes in every two minutes', read: { label: 'Finished {}', unit: 'finishes', other: 'in the next two minutes' } },
  'downhill-start-quick-first-5k': { axis: 'Share of finishes whose quickest 5K was the first, by how steeply that 5K falls (−) or climbs (+)' },
  'sub-3-went-mainstream': { axis: 'Share of men’s finishes under 3:00 in 2022–25, as a multiple of 2013–19', group: 'Race', value: 'Times the 2013–19 share', read: { unit: 'its 2013–19 share', other: 'for the {}' }, says: { 'Median of eight': 'median of eight races' } },
  'age-barely-shows-until-45': { axis: 'Median finish at each recorded age', read: { label: 'Recorded age {}', unit: 'men’s median finish', other: 'women’s', start: 45 } },
  'same-20k-different-finish': { axis: 'Finish time, by how the first 5K compared with 5–20K pace', group: 'First 5K', read: { label: 'First 5K {}', unit: 'median finish', before: 'middle half' }, names: { 'Steady (±1%)': 'First 5K steady (±1%)' } },
  'matched-at-every-mat': { axis: 'Share of finishes in step with another at every mat, by finish time', group: 'Finish time', value: 'In step at every mat', read: { label: '{} finishes', unit: 'in step with another at every mat', other: 'of {} finishes' }, names: { 'All finishes': 'All finishes' } },
  'only-1-in-20-under-3': { axis: 'Finishes by finish time: each square is 1 in 100', group: 'Finish time', value: 'Share of finishes' },
  'most-records-appear-once': { axis: 'Records linked by name with three or more finishes', group: 'Counted by', value: 'Share', plain: { axis: 'Records linked by name', group: 'Finishes held', value: 'Records' } },
  'boston-packed-front-long-back': { axis: 'Minutes from the median finish, in each race’s typical edition', group: 'Race', read: { unit: 'at the 90th percentile', other: 'at the 10th' } },
  'sixties-beat-the-young-median': { axis: 'Share of men’s finishes quicker than the men’s 25–34 median, by recorded age', group: 'Recorded age', value: 'Under the 25–34 median', read: { label: 'Recorded age {}', unit: 'under the men’s 25–34 median', other: 'at {}' } },
  'when-the-front-1-percent-finish': { axis: 'Share of finishes past each mat by the time the quickest 1% had finished, in the typical edition', group: 'Mat', value: 'Already past it' },
  'quickest-and-slowest-5k': { axis: 'Share of finishes whose quickest, or slowest, 5K was the one named', group: '5K' },
  'new-york-2021-returners': { axis: 'Share of New York finishes from records with a New York finish in the five years before', group: 'Year', value: 'Returned within five years', read: { label: 'New York {}', unit: 'had a finish there in the five years before', other: 'in {}' } },
  'seventy-plus-under-four': { axis: 'Finishes at a recorded age of 70 or older', group: 'Finish time', value: 'Finishes at 70+' },
  'shared-second': { axis: 'Share of finishes that shared their exact second with another, by field size', group: 'Field size', value: 'Shared their second' },
  'races-that-warmed-up': { axis: 'Sustained slowdown share against the race’s usual, by how much the day warmed', group: 'Warming over four hours', value: 'Against the race’s usual' },
  'place-in-the-field-sticks': { axis: 'Share of next finishes that landed in each fifth of the field', group: 'This finish' },
  'mens-median-on-the-mark': { axis: 'Share of finishes under 4:00', group: 'Finishes', value: 'Under 4:00' },
  'even-pace-1-in-13': { axis: 'Share of finishes with every 5K within 3% of their average pace, by finish time', group: 'Finish time', value: 'Kept every 5K within 3%', read: { label: '{} finishes', unit: 'kept every 5K within 3%', other: 'of {} finishes' } },
  'how-spread-out-each-race-is': { axis: 'Finish times in each race’s typical edition: median, middle half and 10th to 90th percentile', group: 'Race', read: { unit: 'median finish', before: 'middle half' } },
  'pairs-in-step-split-up': { axis: 'Share of pairs in step to 20K, by the section where they came apart', group: 'Section', value: 'Came apart' },
  'sub-3-not-only-for-the-young': { axis: 'Share of men’s finishes under 3:00, by recorded age in five-year bands', group: 'Band starts at', value: 'Share of men’s sub-3:00 finishes', read: { label: 'Recorded age from {}', unit: 'of men’s finishes under 3:00' }, names: { '<25': 'Recorded age under 25', '55+': 'Recorded age 55 or older' } },
  'quicker-every-time': { axis: 'Share of records whose first five finishes each beat the one before', group: 'Records', value: 'Quicker every time' },
  'later-slowdowns-up-front': { axis: 'Sustained slowdowns in each fifth of the field at 20K, by where they began', group: 'Place at 20K' },
  'leads-overturned': { axis: 'Share of pairs that finished in the reverse order, by their gap at 20K, in the typical edition', ends: ['Closest at 20K', 'Furthest apart at 20K'], group: 'Gap at 20K', value: 'Finished in reverse order', read: { label: '{} apart at 20K', unit: 'finished in the reverse order', other: 'when {} apart' } },
  'women-median-matches-older-men': { axis: 'Minutes the men’s median was ahead of the women’s 30–34 median, one dot an edition', group: 'Recorded age' },
  'quick-double-mostly-slower': { axis: 'Share of pairs whose second finish was quicker, by the average of the two', group: 'Average of the two', read: { label: 'Pairs averaging {}', unit: 'quicker within three weeks', other: 'a year on' } },
  'boston-slowest-before-35k': { axis: 'Share of finishes whose slowest 5K was 30–35K', group: 'Race', value: 'Slowest at 30–35K' },
  'time-in-hand-for-4': { axis: 'Share that finished under 4:00, by minutes ahead of (+) or behind (−) 4:00 splits', read: { label: '{} against 4:00 splits at 20K', unit: 'finished under 4:00', other: 'with the same margin at 40K' }, names: { '+0:00': 'On 4:00 splits at 20K', '0:00': 'On 4:00 splits at 20K' } },
  'even-pacing-rose-since-2019': { axis: 'Share of finishes with every 5K within 3% of their average pace', group: 'Race', read: { unit: 'in 2022–25', other: 'in 2013–19' } },
  'women-beat-the-median-man': { axis: 'Women’s finishes against the median men’s finish: each square is 1 in 100', group: 'Women’s finishes', value: 'Share' },
  'middle-split-orders-the-field': { axis: 'Share of finishes each section’s split alone puts near their final place, in the typical edition', group: 'Section', value: 'Near their final place', read: { label: 'The {} split alone', unit: 'near their final place', other: 'from {}' } },
  'just-over-3-then-next': { axis: 'Share whose next finish was under 3:00, by the minute of the earlier one', read: { label: 'Earlier finish of {}', unit: 'next finished under 3:00', start: 10770 } },
  'where-each-race-slows': { axis: 'How much slower 20–25K was than 5–20K pace, in the typical edition', group: 'Race', value: '20–25K against 5–20K pace' },
  'older-finishes-draw-level': { axis: 'Finishes at 60–69 behind (+) or ahead (−) of those at 18–29 (minutes:seconds)', read: { label: 'At {}', unit: 'against finishes at 18–29' }, names: { Finish: 'At the finish' } },
  'fields-stretching-out': { axis: 'Minutes the middle 80% of finishes widened, first editions to latest', group: 'Race', value: 'Wider by', read: { unit: 'wider', other: 'in {}' } },
  'bigger-fade-later-finish': { axis: 'Median pace against the finish’s own 5–20K pace, in each section', group: 'Finish time' },
  'quicker-second-20k-again': { axis: 'Share of next finishes with a quicker 20–40K than 0–20K', group: 'Earlier finish', value: 'Did it next time' },
  'three-hour-crowd-at-20k': { axis: 'How many more finishes were on 2:59 splits than on 3:00 splits', group: 'Mat', value: '2:59 over 3:00 splits', read: { label: 'At {}', unit: 'on 2:59 splits than on 3:00 splits', other: 'at {}' }, names: { Finish: 'At the finish' }, says: { Finish: 'the finish' } },
  'each-race-keeps-its-profile': { axis: 'Share of editions paced most like another edition of the same race', group: 'Editions', value: 'Matched their own race' },
  'long-back-of-the-field': { axis: 'How far each part of the field was from the median finish, in the typical edition', group: 'Part of the field', value: 'From the median' },
  // `start: Infinity` is no point of the line, so the readout opens on its last one (lib/charts/walk.ts): the latest
  // edition, which the headline names. Without it the readout opened on the first, the 6% of 2005.
  'women-at-the-front-grew': { axis: 'Women’s share of finishes under 3:30, edition by edition', read: { unit: 'women, in Berlin', other: 'in {}', start: Infinity } },
  'slowed-in-every-5k': { axis: 'Share of finishes with each 5K after 20K slower than the one before, by finish time', group: 'Finish time', value: 'Slowed in every 5K', read: { label: '{} finishes', unit: 'slowed in every 5K after 20K', other: 'of {} finishes' } },
  'younger-finishes-slowed-more': { axis: 'Share of men’s finishes with a sustained slowdown, by recorded age', read: { label: 'Recorded age {}', unit: 'of 4:00–4:30 finishes', other: 'of {} finishes' }, names: { '<30': 'Recorded age under 30' } },
  'front-settles-early': { axis: 'Share of finishes already near their final place, at each mat', group: 'Finishing place' },
  'kick-just-under-the-mark': { axis: 'Share that ran 40K to the finish quicker than 35–40K, by finish minute', read: { label: 'Finished in {}', unit: 'ran the last stretch quicker', start: 10770 } },
  'cooler-mornings-more-even-pacing': { axis: 'Even-paced share on warmer mornings minus cooler ones, one dot a race', group: 'Races' },
  'new-york-got-younger': { axis: 'Share of New York finishes in each age group, edition by edition', read: { label: 'New York {}', unit: 'under 30', other: 'at 60 or older' } },
  'gap-widest-at-the-front': { axis: 'How much slower women’s finishes were than men’s, at each point of the field, front to back', ends: ['Front of the field', 'Back of the field'], group: 'How far into the field', value: 'Women’s slower by', read: { label: '{} the field', unit: 'slower than men’s', other: '{} the field' } },
  'two-ways-to-run-359': { axis: 'Slower (+) or quicker (−) than the finish’s own average pace, in each section', read: { unit: 'with a sustained slowdown', other: 'without one', start: 0 } },
  'slowing-that-still-gained': { axis: 'How much slower 20–40K could be than 0–20K and still gain places, at the median, by place at 20K', group: 'Tenth at 20K', value: 'Slower and still gained', read: { label: '{} tenth at 20K', unit: 'slower and still gained places', other: 'in the {}' }, names: { 'Front tenth': 'Front tenth at 20K', 'Back tenth': 'Back tenth at 20K' } },
  'finishing-kick-by-city': { axis: 'Share of finishes that sped up after 40K: typical edition, and lowest to highest', group: 'Race', read: { unit: 'in the typical edition', before: 'from', other: 'across editions' } },
  'quicker-finishes-more-repeatable': { axis: 'Share of next finishes within 2% of the one before, by the earlier finish', group: 'Earlier finish', value: 'Within 2%' },
  'ten-minutes-many-places': { axis: 'Finishes in the ten minutes around each mark, for every 40,000 in the field', group: 'Around', value: 'Of every 40,000' },
  'in-step-and-close-in-age': { axis: 'How often pairs in step at every mat were that close in age, against pairs level only at the finish, by years apart', read: { label: 'Recorded ages {} years apart', unit: 'as often' }, names: { 0: 'The same recorded age', 1: 'Recorded ages 1 year apart' } },
  'kick-but-not-early-pace': { axis: 'Share of finishes whose pace after 40K was quicker, by finish time', group: 'Finish time', read: { label: '{} finishes', unit: 'quicker than 35–40K', other: 'quicker than 5–20K' }, names: { 'All finishes': 'All finishes' } },
  'women-move-up-after-20k': { axis: 'Share of woman–man pairs with the woman ahead at each mat, in the typical edition', read: { label: 'At {}', unit: 'of pairs, the woman ahead', start: 7.439 }, stops: ['5K', '10K', '15K', '20K', '25K', '30K', '35K', '40K', 'Finish'], names: { Finish: 'At the finish' } },
  'wind-about-the-same': { axis: 'Sustained slowdown share against the race’s usual', group: 'Morning', value: 'Against the race’s usual' },
  'in-step-once-in-step-again': { axis: 'Share of later editions in which the same two were in step again', group: 'The first time', value: 'In step again' },
  'front-of-the-field-is-younger': { axis: 'Median recorded age of men’s finishes', group: 'Part of the field', value: 'Median recorded age' },
  'seconds-before-the-mark': { axis: 'Finishes in every ten seconds', read: { label: 'Finished {}', unit: 'finishes', other: 'in the next ten seconds' } },
  'steady-before-20k': { axis: 'Share of finishes with a sustained slowdown, by 15–20K against 5–10K pace', group: '15–20K against 5–10K', value: 'Had a sustained slowdown' },
  'new-york-2006-vs-2025': { axis: 'Women’s share of New York finishes, by recorded age', group: 'Recorded age', read: { label: 'Recorded age {}', unit: 'women in 2025', other: 'in 2006' } },
  'steady-climbers-twice-fallers': { axis: 'Finishes by whether they gained or lost places at every mat after 20K: each square is 1 in 100', group: 'After 20K', value: 'Share of finishes' },
  'same-race-different-year': { axis: 'Sustained slowdown share: typical edition, and lowest to highest', group: 'Race', read: { unit: 'in the typical edition', before: 'from', other: 'across editions' } },
  'mornings-vary-by-year': { axis: 'Warmest minus coolest start across a race’s editions', group: 'Race', value: 'Warmest minus coolest' },
  'a-year-apart': { axis: 'Share of pairs, by how much slower (+) or quicker (−) the next finish was', read: { label: 'Next finish {}', unit: 'of pairs' } },
  'order-shuffled-faster-after-20k': { axis: 'How much finishes changed places in each 5K, against 15–20K', group: '5K', value: 'Times the 15–20K change', read: { label: 'During {}', unit: 'the changes of 15–20K', other: 'in {}' } },
  'womens-share-rose-in-most-races': { axis: 'Women’s share of finishes, earliest edition to latest', group: 'Race', read: { unit: 'women in the latest edition', other: 'in the earliest' } },
  'climb-a-loose-guide': { axis: 'Sustained slowdown share, by the course’s total climb' },
  'where-the-slow-day-happened': { axis: 'Share of the gap between a record’s quickest and slowest finish, and of the distance', group: 'Section', read: { unit: 'of the time gap', other: 'of the distance' } },
  'even-ten-minute-marks': { axis: 'How sharply finishes drop across each ten-minute mark, against nearby minutes', group: 'Marks' },
  'even-pace-paradox': { axis: 'Share of finishes with every 5K within 3% of their average pace', group: 'Finish time', read: { label: 'Finished in {}', unit: 'of women’s finishes', other: 'of men’s' }, names: { 'Same finish': 'At the same finish time', 'Under 3:30': 'Finished under 3:30', '4:30+': 'Finished in 4:30 or more', 'All finishes': 'All finishes' } },
  'new-york-sped-up-at-25k': { axis: 'Share of finishes that ran 25–30K at least 2% quicker than 20–25K, one dot a race', group: 'Races' },
  'same-records-years-later': { axis: 'Minutes slower (+) or quicker (−) than the first linked finish, by years since', read: { label: '{} years after the first finish', unit: 'first seen at 50–59', other: 'first seen at {}' }, names: { 1: '1 year after the first finish' } },
  'slowest-5k-after-20k': { axis: 'Share of finishes, by how much slower their slowest late 5K was than 5–20K pace', read: { label: 'Slowest 5K {}', unit: 'of finishes' } },
  'womens-share-by-finish-time': { axis: 'Women’s share of finishes in each 15 minutes', group: 'Finished from', value: 'Women', read: { label: 'Finished from {}', unit: 'women' }, names: { '<3:00': 'Finished under 3:00' } },
  'how-a-race-spreads-out': { axis: 'Minutes between the 10th and 90th percentile at each mat, in the typical edition', read: { label: 'At {}', unit: 'across the middle 80%' }, stops: ['Start', '5K', '10K', '15K', '20K', '25K', '30K', '35K', '40K'], names: { Start: 'At the start' } },
  'men-bunch-at-round-marks': { axis: 'Finishes in the minute before each mark, as a multiple of the minute after', group: 'Mark', read: { label: 'The minute before {}', unit: 'the minute after, men’s', other: 'women’s' } },
  'five-races-in-same-share': { axis: 'Share with a sustained slowdown at each linked finish, the same records throughout', read: { label: '{} linked finish', unit: 'had a sustained slowdown' } },
  'womens-share-by-city': { axis: 'Women’s share of finishes under 4:00, latest edition', group: 'Race', value: 'Women', read: { unit: 'women', other: 'in {}' } },
  'warm-mornings-reshuffle': { axis: 'Pairs whose order changed after 20K: warmest morning minus coolest, one dot a race', group: 'Races' },
  'most-ran-second-5k-quicker': { axis: 'Share of finishes that ran 5–10K quicker than 0–5K, by finish time', group: 'Finish time', value: 'Ran 5–10K quicker', read: { label: '{} finishes', unit: 'ran the second 5K quicker', other: 'of {} finishes' } },
  'second-20k-quicker-by-city': { axis: 'Share of finishes with a quicker 20–40K than 0–20K, one dot a race', group: 'Races' },
  'every-new-york-in-the-data': { axis: 'Records linked by name, by how many of 17 New York editions they finished', group: 'Editions finished', value: 'Records' },
};

/** A mark's name inside a sentence: a leading word in lower case ("under 3:00", "all races"); a race keeps its capital. */
export const inSentence = (name: string) => (/^(Under|All|Front|Back|Within|Quickest|Slowest|Still|At|Least|Most|About|Median|Upper|Lower) ?/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name);

/** A readout's line over its figure. */
export function markName(words: PageWords, name: string): string {
  const own = words.names?.[name];
  if (own !== undefined) return own;
  return words.read?.label ? (words.read.label.startsWith('{}') ? words.read.label.replace('{}', name) : words.read.label.replace('{}', inSentence(name))) : name;
}
/** A comparison's words after its number, about the mark or series named. */
export const otherWords = (words: PageWords, name: string) => (words.read?.other ?? '').replace('{}', words.says?.[name] ?? inSentence(name));
