import { UnitLink as Link } from '@/components/UnitsProvider';
import { halfPin, halfTiers, readHalf } from '@/lib/half-server';
import type { HalfBatteryId, HalfLinked, HalfManifest, HalfPacing } from '@/lib/half-types';
import { halfCardWords } from '@/lib/charts/text/half';
import { DISTANCE_LABEL } from '@/components/tools/DistanceTag';
import { GUN_TIMES, inline, tierWords } from '@/lib/tiers';
import { FLAGSHIP_CLAUSES, PACE_CLAUSES, flagshipFailures, flagshipGuard, halfCitiesFrom, halfExtraFrom, halfPaceBands, halfPaceFasterFrom, halfPaceFrom, halfPacing, halfSexesFrom, paceBandLabel, womenBandsPublished } from '@/lib/nuggets/half';
import { STORIES, halfManifest, storyHref } from '@/lib/stories';
import { floorHM } from '@/lib/tools/half-to-full';
import { Definition, Detail, Topic, and, dataHref, day, editionList, n, pctText } from './shared';
import { shortRace, theRace } from '@/lib/race-names';

/**
 * The half-marathon parts of /methodology (spec section 5): what the half results are, verified and unverified results,
 * how half and marathon records are linked, the definitions the half pages use, how the half figures and the flagship's
 * are worked out, the tools' half panels, the cards and the half downloads. Every count is read from the verified half
 * manifest or its family files, never typed; each piece renders nothing when the half data is not in this build. This
 * page is the one place the words "verified" and "unverified" appear outside the scope chip.
 */

const pct0 = (share: number) => pctText(share, 0);
/** analysis/half_pairs.py CLOSE_MARATHON_DAYS: the window of review R6's close-marathon count (recounted by verify-half --html). */
const CLOSE_MARATHON_DAYS = 13;
/** Whole percent from 10% up, one decimal below (0.1% is not 0%). */
const pctFit = (share: number) => pctText(share, share >= 0.1 ? 0 : 1);
const min1 = (seconds: number) => `${seconds >= 0 ? '+' : '−'}${(Math.abs(seconds) / 60).toFixed(1)}`;
const minutesOf = (seconds: number) => Math.round(seconds / 60);
const plusMin = (seconds: number) => `${seconds >= 0 ? '+' : '−'}${Math.abs(minutesOf(seconds))}`;
/** The countries the verified results come from, by ISO 3166 code (field.json checks.countries). */
const COUNTRY: Record<string, string> = {
  AT: 'Austria', BE: 'Belgium', CH: 'Switzerland', CZ: 'Czechia', DE: 'Germany', DK: 'Denmark', ES: 'Spain', FR: 'France', GB: 'the United Kingdom',
  IE: 'Ireland', IT: 'Italy', NL: 'the Netherlands', NO: 'Norway', PL: 'Poland', PT: 'Portugal', SE: 'Sweden', US: 'the United States',
};
const countryName = (code: string) => COUNTRY[code] ?? code;
const NUMBER_WORD = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const countWord = (k: number) => NUMBER_WORD[k] ?? n(k);
const lowerWord = (k: number) => countWord(k).toLowerCase();
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/**
 * An edition's city: the producer's label up to a long race label's colon ("Kraków: Cracovia …" is Kraków), so one race
 * under two labels reads as one ("Kraków 2022 and 2025", not "Kraków 2025" beside "Cracovia Półmaraton Królewski 2022";
 * review, October 30, 2026).
 */
const cityName = (label: string) => { const city = label.split(': ')[0]; return city.charAt(0).toLocaleUpperCase('en-US') + city.slice(1); };
const COUNTRY_ADJECTIVE: Record<string, string> = { NO: 'Norwegian', FR: 'French', PT: 'Portuguese', AT: 'Austrian', PL: 'Polish', DE: 'German' };
/** The battery's members in words. `other_marathons` leaves out the two marathon cities with the most pairs, named from
 * the data (linked.json checks.other_marathons.without), never typed. */
const batteryWords = (linked: HalfLinked): Record<HalfBatteryId, string> => ({
  pooled: 'all pairs',
  verified_halves: 'verified halves only',
  verified_federation: 'verified halves without the weaker stamps',
  verified_road: 'verified halves without the trail halves',
  other_marathons: `without the ${and(linked.checks.other_marathons.without.map((x) => theRace(x.city)))} marathons`,
  ns_keys_1: 'the rarest names only, one age key per name and sex',
  one_per_person: 'one pair per record, the latest',
  editions_equal_20: 'marathon editions of at least 20 pairs, weighted equally',
  editions_equal_100: 'marathon editions of at least 100 pairs, weighted equally',
  city_equal: 'marathon cities weighted equally',
});

/** What each "From the half" card draws. */
const CARD_TOPICS: Record<string, string> = {
  'half-under-2': 'half finishes under 2:00',
  'half-more-women': 'women in the same city’s half and marathon',
  'half-double': 'the marathon against double the half',
  'half-same-half': 'women’s and men’s sustained slowdowns after the same half',
};

/** What each half file holds, for Downloads. */
const HALF_FILE_TOPICS: Record<string, string> = {
  'field.json': 'half finish times in verified results',
  'women.json': 'women’s share by finish band, and the same city’s half and marathon',
  'linked.json': 'the marathons after each half time, records linked by name',
  'tools/half-to-full.json': 'the predictor’s copy of those windows',
  'cards.json': 'the From the half cards’ plots and values',
};

/**
 * Where the pairs come from, for the limits sentences: `checks.pairs_from`, the fewest marathon cities (over every
 * marathon city, most pairs first) that together hold more than half of all pairs, else a plain "unevenly". Recounted by
 * verify-half --html (review, October 31, 2026: "most pairs are from the Valencia and Warsaw marathons" was runner links
 * v1's reading and stopped being true with the v4 person IDs; verify round 1, October 31, 2026: counted over by_city's
 * cities only, the sentence left out the second-largest source, a marathon with two editions).
 */
export function halfPairsFrom(linked: HalfLinked): string {
  const from = linked.checks.pairs_from;
  if (!from || from.pairs * 2 <= linked.set.pairs || !from.cities.length) return 'the pairs come unevenly from the marathons';
  const top = from.cities.map((c) => theRace(c.city));
  return `more than half of the pairs are from ${top.length === 1 ? 'one marathon' : `${lowerWord(top.length)} marathons`} (${and(top)})`;
}

