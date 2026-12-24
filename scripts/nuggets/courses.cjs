'use strict';
// The course nuggets' recount (lib/nuggets/courses.ts; WP5), run by scripts/verify-nuggets.cjs. Every value is recomputed
// from the raw files with a second, deliberately plain implementation: courses.json, archetypes.json, course-geometry.json,
// the course chooser's rows, the edition policy's published list (through the marathon cohort's manifest, which states its
// digests), the duplicate-edition screen and each city's runner-context shards (for the supplied route's 5 km sections).
// For every course with a full page it checks each nugget's values, its guard and that the sentence a page shows names
// the recounted numbers; the fixtures prove the fallbacks render and that a flipped guard is caught.
//
// Since November 14, 2026 (pace-notes-marathon-half-20261113-1113) a course in courses.json is not always a page and a
// page is not always in courses.json: the pages are the races with three or more counted editions plus the 27 kept
// courses (lib/course-data.ts), recounted here from the cohort manifest. A course without a page has no page nugget (a
// city nobody has a page for falls back, checked below), and a kept course without a counted edition has a page that
// only lists its editions, so it has no course nugget either.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { policyEditions } = require('../lib/edition-policy.cjs');
const cohortReader = require('../lib/cohort.cjs');
// 2026-12-24: the marathon keyed "Washington" is shown as the Marine Corps Marathon (the owner's decision of that day), so its name is read from the verifiers' own list.
const NAMES = require('../lib/race-names.cjs');

