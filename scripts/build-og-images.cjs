#!/usr/bin/env node
/**
 * Renders the 1200x630 link-preview cards (Open Graph and X) that are not a figure's share card, into public/og/:
 *   public/og/default.png          the site's own card (the home page and every page without a card of its own)
 *   public/og/stories/<slug>.png   a story whose share card is withdrawn (kicker and title); every other story's card
 *                                  is the share card of scripts/build-chart-cards.cjs --set stories
 *   public/og/charts/<n>.png       a chart whose share card is withdrawn with its reading (theme, number and neutral
 *                                  title, December 22, 2026: its link showed the section's card); the rest are share cards
 *   public/og/tools/<slug>.png     one per tool in lib/tools/registry.ts (its name and its line on /tools), "Compare
 *                                  your finish", and the marathon and half-marathon pace charts
 *   public/og/tools/marathon-pace/<goal>.png  one per goal page in GOAL_PAGE_MINUTES (lib/tools/pace-chart.ts): "4:00
 *                                  marathon pace" beside the page's own even-pace splits
 *   public/og/tools/qualifying/<race>.png     one per race in STANDARDS (lib/tools/qualifying.ts): the race name and
 *                                             "qualifying times" (London: "Good For Age times", as its page says)
 * A page with a guarded reading carries a share card instead at the same path (scripts/build-chart-cards.cjs: a story, a
 * chart, a course page, /half, /finish-times, /research, the tools with a reading, a race with finish times alone; the last
 * five since December 22, 2026); its title card below is drawn only while that card is withdrawn.
 *   public/og/courses/<slug>.png   one per results page and per course page without a share card: the race name, and
 *                                  the supplied route with its elevation profile where the course has one. It states
 *                                  no reading (AGENTS rule 13). A course page with a sustained-slowdown share carries
 *                                  the share card of scripts/build-chart-cards.cjs --set courses
 *   public/og/pages/<page>.png     top-level pages outside the sections: /finish-times, /research and /half
 *   public/og/sections/<name>.png  stories, tools, courses, analyses, packs and charts
 * lib/og-paths.ts picks the image for each page.
 *
 * One design with the share cards (the site-ten spec, section 6; since December 19, 2026, when a review found two
 * unrelated card designs shipping): the night ground, the kicker in quiet grey capitals, the page's name or sentence in
 * the serif, and a foot with the mark, "Pace Notes" and the page's address. No dots, no coloured rule, no byline. The
 * styles are the share cards' own (scripts/share/card.css over the site's tokens and fonts), and a course's drawing is
 * the share cards' route-and-profile drawing (scripts/share/cards.cjs courseSvg, lib/share-card.ts courseArt).
 *
 * Cards carry words: a section label, the title or race name, and for a tool its line on /tools. Beside or under them
 * stands something real (December 23, 2026: the home, section and lookup cards were words on an empty field): the home
 * card the finish-time counts minute by minute, the courses card six supplied routes, the charts and stories cards the
 * shapes of their own charts, the archive card some of its titles, and a lookup its table. No data figure (a
 * figure's card is a share card, with its guard) and no runner names. The two minutes lit on the home card are lit only
 * while the round-numbers reading stands. A qualifying table carries its race year and the day it was checked. A goal time ("4:00 marathon pace") is the page's
 * name, and the splits beside it are that goal divided evenly, the page's own table (lib/tools/pace-chart.ts). The
 * analyses card's label counts the analyses in words ("the essential eleven"): the count is the number /analyses
 * lists, read from lib/chapters.ts, never typed.
 *
 * Usage:
 *   npm run og:images                         render missing or changed cards (unchanged cards are skipped)
 *   node scripts/build-og-images.cjs --force  render every card again
 *   node scripts/build-og-images.cjs --only courses/berlin   render the cards whose file name contains the text
 *   npm run og:check                          no browser: report missing, changed, oversized or orphaned cards
 *
 * Deterministic: the card list comes from the registries in a fixed order, and each PNG stores a tEXt chunk with a
 * hash of its HTML and of the styles, fonts and drawing code it was rendered with. The PNG pixels are deterministic
 * for a given Chromium and font build; another machine may anti-alias slightly differently.
 * Needs Playwright with Chromium: `playwright` from node_modules, else /opt/node-tools/node_modules/playwright.
 * It is not a project dependency; the generated PNGs are committed. See docs/SEO.md.
 * scripts/verify-seo.cjs requires this file for plannedCards() (no browser), to know which pages have their own card.
 */
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const Module = require('node:module');
require('./lib/chromium.cjs');

const ROOT = path.join(__dirname, '..');
const OG_DIR = path.join(ROOT, 'public', 'og');
const WIDTH = 1200;
const HEIGHT = 630;
const MAX_BYTES = 120 * 1024;
const CHUNK_KEY = 'pace-notes-og';
const GROUPS = ['charts', 'stories', 'tools', 'courses', 'pages', 'sections'];

// ---------- TypeScript registries (the same require hook as scripts/verify-units.cjs) ----------

