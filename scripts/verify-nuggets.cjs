#!/usr/bin/env node
'use strict';
// The nugget recount (the redesign spec, section 5). Every headline number and directional word on the site comes from
// lib/nuggets/; this script loads it through the TypeScript require hook and, for each nugget with a recount here:
//   1. recomputes its values independently from the raw files, with a second, deliberately simple implementation;
//   2. checks that its guard agrees with the recount and that the sentence a page shows is guard ? headline : fallback;
//   3. checks every nugget's text: no banned word, no causal verb, at most one *…* accent, no two-decimal miles, and a
//      units-aware text in both units.
// It also tests the format helpers, checks that every id lib/chapters.ts names (once WP0-B delivers it) is registered,
// and lists the placeholders that remain (WP0-C's bootstrap; each area package replaces its own, and WP9 fails while
// any remain: run it there with --no-placeholders).
//
//   node scripts/verify-nuggets.cjs                     the real files, then the fixtures: every reference nugget's
//                                                       fallback renders on data whose guard fails, and each recount
//                                                       rejects its nugget with the guard flipped (--no-fixture skips them)
//   node scripts/verify-nuggets.cjs --no-placeholders   fails while any placeholder remains (WP9)
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const Module = require('node:module');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX, resolveJsonModule: true },
}).outputText, filename);
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolveFilename.call(this, request.startsWith('@/') ? path.join(ROOT, request.slice(2)) : request, ...args);
};

const args = new Set(process.argv.slice(2));
const json = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks++; };
const eq = (a, b, message) => { assert.deepEqual(a, b, message); checks++; };

// ---------- The format helpers ----------
const F = require('../lib/nuggets/format.ts');
eq(F.IN_WORDS_DENOMINATORS, [2, 3, 4, 5, 10, 20, 25, 50, 100], 'inWords uses the fixed denominator list');
eq([0.0395, 0.5, 0.26, 0.105, 0.0198, 0.3, 0.012, 0.0101].map((v) => F.inWords(v)), ['1 in 25', '1 in 2', '1 in 4', '1 in 10', '1 in 50', '30%', '1%', '1 in 100'], 'inWords: the closest 1 in d within 10%, else the percentage');
eq([0.0395, 0.3, 0.012].map((v) => F.inWords(v, 'finishes')), ['1 in 25 finishes', '30% of finishes', '1% of finishes'], 'inWords with a noun reads as a phrase in both branches');
eq([0.30, 0.72, 0.68, 0.719, 0.5, 0.04, 0.96, 0.745].map((v) => F.approxWords(v)), ['about 3 in 10', 'just over 7 in 10', 'just under 7 in 10', 'just over 7 in 10', 'about 5 in 10', '4%', '96%', '75%'], 'approxWords: about, just over, just under');
eq([0.30, 0.14, 0.035].map((v) => F.approxWords(v, 'finishes')), ['about 3 in 10 finishes', '14% of finishes', '4% of finishes'], 'approxWords with a noun reads as a phrase in both branches (never "14% finishes")');
eq([0, 7, 12, 13, 1234].map(F.countWord), ['zero', 'seven', 'twelve', '13', '1,234'], 'countWord: words to twelve, figures beyond');
eq([F.count(15856), F.count(10000), F.count(3871767)], ['15,856', '10,000', '3,871,767'], 'counts are written out, never "10K"');
eq([F.pct(0.4716), F.pct(0.0016), F.pct(-0.0001), F.pct(0.30281, 1)], ['47%', '0%', '0%', '30.3%'], 'pct');
eq([F.millions(3871767), F.millions(4915355)], ['3.9', '4.9'], 'millions');
eq([F.hm(250), F.hm(239), F.hm(-61)], ['4:10', '3:59', '−1:01'], 'hm');
eq([F.clock(7397), F.clock(59), F.ms(162), F.ms(3725), F.delta(305.5), F.delta(-164.3), F.delta(0)], ['2:03:17', '0:00:59', '2:42', '1:02:05', '+5:06', '−2:44', '0:00'], 'clock, ms, delta (minus signs)');
eq([F.time(15000, 'h:mm'), F.time(162, 'm:ss'), F.time(7397)], ['4:10', '2:42', '2:03:17'], 'time');
eq([F.pace(300, 'mi'), F.pace(300, 'km'), F.pace(300, 'mi', false)], ['8:03/mi', '5:00/km', '8:03'], 'pace');
eq([F.ratio(1.7312), F.temp(6.8, 'mi'), F.temp(6.8, 'km'), F.temp(-3.2, 'km'), F.tempGap(5, 'mi'), F.tempGap(5, 'km'), F.tempGap(2.5, 'mi', 1)], ['1.73×', '44°F', '7°C', '−3°C', '9°F', '5°C', '4.5°F'], 'ratio, temp, tempGap (°F gap = °C × 9/5)');
eq([F.matLabel(30), F.sectionLabel(35, 40), F.sectionLabel(40, 42.195), F.distance(2.195, 'mi')], ['30K', '35–40K', '40K–finish', '1.4 mi'], 'mats, sections and prose distances');
eq([F.spokenTime(15000), F.spokenTime(162), F.spokenPct(0.4716)], ['4 hours 10 minutes', '2 minutes 42 seconds', '47 percent'], 'spoken twins');

