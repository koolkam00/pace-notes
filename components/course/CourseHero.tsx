import BigNumber from '@/components/ui/BigNumber';
import Button from '@/components/ui/Button';
import { ChapterCrumbs } from '@/components/ui/ChapterHeader';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { Elevation } from '@/components/story/Units';
import { SlowdownTerm } from '@/components/tools/EvidenceTag';
import YearStrip, { type YearPoint } from '@/components/viz/YearStrip';
import { getNugget } from '@/lib/nuggets';
import { heroKeyLead, profileUnderWater } from '@/lib/nuggets/courses';
import { pct } from '@/lib/nuggets/format';
import { heldEditions, MONTHS, routeClimb, type CoursePageData } from '@/lib/course-page';
import { planHref } from '@/lib/tools/links';
import { tierWords } from '@/lib/tiers';
import { Fact, Said, SectionLink } from './Fact';
import RouteFace from './RouteFace';

/**
 * When the race is run: its usual month (the one most editions were run in), with any other month named with its years
 * ("April; October in 2021"), so a one-off autumn date never reads as a second race each year. Where no month leads,
 * all of them.
 */
function raceMonths(editions: { year: number; date: string | null }[]): string {
  const seen = new Map<number, number[]>();
  for (const e of editions) if (e.date) { const m = Number(e.date.slice(5, 7)); seen.set(m, [...(seen.get(m) ?? []), e.year]); }
  const months = [...seen.keys()].sort((a, b) => a - b);
  const most = Math.max(0, ...[...seen.values()].map((y) => y.length));
  const usual = months.filter((m) => seen.get(m)!.length === most);
  if (usual.length !== 1) return months.map((m) => MONTHS[m - 1]).join(' and ');
  // Years as runs: three or more in a row as a span ("2015–2018"), the rest listed.
  const years = (y: number[]) => {
    const runs: number[][] = [];
    for (const year of [...y].sort((a, b) => a - b)) { const last = runs[runs.length - 1]; if (last && year === last[last.length - 1] + 1) last.push(year); else runs.push([year]); }
    const parts = runs.flatMap((r) => (r.length >= 3 ? [`${r[0]}–${r[r.length - 1]}`] : r.map(String)));
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  };
  // The other months in the order they were first run.
  const others = months.filter((m) => m !== usual[0]).sort((a, b) => Math.min(...seen.get(a)!) - Math.min(...seen.get(b)!)).map((m) => `${MONTHS[m - 1]} in ${years(seen.get(m)!)}`);
  return `${MONTHS[usual[0] - 1]}${others.length ? `; ${others.join('; ')}` : ''}`;
}

/**
 * The night hero (the redesign spec, sections 4.3 and 7.10, cut under section 00): the race, when it is run, then the
 * reading: the share of its finishes with a sustained slowdown in the average edition (summary.slowdown averages the
 * editions' shares), the route as its face (with the climb; a course without a route lifts the strip into its place on
 * desktop, so no cell runs empty), the sentence
 * that says how far the share ran edition by edition (course.slowdown, shown only when its guard holds), and, with three
 * or more editions, the year strip to scrub them. The strip opens on the edition the sentence accents, so the needle,
 * the readout and the orange word agree; without the sentence, it opens on the latest edition
 * the source policy keeps. Where this course sits among the others is #slowdown's finding, over the strip of every course.
 * One action: the planner for this course, the screen's one primary (from 1180 px the header's "Plan your race" steps down to a
 * plain link on course pages, SiteNav data-quiet-primary).
 */