/** The reasons the flagship's guard fails, in words, from its clauses (lib/nuggets/half.ts flagshipFailures). */
function fallbackReasons(linked: HalfLinked): string[] {
  const f = flagshipFailures(linked);
  const BATTERY = batteryWords(linked);
  const b = linked.checks.battery;
  const pooled = b.members.find((x) => x.id === 'pooled')!;
  const C = FLAGSHIP_CLAUSES;
  const gapMin = n(C.gap_s / 60);
  const reasons: string[] = [];
  if (f.set) reasons.push('the pairs are under the floors of the reading');
  for (const x of f.members) {
    const member = b.members.find((y) => y.id === x.id)!;
    for (const c of x.clauses) {
      if (c === 'extra') reasons.push(`${x.id === 'verified_halves' ? `with verified halves only (${pct0(linked.set.verified_half_share)} of the pairs)` : `with ${BATTERY[x.id]}`} the typical marathon took ${min1(member.extra_p50_s)} minutes over double, against the pooled ${min1(pooled.extra_p50_s)}`);
      else if (c === 'multiple') reasons.push(`with ${BATTERY[x.id]} the typical multiple is ${member.multiple_p50.toFixed(2)}, outside ${C.multiple_band[0].toFixed(2)} to ${C.multiple_band[1].toFixed(2)}`);
      else if (c === 'reexpressed') reasons.push(`${BATTERY[x.id]}, taken at the median half, is more than ${gapMin} minutes from the pooled minutes`);
      else reasons.push(`with ${BATTERY[x.id]} ${pct0(member.under_double)} came in under double`);
    }
  }
  for (const lo of f.leaveOuts) {
    const of = (k: number) => `with one verified half edition left out at a time, ${n(k)} of the ${n(lo.variants)} reruns of ${BATTERY[lo.id]}`;
    if (lo.variants === 0) reasons.push(`${BATTERY[lo.id]} has no reruns`);
    if (lo.under_floor > 0) reasons.push(`${n(lo.under_floor)} of the ${n(lo.variants)} reruns of ${BATTERY[lo.id]} hold under 100 pairs`);
    for (const c of lo.clauses) {
      const w = c.worst;
      if (c.clause === 'extra') reasons.push(`${of(c.failing)} are more than ${gapMin} minutes from the pooled minutes over double${w ? ` (the furthest, without one edition’s ${n(w.left_out)} pairs, took ${min1(w.extra_p50_s)} minutes against the pooled ${min1(pooled.extra_p50_s)})` : ''}`);
      else if (c.clause === 'multiple') reasons.push(`${of(c.failing)} have a typical multiple outside ${C.multiple_band[0].toFixed(2)} to ${C.multiple_band[1].toFixed(2)}${w ? ` (the furthest ${w.multiple_p50.toFixed(2)})` : ''}`);
      else if (c.clause === 'reexpressed') reasons.push(`${of(c.failing)} are more than ${gapMin} minutes from the pooled minutes at the median half`);
      else reasons.push(`${of(c.failing)} have ${pct0(C.under_double_max)} or more under double${w ? ` (the most ${pct0(w.under_double)})` : ''}`);
    }
  }
  return reasons;
}

/**
 * Which of half.sexes' bars this build misses, in words that state no direction (lib/nuggets/half.ts halfSexesFrom: at
 * least 20 strata; the lower share in at least nine in ten of them; at least 10 points; and nine in ten of the
 * verified-halves strata).
 */
function sexesMisses(linked: HalfLinked): string {
  const s = linked.sexes, v = linked.checks.verified.sexes;
  const misses: string[] = [];
  if (s.strata < 20) misses.push('there are fewer than 20 strata');
  if (s.women_lower < 0.9 * s.strata) misses.push('the first bar is not met');
  if (s.diff_points < 10) misses.push('the standardized shares are under 10 points apart');
  if (v.women_lower < 0.9 * v.strata) misses.push('the bar for verified halves alone is not met');
  return misses.length ? capital(and(misses)) : 'On this build every bar is met';
}

/** A change of pace with its sign and one decimal: "+3.4%", "−0.5%". */
const changeText = (v: number) => `${v < 0 ? '−' : '+'}${(Math.abs(v) * 100).toFixed(1)}%`;
/** Seconds per kilometre as a pace: 120 is "2:00". */
const paceText = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * /methodology#half-pacing: how halves are paced (the surface at the foot of /half; docs/HALF_MARATHON.md rule R5). The
 * measure, the result and edition rules, what each leaves out, the editions the screen removes, the counts, the race
 * labels that hold most results and the checks behind each sentence, every number from pacing.json. While a guard fails
 * the paragraph gives its bars and states no value the page has withdrawn (AGENTS.md rule 13). Nothing renders while the
 * family is left out under a builder floor.
 */
function HalfPacingTopic({ p }: { p: HalfPacing }) {
  const r = p.rules, c = p.cohort, f = c.funnel, o = p.overall, e = p.editions_equal, l = p.labels_equal, x = p.leave_label_out;
  const pace = halfPaceFrom(p), faster = halfPaceFasterFrom(p), bands = halfPaceBands(p);
  const C = PACE_CLAUSES;
  const removed = p.screen.removed;
  const top = p.labels.slice(0, 3);
  const several = p.labels.length - new Set(p.labels.map((row) => cityName(row.label))).size;
  const pts = (v: number) => `${Math.round(v * 100)}`;
  return (
    <Topic id="half-pacing" title="How halves are paced">
      <p>For a half-marathon result with a 10 km time, the page compares the pace over the last {r.last_km} km with the pace over the first {r.first_km} km: 0% is the same pace in both parts, and above zero the last part was slower. Neither part is half of the race, so the page never calls them halves. A result counts when it is a usable finish (<a href="#half-data">the rules above</a>), its 10 km time reads as a time and lies before the finish, both parts lie between {paceText(r.pace_s_per_km[0])} and {paceText(r.pace_s_per_km[1])} per km, and the release does not mark its checkpoint times as out of order or later than the finish. Of {n(f.with_10km_time)} usable finishes with a 10 km time, {n(f.unparsed)} do not read as a time, {n(f.flagged)} carry one of those marks, {n(f.out_of_order)} have a 10 km time of zero or at or after the finish, and {n(f.out_of_pace_bounds)} lie outside the pace bounds; {n(f.qualifying)} remain.</p>
      <p>An edition counts when it has at least {n(r.edition_min_results)} such results, they are at least half of its usable finishes, and its own typical change lies between {changeText(r.screen[0])} and {changeText(r.screen[1])}; outside that range the timing point is not at 10 km. {n(p.screen.candidates)} editions meet the first two rules{removed.length ? <> and the range removes {lowerWord(removed.length)}: {editionList(removed.map((row) => ({ city: cityName(row.label), year: row.year })))}</> : null}. That leaves {n(c.results)} results in {n(c.editions)} editions under {n(c.labels)} race labels, mostly {and(top.map((row) => `${cityName(row.label)} (${pctFit(row.share)})`))}. A label is the release’s own key for a race{several > 0 ? ', and some races carry more than one' : ''}. {c.verified.editions < 3 ? `${countWord(c.verified.editions)} of the editions ${c.verified.editions === 1 ? 'is' : 'are'} verified, too few for a verified figure, so` : `${n(c.verified.editions)} of the editions are verified;`} the surface shows no verified value and carries the chip “Includes unverified half results”.</p>
      {pace.guard
        ? <p>The typical change is the median over those results, {changeText(o.median)}. The heading states it only while it lies between {changeText(C.median[0])} and {changeText(C.median[1])}, the same median with editions weighted equally ({changeText(e.median)}), with race labels weighted equally ({changeText(l.median)}) and with any one label left out ({changeText(x.median_min)} to {changeText(x.median_max)}) lies within {(C.gap * 100).toFixed(1)} point of it, and at least {pts(C.editions_above_zero)}% of the editions have a typical change above zero ({n(e.above_zero)} of {n(e.editions)}).</p>
        : <p>The heading states the typical change only while it lies between {changeText(C.median[0])} and {changeText(C.median[1])}, the same median with editions weighted equally, with race labels weighted equally and with any one label left out lies within {(C.gap * 100).toFixed(1)} point of it, and at least {pts(C.editions_above_zero)}% of the editions have a typical change above zero. This build misses one of those, so the page shows the results under a plain heading.</p>}
      {faster.guard
        ? <p>{pctText(o.faster)} of the results ran the last part faster than the first. The page says so only while the same share with editions weighted equally ({pctText(e.faster)}) and with any one label left out ({pctText(x.faster_min)} to {pctText(x.faster_max)}) lies within {pts(C.faster_gap)} points of it.</p>
        : <p>The page states the share that ran the last part faster only while the same share with editions weighted equally and with any one label left out lies within {pts(C.faster_gap)} points of it; this build misses that, so the share is not stated.</p>}
      <p>By finish time, the page lists 20-minute bands that hold at least 100 results from at least 3 editions and 3 labels, with at least 100 results at every whole point of the change from 0% to +10%: {and(p.bands.map((b) => paceBandLabel(b.lo_s, r.band_s)))}. {bands.guard
        ? `It names two of them only while at least ${lowerWord(C.min_bands)} bands from ${paceBandLabel(C.bands_from_s, r.band_s).split(' to ')[0]} on are listed and the typical change never falls from one band to the next: ${and(bands.bands.map((b) => changeText(b.median)))}.`
        : `It names two of them only while at least ${lowerWord(C.min_bands)} bands from ${paceBandLabel(C.bands_from_s, r.band_s).split(' to ')[0]} on are listed and the typical change never falls from one band to the next; this build misses that, so no band is named.`} Every count in the chart’s columns and tails is at least 100 results. Recorded sex is not stated here, and the figures describe what went together, not why.</p>
    </Topic>
  );
}