module.exports = function courseRecounts({ ROOT, N, core, ok, eq, problems }) {
  // The course page's own nuggets (course.*, less the series line, which every race page builds) and the results page's.
  const RACE_IDS = ['race.editions', 'race.reading', 'race.range', 'course.series'];
  const COURSE_IDS = N.CONTEXT_NUGGETS.filter((id) => !RACE_IDS.includes(id));
  const json = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  const courses = json('public/data/insights/courses.json');
  const archetypes = json('public/data/insights/archetypes.json');
  const geometry = json('public/data/insights/course-geometry.json').courses;
  const goalFile = json('public/data/insights/tools/course-goal.json');
  const manifest = json('public/data/insights/manifest.json');
  // The listed editions: the one published list (public/data/edition-policy.json) whose digests the cohort manifest states.
  // The page code reads the cohort manifest's own lists (lib/course-page.ts heldEditions); the two must agree.
  const cohort = cohortReader.readManifest(path.join(ROOT, 'analysis/marathon-cohort')).manifest;
  const policy = policyEditions(cohort.source_quality, 'marathon cohort');
  const context = json('public/data/runner-context/manifest.json');
  const copies = manifest.duplicate_edition_screen ?? [];
  const held = new Set([...policy, ...copies].map((e) => `${e.city}|${e.year}`));
  const whole = (v) => `${Math.round(v * 100)}%`;
  // A finish clock time to the minute, floored as a race clock reads (3:59:36 is 3:59, never 4:00).
  const hm = (s) => { const m = Math.floor(s / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const ft = (m) => `${Math.round(Math.abs(m) / 0.3048).toLocaleString('en-US')} ft`;
  const degF = (c) => `${(c * 1.8 + 32).toFixed(0)}°F`;
  const MATS = [[0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30], [30, 35], [35, 40], [40, 42.195]];
  const sectionName = (i) => (i === 8 ? '40K–finish' : `${MATS[i][0]}–${MATS[i][1]}K`);
  // The 40K–finish section is 2.2 km: its words say "stretch", never "5K".
  const stretch = (i) => (i === 8 ? 'stretch' : '5K');
  // A profile at or below 0 m for 0.5 km or more on a route that is not a polder reads the water under a bridge.
  const underWater = (city) => {
    const g = geometry.find((x) => x.city === city);
    if (!g || city === 'Amsterdam' || city === 'Rotterdam') return false;
    let run = 0;
    for (const m of g.elevation_m) { run = m <= 0 ? run + 1 : 0; if ((run - 1) * g.elevation_step_km >= 0.5) return true; }
    return false;
  };
  const said = (n) => core.textFor(n.guard ? n.headline : n.fallback, 'mi').replace(/\*/g, '');
  // The name a page writes: New York's page says New York City. In a sentence the Marine Corps Marathon takes its full name:
  // "the" as a subject or object, "at" where a city takes "in", bare before a noun.
  const named = NAMES.the, Named = (city) => named(city).replace(/^the /, 'The '), noun = NAMES.noun;
  const inNamed = (city) => `${city === NAMES.MCM ? 'at' : 'in'} ${named(city)}`;
  let checks = 0;
  const step = (fn) => { fn(); checks++; };

  const corrected = json('public/data/insights/tools/course-terrain.json').courses;
  // The supplied route's sections for each city: the first counted edition's shard with nine sections. The context lists
  // a shard only for a counted edition with peers, weather or terrain; an edition without one has no sections.
  const terrain = new Map();
  cohort.editions.forEach((edition, index) => {
    if (terrain.has(edition.city) || copies.some((c) => c.city === edition.city && c.year === edition.year)) return;
    const meta = context.editions[String(index)];
    if (!meta) return;
    const shard = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'public/data/runner-context', meta.file))));
    if (Array.isArray(shard.terrain?.sections) && shard.terrain.sections.length === 9) terrain.set(edition.city, shard.terrain.sections);
  });

  // The course pages, recounted: three or more counted editions, or one of the 27 kept courses. A full page is one whose
  // course has a summary in courses.json; the others only list their editions.
  const { KEPT_COURSE_PAGES, COURSE_PAGE_MIN_EDITIONS } = require(path.join(ROOT, 'lib/course-data.ts'));
  const countedEditions = new Map();
  for (const edition of cohort.editions) if (edition.use === 'counted') countedEditions.set(edition.city, (countedEditions.get(edition.city) ?? 0) + 1);
  const pageCities = new Set([...KEPT_COURSE_PAGES, ...[...countedEditions].filter(([, n]) => n >= COURSE_PAGE_MIN_EDITIONS).map(([city]) => city)]);
  const fullPages = courses.courses.filter((c) => pageCities.has(c.city));
  step(() => ok(COURSE_PAGE_MIN_EDITIONS === 3 && courses.courses.every((c) => c.editions < 3 || pageCities.has(c.city)), 'every course with three or more editions in courses.json has a page'));

  const solid = courses.courses.filter((c) => c.editions >= 3);
  const tally = new Map();
  for (const c of courses.courses) if (c.slowest_section) tally.set(c.slowest_section, (tally.get(c.slowest_section) ?? 0) + 1);
  const shaped = [...tally.values()].reduce((a, b) => a + b, 0);
  const modal = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];

  // /courses (since November 19, 2026): every marathon the race directory lists, recounted from directory.json (its races
  // with a live edition: a race whose every edition is a copy is in `left_out`, not in `races`), and the races with a page.
  const directory = json('public/data/races/directory.json');
  const racePages = json('public/data/races/pages.json').pages;
  {
    const n = N.getNugget('courses.index');
    const live = directory.races.filter((r) => r.editions.some((e) => directory.codes.review[e[8]] !== 'copy')).length;
    step(() => eq([n.values.races, n.guard, n.figure && n.figure.value], [live, live > 0, live.toLocaleString('en-US')], 'courses.index recounts the marathons listed, its figure the count'));
    step(() => eq(said(n), `${live.toLocaleString('en-US')} marathons, each with its years and recorded results.`, 'courses.index: the dek'));
    const p = N.getNugget('courses.pages');
    const withPage = directory.races.filter((r) => r.page !== 'row').length;
    step(() => eq([p.values.pages, p.guard, racePages.length], [withPage, withPage > 0, withPage], 'courses.pages recounts the races with a page (directory and pages.json agree)'));
    step(() => eq(said(p), `${withPage.toLocaleString('en-US')} have a page of their own.`, 'courses.pages: the heading'));
    step(() => ok(pageCities.size === racePages.filter((r) => r.page === 'course').length && racePages.filter((r) => r.page === 'course').every((r) => pageCities.has(r.label)), 'the race directory\'s course pages are the course pages recounted from the cohort'));
  }

  // The results pages: their dek, reading and range, recounted from each race file and pages.json.
  const raceFile = (slug) => json(`public/data/races/race/${slug}.json`);
  for (const rp of racePages.filter((r) => r.page === 'results')) {
    const city = rp.label;
    const race = raceFile(rp.slug);
    const at = (id) => N.getNugget(id, { city });
    for (const id of RACE_IDS) step(() => eq(problems(at(id), { strict: true }), [], `${id} (${city}): a well-formed nugget`));
    const live = race.editions.filter((e) => e.review !== 'copy');
    const years = live.map((e) => e.year);
    step(() => eq([rp.editions, rp.years], [live.length, [Math.min(...years), Math.max(...years)]], `race.editions (${city}): pages.json's editions and years are the race file's live editions`));
    const span = rp.years[0] === rp.years[1] ? `in ${rp.years[0]}` : `${rp.years[0]}–${rp.years[1]}`;
    const dek = live.length === 1 ? `One edition, ${span}` : `${live.length.toLocaleString('en-US')} editions, ${span}`;
    step(() => eq(said(at('race.editions')), dek, `race.editions (${city}): the dek`));
    // The reading: the median of the edition medians over the badge-verified editions of the universe with 100 finishes,
    // three or more, recounted here; stated only when those years share one timing class.
    const verified = live.filter((e) => (e.tier === 'stamped' || e.tier === 'stamped_weaker_source') && e.in_universe && typeof e.median_s === 'number' && e.finishes >= 100);
    const ms = verified.map((e) => e.median_s).sort((a, b) => a - b);
    const median = ms.length ? (ms.length % 2 ? ms[(ms.length - 1) / 2] : (ms[ms.length / 2 - 1] + ms[ms.length / 2]) / 2) : NaN;
    const r = race.reading;
    if (r) step(() => eq([r.editions, r.median_s, r.lowest_s, r.highest_s], [verified.length, median, ms[0], ms[ms.length - 1]], `race.reading (${city}): the race file's reading recounts from its editions`));
    else step(() => ok(verified.length < 3, `race.reading (${city}): no reading only under three verified editions`));
    const classes = new Set(verified.map((e) => e.timing));
    const guard = verified.length >= 3 && classes.size === 1;
    const reading = at('race.reading');
    step(() => eq(reading.guard, guard, `race.reading (${city}): the guard (three verified editions of 100 finishes on one timing class)`));
    // 2026-12-22 (the site-ten review, round 3): the two sentences name no tier; the years' status is the badge in the meta line
    // (scripts/verify-courses.cjs checks it), and the range says how many of the race's years it rests on.
    step(() => eq(said(reading), guard ? `In a typical year, the median finish was ${hm(median)}.` : dek, `race.reading (${city}): the sentence, else the count`));
    step(() => eq(reading.key, 'median finish in a typical year', `race.reading (${city}): the key`));
    step(() => eq(reading.figure ? reading.figure.value : null, guard ? hm(median) : null, `race.reading (${city}): the figure only under the guard`));
    const range = at('race.range');
    const rangeGuard = guard && ms[ms.length - 1] - ms[0] >= 60 && hm(ms[0]) !== hm(ms[ms.length - 1]);
    step(() => eq([range.guard, said(range)], [rangeGuard, rangeGuard ? `Across ${verified.length === live.length ? `its ${live.length}` : `${verified.length} of its ${live.length}`} years, the median finish ran from ${hm(ms[0])} to ${hm(ms[ms.length - 1])}.` : 'Median finish by year.'], `race.range (${city}): the guard and the heading`));
    step(() => eq(at('course.series').guard, (race.series ?? []).length >= 2, `course.series (${city}): only where the race file holds two series`));
  }
  // The series line: Warsaw's two (the race file's names and years), and no other course page names any.
  for (const rp of racePages.filter((r) => r.page === 'course')) {
    const race = raceFile(rp.slug);
    const n = N.getNugget('course.series', { city: rp.label });
    const series = race.series ?? [];
    step(() => eq(n.guard, series.length >= 2, `course.series (${rp.label}): only where the race file holds two series`));
    if (series.length === 2) {
      const yrs = (s) => (s.first_year === s.last_year ? `${s.first_year}` : `${s.first_year}–${s.last_year}`);
      step(() => eq(said(n), `This page holds two races: the ${series[0].name}, ${yrs(series[0])}, and the ${series[1].name}, ${yrs(series[1])}.`, `course.series (${rp.label}): the sentence`));
    }
    for (const id of ['race.editions', 'race.reading', 'race.range']) step(() => eq(N.getNugget(id, { city: rp.label }).guard, false, `${id} (${rp.label}): a course page has no results-page claim`));
  }
  step(() => eq(N.getNugget('race.reading', { city: 'Nowhere' }).guard, false, 'fixture race.reading: no page, no claim'));

  for (const c of fullPages) {
    const city = c.city;
    const at = (id) => N.getNugget(id, { city });
    const route = geometry.find((g) => g.city === city);
    const cells = courses.years.cells.filter((x) => x.city === city).sort((a, b) => a.year - b.year);
    for (const id of COURSE_IDS) {
      const found = problems(at(id), { strict: true });
      step(() => eq(found, [], `${id} (${city}): ${found.join('; ')}`));
      step(() => ok(!at(id).placeholder, `${id} (${city}) is a real nugget`));
    }

    // The hero: the share and its edition range, never naming a held or copied edition.
    {
      const n = at('course.slowdown');
      const lo = cells.reduce((a, b) => (b.slowdown < a.slowdown ? b : a)), hi = cells.reduce((a, b) => (b.slowdown > a.slowdown ? b : a));
      step(() => eq([n.values.share, n.values.lo, n.values.hi, n.values.lo_year, n.values.hi_year], [c.slowdown, lo.slowdown, hi.slowdown, lo.year, hi.year], `course.slowdown (${city}) recounts the range`));
      const guard = cells.length >= 2 && whole(lo.slowdown) !== whole(hi.slowdown) && !held.has(`${city}|${lo.year}`) && !held.has(`${city}|${hi.year}`);
      step(() => eq(n.guard, guard, `course.slowdown (${city}): guard`));
      step(() => eq(n.figure.value, String(Math.round(c.slowdown * 100)), `course.slowdown (${city}): the figure`));
      // The figure averages the editions' shares: the key names the average edition, the two editions' average, or with
      // one edition its year (no average was taken).
      const lead = cells.length === 1 ? `of finishes in ${cells[0].year} had a` : cells.length === 2 ? 'of finishes, averaged over its two years, had a' : 'of finishes in an average year had a';
      step(() => eq(n.key, `${lead} sustained slowdown`, `course.slowdown (${city}): the key names what the figure averages`));
      // Where the high end was also the warmest (or coolest) of the mornings the policy keeps, on a page that shows
      // #weather, the hero says so once (critic round 5), and #weather compares the other mornings.
      const hc = courses.weather.hot_cool.find((h) => h.city === city);
      const shown = !!hc && Math.round((hc.hot.temp - hc.cool.temp) * 10) / 10 >= courses.weather.pairs.min_gap_c && courses.weather.editions.filter((e) => e.city === city).length >= 3;
      const kept = shown ? courses.weather.editions.filter((e) => e.city === city && !held.has(`${city}|${e.year}`)) : [];
      const own = kept.find((e) => e.year === hi.year), rest = kept.filter((e) => e.year !== hi.year);
      const end = guard && own && rest.length ? (rest.every((e) => e.temp < own.temp) ? 'warmest' : rest.every((e) => e.temp > own.temp) ? 'coolest' : '') : '';
      // 2026-12-23 (the site-ten finishing pass): an end names every kept year that prints its share (past three, the first and how
      // many more), as the median heading does; a shared high end claims no morning.
      const tied = (v) => cells.filter((x) => !held.has(`${city}|${x.year}`) && whole(x.slowdown) === whole(v)).map((x) => x.year);
      const yearsOf = (v) => { const ys = tied(v); return ys.length > 3 ? `${ys[0]} and ${ys.length - 1} other years` : ys.join(', ').replace(/, (\d+)$/, ' and $1'); };
      if (guard) step(() => eq(said(n), `Edition by edition, between ${whole(lo.slowdown)} (${yearsOf(lo.slowdown)}) and ${whole(hi.slowdown)} (${yearsOf(hi.slowdown)})${end && tied(hi.slowdown).length === 1 ? `, its ${end} morning` : ''}.`, `course.slowdown (${city}): the sentence names the range, low end first, in no time order`));
    }

    // At a glance (1): the first 5K's net, only from 30 m either way. 2026-12-22 (the site-ten review, round 3): read off the corrected
    // profile the planner's splits use, at 5.000 km, where the course has one (a page and its planner gave Boston's as
    // 238 and 235 ft); else, since 2026-12-24, off the route file's own profile, stretched to the marathon distance as the hero
    // draws it (Oslo's first supplied section says 129 ft where the profile over it rises 130); the route's first
    // section only where no profile is drawn.
    {
      const n = at('course.start');
      const t = route ? terrain.get(city) : null;
      const strip = route && route.route.length >= 2 ? corrected.find((x) => x.city === city)?.strip : null;
      const drawn = strip ? { m: strip.m, at5: 5 / strip.step_km } : route && route.route.length >= 2 && route.route_km.length === route.route.length && !underWater(city) ? { m: route.elevation_m, at5: (5 * route.distance_km) / 42.195 / route.elevation_step_km } : null;
      const net = drawn ? drawn.m[Math.floor(drawn.at5)] + (drawn.m[Math.ceil(drawn.at5)] - drawn.m[Math.floor(drawn.at5)]) * (drawn.at5 % 1) - drawn.m[0] : t ? t[0].net_m : NaN;
      step(() => ok(Number.isNaN(net) ? Number.isNaN(n.values.net_m) : Math.abs(n.values.net_m - net) < 1e-9, `course.start (${city}) recounts the first 5K's net`));
      step(() => eq(n.guard, Number.isFinite(net) && Math.abs(net) >= 30 && !underWater(city), `course.start (${city}): guard (30 m net, and no bridge read as water)`));
      step(() => eq(!!n.figure, n.guard, `course.start (${city}): a figure only for a start that drops or climbs`));
      if (n.guard) step(() => eq(said(n).replace(/\u00a0/g, ' '), `The first 5K ends ${ft(net)} ${net < 0 ? 'lower' : 'higher'} than it starts.`, `course.start (${city}): the sentence`));
      else if (Number.isFinite(net)) step(() => eq(said(n), 'The first 5K is flat.', `course.start (${city}): a flat start says so`));
    }

    // At a glance (2): the slowest 5K, only where it is not the section most courses slow most in.
    {
      const n = at('course.late');
      step(() => eq(n.guard, !!c.slowest_section && shaped >= 3 && c.slowest_section !== modal, `course.late (${city}): guard (unlike the usual section)`));
      if (n.guard) {
        const name = sectionName(courses.sections.indexOf(c.slowest_section));
        const usual = sectionName(courses.sections.indexOf(modal));
        const i = courses.sections.indexOf(c.slowest_section);
        // The share of courses said in words (round 6): every, nearly every (85% or more), most, else the tally.
        const k = tally.get(modal), on = k === shaped ? 'every course' : k / shaped >= 0.85 ? 'nearly every course' : k / shaped > 0.5 ? 'most courses' : `${k} of ${shaped} courses`;
        // A course of fewer than three editions says how many first, as its slowdown H2 does.
        // "Counted" since November 20, 2026 (review M9): the editions are the counted ones.
        const from = c.editions < 3 ? `From its ${['zero', 'one', 'two'][c.editions]} counted edition${c.editions === 1 ? '' : 's'}, ` : '';
        step(() => eq(said(n), `${from}${named(city)}’s slowest ${stretch(i)} is ${name}; on ${on} it’s ${usual}.`, `course.late (${city}): the sentence`));
        // The row names its baseline, the course's own average pace (the hills page's is other courses; critic round 4).
        // 2026-12-22 (the site-ten review, round 2): two sentences, and the tally over the other courses alone (this course, whose slowest section is
        // not the usual one, was in the denominator it was set against).
        const rest = shaped - 1, others = k === rest ? 'every other course' : k / rest >= 0.85 ? 'nearly every other course' : k / rest > 0.5 ? 'most other courses' : `${k} of ${rest} other courses`;
        step(() => eq(n.key, `than its average pace at ${name}, ${named(city)}’s slowest ${stretch(i)}. On ${others} the slowest is ${usual}.`, `course.late (${city}): the row names its baseline`));
        // The row's figure: how much slower than the course's own average its slowest section runs, in whole percent.
        step(() => eq(n.figure && `${n.figure.value}${n.figure.unit}`, `${Math.round(c.curve[i])}% slower`, `course.late (${city}): the figure`));
      }
    }

    // At a glance (3): where the pacing parts most from the typical course, from 3 points on three or more editions, as
    // one figure ("London runs 3% quicker than the typical course over the first 5K").
    {
      const n = at('course.signature');
      const i = c.signature_section ? courses.sections.indexOf(c.signature_section) : -1;
      const solid = c.editions >= 3 && Array.isArray(c.curve) && c.curve.length === 9 && i >= 0;
      const dev = solid ? c.curve[i] - courses.typical_curve[i] : NaN;
      step(() => ok(!solid || Math.abs(dev - c.signature_points) < 0.011, `course.signature (${city}): the signature is the curve less the typical curve`));
      step(() => ok(!solid || c.deviation.every((d) => Math.abs(d) <= Math.abs(c.signature_points) + 1e-9), `course.signature (${city}): no section parts further than the signature`));
      // 2026-12-23 (the finishing pass): the guard no longer compares the two whole percentages. They are printed nowhere, and
      // 3 points apart already rounds to a figure of 3 or more (checked below).
      step(() => eq(n.guard, solid && Math.abs(c.signature_points) >= 3, `course.signature (${city}): guard (3 points on three or more editions)`));
      if (n.guard) {
        // The figure is how far the section parts from the typical course's: the raw curves' difference, rounded once.
        // 2026-12-23 (the finishing pass): it was the difference of two whole percentages the page no longer prints, so Dubai's
        // 3.18 points (12.56 less 9.378) read "4% slower" over a bracket drawn at 3.18.
        const apart = Math.round(dev);
        const place = i === 0 ? 'over the first 5K' : i === 8 ? 'from 40K to the finish' : `from ${MATS[i][0]}K to ${MATS[i][1]}K`;
        step(() => eq(said(n), `${Named(city)} runs ${Math.abs(apart)}% ${apart > 0 ? 'slower' : 'quicker'} than the typical course ${place}.`, `course.signature (${city}): the sentence, one figure`));
        step(() => eq(n.key, `than on the typical course, at ${sectionName(i)}`, `course.signature (${city}): the row`));
        step(() => eq(`${n.figure.value}${n.figure.unit}`, `${Math.abs(apart)}% ${apart > 0 ? 'slower' : 'quicker'}`, `course.signature (${city}): the figure`));
        step(() => ok(Math.abs(apart) >= 3, `course.signature (${city}): the figure parts by 3 or more`));
        // 2026-12-23: it agrees with the two one-decimal values the tables print (Dubai +12.6% and +9.4%), within what
        // rounding can part them: half a point for the figure, a tenth for the two values.
        const printed = Number(c.curve[i].toFixed(1)) - Number(courses.typical_curve[i].toFixed(1));
        step(() => ok(Math.abs(apart - printed) <= 0.6 + 1e-9, `course.signature (${city}): the figure ${apart} is not the printed values' difference (${printed.toFixed(1)})`));
      }
      else if (solid && Math.abs(c.signature_points) < 3) step(() => ok(said(n).endsWith('paces much like the typical course, 5K by 5K.'), `course.signature (${city}): within 3 points everywhere, it paces like the typical course`));
    }

    // The line under the hero (review M9, November 20, 2026): the years with results that are not counted, as spans,
    // from the race file and the cohort's counted editions.
    {
      const n = at('course.also');
      const rp = racePages.find((r) => r.label === city);
      const countedYears = new Set(cohort.editions.filter((e) => e.city === city && e.use === 'counted').map((e) => e.year));
      const other = rp ? json(`public/data/races/race/${rp.slug}.json`).editions.filter((e) => e.review !== 'copy' && !countedYears.has(e.year)) : [];
      step(() => eq(n.guard, other.length > 0, `course.also (${city}): a line only where some year with results is not counted`));
      if (other.length) {
        const ys = other.map((e) => e.year).sort((a, b) => a - b);
        const runs = [];
        for (const y of ys) { const last = runs[runs.length - 1]; if (last && y === last[1] + 1) last[1] = y; else runs.push([y, y]); }
        const parts = runs.flatMap(([a, b]) => (b - a >= 2 ? [`${a}–${b}`] : b === a ? [String(a)] : [String(a), String(b)]));
        const spans = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
        // 2026-12-22 (the site-ten review, round 3): the line says what the strip's dashes are; each year's tier is in the edition table.
        // 2026-12-23 (the site-ten review, round 5): the years, then that they are not counted; "Results for … here." left "here." alone on a phone.
        step(() => eq(said(n), `${spans}, not counted.`, `course.also (${city}): the line`));
      }
    }

    // #finish-times: what the hero has not told. Six or more editions whose first three and last three average five
    // minutes or more apart are a trend; medians under six minutes apart, the window every one fell in (ends rounded
    // outward); otherwise the range, low end first, accenting an end no other section accents. Never a held edition.
    {
      const n = at('course.times'), courseName = noun(city);
      const kept = cells.filter((x) => !held.has(`${city}|${x.year}`));
      const lo = kept.reduce((a, b) => (b.median_s < a.median_s ? b : a), kept[0]), hi = kept.reduce((a, b) => (b.median_s > a.median_s ? b : a), kept[0]);
      const guard = cells.length >= 3 && !!lo && hi.median_s - lo.median_s >= 60 && hm(lo.median_s) !== hm(hi.median_s);
      step(() => eq(n.guard, guard, `course.times (${city}): guard`));
      if (guard) {
        step(() => eq([n.values.lo_year, n.values.hi_year], [lo.year, hi.year], `course.times (${city}): the range ends`));
        const spread = hi.median_s - lo.median_s;
        const avg = (xs) => xs.reduce((a, x) => a + x.median_s, 0) / xs.length;
        const drift = kept.length >= 6 ? avg(kept.slice(-3)) - avg(kept.slice(0, 3)) : NaN;
        const hero = at('course.slowdown');
        const heroYear = hero.guard ? hero.values.hi_year : null;
        const wx = at('course.weather');
        const wxYear = wx.guard ? wx.values.hot_year : null;
        const ceil = (s) => hm(Math.ceil(s / 60) * 60);
        const years = (end) => { const ys = kept.filter((x) => hm(x.median_s) === hm(end.median_s)).map((x) => x.year); return ys.length > 1 ? `${ys.slice(0, -1).join(', ')} and ${ys[ys.length - 1]}` : String(ys[0]); };
        let want, accent = null;
        // 2026-12-22 (the site-ten review, round 3): the finding first; the cohort (finishes with all splits, lead decision D46) is said
        // in the readout beside its count, which scripts/verify-courses.cjs reads.
        // 2026-12-23 (the site-ten review, round 4): the chart prints the two averages, so the minutes are the difference of
        // the two printed times (New York City reads 4:19 and 4:24, 5 minutes, where the unrounded averages gave 6).
        const printed = (xs) => { const [h, m] = hm(avg(xs)).split(':').map(Number); return h * 60 + m; };
        if (Math.abs(drift) >= 300) want = `The median ${courseName} finish got ${Math.abs(printed(kept.slice(-3)) - printed(kept.slice(0, 3)))} minutes ${drift < 0 ? 'quicker' : 'slower'}, first three editions to last three.`;
        else if (spread < 360) want = `Every median ${courseName} finish fell between ${hm(lo.median_s)} and ${ceil(hi.median_s)}.`;
        else {
          accent = [lo, hi].find((e) => e.year !== heroYear && e.year !== wxYear) ?? null;
          want = `The median ${courseName} finish ranged from ${hm(lo.median_s)} in ${years(lo)} to ${hm(hi.median_s)} in ${years(hi)}.`;
        }
        step(() => eq(said(n), want, `course.times (${city}): the sentence`));
        step(() => eq(Number.isNaN(n.values.accent_year) ? null : n.values.accent_year, accent ? accent.year : null, `course.times (${city}): the accented end`));
        // The line opens on the accented end, or on the latest edition other than the hero's.
        const opening = accent ?? [...kept].reverse().find((x) => x.year !== heroYear);
        step(() => eq(n.values.open_year, opening.year, `course.times (${city}): the line opens on ${opening.year}`));
        step(() => ok(n.values.open_year !== heroYear, `course.times (${city}): the line never opens on the hero's edition`));
      }
    }

    // One edition, one section (critic round 5): no edition year is accented in more than one section of the page (the
    // hero's high end, #finish-times' accented end, #weather's warmer morning), and #weather never names the hero's.
    {
      const hero = at('course.slowdown'), times = at('course.times'), wx = at('course.weather');
      const accents = [hero.guard ? hero.values.hi_year : NaN, times.guard ? times.values.accent_year : NaN, wx.guard ? wx.values.accent_year : NaN].filter((y) => Number.isFinite(y));
      step(() => eq(new Set(accents).size, accents.length, `${city}: an edition is accented in more than one section (${accents.join(', ')})`));
      if (hero.guard && wx.guard) step(() => ok(wx.values.hot_year !== hero.values.hi_year && wx.values.cool_year !== hero.values.hi_year, `${city}: #weather names the hero's edition`));
    }

    // #elevation: the section with the most climbing.
    {
      const n = at('course.climb');
      const t = route ? terrain.get(city) : null;
      if (t) {
        let best = 0;
        for (let i = 1; i < 9; i++) if (t[i].gain_m > t[best].gain_m) best = i;
        const wet = underWater(city);
        // A neighbour within 10% of the biggest climb makes the two one stretch, named and summed.
        const near = [best - 1, best + 1].filter((j) => j >= 0 && j < 9).sort((a, b) => t[b].gain_m - t[a].gain_m)[0];
        // 2026-12-23 (the site-ten finishing pass): no climb is named where the course's corrected profile, which the page's top
        // draws, climbs a fifth more or less over that stretch, both profiles read every 0.5 km (Madrid: 272 ft against 189).
        const strip = route.route.length >= 2 ? corrected.find((x) => x.city === city)?.strip : null;
        const two = t[near].gain_m >= 0.9 * t[best].gain_m, k0 = (two ? Math.min(best, near) : best) * 5, k1 = Math.min(42.195, (two ? Math.max(best, near) : best) * 5 + 5);
        const climbed = (m, step, len) => {
          const read = (km) => { const at = Math.min(m.length - 1, (km * len) / 42.195 / step), j = Math.floor(at); return m[j] + ((m[j + 1] ?? m[j]) - m[j]) * (at - j); };
          const parts = Math.round((k1 - k0) / 0.5);
          let up = 0;
          for (let j = 0; j < parts; j++) up += Math.max(0, read(k0 + ((k1 - k0) * (j + 1)) / parts) - read(k0 + ((k1 - k0) * j) / parts));
          return up;
        };
        const fixed = strip ? climbed(strip.m, strip.step_km, 42.195) : NaN;
        const apart = !!strip && Math.abs(climbed(route.elevation_m, route.elevation_step_km, route.distance_km) - fixed) > 0.2 * fixed;
        step(() => eq(n.guard, t[best].gain_m >= 30 && !wet && !apart, `course.climb (${city}): guard (a climb from 30 m, no bridge read as water, and a corrected profile that shows it)`));
        if (apart) step(() => eq(said(n), 'The route, start to finish.', `course.climb (${city}): two profiles apart name no climb`));
        const pair = n.guard && t[near].gain_m >= 0.9 * t[best].gain_m;
        const a = pair ? Math.min(best, near) : best, b = pair ? Math.max(best, near) : best;
        const name = a === b ? sectionName(a) : `${MATS[a][0]}–${b === 8 ? 'finish' : `${MATS[b][1]}K`}`;
        if (n.guard) step(() => eq(said(n).replace(/\u00a0/g, ' '), `The biggest climb is ${name}: ${ft(pair ? t[a].gain_m + t[b].gain_m : t[best].gain_m)}.`, `course.climb (${city}): the sentence`));
        if (wet) step(() => eq(said(n), 'The route, start to finish.', `course.climb (${city}): a profile under water ranks no climb`));
      } else step(() => eq(n.guard, false, `course.climb (${city}): no route, no climb`));
    }

    // #pacing: the type whose share differs most from the other courses' (theirs pooled by finishes, this course left out
    // of the set it is compared with; critic round 4).
    {
      const n = at('course.types');
      const mix = archetypes.courses.find((x) => x.city === city);
      if (mix) {
        const rest = archetypes.courses.filter((x) => x.city !== city);
        const restN = rest.reduce((a, x) => a + x.finishes, 0);
        const else_ = mix.shares.map((_, i) => rest.reduce((a, x) => a + x.shares[i] * x.finishes, 0) / restN);
        let best = 0;
        for (let i = 1; i < mix.shares.length; i++) if (Math.abs(mix.shares[i] - else_[i]) > Math.abs(mix.shares[best] - else_[best])) best = i;
        const here = mix.shares[best], every = else_[best];
        step(() => eq([n.values.type, n.guard, n.values.courses], [archetypes.archetypes[best].slug, Math.abs(here - every) >= 0.03, rest.length], `course.types (${city}) recounts the type, its guard and the other courses`));
        step(() => ok(Math.abs(n.values.every - every) < 1e-12, `course.types (${city}): the other courses' share recounts`));
        if (n.guard) step(() => eq(said(n), `${here > every ? 'More' : 'Fewer'} ${archetypes.archetypes[best].name.toLowerCase()}s here: ${whole(here)}, against ${whole(every)} elsewhere.`, `course.types (${city}): the sentence`));
        else step(() => eq(said(n), 'Paced much like the other courses: every type within 3 points of its share on the other courses.', `course.types (${city}): within 3 points everywhere, the null finding`));
      } else step(() => eq(n.guard, false, `course.types (${city}): no mix, no claim`));
    }

    // #slowdown's H2: every other course with three or more editions, with a higher and a lower share; within two of
    // each other either side, "near the middle"; a course with fewer editions says how many.
    {
      const n = at('course.among');
      // Only courses with three or more editions are counted either side (the hollow dots on the strip are not).
      const others = courses.courses.filter((o) => o.city !== city && o.editions >= 3);
      // On the shares as printed (lib/nuggets/format.ts pct, whole percent): a course printing the same share is neither.
      const printed = (v) => Number((v * 100).toFixed(0));
      const higher = others.filter((o) => printed(o.slowdown) > printed(c.slowdown)).length, lower = others.filter((o) => printed(o.slowdown) < printed(c.slowdown)).length;
      step(() => eq([n.values.higher, n.values.lower, n.values.courses], [higher, lower, others.length], `course.among (${city}) recounts the courses with three or more editions either side`));
      const solidSelf = c.editions >= 3;
      const middle = solidSelf && Math.abs(higher - lower) <= 2;
      const count = higher >= lower ? higher : lower;
      step(() => eq(n.guard, others.length >= 5 && (middle || count > 0), `course.among (${city}): guard`));
      const all = count === others.length;
      // 2026-12-22 (the site-ten review, round 3): the heading is the range over the courses the hero's line counts (and this one where
      // it is of them), each end named, and this course's share; the count itself is the hero's.
      const set = (solidSelf ? [...others, c] : others).sort((a, b) => a.slowdown - b.slowdown), first = set[0], last = set[set.length - 1];
      const ends = solidSelf ? [first, last].map((o) => whole(o.slowdown) === whole(c.slowdown)) : [false, false];
      const place = (o, own) => `${whole(o.slowdown)} ${inNamed(own ? city : o.city)}`;
      // 2026-12-23 (the site-ten finishing pass): a course outside the set is set beside "other" courses, and a printed share outside
      // their printed range says so ("is lower still at 18%").
      const beyond = solidSelf ? '' : printed(c.slowdown) < printed(first.slowdown) ? 'is lower still at' : printed(c.slowdown) > printed(last.slowdown) ? 'is higher still at' : '';
      const range = `Across ${set.length}${solidSelf ? '' : ' other'} courses, sustained slowdowns run from ${place(first, ends[0])} to ${place(last, ends[1])}.`;
      const want = ends.some(Boolean) ? range : `${range} ${Named(city)}${solidSelf ? '' : `, from ${c.editions === 1 ? 'one year' : 'two years'},`} ${beyond || 'sits at'} ${whole(c.slowdown)}.`;
      step(() => eq([n.values.set, n.values.lowest, n.values.highest], [set.length, first.slowdown, last.slowdown], `course.among (${city}): the range recounts over ${set.length} courses`));
      if (n.guard) step(() => eq(said(n).replace(/\u00a0/g, ' '), want, `course.among (${city}): the sentence`));
      // The line under the hero's figure (2026-12-22 (the site-ten review, round 2)): the same count, only for a course with three editions itself.
      const st = at('course.standing');
      step(() => eq([st.guard, st.values.higher, st.values.lower, st.values.courses], [solidSelf && others.length >= 5 && (middle || count > 0), higher, lower, others.length], `course.standing (${city}): the guard and the counts`));
      if (st.guard) step(() => eq(said(st), middle ? `Near the middle of the ${others.length + 1} courses we compare.` : `${higher >= lower ? 'Lower' : 'Higher'} than ${all ? `all ${others.length} other` : `${count} of ${others.length} other`} courses we compare.`, `course.standing (${city}): the sentence`));
    }

    // #goals: the lead goal's row, where the course chooser publishes the course with enough editions.
    {
      const n = at('course.goal');
      const ctx = goalFile.courses.find((x) => x.city === city);
      const row = ctx && ctx.editions >= goalFile.min_editions ? goalFile.rows.find((r) => r.city === city && r.goal === 240) : null;
      step(() => eq(n.guard, !!row && row.n >= 100, `course.goal (${city}): guard`));
      // The other courses' share: the rows of the other courses with enough editions, pooled by finishes (this course left
      // out of the set it is compared with; critic round 4).
      const pool = goalFile.rows.filter((r) => r.goal === 240 && r.city !== city && goalFile.courses.some((x) => x.city === r.city && x.editions >= goalFile.min_editions));
      const poolN = pool.reduce((a, r) => a + r.n, 0), poolUnder = pool.reduce((a, r) => a + Math.round(r.under * r.n), 0) / poolN;
      // Only a page with goal rows sets itself against every course.
      const shows = !!ctx && ctx.editions >= goalFile.min_editions;
      step(() => ok(shows ? poolN >= 100 && Math.abs(n.values.every - poolUnder) < 1e-12 && n.values.every_n === poolN && n.values.every_courses === pool.length : Number.isNaN(n.values.every), `course.goal (${city}): the other courses' share recounts (${n.values.every} against ${poolUnder})`));
      if (n.guard) {
        // The gap as the page prints the two shares (toFixed), so the words never disagree with the figures: within one
        // printed point, about the same.
        const printed = (v) => Number((v * 100).toFixed(0));
        const gap = Math.abs(printed(row.under) - printed(poolUnder));
        // The comparator once, without its count (the legend names how many).
        const against = gap >= 2 ? `, against ${printed(poolUnder)}% elsewhere` : ', about the same as elsewhere';
        step(() => eq(said(n), `Of ${noun(city)} finishes on 4:00 pace through 20K, ${printed(row.under)}% made 4:00${against}.`, `course.goal (${city}): the sentence`));
      }
    }

    // #weather: the warmest and coolest mornings other than the hero's edition, at least the screen's gap apart, on a
    // page that shows the section (the published pair 5 °C apart, three or more mornings).
    {
      const n = at('course.weather');
      const hc = courses.weather.hot_cool.find((h) => h.city === city);
      const mornings = courses.weather.editions.filter((e) => e.city === city);
      const shown = !!hc && Math.round((hc.hot.temp - hc.cool.temp) * 10) / 10 >= courses.weather.pairs.min_gap_c && mornings.length >= 3;
      const hero = at('course.slowdown');
      const heroYear = hero.guard ? hero.values.hi_year : null;
      const pool = mornings.filter((e) => !held.has(`${city}|${e.year}`) && e.year !== heroYear).sort((a, b) => a.year - b.year);
      let hot = null, cool = null;
      for (const e of pool) { if (!hot || e.temp >= hot.temp) hot = e; if (!cool || e.temp <= cool.temp) cool = e; }
      // Each end stands alone at its printed temperature in both units (whole degrees, as lib/nuggets/format.ts temp).
      const alone = (e) => [(c) => (c * 1.8 + 32).toFixed(0), (c) => c.toFixed(0)].every((f) => pool.filter((o) => f(o.temp) === f(e.temp)).length === 1);
      const guard = shown && !!hot && hot.year !== cool.year && Math.round((hot.temp - cool.temp) * 10) / 10 >= courses.weather.pairs.min_gap_c && alone(hot) && alone(cool);
      step(() => eq(n.guard, guard, `course.weather (${city}): the pair other than the hero's edition, 5 °C apart`));
      // Shares that round alike are said once; any other pair is two facts (2026-12-22 (the site-ten review, round 3): a pair under 5
      // points apart read "had about the same share"). Otherwise the span of every morning.
      if (guard) {
        const same = whole(hot.slowdown) === whole(cool.slowdown);
        step(() => eq([n.values.hot_year, n.values.cool_year, n.values.accent_year], [hot.year, cool.year, hot.year], `course.weather (${city}): the pair, the warmer morning accented`));
        // The hero's edition, left out, as warm as the warmest morning named or as cool as the coolest (the hero's "its
        // warmest morning", or a tie): #weather says it leaves that year out, so its sentence (a shared share above all)
        // never denies what the hero has just shown (round 6).
        const own = mornings.find((e) => e.year === heroYear);
        const named = heroYear !== null && !!own && (own.temp >= hot.temp || own.temp <= cool.temp);
        if (heroYear !== null && Number(hero.values.morning) !== 0) step(() => ok(named, `course.weather (${city}): a hero that names its morning is left out by name`));
        const lead = (rest) => (named ? `Apart from ${heroYear}, ${rest.charAt(0).toLowerCase()}${rest.slice(1)}` : rest);
        // 2026-12-23 (the site-ten review, round 4): the sentence names the rule that picked the two years, the warmest and the
        // coldest start, checked against every other morning drawn (held editions too), the year set aside by name excepted.
        const others = mornings.filter((e) => ![hot.year, cool.year, heroYear].includes(e.year));
        const ends = others.every((e) => e.temp < hot.temp && e.temp > cool.temp);
        const [h, c] = [`${degF(hot.temp)} in ${hot.year}`, `${degF(cool.temp)} in ${cool.year}`];
        if (ends && !named) step(() => ok(!own || (own.temp < hot.temp && own.temp > cool.temp), `course.weather (${city}): "warmest" or "coldest" under a warmer or colder year left unnamed`));
        step(() => eq(said(n), ends ? (same ? lead(`The warmest start, ${h}, and the coldest, ${c}: the same ${whole(hot.slowdown)} had a sustained slowdown.`)
          : named ? `Apart from ${heroYear}, the warmest start was ${h}: ${whole(hot.slowdown)} had a sustained slowdown. The coldest was ${c}: ${whole(cool.slowdown)}.`
            : `The warmest start, ${h}: ${whole(hot.slowdown)} had a sustained slowdown. The coldest, ${c}: ${whole(cool.slowdown)}.`) : lead(same
          ? `At ${degF(hot.temp)} in ${hot.year} and at ${degF(cool.temp)} in ${cool.year}, the same ${whole(hot.slowdown)} had a sustained slowdown.`
          : `At ${degF(hot.temp)} in ${hot.year}, ${whole(hot.slowdown)} had a sustained slowdown. At ${degF(cool.temp)} in ${cool.year}, ${whole(cool.slowdown)}.`), `course.weather (${city}): the sentence`));
        step(() => ok(!(named && same) || said(n).startsWith(`Apart from ${heroYear}, `), `course.weather (${city}): a null under a hero that names its ${Number(hero.values.morning) > 0 ? 'warmest' : 'coolest'} morning says it leaves ${heroYear} out`));
        step(() => ok(!/\bwarm or cool\b/i.test(said(n)), `course.weather (${city}): two mornings are not "warm or cool"`));
      } else if (mornings.length >= 2) {
        const temps = mornings.map((e) => e.temp);
        step(() => eq(said(n), `Race mornings from ${degF(Math.min(...temps))} to ${degF(Math.max(...temps))}.`, `course.weather (${city}): the span`));
      }
    }
  }

  // Fixtures: every course nugget falls back for a city with no page.
  const none = N.getNugget('course.weather', { city: 'Nowhere' });
  step(() => eq([none.guard, core.sentenceOf(none)], [false, 'Race mornings.'], 'fixture course.weather: a city with no page falls back'));
  for (const id of N.CONTEXT_NUGGETS) step(() => eq(N.getNugget(id, { city: 'Nowhere' }).guard, false, `fixture ${id}: no page, no claim`));
  // A course in the story data that has no page (fewer than three counted editions and not a kept course), and a kept
  // course whose page only lists its editions: neither has a course nugget that says anything.
  for (const city of [...courses.courses.filter((c) => !pageCities.has(c.city)).map((c) => c.city), ...[...pageCities].filter((city) => !courses.courses.some((c) => c.city === city))]) {
    for (const id of COURSE_IDS) step(() => eq(N.getNugget(id, { city }).guard, false, `${id} (${city}): no full page, no claim`));
  }
  return { checks, cities: fullPages.length };
};