// ---------- Text rules every nugget follows ----------
const BANNED = [
  [/arithmetic/i, 'the word "arithmetic"'], [/\bthe wall\b/i, '"the wall"'], [/\byour\s+(?:\S+\s+){0,2}chances?\b/i, '"your chance"'],
  [/\byour odds\b|\byou will\b/i, 'odds or a promise'], [/\bfastest\b/i, '"fastest"'], [/\b\d[\d,.]*\s+(?:million\s+)?runners\b/i, 'a count of runners (counts are finishes)'],
  [/private-export|20260912/i, 'a release tag'], [/\b(?:causes?|caused|costs|leads? to|led to|because|came from|due to|results? in)\b/i, 'a causal verb'],
];
const TWO_DECIMAL_MILES = /\d\.\d\d\s*(?:mi|miles?)\b/;
const texts = (t) => (typeof t === 'string' ? [t] : [t.mi, t.km]);

/** The problems with one nugget's shape and words (empty when it follows the contract). */
function problems(n, { strict }) {
  const out = [];
  for (const field of ['headline', 'fallback']) {
    const value = n[field];
    if (typeof value !== 'string' && !(value && typeof value.mi === 'string' && typeof value.km === 'string')) out.push(`${field} is neither a string nor { mi, km }`);
    for (const text of texts(value ?? '')) {
      if ((text.match(/\*/g) || []).length > 2) out.push(`${field} has more than one *…* accent: ${text}`);
      for (const [re, what] of BANNED) if (re.test(text)) out.push(`${field} has ${what}: ${text}`);
      if (strict && TWO_DECIMAL_MILES.test(text)) out.push(`${field} has a two-decimal mile figure: ${text}`);
    }
  }
  if (typeof n.guard !== 'boolean') out.push('guard is not a boolean');
  if (n.guard && !texts(n.headline).every(Boolean)) out.push('the guard holds but the headline is empty');
  if (!texts(n.fallback).every(Boolean)) out.push('the fallback is empty');
  if (n.figure && (!n.figure.value || !n.figure.sr)) out.push('a figure needs a value and its spoken twin');
  if (n.term && !/^\/methodology#[a-z0-9-]+$/.test(n.term)) out.push(`term ${n.term} is not a /methodology anchor`);
  if (!/^\//.test(n.page)) out.push(`page ${n.page} is not a path`);
  return out;
}

// ---------- The registry ----------
const N = require('../lib/nuggets/index.ts');
const core = require('../lib/nuggets/core.ts');
ok(N.NUGGET_IDS.length >= 3, 'the registry has nuggets');
const build = (id) => (N.CONTEXT_NUGGETS.includes(id) ? null : N.getNugget(id));
const all = N.NUGGET_IDS.map(build).filter(Boolean);
for (const n of all) {
  const found = problems(n, { strict: !n.placeholder });
  assert.deepEqual(found, [], `${n.id}: ${found.join('; ')}`); checks++;
  eq(core.sentenceOf(n, 'mi'), core.textFor(n.guard ? n.headline : n.fallback, 'mi'), `${n.id}: the page shows guard ? headline : fallback`);
}
for (const city of json('public/data/insights/courses.json').courses.map((c) => c.city)) {
  const n = N.getNugget('course.slowdown', { city });
  const found = problems(n, { strict: !n.placeholder });
  assert.deepEqual(found, [], `course.slowdown (${city}): ${found.join('; ')}`); checks++;
}
for (const [page, id] of Object.entries(N.PAGE_NUGGET)) ok(N.NUGGET_IDS.includes(id), `${page} names nugget ${id}, which is registered`);
eq(N.CHAPTER_LEAD.length, 12, 'one lead per chapter (twelve since November 19, 2026: Over the years)');
for (const id of N.CHAPTER_LEAD) ok(N.NUGGET_IDS.includes(id), `chapter lead ${id} is registered`);
// Every chapter leads with a number: eleven readings, each a figure with a digit in it (never a word in figure type).
for (const id of N.CHAPTER_LEAD) ok(/\d/.test(N.getNugget(id).figure?.value ?? ''), `chapter lead ${id} has a figure with a number`);
eq(new Set(N.CHAPTER_LEAD).size, N.CHAPTER_LEAD.length, 'twelve different chapter leads');
// The contents keys are the approved wording (spec section 2.2, rewritten October 19, 2026 as plain sentence fragments
// that name their comparison, and again in round 3 in a runner's words), reproduced from the data where they hold a number.
const keys = Object.fromEntries(N.CHAPTER_LEAD.map((id) => [id, N.getNugget(id).key]));
eq(keys['field.median'], 'median finish', 'chapter 01 key');
ok(/^behind same-pace runners at the finish, after a first 5K over \d+% fast$/.test(keys['kick.bank']), 'chapter 02 key');
eq(keys['slowdown.onset'], 'of sustained slowdowns began at 30K or later', 'chapter 05 key');
// December 22, 2026: chart 1's comparison (the minute after the mark), no longer the count the curve expected, so one
// figure ("1.73×") makes one claim on the home page, the rows and the chart.
ok(/^as many finishes in the minute before (\d:\d\d) as in the minute after$/.test(keys['round.top']), 'chapter 06 key');
eq(keys['holds.gender'], 'of recorded women’s and men’s finishes had a sustained slowdown, at the same finish times', 'chapter 07 key');
ok(/^of races traced to their course by pacing shape alone, against \d+% by chance$/.test(keys['courses.named']), 'chapter 08 key');
eq(keys['weather.pairs'], 'same-course pairs: the warmer year had more sustained slowdowns', 'chapter 09 key');
// November 20, 2026 (decision D47): the chapter 10 lead is counted from the verdicts, no longer from point readings
// beyond 2% ("of race-years more than 2% off the race’s other years, for linked runners", November 19, 2026).
// 2026-12-23: the key says what was compared, and "race years" as two words (the finishing pass, tools-5).
eq(keys['years.called'], 'of the race years compared were fast or slow for runners linked by name', 'chapter 10 key (Over the years)');
ok(/^of finishes (?:just over \d:\d\d|from \d:\d\d to \d:\d\d) had a sustained slowdown$/.test(keys['splitcheck.share']), 'chapter 11 key');
ok(/^of finishes on even \d:\d\d pace at 30K still got under \d:\d\d$/.test(keys['checkpoint.under']), 'chapter 04 key');
// Since the stamp correction (October 30, 2026) the flagship's verified-halves checks fail (2,024 verified pairs: +16 minutes
// and 14% under double, against +21 and 8% pooled), so neither the share nor the minutes is its figure: the opener, the
// chapter 11 row and the next cards show the count of pairs, which states no reading (review, October 30, 2026).
{
  const v = N.getNugget('half.extra').values;
  eq(keys['half.extra'], v.figure_is_share === 1 ? 'of marathons came in under double the half marathon before them' : v.figure_is_minutes === 1 ? 'over double the half marathon, typical' : 'pairs of a half and the marathon after it',
    'chapter 12 key (the half story opens it, October 29, 2026; chapter 11 until November 19, 2026): the share while its check holds, the minutes while the H1’s does, else the pairs');
}
eq(N.getNugget('gains.final').key, 'of the minutes improving finishes gained came after 30K', 'gains.final key (second in chapter 11)');

// Every key stands alone as a short phrase a runner reads under its figure: never a bare figure jammed against a unit
// ("1.0pts"), at most 90 characters.
for (const n of all.filter((x) => x.key)) {
  ok(n.key.length <= 90, `${n.id}: the key "${n.key}" is over 90 characters`);
  // A key that opens on a direction names what it is measured against, because it is read away from its page (home,
  // the contents, a next card): "behind same-pace runners", "slower than even pace", never a bare "behind at the
  // finish" (round 5).
  if (/^(ahead|behind|slower|faster|quicker|later|earlier)\b/i.test(n.key)) ok(/\b(than|same|against|of the|elsewhere|typical)\b/i.test(n.key), `${n.id}: the key "${n.key}" opens on a direction without naming its comparator`);
  ok(!n.figure || !n.figure.unit || /^[%×]$/.test(n.figure.unit) || /^[\u00a0 ]|^°[CF]$|^in /.test(n.figure.unit), `${n.id}: the figure's unit "${n.figure && n.figure.unit}" needs a space before it`);
}
// A reading's spoken figure is read right before its key (the guide, the contents, a next card): it says the number
// alone, so a screen reader never hears a word twice ("behind behind", "slower slower") or the subject twice ("20
// percent of recorded women … of recorded women's finishes"; round 6). The rule: the keyed figure's last word is not
// the key's first, and the two share no two words in a row.
{
  const words = (t) => t.toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9%\s-]/g, ' ').split(/\s+/).filter(Boolean);
  const pairs = (w) => w.slice(0, -1).map((x, i) => `${x} ${w[i + 1]}`);
  for (const id of N.NUGGET_IDS.filter((i) => !N.CONTEXT_NUGGETS.includes(i))) {
    const r = N.readingOf(id);
    if (!r || !r.key) continue;
    for (const f of [r, r.km].filter(Boolean)) {
      const a = words(f.sr), b = words(r.key);
      ok(a[a.length - 1] !== b[0], `${id}: the spoken figure "${f.sr}" ends on the word its key "${r.key}" opens on (give the figure a \`spoken\` number)`);
      const shared = pairs(a).filter((p) => pairs(b).includes(p));
      ok(!shared.length, `${id}: the spoken figure "${f.sr}" and its key "${r.key}" both say "${shared[0]}"`);
    }
  }
}
// One goal at one mat is one group: "on 4:00 pace at 20K" never stands for two different windows on two pages (the
// course-goal data's 5–20K pace within 2%, the checkpoint's 2-minute band, the projector's projected-finish band). A key
// may leave its window to its page (round 4: a key reads as a finding, not a caption) only while no other key names
// the same goal at the same mat.
{
  const GROUP = /\b(?:on (?:even )?(\d:\d\d) pace|within \d+% of (\d:\d\d) pace|on course for \d:\d\d–(\d:\d\d))\b[^,]*?\b(?:at|through) (\d+K)\b/;
  const WINDOW = /within \d+%|\d:\d\d–\d:\d\d/;
  const windows = new Map();
  for (const n of all.filter((x) => x.key)) {
    const m = GROUP.exec(n.key) || (/\bthrough (\d+K) in (\d:\d\d–\d:\d\d), on even (\d:\d\d) pace\b/.exec(n.key) && null);
    const named = /\bthrough (\d+K) in (\d:\d\d–\d:\d\d), on even (\d:\d\d) pace\b/.exec(n.key);
    if (!m && !named) continue;
    const goal = named ? named[3] : m[1] || m[2] || m[3];
    const mat = named ? named[1] : m[4];
    const window = (WINDOW.exec(n.key) || [''])[0];
    const at = `${goal} at ${mat}`;
    if (windows.has(at)) ok(windows.get(at).window === window, `${n.id} and ${windows.get(at).id}: "${at}" is two windows (${window}; ${windows.get(at).window})`);
    else windows.set(at, { id: n.id, window });
  }
  ok(windows.size >= 3, 'the plan, projector and checkpoint keys each name their window');
}