let typeScriptLoaded = false;
function loadTypeScript() {
  // verify-seo.cjs installs the same hooks before it requires this file; installing them again is harmless.
  if (typeScriptLoaded) return;
  typeScriptLoaded = true;
  const ts = require('typescript');
  for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  const resolveFilename = Module._resolveFilename;
  Module._resolveFilename = function (request, ...args) {
    return resolveFilename.call(this, request.startsWith('@/') ? path.join(ROOT, request.slice(2)) : request, ...args);
  };
  // lib/insights-server.ts reads public/data relative to the working directory, as next build does.
  process.chdir(ROOT);
}

const HOST = 'splithappens.run';

// ---------- Card list ----------

// A card: { file, eyebrow (the kicker), title, page (the address in the foot), line? (one plain line under the title),
// markup? (the title marks its one italic phrase with *…*), art? (a course's route and profile, or a goal's splits) }.

/** The site's own card: what Pace Notes is, in the home hero's words (app/(home)/page.tsx) without its count. */
const DEFAULT_CARD = { file: 'default.png', eyebrow: 'Research, tools and courses', title: 'Free pacing research from *recorded marathon splits.*', page: '', markup: true };

const SECTION_CARDS = [
  { name: 'stories', eyebrow: 'Stories from the data', title: 'What *recorded marathon finishes* show.' },
  { name: 'tools', eyebrow: 'Runner tools', title: 'Plan a race, check your splits, *compare your finish.*' },
  { name: 'courses', eyebrow: 'Courses', title: 'Marathon courses: *elevation and pacing.*' },
  // {analyses} is the number of analyses /analyses lists, in words: cardSpecs() counts them as the hub's title does
  // (listedAnalyses() in lib/chapters.ts). The label was typed until November 9, 2026 ("the essential ten" while the hub
  // listed eleven); verify-seo's hub-counts check now reads the card's stamp against the rows the built hub lists.
  { name: 'analyses', eyebrow: 'Analyses · the essential {analyses}', title: 'Marathon pacing questions, *answered with recorded splits.*' },
  { name: 'packs', eyebrow: 'Research archive', title: 'The marathon pacing *research archive.*' },
  { name: 'charts', eyebrow: 'Top 100 charts', title: 'One hundred marathon charts, *one finding each.*' },
];

/** A section card's label with its counts filled in ({ analyses: 'eleven' }); a count the label names must be given. verify-seo.cjs writes the label for the count the built hub lists with it. */
function sectionLabel(name, counts) {
  const section = SECTION_CARDS.find((s) => s.name === name);
  if (!section) throw new Error(`No section card named ${name}.`);
  return section.eyebrow.replace(/\{(\w+)\}/g, (_, count) => { if (!counts[count]) throw new Error(`No count named ${count} for the ${name} card's label.`); return counts[count]; });
}

/**
 * Same rule as raceName() in lib/course-page.ts: the supplied route's race, else the course summary's, else the city plus
 * " Marathon", without a sponsor's name in front ("PZU Warsaw Marathon" is the Warsaw Marathon); the race the data calls
 * "Washington Marathon" is the Marine Corps Marathon (lib/race-names.ts, raceNoun).
 */
function raceName(city, geometry, summary) {
  return ((geometry && geometry.race) || (summary && summary.race) || `${city} Marathon`).replace(/^PZU\s+/, '').replace(/^Washington Marathon$/, 'Marine Corps Marathon');
}

/**
 * Pages under /tools that are not in the tools registry, with their own card: the page's H1, and for "Compare your
 * finish" its line on the home page (app/(home)/page.tsx).
 */
const OTHER_TOOL_CARDS = [
  { slug: 'compare', eyebrow: 'Tools', title: 'Compare your finish', line: 'See where a time sits among every recorded finish' },
  { slug: 'marathon-pace-chart', eyebrow: 'Tools · Pace charts', title: 'Marathon pace chart' },
  { slug: 'half-marathon-pace-chart', eyebrow: 'Tools · Pace charts', title: 'Half marathon pace chart' },
];

/** Top-level pages outside the sections, with their own card in public/og/pages/: the page's name. */
const PAGE_CARDS = [
  { slug: 'finish-times', eyebrow: 'Finish times · Median and distribution', title: 'Marathon finish times' },
  { slug: 'research', eyebrow: 'Research · Stories, analyses and open data', title: 'Explore the research' },
  // /half (app/half/page.tsx, components/half/HalfPage.tsx): off the chain, so a card of its own, not a section's.
  { slug: 'half', eyebrow: 'Half marathon · Finish times', title: 'The half marathon' },
];

/** The mats a goal card lists (a sliver of the page's table, large enough to read in a link preview) before the finish. */
const GOAL_CARD_KM = [10, 20, 30, 40];
/** The goal, in minutes, the planner's and the pace band's cards show splits for: an example, one of GOAL_PAGE_MINUTES. */
const EXAMPLE_GOAL = 240;