function useHalf(): HalfManifest | null {
  return halfManifest();
}

/** Part 1: the half results, verified and unverified results, and the links between half and marathon records. */
export function HalfDataTopics() {
  const m = useHalf();
  if (!m) return null;
  const c = m.policy.counts;
  const field = readHalf('field.json');
  const linked = readHalf('linked.json');
  const rules = m.link_rules;
  const top = field.checks.countries.slice(0, 5);
  const sr = field.checks.same_race;
  const ea = field.checks.editions_equal_all;
  const small = ea.editions - field.checks.editions_equal.editions;
  const smallTop = [...field.checks.countries].sort((a, b) => b.small_editions - a.small_editions)[0];
  const cov = linked.checks.coverage;
  const covHi = cov[0], covLo = cov[cov.length - 1];
  const tiers = halfTiers();
  const pin = halfPin();
  const paced = halfPacing();
  const tc = c.tier_check;
  // The largest races on the never-stamp list by name, each with its runs of years (the full list is in the policy file).
  const NAMED = ['Paris', 'Valencia', 'Berlin', 'New York'];
  const neverNamed = editionList(NAMED.flatMap((city) => tiers.never_stamp.filter((w) => w.city === city)));
  const weaker = editionList(tiers.weaker_source.map((x) => ({ city: cityName(x.city), year: x.year }))
    .sort((a, b) => a.city.localeCompare(b.city, 'en') || a.year - b.year));
  const gunTimes = editionList(tiers.gross_timing.map((x) => ({ city: cityName(x.city), year: x.year })));
  const suspect = tiers.course_suspected_short;
  const suspectNamed = editionList(suspect.map((x) => ({ city: x.city, year: x.year })));
  // Badge-tier editions that supply nothing: the course-suspected-short ones, or (if a later build adds others) more.
  const badgeOut = tc.badge - tc.verified_usable;
  // The rule in words, from the manifest's link rules: the producer's tiers and the age-key cap.
  const STRONG = ['high_elite', 'high', 'medium'];
  const strong = (list: string[]) => list.length === STRONG.length && STRONG.every((t) => list.includes(t));
  const confidenceWords = strong(rules.tiers) && strong(rules.row_tiers) ? 'the release rates it medium confidence or better'
    : `the release rates it ${and([...new Set(rules.row_tiers.map((t) => (t === 'high_elite' ? 'high' : t)))])} confidence`;
  const sb = m.policy.counts.set_b;
  const review = pin.links.producer_review;
  const holdOut = review?.labelled_sets.find((x) => /^B\b/.test(x.set)), variantHoldOut = review?.labelled_sets.find((x) => /^D\b/.test(x.set));
  // The record rules that remove something, in the order they apply.
  const fastSubraces = c.R4 > 0 ? `${n(c.R4)} in sub-races where many finishes are faster than any runner of the distance, and ` : '';
  return <>
    <Topic id="half-data" title="The half-marathon results">
      <p>The half-marathon pages use the half-marathon results of the same data release as the marathon pages, taken {day(m.as_of)}, from its half-marathon database. A row is one finish: a race, a year, a finish time and, where the source published it, a recorded sex (never inferred). Times mix chip and gun timing as each race published them. The results, the links between records and the scripts that built the links are public under CC BY 4.0, downloadable without an account (<a href="#downloads-half">Downloads</a>). Pages show only totals, and so that each estimate rests on enough results, every group a page shows holds at least 100 finishes or pairs and any claim across editions rests on at least 3 editions.</p>
      <p>Of {n(c.raw)} recorded results, these rules leave out, in order:</p>
      <ul>
        <li>{n(c.R1)} the release flags as copies, other contests in the same lists, implausible times, disqualifications or other result-set problems;</li>
        <li>{n(c.R8)} the release marks and every analysis leaves out: results published in a wheelchair or handcycle category or as disqualified, and finish times that are faster than any runner of the distance, of 24 hours or more, zero, or equal to an earlier checkpoint;</li>
        <li>{n(c.R3)} in sub-races that are not running (assisted, adapted-vehicle and similar lists){c.R2 ? `, after ${n(c.R2)} with no readable finish` : ''};</li>
        <li>{fastSubraces}{n(c.R5_fast + c.R5_slow)} finishes under 56:42 or over 6:00:00;</li>
        <li>{n(c.R6)} repeated in one edition (the same name, finish and sex), keeping one copy;</li>
        <li>{n(c.R7)} in the Oslo Half’s bib block of same-day marathon finishers listed under the half (a bib range, never a list of people).</li>
      </ul>
      <p>That leaves {n(c.record_usable_after_R7)}. Editions then supply nothing when they have no registry row or hold only part of their results ({n(c.E0_editions)} editions, {n(c.E0_finishes)} finishes), are {inline(tierWords('held_for_review'))} ({n(c.E1_held_editions)} editions, {n(c.E1_held_finishes)} finishes), or fail a reviewed check ({n(c.E2_E8_editions)} editions, {n(c.E2_E8_finishes)} finishes): a copy of another edition, another distance, a virtual race, a course suspected to be short, a finisher count far from the published one, a list of one sex only, a top list, a round-number cap, an atypical field, or a median far from the same race’s other years. {gunTimes ? `Among the held editions are ${gunTimes}: the release stores their ${inline(GUN_TIMES)} as the finish, so they enter no figure and no comparison. ` : ''}{n(c.use_finish.finishes)} finishes in {n(c.use_finish.editions)} editions remain. {n(c.undated.editions)} of those editions have no race date, so they never enter a linked pair.</p>
      {/* The file's name carries the snapshot's tag and date, so the link says what it is (AGENTS.md rule 17: never a
          release tag or its date in visible copy; round 4 review, October 31, 2026). */}
      <p>The reviewed lists are frozen in <a href={`https://github.com/koolkam00/pace-notes/blob/main/${m.policy.file}`}>the policy file</a>; a new release shows no half figure until its lists are reviewed again.</p>
    </Topic>

    <Topic id="half-coverage" title="Verified and unverified half results">
      <p>A verified result is one in an edition the release tiers as verified: its finisher count is within 0.5% of an independent published total and its winner is confirmed. {n(tc.badge)} half-marathon editions carry that tier. {countWord(tiers.weaker_source.length)} of them carry the <a href="#edition-tiers">“{tierWords('stamped_weaker_source')}”</a> tier: {weaker}. An earlier release lists the editions whose count came from a source that is not independent (an aggregator, a timing platform’s own list or total, or a republished result), most of which carried a stamp until it was withdrawn: {n(tc.never_stamp)} editions, among them {neverNamed}. The pages keep that list and fail if one of them is ever tiered as verified. They stay in as unverified results.{badgeOut > 0 ? (badgeOut === suspect.length
        ? ` ${capital(suspectNamed)} ${suspect.length === 1 ? 'carries' : 'carry'} the verified tier too, but the release’s link build marks every one of ${suspect.length === 1 ? 'its' : 'their'} results as run on a course suspected to be short, so ${suspect.length === 1 ? 'it supplies' : 'they supply'} nothing: ${n(tc.verified_usable)} of the ${n(tc.badge)} editions supply the verified figures.`
        : ` ${n(tc.verified_usable)} of the ${n(tc.badge)} editions supply the verified figures; the others fail a check above.`) : ''}</p>
      <p>{n(c.verified.editions)} usable editions are verified, with {n(c.verified.finishes)} finishes, mostly in {and(top.map((x) => `${countryName(x.label)} (${pct0(x.share)}${x === top[0] ? ' of their finishes' : ''})`))}. Within the same race, verified and unverified years look alike: in the {n(sr.races)} races with both, the verified years’ median finish differed from the unverified years’ by a median {min1(sr.diff_s.p50)} minutes (the middle half of races from {min1(sr.diff_s.p25)} to {min1(sr.diff_s.p75)}). The pooled sets differ mainly because they hold different races.</p>
      <p>The half-only figures on <Link href="/half">The half marathon</Link> and the half pace chart use verified results only and carry no label. The figures of records linked by name (the half-to-full story, the predictor’s half panel and the goal pages’ half line) also use unverified halves: {pct0(linked.set.verified_half_share)} of their halves are verified. They carry one chip, “Includes unverified half results”, which links here.</p>
      <p>Scope checks: across every usable result, verified or not, {pctText(field.checks.all_usable.under_7200)} of finishes came in under 2:00 and {pctText(field.checks.all_usable.under_6300)} under 1:45; taking each verified edition’s own share, the median of the {n(field.checks.editions_equal.editions)} editions of at least {n(field.checks.editions_equal.min_finishes)} finishes is {pctText(field.checks.editions_equal.under_7200)} under 2:00 and {pctText(field.checks.editions_equal.under_6300)} under 1:45, and the median of all {n(ea.editions)} is {pctText(ea.under_7200)} under 2:00{small > 0 ? `: the ${n(small)} editions under ${n(field.checks.editions_equal.min_finishes)} finishes${smallTop ? `, ${n(smallTop.small_editions)} of them ${COUNTRY_ADJECTIVE[smallTop.label] ?? `in ${countryName(smallTop.label)}`}` : ''}, ${ea.under_7200 > field.checks.editions_equal.under_7200 ? 'raise' : 'lower'} it` : ''}. The pages pool finishes, because their claims are about finishes and many small races would otherwise weigh as much as the largest.</p>
    </Topic>

    <Topic id="half-linking" title="Half and marathon records linked by name">
      <p>A half record and a marathon record are linked when the release’s person IDs give them the same person: its link build groups records by name and recorded sex, and joins them on age, nationality and finish-time evidence, its own unions included. A link counts only when {confidenceWords} and the person’s records agree: one recorded sex, birth years within two years of each other, and one result per edition. Of those, only names with at most {rules.ns_keys_max} age keys per name and recorded sex count; a record the link build attached without an age or a sex never pairs, nor does one it joined only through a spelling variant of the name. Both sides join on the release’s own record IDs: the marathon side is the adopted release’s eligible finish.</p>
      <p>Each eligible marathon is paired with the nearest earlier half of a record linked to it, {rules.window_days[0]} to {rules.window_days[1]} days before, one pair per linked record and marathon. A half on the same date as another half of the record, or on the date of one of its marathons, is left out, as are editions whose date is in doubt. That gives {n(linked.set.pairs)} pairs from {n(linked.set.people)} linked identities: {n(linked.set.marathon_editions)} marathon editions in {n(linked.set.marathon_cities)} cities and {n(linked.set.half_editions)} half editions.{sb ? ` Some halves come before more than one marathon: ${n(sb.halves_in_two_or_more_pairs)} halves are in two or more pairs, and ${n(sb.pairs_with_a_close_marathon)} pairs have another eligible marathon of the record within ${CLOSE_MARATHON_DAYS} days. Neither is left out; the weighting with one pair per record checks them.` : ''} Each pair compares a half with a marathon after it, a comparison between distances, so every figure of pairs carries the label “{DISTANCE_LABEL}”, and no statistic on these pages pools half and marathon finishes.</p>
      <p>Some links may join two different people, and some records of one person stay apart. The link build accepted or rejected some merges on how a half time fits a marathon time, so the tails of the multiple partly reflect the link build, and the times alone cannot show how many links are false.{review && holdOut ? <> The release reports an evaluation of its link build on pairs labelled by hand (its own claim, in <a href="#downloads-half">its matching rules</a>): on its hold-out set of {n(holdOut.pairs)} pairs, {holdOut.precision === 1 ? `every pair it linked was one person (an interval from ${pctText(holdOut.precision_ci95[0])} up)` : `${pctText(holdOut.precision)} of the pairs it linked were one person`}, and it linked {pctText(holdOut.recall)} of the pairs that were{variantHoldOut ? `; where the two names differ by a nickname or a spelling variant it linked ${pctText(variantHoldOut.recall)}` : ''}.</> : null} How many marathon finishers can be linked depends on how each source publishes age{cov.length >= 2 ? `: the share of eligible marathon finishes linked to a record with a usable half runs from ${pctFit(covHi.share)} in ${covHi.city} to ${pctFit(covLo.share)} in ${covLo.city}` : ''}. So no page shows how many marathoners run halves or compares cities by their linked share. Every count is a pair of records, never a verified person, and the pairs describe what went together, not why.</p>
    </Topic>
    {paced ? <HalfPacingTopic p={paced} /> : null}
  </>;
}