// lib/chapters.ts (WP0-B) names a nugget for every page and chapter: every one must be registered, and agree with
// PAGE_NUGGET and CHAPTER_LEAD here.
if (fs.existsSync(path.join(ROOT, 'lib/chapters.ts'))) {
  const { CHAPTERS } = require('../lib/chapters.ts');
  for (const chapter of CHAPTERS) {
    ok(N.NUGGET_IDS.includes(chapter.lead), `chapter ${chapter.n} lead ${chapter.lead} is registered`);
    eq(chapter.lead, N.CHAPTER_LEAD[chapter.n - 1], `chapter ${chapter.n}: lib/chapters.ts and CHAPTER_LEAD name the same lead`);
    for (const page of chapter.pages) {
      ok(N.NUGGET_IDS.includes(page.nugget), `${page.href} names nugget ${page.nugget}, which is registered`);
      eq(page.nugget, N.PAGE_NUGGET[page.href], `${page.href}: lib/chapters.ts and PAGE_NUGGET name the same nugget`);
    }
  }
}

// ---------- Independent recounts of the reference nuggets ----------
const insights = json('public/data/insights/manifest.json');
// The marathon cohort's manifest (analysis/marathon-cohort): every written marathon result of the release and the counted
// finishes. Until November 14, 2026 these two counts were read from the runner lookup's manifest.
const runner = json('analysis/marathon-cohort/manifest.json');
const courses = json('public/data/insights/courses.json');
// The marathon race list (SITE-CORE, November 19, 2026: siteTotals reads its summary for the counted races and editions
// and its directory for the raw family, instead of the cohort manifest's edition list).
const raceSummary = json('public/data/races/summary.json');
const raceDirectory = json('public/data/races/directory.json');

