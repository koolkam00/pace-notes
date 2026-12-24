import { UnitLink as Link } from '@/components/UnitsProvider';
import { copyEditions } from '@/lib/duplicate-editions';
import { paceBandIndex, typeCohort } from '@/lib/split-check-server';
import { getInsightsManifest, readInsight } from '@/lib/insights-server';
import { BOSTON_CUTOFFS, STANDARDS, VERIFIED_AT } from '@/lib/tools/qualifying';
import { toolHref } from '@/lib/tools/registry';
import { COMPARE_AGES, COMPARE_SEXES, DRAWN, DRAWN_WIDE, MIN_PEAK, WIDE_SHARE, countOf } from '@/lib/tools/compare';
import { compareIndex, readCompare } from '@/lib/tools/compare-server';
import { STORIES, countWord } from '@/lib/stories';
import { Detail, Topic, and, day, editionList, n, raceList } from './shared';
import { HalfToolData, HalfToolNotes } from './MethodsHalf';
import { toolBases } from './tool-bases';
import { shortRace } from '@/lib/race-names';

type Edition = { city: string; year: number; finishes: number };
type Screens = { start_offset: Edition[]; grid: (Edition & { reason: string })[] };
type PaceBand = { cohort_n: number; editions: number; window_s: number; goals: [number, number]; screens: Screens; scopes: { slug: string; city: string | null; editions: number }[] };
type CourseGoal = { tolerance: number; min_edition_finishes: number; min_editions: number; goals: [number, number]; goal_step_min: number; courses: { city: string }[]; rows: { city: string }[] };
type WeatherMatch = { editions: { city: string; year: number; temp_c: number }[]; excluded: { city: string; year: number }[]; half_widths_c: number[]; pace_step_s: number; min_edition_finishes: number; min_editions: number; rows: { c: number }[] };
/** The terrain splits' file (tools/course-terrain.json): the model it ran, the courses with terrain splits and every other course with its reason. */
type Terrain = {
  model: { name: string; a1: number; a2: number; clamp_pct: [number, number]; grid_points: number; median_samples: number; sigma_samples: number };
  courses: { slug: string; city: string; route_km: number; flags: string[]; route: { d_km: number[]; m: number[] }; features: { id: string; from_km: number; to_km: number }[]; sources: { dataset: string; url: string; licence: string; retrieved: string }[] }[];
  even: { slug: string; city: string; why: 'held' | 'profile' }[];
};
type Projector = { band_s: number; trend_threshold: number; validation: { mat: number; variant: string; test_finishes: number; test_years: string; train_years: string; coverage_p10_p90: number; median_abs_error_s: number; even_pace_median_abs_error_s: number }[] };

const ms = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
const hm = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
const fahrenheitDelta = (c: number) => (c * 1.8).toFixed(1);
const fahrenheit = (c: number) => (c * 1.8 + 32).toFixed(1);
/** The highest point of the published model input on one curated structure, in whole meters (route km mapped to the official 42.195 km). */
const deckTop = (terrain: Terrain | null, slug: string, id: string) => {
  const course = terrain?.courses.find((c) => c.slug === slug);
  const feature = course?.features.find((f) => f.id === id);
  if (!course || !feature) return null;
  const scale = 42.195 / course.route_km;
  const heights = course.route.m.filter((_, i) => course.route.d_km[i] * scale >= feature.from_km && course.route.d_km[i] * scale <= feature.to_km);
  return heights.length ? Math.round(Math.max(...heights)) : null;
};