/** Part 1 #totals: the half pages' starting totals. */
export function HalfTotalsLine() {
  const m = useHalf();
  if (!m) return null;
  const pacing = halfPacing();
  return <p>The half marathon’s finish times start from {n(m.cohort.verified.finishes)} half finishes in {n(m.cohort.verified.editions)} verified results{pacing ? <>, and <a href="#half-pacing">how halves are paced</a> from {n(pacing.overall.n)} usable results with a 10 km time</> : null}; pages that say records linked by name start from {n(m.cohort.linked.pairs)} half and marathon pairs (<a href="#half-coverage">verified and unverified half results</a>).</p>;
}

/** Part 4 #interpretation: the half pages' limits, in one line (the method's own list is under #story-half-to-full). */
export function HalfLimitsLine() {
  if (!useHalf()) return null;
  return <p>On the half pages, records linked by name are candidates, not verified people; the marathons are finishes with every mat; {halfPairsFrom(readHalf('linked.json'))}; and a half run as training rather than raced lowers the multiple of the half. These are limits of the data, never claims about any runner (<a href="#story-half-to-full">the half-to-full method</a>).</p>;
}

/** Part 2: the definitions the half pages use. */
export function HalfMultipleDefinition() {
  const m = useHalf();
  if (!m) return null;
  // The pace against the half, the readout's minutes over double, the reading and its ruler are on the story only while
  // its reading holds (half.extra's guard); under its plain heading only the table's "Over double" column is, so this
  // describes that alone (post-merge review, round 3, October 31, 2026: it described pieces the page no longer showed).
  const reading = halfExtraFrom(readHalf('linked.json')).guard;
  return (
    <Definition id="half-multiple" term="Double the half, and a half near a time" folded
      rule={<p>The minutes over double the half are the marathon time minus twice the half time. A half “near 1:45” is one within 2:30 of that whole minute.</p>}>
      <p>A five-minute band centered on a round time (1:45 is 1:42:30 to 1:47:29) is the window at that minute. Quantiles are linear between observations, the method used everywhere on the site. The marks a window shows are quarter-hour times inside its 5th to 95th percentile, each with the exact share of marathons strictly under it. {reading
        ? 'The pace against the half is the minutes over double divided by the marathon distance: how much slower per mile (or km) the typical marathon ran than its half. On the story’s half-by-half readout and in its table, a window’s minutes over double are its typical marathon, as printed, minus twice the window’s half, so the two add up on screen; the reading and its ruler take each pair’s own half instead. In a slow window the halves run quicker than its centre, so there the pairs’ own minutes over double run a little higher.'
        : 'In the story’s half-by-half table, a window’s minutes over double (“Over double”) are its typical marathon, as printed, minus twice the window’s half, so the columns add up on screen. Taken with each pair’s own half instead, they run a little higher in a slow window, whose halves run quicker than its centre.'}</p>
    </Definition>
  );
}

