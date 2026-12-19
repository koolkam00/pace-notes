// The home page lives in the (home) route group, not at app/page.tsx: Next.js 14 hands pages under app/ the client
// chunks of a page in a parent folder for any client component they share, so with this file at app/page.tsx /privacy,
// /htw and /runners loaded the home page's charts (about 37 KB gzipped). The route group keeps the URL `/`.
//
// The page (the site-ten spec, section 1; December 19, 2026). The night hero says what Pace Notes is (the title and one
// line with the size of the data; the owner's orientation request, October 22, 2026), shows one race on one clock, and
// starts a plan without leaving the first screen: Course and Goal time over the page's one orange button, then two
// doors. On paper: "What do you want to do?", five ruled rows that each end in a figure from data; one finding in a
// frame (chart 1 of the charts, its ratio and its own bars); and one line on what the site is and is not. The chapter
// list is on /research, and the page asks no guess. Each row's title ends in the doors' arrow, so the rows read as links (review round 1). Every number comes from lib/home.ts (and the site.totals nugget for
// the title), never typed here; scripts/verify-home.cjs recounts each one.
import { UnitLink as Link } from '@/components/UnitsProvider';
import { assertCohortTotals } from '@/components/CohortNote';
import HomeDoors from '@/components/home/HomeDoors';
import HomeReplay from '@/components/home/HomeReplay.client';
import UnitSentence from '@/components/home/UnitSentence.client';
import { EvidenceTag } from '@/components/tools/EvidenceTag';
import Arrow from '@/components/ui/Arrow';
import ByUnits from '@/components/ui/ByUnits.client';
import { plannerCourses } from '@/lib/tools/plan-courses';
import { getPersonalSummary } from '@/lib/personalized-data';
import { getStudyEvidence } from '@/lib/research-data';
import { getInsightsManifest } from '@/lib/insights-server';
import { HOME_GOAL_S, homeFigures, type HomeFinding } from '@/lib/home';
import { getNugget, textFor } from '@/lib/nuggets';
import { count, pct } from '@/lib/nuggets/format';
import { courseSpan } from '@/lib/stories';
import { JsonLd, SITE_URL, finishesM, pageMetadata } from '@/lib/seo';

/** The site description, with every number read from the verified story data. */
function homeDescription() {
  const span = courseSpan();
  const where = span ? ` at ${getInsightsManifest().cohort.cities} marathons, ${span.first}–${span.last},` : '';
  return `How ${finishesM()} million recorded finishes${where} were paced: data stories, free pacing tools and course pages. By Andrew Kam.`;
}

export function generateMetadata() {
  return pageMetadata({ title: `Pace Notes: Marathon Pacing from ${finishesM()} Million Finishes`, description: homeDescription(), path: '/' });
}

/** Chart 1's own bars, from zero: the minute the sentence names in the signal colour, the minute after it in ink. */
function FindingBars({ finding }: { finding: HomeFinding }) {
  const { bins, ticks } = finding;
  const W = 300, H = 100, step = W / bins.length, top = Math.max(...bins.map((b) => b.v));
  const first = bins[0].x0, span = bins[bins.length - 1].x1 - first;
  return (
    <div className="home-finding-bars">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
        aria-label={`Finishes in each minute from ${ticks[0].label} to ${ticks[ticks.length - 1].label}: ${count(finding.before)} in the minute before ${finding.mark}, ${count(finding.after)} in the minute after.`}>
        {bins.map((b, i) => {
          const h = (b.v / top) * H;
          return <rect key={b.x0} className={b.v === finding.before && b.x1 === bins[i + 1]?.x0 && bins[i + 1].v === finding.after ? 'is-reading' : i > 0 && bins[i - 1].v === finding.before && b.v === finding.after ? 'is-after' : undefined}
            x={(i * step + 0.5).toFixed(2)} y={(H - h).toFixed(2)} width={(step - 1).toFixed(2)} height={h.toFixed(2)} />;
        })}
      </svg>
      <div className="home-finding-ticks" aria-hidden="true">
        {ticks.map((t, i) => <span key={t.at} className={i === 0 ? 'is-first' : i === ticks.length - 1 ? 'is-last' : undefined} style={{ left: `${(((t.at - first) / span) * 100).toFixed(2)}%` }}>{t.label}</span>)}
      </div>
    </div>
  );
}

