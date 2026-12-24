import { getLinkedEditions } from '@/lib/linked-server';
import { getNugget } from '@/lib/nuggets';
import { linkedFiles, readableYears as readable, signedPct, signedPoints, YEARS_PATH, yearsOpeningRace, yearWords } from '@/lib/nuggets/linked';
import { count, temp } from '@/lib/nuggets/format';
import { STORIES } from '@/lib/stories';
import { inline, tierWords } from '@/lib/tiers';
import type { UnitSystem } from '@/lib/units';
import YearStrip, { type YearPoint } from '@/components/viz/YearStrip';
import LineProfile from '@/components/viz/LineProfile';
import Scatter, { type ScatterPoint } from '@/components/viz/Scatter';
import Values from '@/components/ui/Values';
import ByUnits from '@/components/ui/ByUnits.client';
import RacePicker from '@/components/linked/RacePicker.client';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { Beat, Say, StoryHero, StoryPage } from '../StoryPage';
import { byRace, raceNoun, shortRace, theRace } from '@/lib/race-names';

const LINKED_HREF = '/methodology#linked-records';
const REVIEW_HREF = '/methodology#linked-reviews';
const UNITS: UnitSystem[] = ['mi', 'km'];
const WORDS = { slow: 'Slow year', fast: 'Fast year', usual: 'Usual year' } as const;
/** A year whose verdict could not be called either way: the words of its place on the strip, and of the count under it. */
const NOT_CALLED = 'Too close to call';

/**
 * Fast years and slow years (chapter 10's opener): each year of a race against the race's other years, for runners
 * whose records are linked by name. Since December 24, 2026 the page opens on one year of one race, its size in percent
 * and in minutes on a 4:00 marathon (years.title, years.size), with the picker over every race's years under it; the
 * share of all race years that are fast or slow (decision D47, November 20, 2026: counted from the verdicts), until then
 * the page's big figure, is the line under the chart. Then two beats of evidence beside the readings, never a cause: warm
 * race windows, and the whole field's sustained slowdowns in the same years (the check that no person link enters),
 * which draws every race's counted years and marks the race picked above (review round M3).
 */
/** The sentence with its "records are linked by name" linked to what that means (/methodology). */
function linkedOnce(text: string) {
  const [before, after] = text.split('records are linked by name');
  return <>{before}<Link href={LINKED_HREF} className="term-link">records are linked by name</Link>{after}</>;
}