const RECOUNT = {};
// site.totals: the eligible family from the insights manifest and the course list; results from the cohort manifest.
RECOUNT['site.totals'] = (n) => {
  const years = courses.courses.flatMap((c) => c.years);
  let editions = 0;
  for (const c of courses.courses) editions += c.years.length;
  const expected = { results: runner.raw_records, finishes: insights.analysis_n, cities: insights.cohort.cities, race_years: editions, first_year: Math.min(...years), last_year: Math.max(...years) };
  eq(n.values, expected, 'site.totals recounts from the manifests and the course list');
  eq(n.values.cities, courses.courses.length, 'site.totals: cities = courses with eligible finishes');
  eq(runner.eligible_records, insights.analysis_n, 'site.totals: the cohort and insights manifests agree on eligible finishes');
  const millions = (Math.round(insights.analysis_n / 1e5) / 10).toFixed(1);
  eq(n.figure.value, millions, 'site.totals: the figure is eligible finishes in millions');
  ok(core.textFor(n.headline, 'mi').includes(`*${millions} million*`) && core.textFor(n.headline, 'km').includes(`*${millions} million*`), 'site.totals: both headlines carry the same million');
  // The distance and its unit are held together by a no-break space.
  ok(/26\.2\smiles/.test(core.textFor(n.headline, 'mi')) && /42\.2\skm/.test(core.textFor(n.headline, 'km')), 'site.totals: the distance follows the units');
  eq(n.guard, insights.analysis_n > 0 && runner.raw_records >= insights.analysis_n && insights.cohort.cities > 0, 'site.totals: guard');
  eq(core.finishesM(), require('../lib/seo.tsx').finishesM(), 'one "N million" on every surface (lib/seo agrees)');
  // The race summary agrees with the cohort: counted editions and their races, counted from the cohort's edition rows.
  const counted = runner.editions.filter((e) => e.use === 'counted');
  eq([raceSummary.counted.editions, raceSummary.counted.races, raceSummary.counted.finishes], [counted.length, new Set(counted.map((e) => e.city)).size, runner.eligible_records], 'site.totals: the race summary counts the cohort’s counted editions, races and finishes');
  eq([n.values.cities, n.values.race_years], [raceSummary.counted.races, raceSummary.counted.editions], 'site.totals: cities and race-years are the race summary’s counted races and editions');
  // The raw family: the race list's races and editions, and the years of the directory's rows; a row whose review code
  // is "copy" is an edition set aside as a copy (shown without a number), in no count.
  const col = (name) => raceDirectory.edition_columns.indexOf(name);
  const copy = raceDirectory.codes.review.indexOf('copy');
  ok(col('year') >= 0 && col('review') >= 0 && copy > 0, 'site.totals: the directory names its year and review columns and the copy code');
  const listed = raceDirectory.races.flatMap((r) => r.editions.filter((e) => e[col('review')] !== copy).map((e) => e[col('year')]));
  eq(listed.length, raceSummary.editions.total.n, 'site.totals: the directory lists every edition the summary counts');
  eq(core.siteTotals().raw, { cities: raceDirectory.races.length, raceYears: listed.length, firstYear: Math.min(...listed), lastYear: Math.max(...listed) }, 'site.totals: the raw family recounts from the race directory');
};