/** Part 2 #evidence: what the data badge means on the half panels, and the chip. */
export function HalfEvidenceLines() {
  if (!useHalf()) return null;
  return <p>On the predictor’s half panel and the goal pages’ half line, Pace Notes data means marathon finishes of records linked by name to a half 3 to 16 weeks before; on the half marathon pace chart’s panel, half finishes in verified results. The chip “Includes unverified half results” qualifies a Pace Notes data badge; it is not a kind of evidence (<a href="#half-coverage">verified and unverified half results</a>).</p>;
}

/** Part 3: how /half's figures are worked out. */
export function HalfFieldTopic() {
  const m = useHalf();
  if (!m) return null;
  const field = readHalf('field.json');
  const women = readHalf('women.json');
  const sc = women.same_city;
  // While /half's same-city heading falls back (half.cities), this sentence states no reading either: the counts and
  // the floor they miss, not which distance had the larger women's share or by how much (AGENTS.md rule 13: the
  // methodology sentence about the page is one of the fallback's slots; post-merge review, round 5, October 31, 2026).
  // How many years each city's row pools is said here, from the published pairs, and nowhere on /half (AGENTS.md rule
  // 15: coverage lives only on /methodology; November 4, 2026, when /half's "6 years" notes were removed).
  const cityYears = and(sc.cities.map((c, i) => {
    const runs = editionList(sc.pairs.filter((p) => p.city === c.city)).slice(c.city.length + 1);
    return `${c.city}’s${i ? '' : ' row pools'} ${n(c.pairs)} ${c.pairs === 1 ? 'year' : 'years'} (${runs})`;
  }));
  const few = sc.summary.pairs < 10 || sc.summary.cities < 5;
  const citiesSaid = halfCitiesFrom(women).guard
    ? `That gives ${n(sc.summary.pairs)} pairs in ${n(sc.summary.cities)} cities; the half had the larger women’s share in ${n(sc.summary.half_higher)} of them, by a median ${sc.summary.diff_median_points.toFixed(1)} points (from ${sc.summary.diff_min_points.toFixed(1)} to ${sc.summary.diff_max_points.toFixed(1)}), and in ${n(sc.all_scope_check.half_higher)} of ${n(sc.all_scope_check.pairs)} pairs over every usable half edition, verified or not.`
    : few
      ? `That gives ${n(sc.summary.pairs)} pairs in ${n(sc.summary.cities)} ${sc.summary.cities === 1 ? 'city' : 'cities'}, under the 10 pairs in 5 cities a stated direction needs, so the page draws them under a plain heading.`
      : `That gives ${n(sc.summary.pairs)} pairs in ${n(sc.summary.cities)} cities. The page states a direction only when one distance had the larger women’s share in every pair, verified or not, so it draws them under a plain heading.`;
  return (
    <Topic id="half-field" title="The half marathon’s figures">
      <p>The figures on <Link href="/half">The half marathon</Link> pool the {n(field.cohort.finishes)} finishes of the {n(field.cohort.editions)} verified editions. Shares under a time count finishes strictly under it, from whole-minute counts; recorded women’s and men’s shares use the {n(field.cohort.sex_editions)} editions where at least 95% of finishes carry a recorded sex and each sex is at least 3% ({n(field.cohort.sex_finishes)} finishes).</p>
      <p>Round times: the minute before each mark is compared with a smooth curve fitted to the minutes around it (a local cubic in the log of the counts, 25 minutes wide, the five minutes before and ten after each mark left out of the fit), the method of the round-number story. Its interval comes from 200 resamples of whole editions.</p>
      {womenBandsPublished(women)
        ? <p>Women’s share by finish band is the median over {n(women.band_editions.length)} verified editions with at least {n(women.band_rule.min_finishes)} finishes, at most {pct0(women.band_rule.max_unrecorded)} without a recorded sex and at least {n(women.band_rule.min_recorded_per_band)} recorded finishes in every band; the band where the shares pass one half is the same with any one edition left out. The marathon’s comparison (women’s finishes are the majority from {floorHM(women.marathon.cross_s)}) is the Top 100 chart’s, from <a href={dataHref(women.marathon.file)}>{women.marathon.file}</a>.</p>
        : <p>Women’s share by finish band would be the median over the verified editions with at least {n(women.band_rule.min_finishes)} finishes, at most {pct0(women.band_rule.max_unrecorded)} without a recorded sex and at least {n(women.band_rule.min_recorded_per_band)} recorded finishes in every band, every edition counting once, as the marathon’s chart counts them. The medians need at least {n(women.min_band_editions)} such editions; {n(women.band_editions_qualifying)} qualify, so the page leaves the bands out until a snapshot has enough.</p>}
      <p>Same city, same year: a half edition (verified, with at least 1,000 finishes and 100 recorded women and men) is paired with that city’s marathon in the same year when the marathon is not a gender-gap edition, has at most 2% without a recorded sex, kept at least 80% of its raw records and has at least 1,000 finishes and 100 of each sex. {citiesSaid} London’s 2025 and 2026 marathons and Berlin’s 2025 marathon publish too many finishes without a recorded sex, so they have no pair. A city’s row on the page is the mean of its pairs, one a year, so {cityYears}. These are the fields that entered each race, not anyone’s choice.</p>
      {/* /half has one way to its methods, this topic (verify-chapters rule 11, November 19, 2026), so the method of the
          page's other surface, how halves are paced, is one link from here while that surface is published. */}
      <p className="methods-links"><Link href="/half">Read the page</Link>{halfPacing() ? <a href="#half-pacing">How halves are paced</a> : null}<a href={dataHref('half/field.json')}>half/field.json</a><a href={dataHref('half/women.json')}>half/women.json</a></p>
    </Topic>
  );
}