export default function Page() {
  const study = getStudyEvidence();
  const summary = getPersonalSummary();
  if (!study || !summary || study.n !== summary.n || !Number.isFinite(study.rate)) {
    throw new Error('Homepage record totals must match the current analytical cohort.');
  }
  assertCohortTotals();
  const figures = homeFigures();
  const { finding, replay } = figures;
  // The planner's own courses (lib/tools/plan-courses.ts), so the form offers exactly what the planner can preset
  // (November 19, 2026; verify-seo home-form).
  const courses = plannerCourses().map(({ city, slug }) => ({ city, slug }));
  const totals = getNugget('site.totals');
  const title = totals.guard ? totals.headline : totals.fallback;
  const rows: { href: string; title: string; line: string; figure: React.ReactNode; caption: React.ReactNode }[] = [
    { href: '/tools/plan', title: 'Plan a race', line: 'Splits and a lock-screen pace card for your course and goal',
      ...(figures.terrain > 1
        ? { figure: count(figures.terrain), caption: 'courses, hill by hill' }
        : { figure: <ByUnits mi={figures.pace.mi} km={figures.pace.km} />, caption: <ByUnits mi={`per mile for ${figures.goal}`} km={`per km for ${figures.goal}`} /> }) },
    { href: '/runners', title: 'Find a runner', line: 'Search recorded finishes by name, then read the race back', figure: count(figures.finishes), caption: 'finishes' },
    { href: '/tools/compare', title: 'Compare your finish', line: 'See where a time sits among every recorded finish', figure: pct(figures.after), caption: `finish after ${figures.goal}` },
    { href: '/courses', title: 'Courses', line: 'Hills, weather and pacing, race by race', figure: count(figures.races), caption: figures.races === 1 ? 'race page' : 'race pages' },
    { href: '/research', title: 'Research', line: 'The race from start to finish, chart by chart', figure: count(figures.chapters), caption: 'chapters' },
  ];

  const website = {
    '@context': 'https://schema.org', '@type': 'WebSite', name: 'Pace Notes', alternateName: 'splithappens.run', url: `${SITE_URL}/`,
    inLanguage: 'en', description: homeDescription(), creator: { '@type': 'Person', name: 'Andrew Kam' },
  };
  return <><div className="home">
    <section className="night home-band home-hero" aria-labelledby="hero-title" data-track-section="hero">
      <div className="container home-hero-grid">
        <div className="home-hero-copy">
          <h1 id="hero-title" className="t-display home-hero-title"><UnitSentence mi={textFor(title, 'mi')} km={textFor(title, 'km')} /></h1>
          <p className="home-hero-dek"><span className="home-hero-what">Free pacing research from the recorded splits of <b>{count(figures.finishes)}</b> marathon finishes.</span></p>
        </div>
        {replay ? <HomeReplay race={replay.race} file={replay.file} version={replay.version} first={replay.first_s} last={replay.last_s} backKm={replay.back_km} back={replay.back} /> : null}
        <HomeDoors courses={courses} goal={figures.goal} goalSeconds={HOME_GOAL_S} />
      </div>
    </section>

    <div className="home-lower">
      <section className="home-goals" aria-labelledby="goals-title" data-track-section="guide">
        <h2 id="goals-title" className="t-h2">What do you want to do?</h2>
        <ul className="home-rows">
          {rows.map((row) => (
            <li key={row.href}>
              <Link href={row.href} className="home-row">
                <span className="home-row-text"><span className="home-row-title">{row.title}<Arrow /></span><span className="home-row-line">{row.line}</span></span>
                <span className="home-row-figure"><b>{row.figure}</b><span>{row.caption}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {finding ? (
        <section className="home-finding" aria-labelledby="finding-title" data-track-section="stakes">
          <h2 id="finding-title" className="sr-only">One finding from the charts</h2>
          <p className="home-finding-top"><span className="t-kicker">Chart {finding.number} of {finding.total}</span><span className="t-kicker">{finding.theme}</span></p>
          <p className="home-finding-reading">
            <span className="home-finding-figure">{finding.ratio}<small>×</small></span>
            <span className="t-sentence home-finding-sentence">as many finishes in <em>the minute before{'\u00a0'}{finding.mark}</em> as in the minute after.</span>
          </p>
          <FindingBars finding={finding} />
          <p className="home-finding-foot"><EvidenceTag kind="data" /><Link href={finding.href} className="home-finding-link">See the chart<Arrow /></Link></p>
        </section>
      ) : null}

      <p className="home-trust" data-track-section="cta">Free, nothing to sign up for, and the code and data are public. Not a training plan or a promise of a result.</p>
    </div>
  </div><JsonLd data={website} /></>;
}