// field.median: nearest-rank medians recounted from the one-minute histogram and the cohort totals.
RECOUNT['field.median'] = (n) => {
  const ft = json('public/data/insights/finish-times.json');
  const totals = { all: insights.cohort.after_duplicate_screen, women: insights.cohort.women, men: insights.cohort.men };
  const median = (key) => {
    const rank = Math.ceil(totals[key] / 2);
    let seen = 0;
    for (const row of ft.histogram) { seen += row[key]; if (seen >= rank) return row.minute; }
    return null;
  };
  const m = { all: median('all'), women: median('women'), men: median('men') };
  eq([n.values.median_min, n.values.women_median_min, n.values.men_median_min], [m.all, m.women, m.men], 'field.median recounts the three medians');
  const clock = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
  eq(n.figure.value, clock(m.all), 'field.median: the figure');
  eq(n.guard, m.all !== null && m.women !== null && m.men !== null, 'field.median: guard');
  ok(n.headline.includes(`*${clock(m.all)}*`) && n.headline.includes(clock(m.women)) && n.headline.includes(clock(m.men)), 'field.median: the headline names the recounted medians');
};

// replay.first: the edition with the largest share of its field short of 20K at the first finish.
RECOUNT['replay.first'] = (n) => {
  const { editions } = json('public/data/insights/replay.json');
  let best = null;
  for (const e of editions) {
    if (!e.moments || !(e.finishes > 0)) continue;
    const share = e.moments.not_past_20_at_first / e.finishes;
    if (!best || share > best.share) best = { e, share };
  }
  eq([n.values.slug, n.values.share], [best.e.slug, best.share], 'replay.first recounts the argmax edition and its share');
  eq(n.guard, best.share >= 0.45 && best.share < 0.5, 'replay.first: "nearly half" only from 0.45 to under 0.5');
  eq(n.figure.value, String(Math.round(best.share * 100)), 'replay.first: the figure');
  ok(core.sentenceOf(n).includes(`${best.e.city} ${best.e.year}`), 'replay.first: the sentence names the edition the data chose');
};
// home.second20k (WP1, the home page's guess): the pacing-shapes row read as text, its percentage over 100 (the pack's
// other column), against the nugget's count over n; "Only" while under one half; the figure the closest "1 in d".
RECOUNT['home.second20k'] = (n) => {
  const lines = fs.readFileSync(path.join(ROOT, 'public/data/packs/ext_pacing_shapes/tables/patterns.csv'), 'utf8').trim().split(/\r?\n/);
  const head = lines[0].split(',');
  const cells = lines.map((l) => l.split(',')).find((c) => c[head.indexOf('label')] === 'Faster second 20 km');
  ok(cells, 'home.second20k: the pack has its row');
  const share = Number(cells[head.indexOf('value')]) / 100;
  ok(Math.abs(n.values.share - share) < 1e-9, `home.second20k: the share recounts (${n.values.share} against ${share})`);
  eq([n.values.faster, n.values.total], [Number(cells[head.indexOf('count')]), Number(cells[head.indexOf('n_value')])], 'home.second20k: count and n');
  eq(n.values.total, insights.analysis_n, 'home.second20k: one family with the H1 above it (the eligible finishes)');
  let best = null;
  for (const d of [2, 3, 4, 5, 10, 20, 25, 50, 100]) { const err = Math.abs(1 / d - share) / share; if (err < 0.1 && (!best || err < best.err)) best = { d, err }; }
  const words = best ? `1 in ${best.d}` : `${Math.round(share * 100)}%`;
  eq(n.figure.value, words, 'home.second20k: the figure is the closest plain fraction');
  eq(n.guard, share > 0 && share < 0.5, 'home.second20k: "Only" while the share is under one half');
  const of100 = Math.round(share * 100);
  eq(core.sentenceOf(n), !n.guard ? `About *${words}* did.` : best && of100 >= 1 ? `Only about *${of100}* did: ${words}.` : `Only about *${words}* did.`, 'home.second20k: the sentence, counted out of 100 as the guess is');
};
// The story nuggets (WP2): their recounts and fixtures live in scripts/nuggets/stories.cjs.
const storyRecounts = require('./nuggets/stories.cjs')({ json, eq, ok, core });
Object.assign(RECOUNT, storyRecounts.RECOUNT);
// The analysis and /slowdown nuggets (WP3): their recounts and fixtures live in scripts/nuggets/analyses.cjs.
const analyses = require('./nuggets/analyses.cjs')({ json, eq, ok, core });
Object.assign(RECOUNT, analyses.RECOUNT);
// The tool nuggets (WP4): their recounts and fixtures live in scripts/nuggets/tools.cjs.
const toolNuggets = require('./nuggets/tools.cjs')({ json, eq, ok, core });
Object.assign(RECOUNT, toolNuggets.RECOUNT);
// The half-marathon nuggets (docs/HALF_MARATHON.md): their recounts, deks and fixtures live in scripts/nuggets/half.cjs.
const halfNuggets = require('./nuggets/half.cjs')({ json, eq, ok, core });
Object.assign(RECOUNT, halfNuggets.RECOUNT);
halfNuggets.deks(require('../lib/nuggets/half.ts'));
for (const [id, recount] of Object.entries(RECOUNT)) {
  const n = N.getNugget(id);
  ok(!n.placeholder, `${id} is a real nugget, not a placeholder`);
  recount(n);
}