/** Part 3 #story-half-to-full: the flagship's method, its weightings and its limits. */
export function HalfStoryDetail() {
  const m = useHalf();
  const story = STORIES.find((s) => s.slug === 'half-to-full');
  if (!m || !story) return null;
  const linked = readHalf('linked.json');
  const BATTERY = batteryWords(linked);
  const b = linked.checks.battery;
  const k = linked.checks;
  const all = linked.windows.all, F = linked.windows.F, M = linked.windows.M;
  const range = (w: { h: number }[]) => `${floorHM(w[0].h)} to ${floorHM(w[w.length - 1].h)}`;
  const s = linked.sexes;
  const bands = k.multiple_by_band;
  const mid = bands.filter((x) => x.h >= 6000 && x.h <= 8400).map((x) => x.ratio_p50);
  const cities = [...k.by_city].sort((a, b) => a.extra_p50_s - b.extra_p50_s);
  const within = cities.filter((c) => c.mid).sort((a, b) => a.mid!.extra_p50_s - b.mid!.extra_p50_s);
  const last = within[within.length - 1];
  // What each weighting's typical multiple gives at the median half of all pairs: (multiple − 2) × that half, in seconds.
  // A derived value, so the sentence says so and quotes the observed window at that half beside it.
  const overDouble = b.members.map((x) => (x.multiple_p50 - 2) * b.pooled_half_p50_s);
  const at105 = all.find((w) => w.h === Math.floor(b.pooled_half_p50_s / 60) * 60) ?? null;
  const lo = b.leave_outs;
  const hl = k.high_links;
  return (
    <Detail id="story-half-to-full" title={story.title}>
      <p>Each eligible marathon finish is paired with the nearest earlier half of a record linked to it by name, {m.link_rules.window_days[0]} to {m.link_rules.window_days[1]} days before (<a href="#half-linking">how records are linked</a>). A half time’s window holds the pairs whose half was within 2:30 of that whole minute (<a href="#half-multiple">the definitions</a>). Windows are shown where they hold at least 100 pairs from at least 3 marathon editions, in one unbroken run: all pairs {range(all)}, recorded women’s {range(F)}, recorded men’s {range(M)}. Neighbouring windows share all but two one-minute slices, each of at least 10 pairs.</p>
      <p>The distributions pool pairs, as finish-time context does. The reading is checked against other weightings, each as the typical multiple of the half, the minutes over double and the share under double:</p>
      <ul>
        {b.members.map((x) => <li key={x.id}>{BATTERY[x.id]}{` (${n(x.n)} ${x.id.startsWith('editions') ? 'editions' : x.id === 'city_equal' ? 'cities' : 'pairs'})`}: {x.multiple_p50.toFixed(2)}×, {min1(x.extra_p50_s)} minutes, {pctText(x.under_double)}.</li>)}
      </ul>
      <p>Verified halves only, and verified halves without the weaker stamps, are each also rerun with one verified half edition left out at a time ({n(lo.verified_halves.variants)} and {n(lo.verified_federation.variants)} reruns), and the story states a reading only if every rerun passes the checks its weighting must pass{lo.verified_halves.failed + lo.verified_federation.failed > 0 ? `; ${n(lo.verified_halves.failed)} and ${n(lo.verified_federation.failed)} of them do not` : ''}.</p>
      <p>The minutes move with the mix of half times each weighting gives (they grow with the half), while the multiple stays between {Math.min(...b.members.map((x) => x.multiple_p50)).toFixed(2)} and {Math.max(...b.members.map((x) => x.multiple_p50)).toFixed(2)}. Applied to the median half of all pairs ({floorHM(b.pooled_half_p50_s)}), each weighting’s typical multiple gives {min1(Math.min(...overDouble))} to {min1(Math.max(...overDouble))} minutes over double, around the pooled {minutesOf(linked.overall.extra_s.p50)}{at105 ? <> (a value computed from the multiples, not an observed one: the marathons after a {floorHM(at105.h)} half took a typical {plusMin(at105.extra_p50)})</> : null}. {flagshipGuard(linked)
        ? 'The story states only the pooled reading.'
        : `The story states a reading only when every weighting agrees with it within 3 minutes at that half, the verified halves and one pair per record within 3 minutes of the pooled minutes too, and every rerun passes its weighting’s checks. ${capital(and(fallbackReasons(linked)))}, so the story shows the pairs under a plain heading and states no reading of its own${halfExtraFrom(linked).values.figure_is_share === 1 ? '' : ': its figure is the number of pairs'}.`} {mid.length > 0 && <>The multiple itself changes little with the half: {bands[0].ratio_p50.toFixed(2)} at a {floorHM(bands[0].h)} half and {Math.min(...mid).toFixed(2)} to {Math.max(...mid).toFixed(2)} from 1:40 to 2:20, so most of the growth in minutes over double is scale. </>}{cities.length >= 2 && within.length >= 3 && <>By marathon city (at least 100 pairs from 3 editions), the typical minutes over double run from {plusMin(cities[0].extra_p50_s)} ({shortRace(cities[0].city)}) to {plusMin(cities[cities.length - 1].extra_p50_s)} ({shortRace(cities[cities.length - 1].city)}); within halves of 1:40 to 1:59, from {plusMin(within[0].mid!.extra_p50_s)} ({shortRace(within[0].city)}) to {plusMin(within[within.length - 2].mid!.extra_p50_s)} ({shortRace(within[within.length - 2].city)}), with {theRace(last.city)} at {plusMin(last.mid!.extra_p50_s)}{last.verified_half_share === 0 ? ', none of whose halves are verified' : ''}. Most of the spread between cities is the mix of half times, so no page shows a city. </>}After a 1:45 half, the share under 4:00 was {pct0(k.verified.w105_under_14400)} with verified halves only, {pct0(k.other_marathons.w105_under_14400)} {BATTERY.other_marathons}, {pct0(k.ns_keys_1.w105_under_14400)} for the rarest names, {pct0(k.one_per_person.w105_under_14400)} with one pair per record and {pct0(k.editions_equal.w105_under_14400)} in the median marathon edition.</p>
      {/* While half.sexes falls back the sentence states no direction either (AGENTS.md rule 13): it gives the strata, the
          bars a stated direction needs and which of them this build misses, as the same-city sentence does. */}
      {halfSexesFrom(linked).guard
        ? <p>Women and men after the same half: within each five-minute half band and marathon city with at least 20 pairs of each sex ({n(s.strata)} strata), recorded women’s marathons had a lower sustained-slowdown share in {n(s.women_lower)}; standardized to the same mix, {pctText(s.women_std)} against {pctText(s.men_std)}. With verified halves only, women were lower in {n(k.verified.sexes.women_lower)} of {n(k.verified.sexes.strata)} strata. The typical marathons of the two sexes after the same half converge at slower halves, so the story makes no claim about the multiple by sex.</p>
        : <p>Women and men after the same half: the story sets the sustained-slowdown shares of recorded women’s and men’s marathons side by side within each five-minute half band and marathon city with at least 20 pairs of each sex ({n(s.strata)} strata; {n(k.verified.sexes.strata)} with verified halves only). It states which was lower only when that holds in at least nine in ten of those strata, by at least 10 points once both are standardized to the same mix, and in at least nine in ten of the strata of verified halves alone. {sexesMisses(linked)}, so the story shows both shares under a plain heading. The typical marathons of the two sexes after the same half converge at slower halves, so the story makes no claim about the multiple by sex.</p>}
      {hl ? <p>Links of high confidence only: {pctText(hl.share)} of the pairs ({n(hl.pairs)}) have a link rated high on both records, and the rest have one rated medium. On those pairs alone the typical multiple is {hl.multiple_p50.toFixed(2)}×, {min1(hl.extra_p50_s)} minutes over double, with {pctText(hl.under_double)} under double{hl.w105 ? <>; after a 1:45 half, {pct0(hl.w105.under_14400)} came in under 4:00</> : null}{hl.sexes && halfSexesFrom(linked).guard ? <>; recorded women’s marathons had the lower sustained-slowdown share in {n(hl.sexes.women_lower)} of {n(hl.sexes.strata)} strata ({pctText(hl.sexes.women_std)} against {pctText(hl.sexes.men_std)})</> : hl.sexes ? <>; the two sexes’ shares can be compared in {n(hl.sexes.strata)} strata</> : null}. These are a check on the medium-confidence links; they decide no heading.</p> : null}
      <p>Limits: linked records are candidates, not verified people; marathons are finishes with every mat; {halfPairsFrom(linked)}; and a half run as training, not raced, lowers the multiple. These are limits of the data, not claims about any runner. Several things measured showed no clear pattern and are not findings: how far before the marathon the half was (4 to 12 weeks), age bands, and a first recorded marathon.</p>
      <p className="methods-links"><Link href={storyHref(story)}>Read the story</Link><a href={dataHref('half/linked.json')}>half/linked.json</a></p>
    </Detail>
  );
}