export default function FastSlowYearsBody() {
  const story = STORIES.find((s) => s.slug === 'fast-and-slow-years')!;
  const editions = getLinkedEditions().data;
  const checks = linkedFiles.checks();
  const size = getNugget('years.size'), called = getNugget('years.called'), heat = getNugget('years.heat'), field = getNugget('years.field');

  // The races a reader can pick: those with at least one readable year, in label order; the page opens on
  // the race with the most years in the file, the one its headline names (yearsOpeningRace).
  const labels = Object.keys(editions.races).sort(byRace);
  const pickable = labels.filter((l) => readable(editions.races[l]).length > 0);
  const initial = yearsOpeningRace(editions.races);

  const panel = (label: string) => {
    const years = readable(editions.races[label]);
    const points: YearPoint[] = years.map(({ year, r }) => {
      const w = yearWords(r.reading_pct);
      return { year, value: r.reading_pct, display: WORDS[r.verdict!], side: [w.size, w.minutes], after: [` ${w.than} its other years`, w.minutes ? ' on a 4:00 marathon' : ''] };
    });
    // A chip-timed year whose verdict could not be called keeps its place, with no number (the contract: it states nothing).
    const uncalled = Object.entries(editions.races[label]).filter(([, r]) => r.basis === 'chip_or_net' && r.verdict === null).map(([y]) => ({ year: Number(y), display: NOT_CALLED, side: ['', ''], after: ['Between a usual year and a fast or slow one', ''] }));
    const lo = Math.min(-3, ...years.map(({ r }) => Math.floor(r.reading_pct))), hi = Math.max(3, ...years.map(({ r }) => Math.ceil(r.reading_pct)));
    const step = [1, 2, 5, 10].find((k) => Math.floor(hi / k) + Math.floor(-lo / k) + 1 <= 5) ?? 20;
    const grid = Array.from({ length: Math.floor(hi / step) + Math.floor(-lo / step) + 1 }, (_, i) => (i - Math.floor(-lo / step)) * step).map((v) => ({ value: v, label: v ? signedPct(v, 0) : '0' }));
    // The strip opens on its slowest year, the one the headline names for the race the page opens on.
    const latest = years.reduce((a, b) => (b.r.reading_pct > a.r.reading_pct ? b : a)).year;
    const reviewed = years.filter(({ r }) => r.reviewed_release);
    // A label that holds two races (a series note): each series with its first and last year in the file.
    const series = [...new Set(Object.values(editions.races[label]).map((r) => r.series).filter((x): x is string => !!x))].map((name) => {
      const ys = Object.entries(editions.races[label]).filter(([, r]) => r.series === name).map(([y]) => Number(y));
      return `the ${name}, ${Math.min(...ys)}–${Math.max(...ys)}`;
    });
    return (
      <div key={label} data-race={label} hidden={label !== initial} className="linked-panel">
        <YearStrip editions={points} selected={latest} valueDomain={[lo, hi]} average={0} averageLabel="Its other years" averageOnLine base={0} signal grid={grid}
          hollow={uncalled} hollowKey={NOT_CALLED} gaps="no reading" sideLabels={['Against its other years', 'On a 4:00 marathon']} height={190} heightMd={240}
          axisTitle="Slower years stand above the line, faster ones hang below"
          label={`${raceNoun(label)}: each year with a reading, for linked runners, against the race’s other years.`} />
        {reviewed.length ? (
          <p className="linked-panel-note">{reviewed.map(({ year }) => year).join(', ')}: {inline(tierWords('held_for_review'))}, then released by a <Link href={REVIEW_HREF}>written review</Link>.</p>
        ) : null}
        {series.length > 1 ? <p className="linked-panel-note">Two races under one name, {series.join(' and ')}: each year is read against its own race’s other years.</p> : null}
      </div>
    );
  };

  // #heat: the five temperature bands of the race window, each the mean of its years against their race's own mean.
  const bands = checks.temperature.bands.filter((b) => b.mean_pct !== null && b.editions >= 3);
  const bandName = (b: (typeof bands)[number], u: UnitSystem) => (b.temp_from === null ? `Under ${temp(b.temp_to!, u)}` : b.temp_to === null ? `${temp(b.temp_from, u)}+` : `${temp(b.temp_from, u)}–${temp(b.temp_to, u)}`);
  const span = Math.max(2, ...bands.map((b) => Math.ceil(Math.abs(b.mean_pct!)))) + 1;
  const heatChart = (u: UnitSystem) => (
    <LineProfile x={bands.map((_, i) => i)} xDomain={[0, bands.length - 1]} yDomain={[-span, span]}
      layers={[{ id: 'heat', label: 'Years', series: [{ id: 'h', values: bands.map((b) => b.mean_pct!), fillAbove: 0, fillTone: 'quiet' }],
        points: heat.guard ? [{ x: bands.length - 1, y: bands[bands.length - 1].mean_pct!, kind: 'compare' }] : [],
        labels: heat.guard ? [{ x: bands.length - 1, y: bands[bands.length - 1].mean_pct!, text: signedPct(bands[bands.length - 1].mean_pct!, 0), tone: 'ink', priority: 3, prefer: 'above' }] : [] }]}
      refs={[{ value: 0, label: 'The race’s usual' }]}
      xTicks={bands.map((b, i) => ({ value: i, label: bandName(b, u) }))}
      scrub={{ label: 'Race temperature', points: { x: bands.map((_, i) => i / (bands.length - 1)), keys: bands.map((b) => `Years at ${bandName(b, u)}`), values: bands.map((b) => yearWords(b.mean_pct!).size),
        side: [{ label: 'Race years', values: bands.map((b) => String(b.editions)), after: ' race years, against their race’s usual' }] }, initial: bands.length - 1, detents: [0, bands.length - 1], follow: 'h' }}
      label={`Linked runners’ years against their race’s usual, by the race’s temperature: ${bands.map((b) => `${bandName(b, u)} ${signedPct(b.mean_pct!)}`).join(', ')}.`} />
  );

  // #field: every counted year of every race in the check (checks.json slowdown.points, the groups the relation rests
  // on), each against its own race: linked runners' published reading (y, editions.json `reading_pct`, the number the picker's
  // strip gives the same year; until December 23, 2026 it was the level's distance from the race's mean, so Berlin 2025
  // read +4.5% in one chart and +4.2% in the other) and the whole field's sustained-slowdown share (x, in points from the
  // race's mean), a share no person link enters. A year without a verdict keeps its dot and reads "Too close to call". The H2 is that within-race relation, so the
  // figure draws all of it; the race picked above is marked in ink (its panel follows the picker), and a race with no
  // year in the check shows every race unmarked.
  const minEditions = (checks.slowdown as { min_editions?: number }).min_editions ?? 4;
  const groups = new Map<string, typeof checks.slowdown.points>();
  for (const p of checks.slowdown.points) {
    const k = `${p.label}|${p.series ?? ''}|${p.basis}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const fieldAll = [...groups.values()].filter((list) => list.length >= minEditions).flatMap((list) => {
    const mx = list.reduce((t, p) => t + p.slow / p.eligible, 0) / list.length;
    return list.map((p) => {
      const r = editions.races[p.label][p.year];
      return { p, dx: 100 * (p.slow / p.eligible - mx), dy: r.reading_pct, read: r.basis === 'chip_or_net' && r.verdict !== null };
    });
  }).sort((a, b) => byRace(a.p.label, b.p.label) || a.p.year - b.p.year);
  const fx0 = Math.floor(Math.min(...fieldAll.map((d) => d.dx)) / 10) * 10, fx1 = Math.ceil(Math.max(...fieldAll.map((d) => d.dx)) / 10) * 10;
  const fy0 = Math.min(-2, Math.floor(Math.min(...fieldAll.map((d) => d.dy)))), fy1 = Math.max(2, Math.ceil(Math.max(...fieldAll.map((d) => d.dy))));
  const fxTicks = [] as { value: number; label: string }[];
  for (let v = fx0; v <= fx1; v += 10) fxTicks.push({ value: v, label: v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v)}` });
  const fieldRaces = pickable.filter((l) => fieldAll.some((d) => d.p.label === l));
  const fieldPanel = (race: string | null) => {
    const ordered = [...fieldAll.filter((d) => d.p.label !== race), ...fieldAll.filter((d) => d.p.label === race)];
    const points: ScatterPoint[] = ordered.map(({ p, dx, dy, read }) => ({
      id: `${p.label}|${p.series ?? ''}|${p.year}`, x: dx, y: dy, label: String(p.year), inPair: p.label === race,
      key: `${p.series ?? shortRace(p.label)} ${p.year}`, value: read ? yearWords(dy).size : NOT_CALLED,
    }));
    return (
      <div key={race ?? 'all'} data-race={race ?? ''} {...(race ? {} : { 'data-race-default': '' })}
        hidden={race ? race !== initial : fieldRaces.includes(initial)} className="linked-panel">
        <Scatter points={points} xDomain={[fx0, fx1]} yDomain={[fy0, fy1]} pairLine={false} labelAll={false} group
          xTicks={fxTicks} yTicks={[{ value: fy1, label: `${signedPct(fy1, 0)} slower` }, { value: 0, label: '0%' }, { value: fy0, label: `${signedPct(fy0, 0)} faster` }]}
          axisTitle={{ start: 'Fewer sustained slowdowns than usual (points)', end: 'More' }}
          keys={race ? [{ label: shortRace(race), mark: 'dot', tone: 'ink' }, { label: 'Other races', mark: 'dot', tone: 'quiet' }] : undefined}
          side={[{ label: 'Whole field', values: ordered.map(({ dx }) => `${signedPoints(dx).replace(/^[+−]/, '')}${Number(dx.toFixed(1)) === 0 ? '' : dx > 0 ? ' more' : ' fewer'}`), after: ' sustained slowdowns than usual in the whole field' }]}
          prompt="Choose a year to read it."
          label={`Every counted year of ${count(new Set(fieldAll.map((d) => d.p.label)).size)} races${race ? `, ${theRace(race)} marked` : ''}: linked runners’ reading against the whole field’s sustained-slowdown share that year, each against its own race’s usual.`} />
        {race ? null : <p className="linked-panel-note">No year of the race picked above is in this check: every race is drawn unmarked.</p>}
      </div>
    );
  };

  const all = labels.flatMap((l) => readable(editions.races[l]).map(({ year, r }) => [shortRace(l), String(year), signedPct(r.reading_pct), `${signedPct(r.lo_pct)} to ${signedPct(r.hi_pct)}`, WORDS[r.verdict!]]));

  return (
    <StoryPage path={YEARS_PATH} numbers={[
      <Values key="years" bare id="fy-years" caption="Each year with a reading against the race’s other years, for linked runners (plus is slower)"
        columns={[{ key: 'r', label: 'Race', text: true }, { key: 'y', label: 'Year' }, { key: 'v', label: 'Against its other years' }, { key: 'i', label: 'Interval' }, { key: 'w', label: 'Read as', text: true }]}
        rows={all} />,
      <ByUnits key="heat" {...Object.fromEntries(UNITS.map((u) => [u, (
        <Values key={u} bare id={`fy-heat-${u}`} caption="Years against their race’s usual, by the race’s temperature"
          columns={[{ key: 't', label: 'Race temperature', text: true }, { key: 'v', label: 'Against usual' }, { key: 'n', label: 'Race years' }]}
          rows={bands.map((b) => [bandName(b, u), signedPct(b.mean_pct!), String(b.editions)])} />
      )])) as { mi: JSX.Element; km: JSX.Element }} />,
    ]}>
      <StoryHero path={YEARS_PATH} title={story.heading ?? story.title} stacked fallback={!size.guard}
        dek={size.guard ? linkedOnce(size.headline as string) : linkedOnce(size.fallback as string)}
        instrument={(
          <RacePicker label="Pick your race" initial={initial} follow={['field-panels']} options={pickable.map((l) => ({ value: l, label: shortRace(l) }))}>
            {pickable.map(panel)}
          </RacePicker>
        )}>
        <p className="linked-count">{called.guard
          ? <>Across every race, {count(Number(called.values.fast) + Number(called.values.slow))} of the {count(Number(called.values.editions))} years compared (<b>{called.figure!.value}%</b>) were fast or slow; {count(Number(called.values.usual))} were usual and {count(Number(called.values.no_verdict))} too close to call.</>
          : <Say nugget={called} />}</p>
      </StoryHero>

      <Beat id="heat" track="chapter-1" label="Warm years" title={heat}
        dek="Each year against its race’s usual, by the race’s temperature.">
        <ByUnits mi={heatChart('mi')} km={heatChart('km')} />
      </Beat>

      <Beat id="field" track="chapter-2" label="The whole field" title={field}
        dek="Each dot is one year of one race, against that race’s usual. The race you picked stands out.">
        <div id="field-panels">
          {fieldRaces.map((race) => fieldPanel(race))}
          {fieldPanel(null)}
        </div>
      </Beat>
    </StoryPage>
  );
}