// Area recounts: each package's own module in scripts/nuggets/, recounting its nuggets for every context they are built
// for (the course pages: every city).
const areas = [require('./nuggets/courses.cjs')({ ROOT, N, core, ok, eq, problems }), require('./nuggets/runners.cjs')({ ROOT, N, core, ok, eq, problems }),
  require('./nuggets/linked.cjs')({ ROOT, N, core, ok, eq, problems })];
const areaChecks = areas.reduce((sum, a) => sum + a.checks, 0);

// ---------- Fixtures: every reference fallback renders, and a flipped guard is caught ----------
if (!args.has('--no-fixture')) {
  const stories = require('../lib/nuggets/stories.ts');
  const home = require('../lib/nuggets/home.ts');
  const fallbacks = [
    [stories.replayFirstFrom([{ slug: 'x-2020', city: 'Fixture', year: 2020, finishes: 1000, moments: { not_past_20_at_first: 300, first_finish_s: 7400 } }]), 'When the first runner finished Fixture 2020, *30%* of the field had not reached 20K.'],
    [stories.replayFirstFrom([{ slug: 'x-2021', city: 'Fixture', year: 2021, finishes: 1000, moments: { not_past_20_at_first: 600, first_finish_s: 7400 } }]), 'When the first runner finished Fixture 2021, *60%* of the field had not reached 20K.'],
    [stories.replayFirstFrom([]), 'Watch a marathon unfold, the whole field on one clock.'],
    [stories.fieldMedianFrom({ all: 250, women: null, men: 239, total: 10 }), 'Half of all finishes took longer than *4:10*.'],
    [stories.fieldMedianFrom({ all: null, women: null, men: null, total: 0 }), 'Finish times, every recorded minute.'],
    [home.siteTotalsFrom({ results: 10, finishesEligible: 20, cities: 1, raceYears: 1, firstYear: 2020, lastYear: 2020, raw: { cities: 1, raceYears: 1, firstYear: 2020, lastYear: 2020 } }), 'Marathon finishes, mat by mat.'],
    [home.second20kFrom({ count: 60, total: 100 }), 'About *60%* did.'],
    [home.second20kFrom({ count: 50, total: 100 }), 'About *1 in 2* did.'],
    [home.second20kFrom(null), 'The second 20K against the first, finish by finish.'],
    ...storyRecounts.fixtures(stories),
    ...analyses.fixtures(require('../lib/nuggets/analyses.ts')),
    ...toolNuggets.fixtures(require('../lib/nuggets/tools.ts')),
    ...halfNuggets.fixtures(require('../lib/nuggets/half.ts')),
  ];
  for (const [n, text] of fallbacks) {
    eq(n.guard, false, `fixture ${n.id}: the guard fails`);
    eq(core.sentenceOf(n), text, `fixture ${n.id}: the fallback renders`);
    eq(problems(n, { strict: true }), [], `fixture ${n.id}: the fallback follows the text rules`);
  }
  // Self-test: each reference recount, given its nugget with the guard flipped, must fail.
  for (const [id, recount] of Object.entries(RECOUNT)) {
    const real = N.getNugget(id);
    let caught = false;
    try { recount({ ...real, guard: !real.guard }); } catch { caught = true; }
    ok(caught, `self-test: ${id} with its guard flipped fails its recount`);
  }
  const real = N.getNugget('replay.first');
  for (const [text, what] of [['This costs runners 5 minutes.', 'causal'], ['Your chance of a sub-4', 'chance'], ['The last 1.36 mi', 'two-decimal'], ['*a* and *b*', 'accent'], ['10 runners slowed', 'runners']]) {
    ok(problems({ ...real, guard: true, headline: text }, { strict: true }).length > 0, `self-test: the checker catches ${what} wording`);
  }
  console.log(`verify-nuggets fixtures: ${fallbacks.length} fallbacks render, a flipped guard and planted wording are caught`);
}

// ---------- Placeholders ----------
const remaining = N.placeholderIds();
if (args.has('--no-placeholders') && remaining.length) {
  console.error(`verify-nuggets: ${remaining.length} placeholder nuggets remain: ${remaining.join(', ')}`);
  process.exit(1);
}
console.log(`verify-nuggets: ${all.length + 1} nuggets (${N.NUGGET_IDS.length} ids), ${checks + areaChecks} checks; the three reference nuggets (site.totals, field.median, replay.first), the home page's (home.second20k), the course nuggets (${areas[0].cities} courses) and runner.yours recount independently. Placeholders still to replace (${remaining.length}): ${remaining.join(', ')}`);
