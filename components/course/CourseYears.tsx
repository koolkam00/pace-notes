import type { ReactNode } from 'react';
import YearStrip, { type YearPoint } from '@/components/viz/YearStrip';
import { getNugget } from '@/lib/nuggets';
import { pct } from '@/lib/nuggets/format';
import { heldEditions, type CoursePageData } from '@/lib/course-page';
import { tierWords } from '@/lib/tiers';
import { Said } from './Fact';

/**
 * The course's share of finishes with a sustained slowdown edition by edition, the second picture of #slowdown (until
 * December 19, 2026 it sat in the hero; the site-ten spec, section 7, gives the first screen one reading). The sentence
 * says how far the share ran (course.slowdown, shown only when its guard holds) and, with three or more editions, the
 * year strip scrubs them. The strip opens on the edition the sentence accents, so the needle, the readout and the
 * orange word agree; without the sentence, it opens on the latest edition the source policy keeps. Null when there is
 * neither a sentence nor a strip. The dashed line is said in the axis title and the dashes at the foot on a line under the
 * plot (December 22, 2026, review round 3): a name set on the line itself wiped out the stems it stood on.
 */
export default function CourseYears({ page, children }: { page: CoursePageData; /** What follows the strip in its row (the years not counted). */ children?: ReactNode }) {
  const { city, display, summary: s, editions } = page;
  const reading = getNugget('course.slowdown', { city });
  const years = s.years;
  const span = years.length > 1 ? `${years[0]}–${years[years.length - 1]}` : String(years[0] ?? '');
  const held = heldEditions();
  const kept = editions.filter((e) => !held.has(`${page.city}|${e.year}`));
  const latest = kept[kept.length - 1]?.year ?? editions[editions.length - 1]?.year;
  // Without the sentence, the strip labels the extremes among the editions the policy keeps.
  const extremes = kept.length > 1 ? [...new Set([kept.reduce((a, b) => (b.slowdown < a.slowdown ? b : a)).year, kept.reduce((a, b) => (b.slowdown > a.slowdown ? b : a)).year])] : [];
  // The readout says the edition's share alone (round 6: its median finish and start temperature are #finish-times' and
  // #weather's findings).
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
  // Two editions are two lollipops (their numbers are in "All numbers"): the strip is drawn from three.
  const stripped = editions.length >= 3;
  if (!reading.guard && !stripped) return null;
  const strip = stripped ? (
    <div className="course-years-strip">
      <YearStrip
        editions={points}
        selected={opening}
        valueDomain={valueDomain} average={s.slowdown} hollow={hollow} hollowKey="Year not counted" direct
        extremeLabel={extremeLabel} labelled={labelled}
        grid={grid} axisTitle={`Share of finishes with a sustained slowdown, each edition. Dashed: average year, ${pct(s.slowdown)}.`}
        label={`Sustained slowdown in ${display}, edition by edition, ${span}`} height={132} heightMd={176} signal={reading.guard} />
      {hollow.length ? <p className="strip-note">{hollow.length > 1 ? 'Dashes: years' : 'Dash: year'} not counted</p> : null}
    </div>
  ) : null;
  // A sentence and its strip are a finding: the section's second row, the sentence at the left as every heading's.
  if (reading.guard && stripped) {
    return (
      <div className="course-second course-years">
        <h3 className="course-h2 course-hero-sentence"><Said nugget={reading} /></h3>
        <div className="course-beat-body">{strip}{children}</div>
      </div>
    );
  }
  // Without a strip (two editions) no mark carries the orange, so the sentence is said plainly.
  return (
    <div className="course-years is-inline">
      {reading.guard ? <p className="course-hero-sentence t-sentence">{typeof reading.headline !== 'string' ? <Said nugget={reading} /> : reading.headline.replace(/\*/g, '')}</p> : null}
      {strip}
    </div>
  );
}