function cardSpecs() {
  loadTypeScript();
  const { STORIES, storyPublished } = require(path.join(ROOT, 'lib/stories.ts'));
  const { TOOLS } = require(path.join(ROOT, 'lib/tools/registry.ts'));
  const { GOAL_PAGE_MINUTES, HALF_CHART, MARATHON_CHART, evenAt, goalLabel, goalPagePath } = require(path.join(ROOT, 'lib/tools/pace-chart.ts'));
  const { formatDuration, formatHM } = require(path.join(ROOT, 'lib/tools/time.ts'));
  const { KM_PER_MILE } = require(path.join(ROOT, 'lib/course-profile.ts'));
  const { STANDARDS } = require(path.join(ROOT, 'lib/tools/qualifying.ts'));
  const { pageNoun, raceName: qualifyingRaceName, racePath } = require(path.join(ROOT, 'components/tools/QualifyingRaceText.tsx'));
  const { getCourseNames, slugifyCity } = require(path.join(ROOT, 'lib/course-data.ts'));
  const { coursePage } = require(path.join(ROOT, 'lib/course-page.ts'));
  const { courseArt } = require(path.join(ROOT, 'lib/share-card.ts'));
  const { getInsightsManifest, readInsight } = require(path.join(ROOT, 'lib/insights-server.ts'));
  const { listedAnalyses } = require(path.join(ROOT, 'lib/chapters.ts'));
  const { countWord } = require(path.join(ROOT, 'lib/nuggets/format.ts'));
  const counts = { analyses: countWord(listedAnalyses().length) };
  const manifest = getInsightsManifest();
  const geometry = readInsight('course-geometry.json').courses;
  const summaries = manifest.files['courses.json'] ? readInsight('courses.json').courses : [];
  const slug = (value) => { if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) throw new Error(`Unsafe card slug: ${value}`); return value; };
  const { getNugget } = require(path.join(ROOT, 'lib/nuggets/index.ts'));
  const share = require(path.join(ROOT, 'lib/share-card.ts'));
  const { CATALOG, readChart } = require(path.join(ROOT, 'lib/charts-server.ts'));
  // The home card: every finish by the minute, 2:00 to 7:00. The minutes before 3:00 and 4:00 are lit under the guard of
  // the reading that names them, and only where each still stands over the minute after.
  const histogram = readInsight('finish-times.json').histogram.filter((h) => h.minute >= 120 && h.minute < 420);
  const countAt = (minute) => histogram.find((h) => h.minute === minute)?.all ?? 0;
  const lit = getNugget('round.top').guard ? [180, 240].filter((m) => countAt(m - 1) > countAt(m)) : [];
  const cards = [{ ...DEFAULT_CARD, art: { kind: 'crowd', bins: histogram.map((h) => [h.minute, h.all]), lit } }];
  const thumb = (card) => (card?.art?.kind === 'chart' ? card.art.wide ?? card.art.spec : null);
  const routes = ['Boston', 'New York', 'London', 'Berlin', 'Chicago', 'Amsterdam'].map((city) => { const art = courseArt(coursePage(slugifyCity(city))); if (art?.kind !== 'course') throw new Error(`The courses card has no route for ${city}.`); return { name: city, route: art.route, ratio: art.ratio }; });
  const sectionArt = {
    tools: null,
    courses: { kind: 'routes', routes },
    // Some of the hub's own charts, by number, as shapes without their labels; a withdrawn one leaves its place to the next.
    charts: { kind: 'thumbs', specs: [1, 14, 24, 28, 57, 12, 5, 61].map((k) => thumb(share.chartShareCard(CATALOG.find((c) => c.number === k)))).filter(Boolean).slice(0, 5) },
    stories: { kind: 'thumbs', specs: STORIES.filter(storyPublished).map((story) => thumb(share.storyShareCard(story))).filter(Boolean).slice(0, 4) },
    packs: { kind: 'list', items: ['rn3_heat_curves', 's8_age_speed_vs_endurance', 's11_recover_bad_patch', 's12_pacing_over_20y'].map((id) => require(path.join(ROOT, 'lib/packs.ts')).PACKS.find((p) => p.id === id).title.replace(/^.*? — /, '')) },
  };
  // The stories and the course pages carry a share card (a figure, its sentence and the page's drawing;
  // scripts/build-chart-cards.cjs --set stories|courses, December 19, 2026). This script draws its card for one only
  // while that card is withdrawn with its reading (AGENTS rule 13), so the page still has a picture of its own.
  const shared = new Set(require('./share/planned.cjs').plannedShareCards().map((file) => file.replace(/^\/og\//, '')));
  // A chart whose reading is withdrawn: its theme and number over the neutral title its page shows. No reading.
  const { chartWords } = require(path.join(ROOT, 'lib/charts/registry.ts'));
  const { THEME_NAMES } = require(path.join(ROOT, 'lib/charts/types.ts'));
  for (const item of CATALOG) {
    if (shared.has(`charts/${item.number}.png`)) continue;
    cards.push({ file: `charts/${item.number}.png`, eyebrow: `${THEME_NAMES[item.theme]} · No. ${item.number} of ${CATALOG.length}`, title: chartWords(item, readChart(item.slug)).title, page: `/charts/${item.number}` });
  }
  // A published story only: a half story needs the half data in this build (lib/stories.ts storyPublished).
  for (const story of STORIES.filter(storyPublished)) {
    if (shared.has(`stories/${slug(story.slug)}.png`)) continue;
    cards.push({ file: `stories/${slug(story.slug)}.png`, eyebrow: `Data story · ${story.kicker}`, title: story.title, page: `/stories/${story.slug}` });
  }
  // A tool: its one name (the H1 and its row on /tools) and its line on /tools.
  // The tools whose output is a table show a sliver of it for a round goal (December 21, 2026): the goal divided over the
  // distance, never a data figure.
  const goalSplits = (minutes) => [...MARATHON_CHART.points.filter((point) => point.halfway || GOAL_CARD_KM.includes(point.km))
    .map((point) => [point.halfway ? 'Half' : `${point.km}K`, formatDuration(evenAt(minutes * 60, MARATHON_CHART.km, point.km), minutes >= 60)]), ['Finish', formatDuration(minutes * 60, true)]];
  const paceRows = (spec, goals) => goals.map((minutes) => {
    if (!spec.goals.includes(minutes)) throw new Error(`${goalLabel(minutes)} is not a goal of the pace chart.`);
    return [goalLabel(minutes), `${formatDuration((minutes * 60 / spec.km) * KM_PER_MILE)} per mile`];
  });
  // The lookups: a published range for three half times, one pace over four distances, and the dated standards.
  const { marathonRange } = require(path.join(ROOT, 'lib/tools/predictor.ts'));
  const { HALF_KM } = require(path.join(ROOT, 'lib/tools/pace.ts'));
  const { ageLabel, checkedDate, fmtStandard, raceYear, shortName } = require(path.join(ROOT, 'components/tools/QualifyingRaceText.tsx'));
  const half = (minutes) => { const r = marathonRange(HALF_KM, minutes * 60); return [goalLabel(minutes), `${formatHM(r.low)}–${formatHM(r.high)}`]; };
  const atPace = 9 * 60, distances = [['5K', 5], ['10K', 10], ['Half', HALF_KM], ['Marathon', MARATHON_CHART.km]];
  const standardTime = (seconds) => fmtStandard(seconds).replace(/:00$/, '');
  const bandOf = (s, age) => s.bands.find((b) => b.min <= age && age <= b.max);
  const bandRows = (s) => [...new Set([30, 40, 50, 60].map((age) => bandOf(s, age)))].map((b) => [ageLabel(b), standardTime(b.men), standardTime(b.women)]);
  const checked = `Checked ${checkedDate()}`;
  sectionArt.tools = { kind: 'rows', rows: goalSplits(EXAMPLE_GOAL), lit: true };
  const toolArt = {
    predictor: { kind: 'rows', head: ['Half', 'Marathon, published range'], rows: [90, 105, 120, 135].map(half) },
    'pace-calculator': { kind: 'rows', head: [`At ${formatDuration(atPace)} per mile`, ''], rows: distances.map(([name, km]) => [name, formatDuration((atPace * km) / KM_PER_MILE)]) },
    qualifying: { kind: 'rows', head: ['Age 30', 'Men', 'Women'], rows: STANDARDS.filter((s) => ['boston', 'nyc', 'chicago', 'berlin'].includes(s.key)).map((s) => [`${shortName(s)} ${raceYear(s)}`, standardTime(bandOf(s, 30).men), standardTime(bandOf(s, 30).women)]) },
    plan: { kind: 'rows', rows: goalSplits(EXAMPLE_GOAL), lit: true },
    'pace-band': { kind: 'rows', rows: goalSplits(EXAMPLE_GOAL), lit: true },
    'marathon-pace-chart': { kind: 'rows', rows: paceRows(MARATHON_CHART, GOAL_PAGE_MINUTES) },
    'half-marathon-pace-chart': { kind: 'rows', rows: paceRows(HALF_CHART, GOAL_PAGE_MINUTES.map((minutes) => minutes / 2)) },
  };
  const artOf = (name) => (toolArt[name] ? { art: toolArt[name] } : {});
  for (const tool of TOOLS) cards.push({ file: `tools/${slug(tool.slug)}.png`, eyebrow: 'Tools', title: tool.title, line: tool.slug === 'qualifying' ? `${tool.short}. ${checked}` : tool.short, page: `/tools/${tool.slug}`, ...artOf(tool.slug) });
  for (const tool of OTHER_TOOL_CARDS) cards.push({ file: `tools/${slug(tool.slug)}.png`, eyebrow: tool.eyebrow, title: tool.title, ...(tool.line ? { line: tool.line } : {}), page: `/tools/${tool.slug}`, ...artOf(tool.slug) });
  // The goal pages (app/tools/marathon-pace/[goal]): the page's H1, its even pace, and a sliver of its own table of
  // even-pace splits (the goal divided over the distance, as lib/tools/pace-chart.ts gives the page: the visitor's
  // goal, not a data figure).
  for (const minutes of GOAL_PAGE_MINUTES) {
    const seconds = minutes * 60, perKm = seconds / MARATHON_CHART.km;
    cards.push({ file: cardFile(goalPagePath(minutes), slug), eyebrow: 'Marathon pace chart', title: `${goalLabel(minutes)} marathon pace`,
      line: `${formatDuration(perKm * KM_PER_MILE)} per mile, ${formatDuration(perKm)} per km`, page: goalPagePath(minutes),
      art: { kind: 'rows', rows: goalSplits(minutes), lit: true } });
  }
  // The qualifying race pages (app/tools/qualifying/[race]): the race name and the page's noun ("qualifying times",
  // London's "Good For Age times"), without the race year.
  for (const standard of STANDARDS) {
    cards.push({ file: cardFile(racePath(standard), slug), eyebrow: 'Qualifying times', title: `${qualifyingRaceName(standard)} ${pageNoun(standard)}`, line: `For ${raceYear(standard)}. ${checked}`, page: racePath(standard), art: { kind: 'rows', head: standard.comparison === 'strictly-under' ? ['Age', 'Men, under', 'Women, under'] : ['Age', 'Men', 'Women'], rows: bandRows(standard) } });
  }
  // A course page without a share card: the race's name and, where the course has a supplied route, the route with its
  // elevation profile, as the course's share card draws them. No figure and no sentence: the card states no reading.
  for (const city of getCourseNames()) {
    const route = geometry.find((c) => c.city === city);
    const summary = summaries.find((c) => c.city === city);
    const name = slug(slugifyCity(city));
    if (shared.has(`courses/${name}.png`)) continue;
    const page = coursePage(name);
    const art = page ? courseArt(page) : null;
    cards.push({ file: `courses/${name}.png`, eyebrow: 'Courses', title: raceName(city, route, summary), page: `/courses/${name}`, ...(art ? { art } : {}) });
  }
  // The results pages (race directory pages.json, page type `results`; November 19, 2026): the race's name (its label
  // where the platform's title misleads), no route (no results page has one).
  for (const race of JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/races/pages.json'), 'utf8')).pages.filter((p) => p.page === 'results')) {
    cards.push({ file: `courses/${slug(race.slug)}.png`, eyebrow: 'Courses · Finish times by year', title: race.flags.includes('title_misleads') ? race.label : race.name, page: `/courses/${race.slug}` });
  }
  for (const page of PAGE_CARDS) cards.push({ file: `pages/${slug(page.slug)}.png`, eyebrow: page.eyebrow, title: page.title, page: `/${page.slug}` });
  for (const section of SECTION_CARDS) cards.push({ file: `sections/${section.name}.png`, eyebrow: sectionLabel(section.name, counts), title: section.title, page: `/${section.name}`, markup: true, ...(sectionArt[section.name] ? { art: sectionArt[section.name] } : {}) });
  // A page whose reading has a share card (scripts/build-chart-cards.cjs --set half|pages: /half, /finish-times, /research,
  // the tools with a reading, the races with finish times alone; December 22, 2026) has no title card while it stands.
  for (let i = cards.length - 1; i >= 0; i -= 1) if (shared.has(cards[i].file)) cards.splice(i, 1);
  const files = cards.map((c) => c.file);
  if (new Set(files).size !== files.length) throw new Error('Two cards would share one file name.');
  return cards;
}

/** "/tools/qualifying/boston" → "tools/qualifying/boston.png": a page below /tools keeps its card at its own path. */
function cardFile(pagePath, slug) {
  const parts = pagePath.split('/').filter(Boolean);
  if (parts[0] !== 'tools' || parts.length < 3) throw new Error(`Not a page below a tool: ${pagePath}`);
  return `${parts.map(slug).join('/')}.png`;
}

/** The card files this script makes ("tools/qualifying/boston.png"), in order, without a browser. verify-seo.cjs reads it. */
function plannedCards() {
  return cardSpecs().map((card) => card.file);
}

// ---------- HTML template ----------

const esc = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Hand-written titles mark their one italic phrase with *…*; registry titles are always plain text. */
/** Hyphenated words ("finish-time", "race-day") never break at the hyphen. */
const keepHyphens = (html) => html.replace(/[^\s*]*[^\s*-]-[^\s*-][^\s*]*/g, (word) => `<span class="nb">${word}</span>`);
const titleHtml = (card) => card.markup ? keepHyphens(esc(card.title)).replace(/\*([^*]+)\*/g, '<em>$1</em>') : keepHyphens(esc(card.title));
const plainTitle = (card) => card.markup ? card.title.replace(/\*/g, '') : card.title;

/** The share cards' kit (scripts/share/cards.cjs): their styles, their course drawing and the hash of both with the fonts. */
const shareKit = () => require('./share/planned.cjs').shareKit();
/** The drawing's box on a wide card (scripts/share/card.css `.is-wide .sc-art`). */
const ART = { w: 520, h: 404 };

/** Every finish by the minute across the card, its lit minutes and the hours named under the line. */
function crowdSvg({ bins, lit }) {
  const w = 1072, h = 214, base = h - 40, bw = w / bins.length, top = Math.max(...bins.map(([, v]) => v)), x0 = bins[0][0];
  const bars = (keep) => bins.filter(([m]) => keep(m)).map(([m, v]) => `M${((m - x0) * bw + 0.3).toFixed(1)} ${base}V${(base - (v / top) * (base - 4)).toFixed(1)}h${(bw - 0.6).toFixed(1)}V${base}z`).join('');
  const isLit = (m) => lit.includes(m + 1);
  const hours = [180, 240, 300, 360].map((m) => `<text class="sc-end${lit.includes(m) ? ' is-lit' : ''}" font-size="28" text-anchor="middle" x="${((m - x0) * bw).toFixed(1)}" y="${h - 6}">${m / 60}:00</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path class="sc-unit is-field" d="${bars((m) => !isLit(m))}"/><path class="sc-unit is-signal" d="${bars(isLit)}"/><line class="sc-prof-base" stroke-width="2" x1="0" x2="${w}" y1="${base}" y2="${base}"/>${hours}</svg>`;
}
/** A supplied route's outline in a box of its own, with its start and finish. */
function routeSvg({ route, ratio }) {
  const W = 158, H = 158, pad = 10, rw = Math.min(W - pad * 2, (H - pad * 2) * ratio), rh = rw / ratio;
  const at = ([x, y]) => [((W - rw) / 2 + x * rw).toFixed(1), ((H - rh) / 2 + y * rh).toFixed(1)], F = at(route[route.length - 1]);
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><path class="sc-route" stroke-width="3.5" d="M${route.map((p) => at(p).join(' ')).join('L')}"/><circle class="sc-finish" cx="${F[0]}" cy="${F[1]}" r="7"/></svg>`;
}

function artHtml(art) {
  if (art.kind === 'course') return `<div class="sc-art is-course">${shareKit().courseSvg(art, ART.w, ART.h, 'wide')}</div>`;
  if (art.kind === 'crowd') return `<div class="sc-art is-crowd">${crowdSvg(art)}</div>`;
  if (art.kind === 'routes') return `<div class="sc-art is-routes">${art.routes.map((r) => `<figure>${routeSvg(r)}<figcaption>${esc(r.name)}</figcaption></figure>`).join('')}</div>`;
  if (art.kind === 'thumbs') return `<div class="sc-art is-thumbs is-of${art.specs.length}">${art.specs.map((spec) => shareKit().thumbSvg(spec, [260, 200])).join('')}</div>`;
  if (art.kind === 'list') return `<div class="sc-art is-list">${art.items.map((item) => `<p>${esc(item)}</p>`).join('')}</div>`;
  // A goal's splits: the mats in ink, the finish (the goal itself) in the signal, as the pace card sets its clock.
  return `<div class="sc-art is-rows"><table class="sc-rows${art.rows[0].length > 2 ? ' is-wide-rows' : ''}">${art.head ? `<tr class="is-head">${art.head.map((h, i) => (i && !h ? '' : `<th${art.head[1] ? '' : ' colspan="2"'}>${esc(h)}</th>`)).join('')}</tr>` : ''}${art.rows.map(([label, ...values], i) => `<tr${art.lit && i === art.rows.length - 1 ? ' class="is-lit"' : ''}><th>${esc(label)}</th>${values.map((value) => `<td>${esc(value)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}

/** The card's HTML with a {{STYLE}} placeholder, so the hash does not depend on where the checkout is. */
function cardHtml(card) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>{{STYLE}}</style></head>
<body>
<div class="sc night is-wide is-title${card.art ? '' : ' is-bare'}${['crowd', 'routes', 'thumbs'].includes(card.art?.kind) ? ' is-strip' : ''}">
<div class="sc-txt"><p class="sc-k">${esc(card.eyebrow)}</p><div class="sc-tt"><h1 class="sc-t">${titleHtml(card)}</h1>${card.line ? `<p class="sc-l">${esc(card.line)}</p>` : ''}</div></div>
${card.art ? artHtml(card.art) : ''}
<div class="sc-foot"><span class="sc-mark" aria-hidden="true"><i></i><i></i><i></i></span><b>Pace Notes</b><span class="sc-url">${esc(HOST + card.page)}</span></div>
</div>
</body></html>`;
}

/** Everything a card's pixels depend on besides its HTML: the share cards' styles, fonts and drawing code. */
const drawnWith = () => shareKit().code();

const sha = (text) => createHash('sha256').update(text).digest('hex');
function stamp(card, drawn) {
  return { card: card.file, hash: sha(cardHtml(card) + '\n' + drawn).slice(0, 16), eyebrow: card.eyebrow, title: plainTitle(card) };
}

// ---------- PNG helpers ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buffer) {
  let c = 0xFFFFFFFF;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function pngChunks(buffer) {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('not a PNG file');
  const chunks = [];
  for (let at = 8; at < buffer.length;) {
    const length = buffer.readUInt32BE(at);
    const type = buffer.toString('latin1', at + 4, at + 8);
    chunks.push({ type, data: buffer.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
    if (type === 'IEND') break;
  }
  return chunks;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}
/** Keep only the image chunks, then add the card stamp as a tEXt chunk before IEND (no time or other varying chunks). */
function stampPng(buffer, stampValue) {
  const keep = pngChunks(buffer).filter((c) => ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(c.type));
  // tEXt is Latin-1: escape everything outside ASCII so titles with curly quotes or dashes survive.
  const json = JSON.stringify(stampValue).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  const text = Buffer.concat([Buffer.from(CHUNK_KEY, 'latin1'), Buffer.from([0]), Buffer.from(json, 'latin1')]);
  return Buffer.concat([PNG_SIGNATURE, ...keep.filter((c) => c.type !== 'IEND').map((c) => chunk(c.type, c.data)), chunk('tEXt', text), chunk('IEND', Buffer.alloc(0))]);
}
function readPng(buffer) {
  const chunks = pngChunks(buffer);
  const ihdr = chunks[0];
  if (!ihdr || ihdr.type !== 'IHDR') throw new Error('PNG without IHDR');
  const text = chunks.find((c) => c.type === 'tEXt' && c.data.toString('latin1').startsWith(CHUNK_KEY + '\0'));
  let stampValue = null;
  if (text) { try { stampValue = JSON.parse(text.data.toString('latin1').slice(CHUNK_KEY.length + 1)); } catch { stampValue = null; } }
  return { width: ihdr.data.readUInt32BE(0), height: ihdr.data.readUInt32BE(4), stamp: stampValue };
}

// ---------- Check (no browser) ----------

/** Every PNG under the card folders, nested ones included (tools/qualifying/boston.png), as paths relative to public/og. */
function existingCards() {
  const walk = (relative) => {
    const dir = path.join(OG_DIR, relative);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap((entry) => {
      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) return walk(child);
      return entry.name.endsWith('.png') ? [child] : [];
    });
  };
  return GROUPS.flatMap(walk);
}

/** Problems with the committed cards. Orphans are reported separately: a failure for --check, a reminder after rendering. */
function check(cards, drawn) {
  const problems = [];
  const wanted = new Set(cards.map((c) => c.file));
  for (const card of cards) {
    const file = path.join(OG_DIR, card.file);
    if (!fs.existsSync(file)) { problems.push(`missing  ${card.file}`); continue; }
    const bytes = fs.readFileSync(file);
    let info;
    try { info = readPng(bytes); } catch (error) { problems.push(`invalid  ${card.file}: ${error.message}`); continue; }
    if (info.width !== WIDTH || info.height !== HEIGHT) problems.push(`size     ${card.file} is ${info.width}x${info.height}, not ${WIDTH}x${HEIGHT}`);
    if (bytes.length > MAX_BYTES) problems.push(`too big  ${card.file} is ${(bytes.length / 1024).toFixed(1)} KB (limit ${MAX_BYTES / 1024} KB)`);
    const expected = stamp(card, drawn);
    if (!info.stamp || info.stamp.hash !== expected.hash) problems.push(`changed  ${card.file}: ${info.stamp ? `was "${info.stamp.title}"` : 'no stamp'}, now "${expected.title}"`);
  }
  // A share card of scripts/build-chart-cards.cjs in these folders is that script's to check, not an orphan here.
  const shared = new Set(require('./share/planned.cjs').plannedShareCards().map((file) => file.replace(/^\/og\//, '')));
  const orphans = existingCards().filter((file) => !wanted.has(file) && !shared.has(file)).map((file) => `orphan   ${file} (no story, tool, tool page, course, page or section uses it; delete it)`);
  return { problems, orphans };
}

// ---------- Render ----------

function loadPlaywright() {
  for (const id of ['playwright', '/opt/node-tools/node_modules/playwright']) {
    try { return require(id); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw new Error('Playwright is not installed. Install it outside the project (npm i -g playwright && npx playwright install chromium) or set NODE_PATH, then re-run.');
}

async function render(cards, drawn, { force, only }) {
  const { chromium } = loadPlaywright();
  // PLAYWRIGHT_CHROMIUM_PATH points the render at another Chromium binary, as it does for the capture scripts
  // (docs/DESIGN_SYSTEM.md, Capture): a machine whose installed Chromium is not the build this Playwright asks for.
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pace-notes-og-'));
  const style = shareKit().style();
  const results = [];
  try {
    for (const card of cards) {
      if (only && !card.file.includes(only)) continue;
      const target = path.join(OG_DIR, card.file);
      const expected = stamp(card, drawn);
      if (!force && fs.existsSync(target)) {
        try {
          const existing = readPng(fs.readFileSync(target));
          if (existing.stamp && existing.stamp.hash === expected.hash) { results.push({ file: card.file, bytes: fs.statSync(target).size, skipped: true }); continue; }
        } catch { /* re-render */ }
      }
      const htmlFile = path.join(temp, 'card.html');
      fs.writeFileSync(htmlFile, cardHtml(card).replace('{{STYLE}}', () => style));
      await page.goto('file://' + htmlFile, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      // A chart drawn as a shape loses its words, so it is cropped to its marks and stands on one line with the others.
      await page.evaluate(() => {
        for (const svg of document.querySelectorAll('.is-thumbs svg')) {
          const marks = [...svg.querySelectorAll('rect, path, circle, line')].filter((el) => !el.closest('.cx-grid, .cx-ygrid, .cx-leader') && !/cx-(grid|leader|ground)/.test(el.getAttribute('class') ?? '')).map((el) => el.getBBox()).filter((q) => q.width + q.height > 0);
          const x0 = Math.min(...marks.map((q) => q.x)) - 4, y0 = Math.min(...marks.map((q) => q.y)) - 4, x1 = Math.max(...marks.map((q) => q.x + q.width)) + 4, y1 = Math.max(...marks.map((q) => q.y + q.height)) + 2;
          svg.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
          svg.setAttribute('preserveAspectRatio', 'xMidYMax meet');
        }
      });
      // Fit the title: the largest size that keeps it within three lines and its column, and the title with its line
      // clear of the kicker above and the foot below.
      const fit = await page.evaluate(() => {
        const q = (s) => document.querySelector(s);
        const h1 = q('.sc-t'), block = q('.sc-tt'), kicker = q('.sc-k'), txt = q('.sc-txt');
        const lines = () => Math.round(h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight));
        const fits = () => lines() <= 3 && h1.scrollWidth <= h1.clientWidth + 1
          && block.getBoundingClientRect().top - kicker.getBoundingClientRect().bottom >= 24 && block.getBoundingClientRect().bottom <= txt.getBoundingClientRect().bottom + 1;
        let size = 0;
        for (const step of [104, 96, 88, 80, 72, 64, 56, 50, 44]) { h1.style.fontSize = `${step}px`; size = step; if (fits()) break; }
        const faces = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}|${f.style}`);
        const foot = q('.sc-foot');
        return { size, fits: fits(), faces: [...new Set(faces)], eyebrowClipped: kicker.scrollWidth > kicker.clientWidth + 1, footClipped: foot.scrollWidth > foot.clientWidth + 1 };
      });
      const needed = ['Fraunces Variable|normal', 'Inter Variable|normal', ...(card.markup && card.title.includes('*') ? ['Fraunces Variable|italic'] : [])];
      const missing = needed.filter((face) => !fit.faces.includes(face));
      if (missing.length) throw new Error(`${card.file}: fonts did not load (${missing.join(', ')})`);
      if (!fit.fits) throw new Error(`${card.file}: the title "${plainTitle(card)}" does not fit; shorten it.`);
      if (fit.eyebrowClipped) throw new Error(`${card.file}: the label "${card.eyebrow}" is too long for one line.`);
      if (fit.footClipped) throw new Error(`${card.file}: the foot does not fit on one line.`);
      const png = stampPng(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } }), expected);
      if (png.length > MAX_BYTES) throw new Error(`${card.file}: ${(png.length / 1024).toFixed(1)} KB is over the ${MAX_BYTES / 1024} KB limit.`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, png);
      results.push({ file: card.file, bytes: png.length, size: fit.size });
    }
  } finally {
    await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const onlyAt = args.indexOf('--only');
  const only = onlyAt >= 0 ? args[onlyAt + 1] : null;
  const cards = cardSpecs();
  const fonts = drawnWith();
  if (args.includes('--check')) {
    const { problems: found, orphans } = check(cards, fonts);
    const problems = [...found, ...orphans];
    if (problems.length) {
      console.error(`Share cards need attention (${problems.length}). Run: npm run og:images`);
      for (const line of problems) console.error('  ' + line);
      process.exit(1);
    }
    console.log(`Share cards up to date: ${cards.length} cards in public/og/{${GROUPS.join(',')}}/, each ${WIDTH}x${HEIGHT} and at most ${MAX_BYTES / 1024} KB.`);
    return;
  }
  const results = await render(cards, fonts, { force, only });
  for (const r of results) console.log(`${r.skipped ? 'unchanged' : 'rendered '}  ${r.file.padEnd(36)} ${(r.bytes / 1024).toFixed(1).padStart(6)} KB${r.size ? `  title ${r.size}px` : ''}`);
  const { problems, orphans } = check(cards, fonts);
  if (orphans.length) console.warn(`\n${orphans.join('\n')}`);
  if (!only && problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`\n${results.filter((r) => !r.skipped).length} rendered, ${results.filter((r) => r.skipped).length} unchanged.`);
}

/** The stamp of a card file ({ card, hash, eyebrow, title }), or null when the PNG carries none. verify-seo.cjs reads the analyses card's label with it. */
function cardStamp(file) {
  return readPng(fs.readFileSync(file)).stamp;
}

module.exports = { plannedCards, cardStamp, sectionLabel };
if (require.main === module) main().catch((error) => { console.error(error.stack || error.message); process.exit(1); });