/**
 * Part 3 #tools-data: the half panels' own bases, beside the marathon tool groups' screens. The predictor's half panel
 * and the goal pages' half line use every eligible marathon finish (no start-delay or mat-grid screen: those screens
 * are the pace band's), paired with a half of a record linked by name; the half pace chart's panel counts half finishes
 * in verified results, which have no checkpoint rule. Counts from the half manifest.
 */
export function HalfToolData() {
  const m = useHalf();
  if (!m) return null;
  return <p>The half panels have bases of their own. The predictor’s half panel and the goal pages’ half line use every eligible marathon finish, the editions left out above included, paired with a half of a record linked by name: {n(m.cohort.linked.pairs)} pairs in {n(m.cohort.linked.marathon_editions)} marathon editions (<a href="#half-linking">how records are linked</a>). The half marathon pace chart’s panel counts {n(m.cohort.verified.finishes)} half finishes in {n(m.cohort.verified.editions)} verified results, where no checkpoint rule applies (<a href="#half-field">the half figures</a>).</p>;
}

/** Part 3 runner tools: what the predictor's half panel, the goal pages' half line and the pace chart's panel show. */
export function HalfToolNotes({ tool }: { tool: 'predictor' | 'goal-pages' | 'pace-charts' }) {
  const m = useHalf();
  if (!m) return null;
  if (tool === 'predictor') {
    const t = readHalf('tools/half-to-full.json');
    const g = t.groups;
    const ratio = readHalf('linked.json').overall.ratio_p50;
    // A multiple of the half as a half-to-full exponent (T₂ = T₁ × 2^b), and the published exponents as multiples.
    const exponent = Math.log(ratio) / Math.LN2;
    const multiple = (b: number) => (2 ** b).toFixed(2);
    return <p><strong>The half panel.</strong> For a recent half (or a distance within 0.5% of one) and a marathon to predict, the Pace Notes data panel shows the marathons of records linked by name 3 to 16 weeks after a half near the typed half’s whole minute (<a href="#story-half-to-full">the story’s method</a>), in place of the 20 km reading, from {floorHM(g.all.from)} to {floorHM(g.all.to)}; recorded women’s from {floorHM(g.F.from)} to {floorHM(g.F.to)} and recorded men’s from {floorHM(g.M.from)} to {floorHM(g.M.to)}. Its marks are quarter-hour times inside the window’s 5th to 95th percentile, never the estimate above. Outside those ranges, or for any other distance, the 20 km panel shows. The median multiple of the half, {ratio.toFixed(2)}, matches a half-to-full exponent of about {exponent.toFixed(2)}; the classic formula’s 1.06 assumes {(2 ** 1.06).toFixed(3)}, and the training-log exponents above (1.09 to 1.15) give {multiple(1.09)} to {multiple(1.15)}. Those comparisons are made here only, never in the tool, where the two kinds of evidence stay apart.</p>;
  }
  if (tool === 'goal-pages') {
    return <p><strong>The half marathon before.</strong> Each goal page names the slowest half window whose typical marathon (records linked by name) came in under the goal, so the predictor at that half shows a typical marathon under the goal and a minute slower does not.</p>;
  }
  const under = readHalf('field.json').under;
  return <p><strong>The half marathon pace chart’s data panel</strong> shows the share of half finishes in verified results under each time from {floorHM(under[0].s)} to {floorHM(under[under.length - 1].s)} (<a href="#half-field">how it is worked out</a>), kept apart from the chart’s even-pace columns, which stay plain calculations.</p>;
}