export default function CourseHero({ page }: { page: CoursePageData }) {
  const { city, display, race, summary: s, geometry, editions } = page;
  const reading = getNugget('course.slowdown', { city });
  // Two races under one label (Warsaw: plan decision D29): named where the page states a reading across years.
  const series = getNugget('course.series', { city });
  const also = getNugget('course.also', { city });
  // A profile that reads the water under a bridge misstates the climb: the hero prints none there (#elevation is left out).
  const climb = profileUnderWater(page) ? null : routeClimb(page);
  const years = s.years;
  const span = years.length > 1 ? `${years[0]}–${years[years.length - 1]}` : String(years[0] ?? '');
  const when = raceMonths(editions);
  const held = heldEditions();
  const kept = editions.filter((e) => !held.has(`${page.city}|${e.year}`));
  const latest = kept[kept.length - 1]?.year ?? editions[editions.length - 1]?.year;
  // Without the sentence, the strip labels the extremes among the editions the policy keeps.
  const extremes = kept.length > 1 ? [...new Set([kept.reduce((a, b) => (b.slowdown < a.slowdown ? b : a)).year, kept.reduce((a, b) => (b.slowdown > a.slowdown ? b : a)).year])] : [];
  // The readout says the edition's share alone (round 6: its median finish and start temperature are #finish-times' and
  // #weather's findings, and seven numbers crowded the first screen).
  const points: YearPoint[] = editions.map((e) => ({ year: e.year, value: e.slowdown, display: pct(e.slowdown) }));
  // An edition with results that is not counted has no share: a hollow mark at the strip's foot, named by its tier in the
  // readout (lead decision D16; the words are lib/tiers.ts's), with no value (November 19, 2026).
  const hollow = page.listed.filter((l) => l.use !== 'counted').map((l) => ({ year: l.year, display: tierWords(l.tier, l.weakerSource) }));
  const valueDomain: [number, number] = [0, Math.max(0.1, Math.ceil(Math.max(...editions.map((e) => e.slowdown)) * 10) / 10)];
  const extremeLabel = (p: YearPoint) => `${p.year} · ${p.display}`;
  // The strip's value scale: a labelled gridline every 10 points (every 20 where the domain passes 30%), from the
  // domain the strip is drawn on, so the scale and the stems agree.
  const gridStep = valueDomain[1] > 0.3 + 1e-9 ? 0.2 : 0.1;
  const grid = Array.from({ length: Math.floor(valueDomain[1] / gridStep + 1e-9) }, (_, k) => (k + 1) * gridStep).map((v) => ({ value: v, label: pct(v) }));
  // With the sentence, the strip opens on the edition it accents (the high end), so the needle, the readout and the
  // orange word name one year, and no other label: the sentence names the low end, and a label beside the needle read
  // as the needle's own (critic round 2). Without it, the latest edition the policy keeps, with the extremes labelled.
  const opening = reading.guard ? Number(reading.values.hi_year) : latest;
  const labelled = reading.guard ? [] : extremes;
  // Nothing on it depends on the units, so one strip serves both.
  const strip = (
    <YearStrip
      editions={points}
      selected={opening}
      valueDomain={valueDomain} average={s.slowdown} averageLabel="Average year" averageOnLine gaps="not in the data" hollow={hollow}
      extremeLabel={extremeLabel} labelled={labelled}
      grid={grid} axisTitle="Share of finishes with a sustained slowdown, each edition"
      label={`Sustained slowdown in ${display}, edition by edition, ${span}`} height={132} heightMd={176} signal={reading.guard} />
  );
  // Two editions are two lollipops (their numbers are in "All numbers"): the strip is drawn from three.
  const stripped = editions.length >= 3;
  return (
    <section className={`night course-hero${geometry ? '' : ' is-routeless'}${stripped ? '' : ' is-stripless'}`} data-track-section="hero">
      <div className="course-hero-head">
        <div className="reading-crumbs t-kicker course-crumbs"><ChapterCrumbs path={`/courses/${page.slug}`} place={<Link href="/courses" className="crumb-courses">Courses</Link>} /></div>
        <h1 className="course-title t-title">{race}</h1>
        {/* The editions the figures are of are the counted ones, and the dek says so (review M9, November 20, 2026); years
            with results that are not counted are named on one line under it, linked to the edition table. */}
        <p className="hero-dek">{s.editions === 1 ? `One counted edition, ${span}` : `${s.editions} counted editions, ${span}`}{when ? `\u00a0· ${when}` : ''}</p>
        {also.guard ? <p className="hero-dek course-also"><SectionLink to="all-numbers" className="course-also-link"><Said nugget={also} /></SectionLink></p> : null}
        {series.guard ? <p className="hero-dek course-series"><Said nugget={series} /></p> : null}
      </div>
      <div className="course-hero-figure">
        {reading.figure ? <BigNumber value={reading.figure.value} unit={reading.figure.unit} sr={reading.figure.sr} size="xl" tone="night" /> : null}
        <p className="course-hero-key">{heroKeyLead(s.editions, years[0])} <SlowdownTerm /></p>
      </div>
      {geometry ? (
        <figure className="course-hero-route">
          <RouteFace course={geometry} fit label={`The ${race} route`} />
          {climb ? <figcaption><Fact k={`${climb.key}.gain`} v={climb.gain_m}><Elevation metres={climb.gain_m} /></Fact> of climbing</figcaption> : null}
        </figure>
      ) : null}
      {/* How far the share ran, edition by edition: the strip below labels both ends. Without a strip (two editions) no
          mark carries the orange, so the sentence is said plainly. */}
      {reading.guard ? <p className="course-hero-sentence t-sentence">{stripped || typeof reading.headline !== 'string' ? <Said nugget={reading} /> : reading.headline.replace(/\*/g, '')}</p> : null}
      {stripped ? <div className="course-hero-strip">{strip}</div> : null}
      {/* #plan, the page's call to action (its `cta` id): the planner for this course, which carries the pace band and
          the splits; the other tools are in the menu (critic round 5: a second row of tool links at the foot made the
          course pages the one template that ended on forward lists). */}
      <div id="plan" tabIndex={-1} className="course-hero-actions" data-track-section="cta">
        <Button href={planHref(city) ?? '/tools/plan'} arrow="right">Plan your {display}</Button>
      </div>
    </section>
  );
}