/** The runner tools: the tool data's screens, then each tool's method (#tools-<slug>). The badges are defined under Definitions (#evidence). */
export default function MethodsTools() {
  const manifest = getInsightsManifest();
  const band = readInsight<PaceBand>('tools/pace-band.json');
  const goal = readInsight<CourseGoal>('tools/course-goal.json');
  const match = readInsight<WeatherMatch>('tools/weather-match.json');
  const projector = readInsight<Projector>('tools/projector.json');
  // The terrain splits' courses and reasons come from their own file; without it every course is even pace.
  const terrain = manifest.files['tools/course-terrain.json'] ? readInsight<Terrain>('tools/course-terrain.json') : null;
  // The paragraph below states the model in words; a different published model must not be described as this one.
  if (terrain && (terrain.model.name !== 'strava-2017-quadratic' || terrain.model.a1.toFixed(4) !== '0.0287' || terrain.model.a2.toFixed(5) !== '0.00152'
    || terrain.model.clamp_pct.join() !== '-10,10' || terrain.model.grid_points !== 4221 || terrain.model.median_samples !== 21 || terrain.model.sigma_samples !== 10)) {
    throw new Error('/methodology#tools-terrain describes the strava-2017-quadratic model; tools/course-terrain.json was built with another');
  }
  const terrainCities = terrain ? terrain.courses.map((c) => c.city).sort() : [];
  const heldCities = terrain ? terrain.even.filter((c) => c.why === 'held').map((c) => c.city).sort() : [];
  const uncheckedCities = terrain ? terrain.even.filter((c) => c.why === 'profile').map((c) => c.city).sort() : [];
  // Each elevation source once, as the file records it (dataset, licence, retrieval date).
  const terrainSources = [...new Map((terrain?.courses ?? []).flatMap((c) => c.sources).map((source) => [source.url, source])).values()];
  // Which survey each terrain course's corrected profile comes from, read from its sources and flags (never a typed list).
  const uses = (host: string) => (terrain?.courses ?? []).filter((c) => c.sources.some((source) => source.url.includes(host)));
  const cityList = (courses: { city: string }[]) => raceList(courses.map((c) => c.city));
  const nyc = uses('cityofnewyork.us');
  const ahn = uses('pdok.nl');
  const lidar = uses('environment.data.gov.uk');
  const ign = uses('idee.es');
  const tunnels = ign.filter((c) => c.flags.includes('tunnel_use_assumed'));
  const decks = ign.filter((c) => c.flags.includes('straight_deck_assumed'));
  const surveyed = new Set([...nyc, ...ahn, ...lidar, ...ign]);
  const unchanged = (terrain?.courses ?? []).filter((c) => !surveyed.has(c) && c.sources.length > 0 && c.sources.every((source) => source.url.includes('usgs.gov')));
  const named = new Set([...surveyed, ...unchanged]);
  const unnamed = (terrain?.courses ?? []).filter((c) => !named.has(c));
  if (unnamed.length) throw new Error(`/methodology#tools-terrain-profiles does not say where ${cityList(unnamed)}’s profile comes from`);
  // The straight-deck and tunnel assumptions are said for the IGN courses, so the file must flag exactly those.
  const misflagged = (terrain?.courses ?? []).filter((c) => (ign.includes(c) && !decks.includes(c)) || (!ign.includes(c) && c.flags.length));
  if (misflagged.length) throw new Error(`/methodology#tools-terrain-profiles does not state the profile assumptions flagged for ${cityList(misflagged)}`);
  const bridges = nyc.length === 1 ? countWord(nyc[0].features.length) : null;
  const rebuiltFrom: [typeof ahn, string][] = [
    [ahn, 'the Dutch AHN4 survey'],
    [lidar, 'Environment Agency lidar (contains Environment Agency information, Open Government Licence)'],
    [ign, `IGN España’s MDT05 (CC BY 4.0), with a straight deck drawn between the banks where no survey covers a bridge${tunnels.length ? `, and, in ${cityList(tunnels)}, underpasses assumed to be on the route` : ''}`],
  ];
  const rebuilt = rebuiltFrom.filter(([courses]) => courses.length)
    .map(([courses, from], i) => (i === 0 ? `${cityList(courses)} ${courses.length > 1 ? 'are' : 'is'} rebuilt from ${from}` : `${cityList(courses)} from ${from}`)).join('; ');
  const verrazzano = deckTop(terrain, 'new-york', 'nyc-verrazzano');
  const queensboro = deckTop(terrain, 'new-york', 'nyc-queensboro');
  const copies = copyEditions();
  const bases = toolBases();
  // The pacing-types story keeps the editions the tool data leaves out for a shifted mat grid (checked by finish count).
  const kept = typeCohort(paceBandIndex())?.keeps ?? [];
  const screened = [...band.screens.start_offset, ...band.screens.grid];
  const leftOut = screened.reduce((sum, e) => sum + e.finishes, 0);
  // The tool total said as a share of the eligible finishes only when the two screens account for the whole difference.
  const whole = manifest.analysis_n - leftOut === band.cohort_n;
  const courseCities = readInsight<{ courses: { city: string }[] }>('courses.json').courses.map((c) => c.city);
  const published = new Set(goal.rows.map((row) => row.city));
  const withEditions = new Set(goal.courses.map((c) => c.city));
  const neverPublished = courseCities.filter((city) => !published.has(city) && withEditions.has(city));
  const noEditions = courseCities.filter((city) => !withEditions.has(city));
  const topCentre = Math.max(...match.rows.map((row) => row.c));
  const warm = [...match.editions].filter((e) => e.temp_c >= 20).sort((a, b) => b.temp_c - a.temp_c);
  const all = projector.validation.filter((row) => row.variant === 'all');
  const trend = projector.validation.filter((row) => row.variant === 'trend');
  const at = (rows: typeof all, mat: number) => rows.find((row) => row.mat === mat);
  const coverage = projector.validation.map((row) => row.coverage_p10_p90);
  const boston = BOSTON_CUTOFFS.find((c) => /random/i.test(c.note ?? ''));
  const drawn = STANDARDS.find((s) => s.key === 'boston')?.randomSelection?.drawn;
  // Courses whose pace-band groups rest on fewer editions than a course result needs, fewest first:
  // "Singapore one; Barcelona and Paris two".
  const thin = band.scopes.filter((s) => s.slug !== 'all' && s.city && s.editions < goal.min_editions);
  const thinText = [...new Set(thin.map((s) => s.editions))].sort((a, b) => a - b)
    .map((k) => `${raceList(thin.filter((s) => s.editions === k).map((s) => s.city!))} ${k === 1 ? 'one' : k === 2 ? 'two' : n(k)}`).join('; ');
  // Compare your finish: the counts its methods text quotes, read from its own files (public/data/compare).
  const compareAll = readCompare();
  const compare = {
    index: compareIndex(), all: compareAll, ages: COMPARE_AGES[1].split('-'),
    aged: COMPARE_AGES.slice(1).reduce((sum, age) => sum + countOf(compareAll.counts, 'all', age), 0),
    sexed: COMPARE_SEXES.slice(1).reduce((sum, sex) => sum + countOf(compareAll.counts, sex, 'all'), 0),
  };
  return <Topic id="tools" title="Runner tools">
    <p>Each tool labels its panels with the kind of evidence they show (see <a href="#evidence">Evidence badges</a>); plain calculations from your own inputs carry no badge.</p>

    <h4 id="tools-data">What the tool data includes</h4>
    <p>The tools that use Pace Notes marathon data count only complete finishes with all nine official 5 km checkpoint times. Runners who stopped are not in the data, so no group can say how often people drop out. Counts are finishes, not people: one runner can appear in several editions. The source records only the 5 km mats, so there are no observed halfway or mile splits, and 20 km is the 20 km mat, not halfway.</p>
    <p>{whole ? <>Most of their groups draw on {n(band.cohort_n)} of the {n(manifest.analysis_n)} eligible finishes: those in {n(band.editions)} of the {n(manifest.cohort.editions)} race editions.</> : <>The tool data starts from {n(band.cohort_n)} screened finishes in {n(band.editions)} race editions, out of {n(manifest.cohort.editions)} editions in the data.</>} The other {n(screened.length)} editions ({n(leftOut)} finishes) are left out. In {n(band.screens.start_offset.length)} of them, start delays inflate the first 5 km split: {editionList(band.screens.start_offset)}. In the other {n(band.screens.grid.length)}, the mats sit on a shifted grid: {editionList(band.screens.grid)}.{copies.length ? ` ${and(copies.map((c) => `${c.city} ${c.year}`))} ${copies.length > 1 ? 'are' : 'is'} left out as duplicated fields: ${copies.length > 1 ? 'both repeat' : 'it repeats'} the ${copies[0].city} ${copies[0].duplicate_of} field.` : ''}</p>
    {/* Every tool with the data badge and the finishes it counts (December 24, 2026), so a total elsewhere on the page
        can name the two main ones and link here. The half panels' bases follow. */}
    <p>What each tool counts:</p>
    <ul>
      <li><strong>{n(bases.shared)} finishes.</strong> Plan a race, the pace band, the course chooser, the race-day projector, the predictor’s 20 km panel, the split check’s comparison and the goal pages’ finishes just under the goal.</li>
      <li><strong>{n(bases.weather.n)} finishes.</strong> The weather match, which also needs a valid weather row: {n(bases.weather.editions)} of those editions{match.excluded.length ? `, without ${editionList(match.excluded)}` : ''}.</li>
      <li><strong>{n(bases.types)} finishes.</strong> The split check’s pacing-type share, from the pacing-types story{kept.length ? `, which keeps ${and(kept)}` : ''}.</li>
      <li><strong>All {n(bases.eligible)} finishes.</strong> Compare your finish, and the goal pages’ count of finishes in the minute before the goal.</li>
    </ul>
    <HalfToolData />
    <p>Groups with fewer than 100 finishes are never published, and a tool says so instead of guessing. A course group pools the editions that passed the screens, so it usually mixes years, fields and weather.{thin.length ? <> Where only one or two editions passed ({thinText}), a course’s groups rest on those race days alone.</> : null} A goal at the edge of a course’s range can pool fewer editions than the course has. Weather never enters any figure. Route elevation enters only the terrain splits (see <a href="#tools-terrain">the race planner</a>), which divide your own goal along the route; it changes no finish time and no Pace Notes figure. Groups chosen by how a race ended (with or without a sustained slowdown) describe those races; they do not show that pacing one way causes a different finish. Percentile ranges are observed variation between finishes, not uncertainty in an estimate; no observed column is a recommended plan, and no figure is a prediction.</p>

    <Detail id="tools-plan" title="Race planner">
      <p id="tools-terrain"><span id="tools-course-shape"></span><strong>Terrain splits.</strong> On a course with a checked route profile, your plan and its wristband strips spread your goal over the route at an even effort: slower where the road climbs, quicker where it falls, ending exactly on your goal. Your goal is never changed, only how it is divided. The route is the race’s current supplied route file, stretched to 42.195 km so the official mats fall where the race measures them, and resampled every 10 m. A 21-sample (about 210 m) running median removes spikes and a Gaussian smoothing with a 100 m standard deviation removes survey noise; grade is then held between −10% and +10%. Each 10 m costs time in proportion to f(g) = 1 + 0.0287g + 0.00152g², for grade g in percent: a 2% climb costs about 6% more time than the flat and a 2% descent returns about 5%. This is a quadratic fitted by a third party (sci-dani.com) to the equal-heart-rate grade curve published by Strava (Robb D, “An Improved GAP Model”, Strava Engineering, 3 October 2017; method in US Patent 11,623,121 B1). Each step’s time is your goal × its weight ÷ the sum of all weights, so a course’s proportions are the same at every goal and for every recorded gender, and the elapsed time at each marker is rounded to the second, with each split the difference of two rounded times. Equal energy cost (Minetti et al., J Appl Physiol 2002;93:1039–46, doi:10.1152/japplphysiol.01177.2001) is not used: its authors note that its downhill speeds are well above those reached in downhill races, and runners on an outdoor hill course chose to spend less effort downhill than on the level (Townshend, Worringham &amp; Stewart, Med Sci Sports Exerc 2010;42:160–9, doi:10.1249/MSS.0b013e3181af21e2). A peer-reviewed curve fitted to hill-race records (Kay, J Quant Anal Sports 2012;8(4), doi:10.1515/1559-0410.1456) is the alternative; it rewards steep descents more and changes the same splits by seconds per kilometer.</p>
      <p id="tools-terrain-profiles"><strong>The profiles.</strong> Supplied route elevations come from ground models, which read a bridge deck as the water below and a tunnel as the street above, so decks and tunnels are replaced before use.{nyc.length && bridges ? ` ${cityList(nyc)} uses the City of New York’s Planimetric Elevation Points (NYC Open Data, 2022 aerial survey) on its ${bridges} bridges${verrazzano !== null && queensboro !== null ? `: the Verrazzano-Narrows Bridge’s upper level reaches about ${verrazzano} m at midspan, and the Queensboro (59th St) Bridge’s lower level rises to about ${queensboro} m` : ''}.` : ''}{rebuilt ? ` ${rebuilt}.` : ''}{unchanged.length ? ` ${cityList(unchanged)} use${unchanged.length > 1 ? '' : 's'} the USGS 10 m elevation model unchanged.` : ''} Bridge and tunnel locations come from © OpenStreetMap contributors (ODbL).{terrain ? ` ${raceList(terrainCities)} have terrain splits. The others use even pace: ${heldCities.length ? `${raceList(heldCities)} because their corrected profile did not pass the check below; ` : ''}${raceList(uncheckedCities)} because their profile could not be checked against an official survey and against finishes in time.` : ''} On all courses together the band is the <a href="#baselines">even pace</a>. Where a course has terrain splits, the Splits choice switches between Terrain and Even pace; terrain is the default and stays out of the link, and even pace is kept in it (<code>pace=even</code>) from one course to the next, though not through All courses. The planner’s wristband strips are the pace band’s.</p>
      <p id="tools-terrain-check"><strong>A check, not an input.</strong> The curve is not tuned to Pace Notes data. Before a course got terrain splits, its plan was compared with Pace Notes finishes that ran steadily: finishes within 10 minutes of each goal whose pace from 20K to the finish was within 3% of their pace to 20K, with at least 100 finishes from at least 3 editions, at goals from 3:00 to 5:30, where enough steady finishes exist. That comparison chose the courses; it never enters a split, and these finishes are chosen by how their race went, so it does not show that the splits produce a finish time. On those courses steady finishers slowed and quickened in the same places as the plan, but took about two thirds of its downhill gain and most of its uphill cost, and on Boston’s downhill start they did not take the time the plan gains there. The plan holds an even effort: it has no late tiring, no start crowding and no finishing kick. Between the timing mats nothing is observed, for any finish; every mile, kilometer and halfway time on a terrain band is a point on the plan.</p>
      <p id="tools-asrun"><strong>As run.</strong> The planner’s As run panel and the pace band’s finishes section show the pace band’s group of finishes in the five minutes up to your goal, at the times they ran, not scaled to your goal, with the share that had a <a href="#sustained-slowdown">sustained slowdown</a>. The group is chosen by its outcome and includes the second-half slowdowns many of these finishes had, so it describes how those races went, not a plan.</p>
      <p>The plan’s mat table shows each mat’s time on your band (terrain splits beside even pace, or even pace alone). The As run panel shows the pace band’s groups for the course (or all courses), all recorded genders, in the same window, split by whether they had a sustained slowdown; your plan and the observed medians are in separate panels, and no number subtracts one from the other.</p>
      <p>On a course, the results are the course chooser’s row for that course (below). Rows are published for goals from {hm(goal.goals[0])} to {hm(goal.goals[1])} every {goal.goal_step_min} minutes, and the planner shows the nearest one, saying so when it differs from your goal. On all courses together there is no course row, so the planner shows the pace band’s group of finishes in the five minutes up to the goal.</p>
      <p>When a course has no row at a goal, the reason is one of these: no edition passed the data screens; fewer than {goal.min_editions} editions had {goal.min_edition_finishes} or more finishes at that pace; or those editions held fewer than 100 such finishes in all. Race months and start temperatures come from one supplied, modeled observation per edition near the scheduled start, not anyone’s exposure. The climb is the sum of the 5 km sections of the supplied current route, whose historical validity is unknown.</p>
      <p className="methods-links">
        <a href="https://medium.com/strava-engineering/an-improved-gap-model-8b07ae8886c3">Robb D (2017), An Improved GAP Model, Strava Engineering</a>
        <a href="https://patents.google.com/patent/US11623121B1/en">US Patent 11,623,121 B1 (the method; it gives no coefficients)</a>
        <a href="https://sci-dani.com/mind-the-gap-getting-fit-for-the-formula-or-equation-of-stravas-gap/">sci-dani.com: the quadratic fitted to Strava’s published curve</a>
        <a href="https://fellrnr.com/wiki/Grade_Adjusted_Pace">Fellrnr: Grade Adjusted Pace (a second approximation of the same curve, used as a cross-check)</a>
        <a href="https://doi.org/10.1152/japplphysiol.01177.2001">Minetti et al. (2002), J Appl Physiol 93:1039–1046</a>
        <a href="https://doi.org/10.1249/MSS.0b013e3181af21e2">Townshend, Worringham &amp; Stewart (2010), Med Sci Sports Exerc 42:160–169</a>
        <a href="https://doi.org/10.1515/1559-0410.1456">Kay (2012), J Quant Anal Sports 8(4)</a>
        {terrainSources.map((source) => <a key={source.url} href={source.url}>{source.dataset}, {source.licence}, retrieved {day(`${source.retrieved}T00:00:00Z`)}</a>)}
      </p>
    </Detail>

    <Detail id="tools-compare" title="Compare your finish">
      <p>Compare your finish counts the {n(compare.index.analysis_n)} eligible marathon finishes, from every counted edition, not the screened tool data above. Each finish is counted in the whole minute of its recorded time, so a 3:59:59 finish is in minute 3:59. A time is faster than every finish recorded at that time or slower, and a time typed with seconds is compared at its whole minute: “faster than” at 4:00 is the share of finishes recorded at 4:00:00 or slower. Shares are whole percentages; one that is not all or none of a group but would round to it reads “over 99%” or “under 1%”. Where no finish in the group is faster, no share is shown. The share describes recorded finishes. It is not a forecast of anyone’s race.</p>
      <p>A race’s group pools its counted editions, so it mixes years, fields and weather. Sex and age are the ones recorded with the result. Age bands are decades of the recorded age from {compare.ages[0]}; some editions record the floor of a five-year age group instead of an age, which falls in the same decade. A result with no recorded sex or no usable recorded age is counted under everyone and all ages only: {n(compare.aged)} of the finishes have a usable age and {n(compare.sexed)} a recorded sex of women or men. A group with fewer than {n(compare.all.min_group)} finishes cannot be chosen.</p>
      <p>The picture shows the finishes from {hm(DRAWN[0])} to {hm(DRAWN[1])}, or to {hm(DRAWN_WIDE[1])} for a group with more than {WIDE_SHARE} in 100 of its finishes at {hm(DRAWN[1])} or slower; the rest are counted and not drawn. Its columns are one minute wide, or 5 or 10 minutes in a group whose tallest one-minute column holds fewer than {n(MIN_PEAK)} finishes. The middle 50% of finishes runs between the minutes of the finishes ranked a quarter and three quarters of the way through the group. The line about two races compares the races with at least {n(compare.all.courses.min_editions)} counted editions ({n(compare.all.courses.races.length)} of {n(compare.all.races.length)}): the one where the time is ahead of the largest share of that race’s finishes, and the one where it is ahead of the smallest. Who enters a race shapes its finish times as much as its course does.</p>
    </Detail>

    <Detail id="tools-pace-calculator" title="Pace calculator">
      <p>Pace is time divided by distance, and speed is distance divided by time. A marathon is 42.195 km (26.2 miles) and a half 21.0975 km. Every split row is the elapsed time at an even pace; with a second-half difference, the elapsed time at an even pace within each half. A custom distance can be from 0.1 to 1,000 km. Split tables stop at 500 rows, so very long distances offer only the longer split intervals. The same-pace table is pace × distance, not a predicted race time.</p>
      <p>Certified road courses are measured along the shortest route a runner could take (World Athletics Rule 55.3). Measurers add 0.1%, the short course prevention factor, so a later re-measurement does not find the course short: each kilometer is laid out as 1,001 m. GPS watches usually record a slightly longer distance, so their average pace reads faster than course pace. How long a watch reads depends on tangents, buildings and tunnels, so the watch table shows several readings and assumes no typical error.</p>
      <p>Source: World Athletics and AIMS, <a href="https://media.aws.iaaf.org/competitioninfo/2023%20Course%20Measurement%20Book%20-%20ENG.pdf">The Measurement of Road Race Courses</a> (revised edition, 2023), Rule 55.3 and the short course prevention factor, checked October 7, 2026.</p>
    </Detail>

    <Detail id="tools-pace-charts" title="Marathon and half marathon pace charts">
      <HalfToolNotes tool="pace-charts" />
      <p>Every number on the pace charts is an even pace. The marathon chart lists the official timing mats every 5 km from 5 to 40 km, halfway at 21.0975 km and, in miles, every fifth mile. None of them are recorded splits, and the charts use no race data, weather, elevation or course.</p>
    </Detail>

    <Detail id="tools-goal-pages" title="Marathon pace goal pages">
      <HalfToolNotes tool="goal-pages" />
      <p>Each goal page (3:00, 3:30, 4:00, 4:30 and 5:00) sets the even-pace splits for the goal beside the pace band’s All-courses group for it: every screened finish from 5:00 to 0:01 under the goal, all recorded genders, each with all nine official 5 km checkpoint times. These are achieved finishes, not stated goals. The page’s sentences are built only from that goal’s pace-band values.</p>
      <p>A section’s median pace is the median of every finish’s own pace over that section, so it need not equal the gap between two mat medians. The middle half is observed variation between finishes, not uncertainty and not a plan.</p>
      <p>The bunching panel uses the finish-time data behind the <a href="#story-round-numbers">{STORIES.find((st) => st.slug === 'round-numbers')!.title.replace(/^The /, '')} story</a>. The smooth curve, the count it expects and the ratio are that story’s for the same mark, fitted to the 25 minutes either side of the goal; the ratio’s 95% interval comes from resampling whole race editions. The panel appears only when that whole interval is above 1.</p>
    </Detail>

    <Detail id="tools-predictor" title="Finish-time predictor">
      <p><strong>Riegel (1981):</strong> T₂ = T₁ × (D₂ ÷ D₁)^b with b = 1.06, the value most calculators use. Riegel fitted the power law to records over efforts of about 3.5 to 230 minutes. Vickers and Vertosick (2,303 recreational runners) found it well calibrated for races up to the half marathon. For the marathon it was a median 10:09 too fast, and at least 10 minutes too fast for half of the runners; about three in four ran slower than predicted.</p>
      <p><strong>Daniels–Gilbert</strong> equations (the basis of VDOT): oxygen cost VO₂ = −4.60 + 0.182258v + 0.000104v² (v in meters per minute), and sustainable fraction 0.8 + 0.1894393e^(−0.012778t) + 0.2989558e^(−0.1932605t) (t in minutes). Their ratio scores the race, and the target time with the same score is found by bisection. They are not applied to a race slower than 10:00 per km, about walking speed. For the marathon they imply an exponent of about 1.05 to 1.06, so they are about as optimistic as Riegel.</p>
      <p><strong>Typical recreational range:</strong> 4,402 RunningAHEAD training logs had a half and a full within a year. Their half-to-full exponent was 1.09 most often, 1.13 at the median and 1.15 on average (SD 0.084). From a half or longer, the estimates are T × (42.195 ÷ D)^b for those three exponents. From a shorter race, Riegel 1.06 first gives a half-marathon equivalent, where Vickers and Vertosick found it well calibrated, and the exponents apply from there. That range is less certain, so its ends are drawn faded, and no published figure says how much wider real outcomes spread. This composition of published estimates is Pace Notes’ own, and nothing in it is fitted to Pace Notes data. Error grows with the distance ratio: Keogh et al. (2019) reviewed 114 marathon equations and found no single best one.</p>
      <p><strong>Personal exponent:</strong> b = ln(T₂ ÷ T₁) ÷ ln(D₂ ÷ D₁) from two races, applied from the longer one. The page warns when b falls outside 1.00 to 1.30 or when the races may be more than six months apart, and shows no number outside 0.90 to 1.50. In Vickers and Vertosick’s study a two-race regression model was the most accurate (about 14 minutes typical error).</p>
      <p><strong>Tanda (2011):</strong> marathon pace (s/km) = 17.1 + 140 × e^(−0.0053K) + 0.55P, where K is the average weekly kilometers and P the average training pace (s/km) over the eight weeks before the race. It was built on 22 runners and 46 marathons of 2:47 to 3:36, with a standard error of about four minutes, so outside that range no number is shown.</p>
      <p><strong>Not modeled:</strong> adding weekly mileage cut Vickers and Vertosick’s typical error from about 19.5 to about 15 minutes, but their coefficients are not reproduced. No course, weather, age or sex adjustment is applied, and every estimate assumes marathon-specific training, a flat course and cool weather.</p>
      <p><strong>The Pace Notes data panel</strong> takes the even pace of the estimate you pick and finds the race-day projector’s All-courses group at 20 km. That group holds complete finishes whose 20 km time put them in the same {projector.band_s / 60}-minute band of even-pace finish (20 km time × 42.195 ÷ 20). It shows their finish percentiles (stored from the 5th to the 95th in steps of 5), the share under the estimate (interpolated between percentiles, so approximate) and the share with a sustained slowdown. This 20 km reading uses marathons only; for a recent half inside the half panel’s range, the half panel below takes its place.</p>
      <p><strong>Why marathon predictions run fast.</strong> The classic formulas assume your endurance carries over: Riegel’s 1.06 and the Daniels–Gilbert equations both describe runners trained for the distance, which is why the page labels Riegel the classic formula and sets the typical range beside it. On the page, Riegel 1.06 is the classic formula, Daniels–Gilbert the fitness equations and the half-to-full exponents (from the RunningAHEAD training logs) the typical range; the accuracy of the estimate from your two races is from Vickers and Vertosick’s study of recreational runners, and the estimate from training volume is Tanda (2011).</p>
      <HalfToolNotes tool="predictor" />
      <p className="methods-links">
        <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5000509/">Vickers &amp; Vertosick (2016), BMC Sports Science, Medicine and Rehabilitation 8:26</a>
        <a href="https://www.runningahead.com/forums/post/2b60fbf5f01e41fcae69ea40a70223d4">RunningAHEAD half-to-full exponents, 4,402 training logs</a>
        <a href="https://en.wikipedia.org/wiki/Peter_Riegel">Riegel (1981), American Scientist 69:285–290</a>
        <a href="https://forum.intervals.icu/t/script-for-calculating-jack-daniels-vdot/131024">Daniels–Gilbert equations (Oxygen Power, 1979), transcribed</a>
        <a href="https://rua.ua.es/dspace/handle/10045/18930?locale=en">Tanda (2011), Journal of Human Sport and Exercise 6(3)</a>
        <a href="https://www.insight-centre.org/wp-content/uploads/2020/05/Prediction-equations-for-marathon-performance-A-systematic-review-.pdf">Keogh et al. (2019), IJSPP 14:1159</a>
      </p>
    </Detail>

    <Detail id="tools-pace-band" title="Pace band">
      <p>On All courses, and on a course without a checked route profile, the band is an even pace for your goal, with mile rows and halfway at 21.0975 km. On a course with one, the band is its <a href="#tools-terrain">terrain splits</a>, the same for every recorded gender, unless you choose even pace. The watch option divides the goal pace by 1 plus the overrun you choose; with terrain splits, whose pace changes along the course, that figure is the watch’s average over the whole race and is labeled as an average. That overrun is your own assumption about how long your watch reads, not a typical error, and the band’s times still refer to the course markers. Most watches read a certified course a little long, so their pace runs quick (see the <a href="#tools-pace-calculator">pace calculator</a>). The link to the race-day projector keeps your course only when the projector publishes it, and the projector’s recorded-gender groups cover All courses only, so a course link drops the gender.</p>
      <p>Few marathoners run evenly: in a large published analysis of US marathons, men ran the second half 15.6% slower than the first on average and women 11.7% (Deaner and colleagues, 2015). That is why the finishes near your goal are shown as run, beside the band, and never as the band.</p>
      <p>For a whole-minute goal G, the observed columns hold every screened finish from G − {band.window_s / 60}:00 to G − 0:01 on the chosen course (or all courses) and recorded gender, each with all nine official 5 km checkpoint times. A goal with seconds uses the whole minute at or below it (3:30:30 uses the 3:30 window), so every finish in the window still beat your goal. Each group shows the median elapsed time at the 5–40 km mats and the finish, the pace in each section and, where published, the 25th and 75th percentiles. The chart draws each group’s median elapsed time against even pace at every mat, even pace as its zero line. The window’s finishes split into those with a sustained slowdown and those with none.</p>
      <p>A course that other Pace Notes data covers but the pace band does not publish has no five-minute window with 100 screened finishes. The optional elevation strip for the back of a printed band is drawn only on a course with terrain splits: it is the corrected profile the splits were spread over (<a href="#tools-terrain-profiles">bridge decks and tunnels replaced</a>), smoothed as above and drawn every 0.5 km on the same 200 m (656 ft) scale on every course so flat courses print flat, with the named bridges labeled. Whether earlier editions ran the same route is not known.</p>
      <p>Source: <a href="https://epublications.marquette.edu/exsci_fac/61">Deaner RO, Carter RE, Joyner MJ, Hunter SK (2015), Men are more likely than women to slow in the marathon, Medicine &amp; Science in Sports &amp; Exercise 47(3): 607–616</a>.</p>
    </Detail>

    <Detail id="tools-course-chooser" title="Course chooser">
      <p>For a goal G, even pace is G ÷ 42.195 km. On each course, a finish counts when its 5–20 km pace is within ±{Math.round(goal.tolerance * 100)}% of that even pace. An edition counts when it has at least {goal.min_edition_finishes} such finishes. A course row is published only with at least {goal.min_editions} counted editions and 100 finishes in all. The 5–20 km pace is measured during the race, so a row describes finishes that happened to run that pace, chosen after the fact. It is not an estimate of what anyone can run.</p>
      <p>Under goal is the share of the row’s finishes that came in below G, with all counted editions pooled, so large editions weigh more. The sustained-slowdown share and the <a href="#baselines">time after 20 km</a> are worked out per edition and then averaged, every edition counted equally. Finish-time percentiles (10th, median, 90th) pool all of the row’s finishes.</p>
      <p>This is not a ranking. The default order is alphabetical, and no course is called fast, slow, easy or hard. Courses differ in field, qualifying rules (Boston has qualifying times), weather, era and route. Averaging editions equally stops one large or unusual year from dominating a row, but it does not remove those differences. No course factor or equivalent time is calculated. Finishes after a course closes are not recorded, so near a time limit a row describes only the finishes inside it.</p>
      <p>Race months come from the dates of editions with a weather row. Start temperature is the range, across editions, of one supplied modeled observation per edition for the hour near the scheduled start at one point in the city. The route profile is the supplied current route: climb, descent and the end-to-end net change exactly as supplied (net is not climb minus descent), and historical routes may differ. A downhill opening means the first 5 km of that profile drops more than 25 m (82 ft).</p>
      {neverPublished.length + noEditions.length > 0 && <p>Never published, with fewer than {goal.min_editions} editions after the screens: {raceList(neverPublished)}{noEditions.length ? `, plus ${raceList(noEditions)}, which ${noEditions.length > 1 ? 'have' : 'has'} none` : ''}.</p>}
      <p>The course comparison analysis uses wider pace bands. The pace band’s group (finishes within five minutes under the goal) differs from a row here, which is chosen on 5–20 km pace. So a course can have a row at a goal and still have fewer than 100 finishes just under it; those rows link to the all-course band.</p>
    </Detail>

    <Detail id="tools-weather-match" title="Weather match">
      <p>Your start temperature is rounded to the nearest whole °C. The window is that center ±{match.half_widths_c[0]} °C (±{fahrenheitDelta(match.half_widths_c[0])} °F), or ±{match.half_widths_c[1]} °C (±{fahrenheitDelta(match.half_widths_c[1])} °F) if you widen it. A past edition matches when its start temperature lies in the window and it has at least {match.min_edition_finishes} finishes whose 5–20 km pace falls in your {match.pace_step_s} s/km pace band. A goal time is turned into its even pace and used as the 5–20 km pace, which is an assumption. On a warmer morning runners may already have started slower, so the same band can hold different runners on warm and cool mornings. A window and band are published only with at least {match.min_editions} editions and 100 finishes.</p>
      <p>The figures are the share of finishes with a sustained slowdown, the median time after 20 km, the median pace from 30 km to the finish against the 5–20 km pace, and each 5 km section’s median pace against the 5–20 km pace. Each is worked out per edition and averaged with every edition counted equally, because each edition is one weather observation. Finish-time percentiles pool all the finishes and only describe the field.</p>
      <p>The reference column is the same pace band in editions that started at 6–10 °C (42.8–50 °F), inside the start-temperature band with the fewest sustained slowdowns in the race-day weather analysis. The two columns are never subtracted: the editions differ in course, field, year and route as well as weather, so the difference is not a heat effect, and no heat-adjusted time is calculated from Pace Notes data. Each edition has one supplied, modeled observation for the hour near its scheduled start at one point in the city. It is not anyone’s exposure: wave starts, sun, shade and wind on the course are unknown. Dew point is context only. The Pace Notes humidity question was withheld as inconclusive, which does not show that humidity has no effect. Historical weather is not a forecast, and the page uses only the forecast you type.</p>
      {warm.length > 0 && <p>Warm data is sparse: of {n(match.editions.length)} editions with weather, {n(warm.length)} started at 20 °C (68 °F) or warmer: {and(warm.map((e) => `${shortRace(e.city)} ${e.year} (${e.temp_c.toFixed(1)} °C)`))}. Windows centered above about 21 °C rest largely on these few editions, and no published window is centered above {topCentre} °C ({fahrenheit(topCentre).replace(/\.0$/, '')} °F).</p>}
      <p><strong>Published research panel.</strong> Relative humidity uses the Magnus form (Alduchov and Eskridge 1996). Wet-bulb uses Stull (2011), valid for 5–99% humidity and −20 to 50 °C. Shade WBGT ≈ 0.7 × wet-bulb + 0.3 × air temperature. It is a shade estimate: direct sun can add several degrees, and a psychrometric wet-bulb only approximates the natural wet-bulb a WBGT meter reads. The simplified “ACSM-87” WBGT is not used because it is not an accurate approximation (Brimicombe et al. 2023).</p>
      <p>The flags are the race-risk categories of the 1996 ACSM position stand on distance running (Armstrong et al.): green below 18 °C WBGT, yellow 18–23, red 23–28, black above 28. They describe heat-illness risk for the field, not a pace. The current ACSM consensus (Roberts et al. 2023) uses region-specific thresholds instead. Ely et al. (2007) is shown as the extra slowing over its coolest WBGT band (5–10 °C). Mantzios et al. (2022) is shown as 0.2% (elite marathon finalists) to 0.4% (all endurance events) per °C WBGT above 15 °C. Hadley’s table adds temperature and dew point in whole °F, and the RunnersConnect bands use the unrounded dew point. Hadley and RunnersConnect are rules of thumb, not studies. Ely and Mantzios describe elite and top finishers. Knechtle et al. (2019) is one race’s association (Boston 1972–2018), shown as reported and not applied to your goal. On the page, Ely et al. is labeled “Top finishers, seven marathons”, Mantzios et al. “Elite marathon finalists”, Knechtle et al. “Boston finishers, 1972–2018”, Hadley’s table “Temperature + dew point table” and the RunnersConnect bands “Dew-point bands”. Inside Mantzios et al.’s 7.5–15 °C WBGT best range no warm-side slope applies; the study also reports slower times in the cold, which the panel does not quantify. Each method stays a separate range, and minutes are the published percentage multiplied by your goal. None of these figures is fitted to Pace Notes data, combined with it or passed to any other tool.</p>
      <p className="methods-links">
        <a href="https://experts.umn.edu/en/publications/impact-of-weather-on-marathon-running-performance/">Ely, Cheuvront, Roberts &amp; Montain (2007), Med Sci Sports Exerc 39:487–493</a>
        <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8677617/">Mantzios et al. (2022), Med Sci Sports Exerc 54:153–161</a>
        <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC6407773">Knechtle et al. (2019), PLoS One 14:e0212797</a>
        <a href="https://www.ncl.ucar.edu/Document/Functions/Contributed/wetbulb_stull.shtml">Stull (2011), J Appl Meteorol Climatol 50:2267–2269</a>
        <a href="https://pubmed.ncbi.nlm.nih.gov/8970149/">Armstrong et al. (1996), ACSM position stand on heat and cold illnesses during distance running</a>
        <a href="https://doi.org/10.1249/JSR.0000000000001058">Roberts et al. (2023), ACSM expert consensus statement on exertional heat illness</a>
        <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9941479">Brimicombe et al. (2023), GeoHealth</a>
        <a href="https://triplethreatlife.substack.com/p/how-to-adjust-run-pace-in-the-heat">Mark Hadley’s temperature + dew point table, as reproduced by Triple Threat Life</a>
        <a href="https://runnersconnect.net/dew-point-effect-running/">RunnersConnect dew-point bands</a>
      </p>
    </Detail>

    <Detail id="tools-projector" title="Race-day projector">
      <p>An elapsed time E at a 5 km mat implies an even-pace finish P = E × 42.195 ÷ mat km. Finishes are grouped in {projector.band_s / 60}-minute bands of P, so “on 3:58–4:00 pace” means the same thing at every mat; at 5 km a band spans only about 14 seconds of elapsed time. Each group is one course (or All courses), one mat and one band, optionally narrowed by trend or by recorded gender. Gender and trend are never combined, and gender groups exist for All courses only.</p>
      <p>Trend compares the latest 5 km pace with the average pace so far: (E at this mat − E at the previous mat) ÷ 5 against E ÷ mat km. More than {Math.round(projector.trend_threshold * 100)}% quicker is “faster”, within ±{Math.round(projector.trend_threshold * 100)}% is “similar” and more than {Math.round(projector.trend_threshold * 100)}% slower is “slower”; there is no trend at the 5 km mat.</p>
      <p>Each group stores finish percentiles from the 5th to the 95th in steps of 5, and the 10th, 50th and 90th percentile elapsed times at every later mat. It also stores the median pace over the rest of the race and the share of finishes with a sustained slowdown, split by whether it was already recorded by that mat. Shares under a target are interpolated between neighbouring percentiles, so they are approximate. Arrival windows run from the 10th to the 90th percentile, widened to whole minutes, so about one in five finishes arrived outside them. They are observed arrivals of similar finishes, not live tracking. Nothing is interpolated between mats. The even-pace times are elapsed time × distance ÷ mat km, and the needed pace is the time left to the target divided by the distance left.</p>
      {all.length > 0 && <p><strong>How well it has held up.</strong> The same groups were rebuilt from {all[0].train_years} races only and scored on every {all[0].test_years} finish on All courses (about {(Math.max(...all.map((r) => r.test_finishes)) / 1e6).toFixed(2)} million finishes). The 10th–90th range held the finish {Math.floor(Math.min(...coverage) * 100)}–{Math.round(Math.max(...coverage) * 100)}% of the time at every mat, against the 80% it should hold. {[5, 20, 30, 40].every((mat) => at(all, mat)) && <>The group median missed the real finish by a median {and([5, 20, 30, 40].map((mat) => `${ms(at(all, mat)!.median_abs_error_s)} at ${mat} km`))}. Even pace missed by {and([5, 20, 30, 40].map((mat) => ms(at(all, mat)!.even_pace_median_abs_error_s)))}.</>} {at(trend, 20) && at(trend, 30) && <>With the last-5 km trend, the median miss fell to {ms(at(trend, 20)!.median_abs_error_s)} at 20 km and {ms(at(trend, 30)!.median_abs_error_s)} at 30 km.</>} Course groups and gender groups were not tested separately. The checkpoint analysis elsewhere on the site uses its own elapsed-time groups and editions, so its figures differ slightly.</p>}
      <p>The projector’s groups use the same editions and screens as the pace band (see <a href="#tools-data">What the tool data includes</a>).</p>
    </Detail>

    <Detail id="tools-split-check" title="Split check">
      <p>Your sections come from your own times. Each section’s pace is its time divided by its length: eight 5 km sections between the official timing mats, then the final 2.195 km. Your reference is your own 5–20 km pace. Every percentage is a section’s pace divided by that reference, minus one, so +27% means 27% slower. Your opening is placed in one of the six <a href="#opening-groups">opening groups</a>. Only the mats you type are used: no halfway or mile splits are derived, and a missing mat is never filled in.</p>
      <p>The sustained-slowdown reading is the <a href="#sustained-slowdown">same rule</a> Pace Notes applies to every finish in its data. It describes the shape of a race without explaining it. Your pacing type compares each section’s pace with your own average pace for the whole race, not with the 5–20 km pace, and is the nearest of the six <a href="#pacing-types">pacing types</a>, with the same classifier as the pacing-types story. The share shown with it is that type’s share of the story’s finishes.{kept.length ? ` Its shares come from that story’s cohort, which keeps ${and(kept)}; the comparison leaves ${kept.length > 1 ? 'those' : 'it'} out for a shifted mat grid.` : ''}</p>
      <p>The headline names the slowest 5 km section after 20 km and how much slower it was than your 5–20 km pace; a sustained slowdown needs 25% or more over at least 5 km. The 25% line in the section chart marks that threshold. The final 2.195 km can extend a run of slow sections but cannot count on its own, so the step list marks it as the final stretch.</p>
      <p>The comparison window, for a finish F, runs from G − 5:00 to G − 0:01 with G = ⌊F ÷ 60⌋ + 3 minutes, so it holds your time with at least two minutes on each side. It contains every screened complete finish in that window on the chosen course (or all courses) and recorded gender, split into those with a sustained slowdown and those with none. When neither group reaches 100 finishes, the median of all finishes in the window is shown instead. All courses pools every race in Pace Notes, so if your race is not one of them, that group comes from other races.</p>
      <p>Eligibility follows the rules used across Pace Notes: times must increase, every section must work out between 2 and 20 minutes per km, and the finish must be between 1:30:00 and 12:00:00. Everything is calculated in your browser. The data files are requested by course and recorded gender alone, without the page address.</p>
    </Detail>

    <Detail id="tools-qualifying" title="Qualifying checker and race pages">
      <p>Every standard, age rule, qualifying window and application date was transcribed from the race’s own pages and checked on {day(`${VERIFIED_AT}T00:00:00Z`)}, the date each card shows. Standards change every year, so check the official page before you apply; Pace Notes reviews them before every registration season. Meeting a standard is not entry: each race then applies its own cut-off, cap, review or lottery.</p>
      <p>Age rules differ by race. Boston, New York, Chicago and Sydney use your age on their race day. London Good For Age uses your age on the day you ran the qualifying time. Berlin uses the age you reach during the race year, so it goes by birth year. A February 29 birthday counts from March 1 in other years.</p>
      <p>The margin is the standard minus the counted time, so a positive margin is under the standard. New York (“at least as fast as”) and Chicago (“within the standards”) accept a time equal to the standard. Boston, Berlin and Sydney do not say, so the checker counts an equal time as meeting them. London requires a time strictly under (“sub”). A result counts only if the race date falls inside the race’s qualifying window and no later than the application deadline, because proof goes in with the application. Boston 2028’s window runs through 2027 registration week, which the B.A.A. has not dated, so the checker treats a time run after September 2027 as outside it and flags one run during September 2027. The checker uses chip (net) time on a certified course; Sydney also accepts gun time. A race page marks a time rule the race does not state as “assumed; not stated by the race”. Each race page and checker card links the race’s official qualifying page; the standards are as that race publishes them.</p>
      <p>Boston’s downhill index: a course’s net drop (start elevation minus finish elevation) adds 5:00 for 1,500–2,999 ft and 10:00 for 3,000–5,999 ft, and a drop of 6,000 ft or more is not accepted. A drop typed in meters uses the B.A.A.’s own metric thresholds (457.2 m, 914.2 m and 1,828.6 m), which are not exact conversions. The B.A.A. does not list affected courses, and its statements differ on how long the index will last.</p>
      <p>Past cut-offs are not a forecast. The B.A.A. accepts qualifiers fastest relative to their standard until the field is full and announces the cut-off afterwards; neither the B.A.A. nor Pace Notes predicts cut-offs.{boston && drawn ? ` For ${boston.year} about ${n(drawn)} qualifiers who missed the cut-off were drawn at random. The “about ${Math.round((drawn / (boston.notAccepted + drawn)) * 100)}%” is Pace Notes’ own calculation from B.A.A. counts: ${n(drawn)} ÷ (${n(boston.notAccepted)} turned away + ${n(drawn)} drawn).` : ''} New York’s capped-pool cut-offs are as reported by NYRR. Application badges compare your device’s clock with the official opening and closing times where the race states them, and with the listed dates otherwise. Tokyo is not included because its standards could not be verified from an official page.</p>
      <p>Times to aim for are each standard minus your buffer (and Boston’s index for your drop), as an even pace. They are not advice about what buffer is enough. The even-pace table on each race page divides each standard by the marathon distance; it is calculated, not recorded, and real races are rarely run at an even pace.</p>
      <p className="methods-links">
        {STANDARDS.flatMap((s) => s.sources).map((source) => <a key={source.url} href={source.url}>{source.label}</a>)}
        <a href="https://www.baa.org/news/record-field-of-qualifiers-accepted-into-the-131st-boston-marathon-presented-by-bank-of-america/">B.A.A.: record field of qualifiers accepted into the 131st Boston Marathon</a>
        <a href="https://www.baa.org/news/2026-and-2027-registration-updates-boston-marathon-presented-bank-america/">B.A.A.: 2026 and 2027 registration updates (downhill index)</a>
        <a href="https://www.londonmarathonevents.co.uk/london-marathon/championship-entry">London Marathon Events: Championship entry</a>
      </p>
      <p className="methods-links"><Link href={toolHref('qualifying')}>Open the qualifying checker</Link></p>
    </Detail>
  </Topic>;
}