/** Part 3 #half-cards: the unnumbered "From the half" cards, and the ones withdrawn because their takeaway fails. */
export function HalfCardsDetail() {
  const m = useHalf();
  if (!m || !m.files['cards.json']) return null;
  const docs = { field: readHalf('field.json'), women: readHalf('women.json'), linked: readHalf('linked.json') };
  const cards = readHalf('cards.json').cards;
  const shown = cards.filter((c) => halfCardWords(c, docs).guard), withdrawn = cards.filter((c) => !halfCardWords(c, docs).guard);
  return (
    <Detail id="half-cards" title="From the half: cards outside the hundred">
      <p>{countWord(shown.length)} share card{shown.length === 1 ? '' : 's'} draw the half pages’ findings in the design of every share card, unnumbered: {and(shown.map((c) => CARD_TOPICS[c.slug]))}. Each reads its values from the half file it names; a card of records linked by name says so and prints “Includes unverified half results” and “Half-to-marathon comparison” under its sentence.{withdrawn.length ? ` A card is drawn only while its takeaway holds, so the card${withdrawn.length === 1 ? '' : 's'} on ${and(withdrawn.map((c) => CARD_TOPICS[c.slug]))} ${withdrawn.length === 1 ? 'is' : 'are'} withdrawn for now.` : ''}</p>
    </Detail>
  );
}

/**
 * A file name or DOI with a line-break opportunity after each '-', '.', '/' and '_', so on a narrow phone it wraps
 * between its parts ("race_results_" / "linked.parquet", "doi:10.6084/" / "m9.figshare.34858428") rather than one
 * character from its end (200% zoom, review, October 30, 2026).
 */
function breakable(text: string) {
  // Each part ends on its separator (no lookbehind: Safari before 16.4 cannot parse one, verify-browser-compat).
  const parts = text.match(/[^-./_]*[-./_]|[^-./_]+$/g) ?? [text];
  return parts.map((part, i) => <span key={i}>{i ? <wbr /> : null}{part}</span>);
}

/** A DOI link with its version ("doi:10.6084/m9.figshare.34858428 version 2"), or null when the pin names none. */
function doiLink(doi: string | null | undefined) {
  if (!doi) return null;
  const base = doi.replace(/\.v(\d+)$/, '');
  const version = /\.v(\d+)$/.exec(doi)?.[1];
  return <a data-long="" href={`https://doi.org/${doi}`}>{breakable(`doi:${base}`)}{version ? ` version ${version}` : ''}</a>;
}

/**
 * Part 5 #downloads-half: the owner's public release the half results and the person links come from (the sources) and
 * the half pages' totals, with checksums. A file whose name carries a release's stamp or the link build's name, and each
 * release, is linked by what it is, never by that name (AGENTS rule 17: no release tag or its date in visible copy;
 * verify-half --html checks the page).
 */
export function HalfDownloads() {
  const m = useHalf();
  if (!m) return null;
  const pin = halfPin();
  const releaseUrl = (tag: string) => `https://github.com/${pin.repository}/releases/tag/${tag}`;
  const assetUrl = (tag: string, name: string) => `https://github.com/${pin.repository}/releases/download/${tag}/${name}`;
  const ref = pin.stamps.never_stamp.reference;
  // [asset, the words it is linked by, what it is]: an asset name that carries a stamp or the link build's name is never
  // link text.
  const sources: [string, string, string][] = ([
    [pin.half.core.asset, 'The results archive', 'the results of both distances with their flags, the edition registry and the tiers, as Parquet and CSV files in one archive'],
    ['EDITION-TIERS.csv', 'EDITION-TIERS.csv', 'the tier of every edition, one row per race and year'],
    ['person-ids-v5.1-race_results_linked.parquet', 'The person links', 'every half and marathon result row with its person ID and the confidence of its link'],
    ['person-ids-v5.1-persons.parquet', 'The linked persons', 'one row per linked person'],
    ['person-ids-v5.1-MATCHING.md', 'The matching rules', 'how the person IDs are built, their rules and their evaluation'],
  ] as [string, string, string][]).filter(([name]) => pin.half.assets[name] || pin.links.assets[name]);
  const digest = (name: string) => pin.half.assets[name] || pin.links.assets[name];
  return (
    <Detail id="downloads-half" title="The half-marathon files">
      <p>The half-marathon results and the links between records are files of the public data release, the one the marathon pages use, under {pin.license}, downloadable without an account or key. The half pages read these:</p>
      <ul className="methods-files is-wrapped">
        {sources.map(([name, label, what]) => <li key={name}><a href={assetUrl(pin.half.tag, name)}>{breakable(label)}</a><span> · {what}, sha256 <code className="methods-sha">{digest(name)}</code></span></li>)}
      </ul>
      {/* The releases are named in words and linked, their tags kept in the addresses only, as the marathon's downloads do
          ("Every data release"; AGENTS.md rule 17; round 4 review, October 31, 2026). */}
      <p>They are in <a href={releaseUrl(pin.half.tag)}>that data release</a>{pin.half.doi ? <>, archived as {doiLink(pin.half.doi)}</> : null}, with its own README, data card, change report and checksums. The list of editions that are never tiered as verified comes from <a href={releaseUrl(ref.tag)}>an earlier half-marathon release</a>{ref.doi ? <>, archived as {doiLink(ref.doi)}</> : null}, whose corrected edition metadata withdrew the stamps that an earlier version{ref.supersedes_doi ? <>, {doiLink(ref.supersedes_doi)},</> : null} overstated; the list is frozen in the policy file. The page totals are:</p>
      <ul className="methods-files is-wrapped">
        {Object.entries(m.files).map(([file, meta]) => <li key={file}><a href={dataHref(`half/${file}`)}>{file.replace(/^tools\//, '')}</a><span> · {file === 'women.json' && !womenBandsPublished(readHalf('women.json')) ? 'women’s share of finishes in the same city’s half and marathon' : HALF_FILE_TOPICS[file] ?? 'totals'}, sha256 <code>{meta.sha256.slice(0, 12)}</code></span></li>)}
        <li><a href={dataHref('half/manifest.json')}>manifest.json</a><span> · the release, link build, identity file, marathon cohort and policy behind them, and every file’s checksum</span></li>
      </ul>
    </Detail>
  );
}
