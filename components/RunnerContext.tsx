'use client';

import { Suspense, lazy, useEffect, useId, useMemo, useRef, useState, type ComponentType, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { matLabel, paceLabel, paceValue, sectionLabel, type UnitSystem } from '@/lib/units';
import { paceTicks } from '@/lib/pace-ticks';
import { TIERS, displayName, runnerDuration, runnerMetrics, type RunnerManifest, type RunnerMetrics, type RunnerRace } from '@/lib/runner-search';
import { UnitLink } from './UnitsProvider';
import Segmented from './ui/Segmented.client';
import Values from './ui/Values';
import BigNumber from './ui/BigNumber';
import LineProfile from './viz/LineProfile';
import { AxisTitle } from './viz/FrameHead';
import ShareBar from './viz/ShareBar';
import LapList from './report/LapList';
import { courseSlug, reportHref, splitCheckHref } from '@/lib/tools/links';
import { runnerHandoffHref } from '@/lib/analytics-policy';
import { trackFailure } from '@/lib/analytics';
import { chunkLoadFailed } from '@/lib/chunk-reload';
import { isCopyEdition, type CopyEdition } from '@/lib/duplicate-editions-shared';
import type { ReportData } from '@/lib/report';
import { linkedYearOf, type LinkedYears } from '@/lib/report-year';
import { lapCaption, lapMark, openingPct, pctAbs, pctSigned, sectionChange, timesVerdict, verdictWords } from '@/lib/report-verdict';
import { joinRanges } from '@/components/ui/keepTogether';
import { readSplits } from '@/lib/tools/split-reading';
import { loadRaceInsights, runnerAgeBand, runnerGender, type ComparisonKey, type PeerComparison, type RaceInsights, type RunnerTerrain, type RunnerWeather } from '@/lib/runner-context';
import type { RaceReportProps } from './report/RaceReport';
import { loadErrorText } from '@/lib/error-text';
import { EditionLabels } from './runner/records';
import RaceShare from './runner/RaceShare';
import { RECORD_OFFER_WORDS } from '@/lib/tiers';

const count = (value: number) => value.toLocaleString('en-US');
const decimal = (value: number, digits = 1) => value.toLocaleString('en-US', { maximumFractionDigits: digits });
const titleFor = (race: RunnerRace, manifest: RunnerManifest) => `${manifest.editions[race.edition].city} ${manifest.editions[race.edition].year}`;
/**
 * A change in pace against the 5–20K pace in whole percent, as the race report beside the view prints it (one precision
 * for one quantity on these pages); threshold-safe at 25% (pctNum). Under a twentieth of a
 * percent it is the same pace. `value` is in percent.
 */
const difference = (value: number) => pctAbs(value / 100) === '0%' ? 'the same pace as' : `${pctAbs(value / 100)} ${value > 0 ? 'slower' : 'faster'} than`;
/** The same change signed, as the report's rows and the side-by-side table say it ("+14%"). `value` is in percent. */
const signed = (value: number) => pctSigned(value / 100);
/** A section's time, or a difference, as a stopwatch split: m:ss, or h:mm:ss past the hour ("17:49", never "0:17:49"). */
const split = (seconds: number) => {
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
};
type MeasuredRace = { race: RunnerRace; metrics: RunnerMetrics };
/** A climb, a descent or a net change in whole feet or metres, as the course pages print them. */
const elevationLabel = (metres: number, units: UnitSystem) => {
  const v = Math.round(units === 'mi' ? metres / 0.3048 : metres);
  return `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US')} ${units === 'mi' ? 'ft' : 'm'}`;
};
/** A section's net climb, signed from the number as printed: a climb that rounds to nothing is "0 ft", never "+0 ft". */
const netLabel = (metres: number, units: UnitSystem) => { const text = elevationLabel(metres, units); return /^0 /.test(text) || text.startsWith('−') ? text.replace(/^−(0 )/, '$1') : `+${text}`; };
const temperature = (value: number, units: UnitSystem, delta = false) => `${decimal(units === 'mi' ? value * 1.8 + (delta ? 0 : 32) : value)}°${units === 'mi' ? 'F' : 'C'}`;
const wind = (value: number, units: UnitSystem) => `${decimal(value * (units === 'mi' ? 2.2369362920544 : 3.6))} ${units === 'mi' ? 'mph' : 'km/h'}`;
const precipitation = (value: number | null, units: UnitSystem) => value === null ? 'Not available' : `${decimal(value * (units === 'mi' ? 1 / 25.4 : 1), units === 'mi' ? 3 : 2)} ${units === 'mi' ? 'in' : 'mm'}`;
const localHour = (value: string) => {
  const match = /^(?:\d{4}-\d{2}-\d{2}T)?(\d{1,2}):(\d{2})/.exec(value);
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : 'Not available';
};
const NO_COPIES: CopyEdition[] = [];
const NO_CITIES: string[] = [];
// The race report's code loads only when a report is asked for, so /runners keeps its initial JavaScript.
const ReportUnavailable = () => <p className="rc-copy">The race report didn&apos;t load. Reload the page to try again.</p>;
const RaceReport = lazy<ComponentType<RaceReportProps>>(() => import('./report/RaceReport').catch((error: Error) => {
  if (chunkLoadFailed(error)) trackFailure('chunk_load'); else trackFailure('js_error');
  return { default: ReportUnavailable };
}));
/**
 * The record's nine times to the whole second, as its split-check and report links carry them. The record already passed
 * the eligibility checks (runnerMetrics); rounding can only tie two mats, and then there is no report.
 */
const wholeSeconds = (metrics: RunnerMetrics) => {
  const times = metrics.sections.map(section => Math.round(section.cumulative));
  return times.every((time, i) => time > (i ? times[i - 1] : 0)) ? times : null;
};
export const defaultGroup = (race: RunnerRace): ComparisonKey => runnerAgeBand(race.age) && runnerGender(race.sex) ? 'age_gender' : runnerGender(race.sex) ? 'gender' : runnerAgeBand(race.age) ? 'age' : 'all';

/**
 * The race's own pacing: the race report's verdict as the view's finding (the split check's rules on the record's whole
 * seconds: a sustained slowdown, where it began and how far off the 5–20K pace; or the slowest stretch after 20K), then
 * the lap list with the report's own rows lit, so the view and the report a tap below say the same thing in the same
 * words. With the race report open, the report takes the view's place (its card carries the finding and the mats). The
 * view's one way on is the race report (round 4: the split check is in the report's share sheet).
 */
/** The race's reading from its whole seconds (the split check's rules), and the verdict the report states. */
function pacingOf(metrics: RunnerMetrics) {
  const times = wholeSeconds(metrics);
  const reading = times ? readSplits(times) : null;
  return { reading, verdict: reading ? timesVerdict(reading) : null };
}

/**
 * The verdict as one sentence, the race's voice (a name search can find a namesake's record): the words the race report
 * prints, with the term linked to its definition. `lead` wraps the phrase the sentence turns on (the hero's italic).
 */
function verdictSentence(metrics: RunnerMetrics, lead: (phrase: ReactNode) => ReactNode = phrase => phrase) {
  const { verdict } = pacingOf(metrics);
  const term = <UnitLink className="term-link" href="/methodology#sustained-slowdown">sustained slowdown</UnitLink>;
  if (!verdict) return <>{joinRanges(`From 30K, the pace was ${difference(metrics.lateChange)} the 5–20K pace.`)}</>;
  const words = verdictWords(verdict);
  return <>{lead(<>{words.lead} {term}</>)}{words.from} {words.rest}</>;
}

export function PacingReadings({ race, metrics, manifest, units, heading: withHeading = true }: MeasuredRace & { manifest: RunnerManifest; units: UnitSystem;
  /** false where the view's hero already states the verdict above the tabs: the list keeps a heading for screen readers only. */
  heading?: boolean }) {
  const id = useId();
  const { reading, verdict } = pacingOf(metrics);
  // Each row names its section ("30–35K"), the words the section comparison beside it uses (round 6: "35K 1:17:09" and
  // "30–35K +35:44" named one stretch two ways on one screen).
  const rows = metrics.sections.map((section, i) => {
    // From the record's whole seconds where the verdict reads them, so the heading, the rows and the race report (built
    // from the same whole seconds) print the same figure for one stretch (m3, November 20, 2026).
    const vs = reading ? reading.vsBaseline[i] : section.pace / metrics.baseline - 1;
    return { mat: sectionLabel(section.start, section.end), split: split(section.elapsed), pace: paceLabel(section.pace, units), vs, lit: lapMark(reading, verdict, i), sr: `${sectionLabel(section.start, section.end)}: ${paceLabel(section.pace, units)}, ${sectionChange(vs, i)} against the 5–20K pace` };
  });
  const opening = reading ? reading.opening : metrics.openingChange / 100;
  return <section className="rc-view" aria-labelledby={`${id}-title`}>
    {/* The race's voice, as the report beside it speaks: a name search can find a namesake's record. */}
    {withHeading ? <h3 id={`${id}-title`} className="rc-h">{verdictSentence(metrics)}</h3> : <h3 id={`${id}-title`} className="sr-only">Pace, section by section</h3>}
    {/* The first 5K only where it parted from the early pace by 1% or more: a smaller difference says nothing. In the
        report's words and precision ("6% quicker"), so the two never disagree. */}
    <p className="rc-copy">The first 5K was {openingPct(opening) === '0%' ? 'about the same as' : `${openingPct(opening)} ${opening < 0 ? 'quicker' : 'slower'} than`} the {joinRanges('5–20K')} pace.</p>
    <LapList by="section" rows={rows} baseline={paceLabel(metrics.baseline, units)} label={`Pace through ${titleFor(race, manifest)}, each mat against the 5–20K pace${verdict?.slowdown ? `; a sustained slowdown from ${verdict.onsetKm}K` : ''}`}
      caption={lapCaption(verdict)} />
    <details className="values rc-details"><summary><span>Checkpoint readings</span><span className="values-glyph" aria-hidden="true" /></summary>
      <div className="rc-table-wrap table-wrap" role="region" aria-label="Recorded checkpoints" tabIndex={0}><table className="table"><caption className="sr-only">Elapsed times and section paces</caption><thead><tr><th scope="col">Checkpoint</th><th scope="col">Elapsed</th><th scope="col">Section time</th><th scope="col">Section pace</th></tr></thead><tbody>{metrics.sections.map(section => <tr key={section.end}><th scope="row">{matLabel(section.end)}</th><td>{runnerDuration(section.cumulative)}</td><td>{runnerDuration(section.elapsed)}</td><td>{paceLabel(section.pace, units)}</td></tr>)}</tbody></table></div>
    </details>
  </section>;
}

/**
 * Two of the selected races in one beat: the finish difference and where most of it came from, as the heading ("New York
 * 2024 was 17:49 slower than Chicago 2023; 3:11 of it in 35–40K."), then each section's difference as a bar. A section
 * larger than the whole difference (others ran the other way) is "the largest change", never "of it".
 */
export function comparisonWords(focus: string, reference: string, finish: number, largest: { label: string; delta: number }): string {
  const same = Math.abs(finish) < 0.5;
  const lead = same ? `${focus} and ${reference} took the same time` : `${focus} was ${split(Math.abs(finish))} ${finish > 0 ? 'slower' : 'faster'} than ${reference}`;
  const part = Math.abs(largest.delta) < 0.5 ? ''
    : !same && Math.sign(largest.delta) === Math.sign(finish) && Math.abs(largest.delta) <= Math.abs(finish) + 0.5 ? `; ${split(Math.abs(largest.delta))} of it in ${largest.label}`
      : `; the largest change was ${largest.label}, ${split(Math.abs(largest.delta))} ${largest.delta > 0 ? 'more' : 'less'}`;
  return joinRanges(`${lead}${part}.`);
}

export function SectionComparison({ focus, reference, manifest, id }: { focus: MeasuredRace; reference: MeasuredRace; manifest: RunnerManifest; id: string }) {
  const rows = focus.metrics.sections.map((section, i) => ({ ...section, delta: section.elapsed - reference.metrics.sections[i].elapsed }));
  const max = Math.max(1, ...rows.map(row => Math.abs(row.delta)));
  const largest = rows.reduce((best, row) => Math.abs(row.delta) > Math.abs(best.delta) ? row : best, rows[0]);
  const deltaShort = (seconds: number) => Math.abs(seconds) < 0.5 ? 'Level' : `${seconds < 0 ? '−' : '+'}${split(Math.abs(seconds))}`;
  return <>
    <h2 id={id}>{comparisonWords(titleFor(focus.race, manifest), titleFor(reference.race, manifest), focus.metrics.finish - reference.metrics.finish, { label: sectionLabel(largest.start, largest.end), delta: largest.delta })}</h2>
    <figure className="viz rc-deltas">
      <ol className="rc-delta-rows" aria-label="Each section, the focus race's time against the comparison race's">{rows.map(row => <li className={row === largest && Math.abs(row.delta) >= 0.5 ? 'is-lit' : undefined} key={row.end}><span>{sectionLabel(row.start, row.end)}</span><span className="rc-delta-track" aria-hidden="true"><b style={{ left: row.delta < 0 ? `${50 - 50 * Math.abs(row.delta) / max}%` : '50%', width: `${Math.max(0.5, 50 * Math.abs(row.delta) / max)}%` }} /></span><strong>{deltaShort(row.delta)}</strong></li>)}</ol>
      <figcaption className="rc-delta-key" aria-hidden="true"><span /><span className="rc-delta-key-track"><span>Less time</span><span>More time</span></span><span /></figcaption>
    </figure>
  </>;
}

/**
 * The late pace in plain words, this race's then the group's median, as one named measure: from 30K against its own
 * 5–20K pace, in whole percent as the race report prints it ("From 30K this race ran 14% slower than its 5–20K pace;
 * the group’s median ran 9% slower."). The Pacing tab's fallback and the side-by-side table name the same measure.
 */
export function lateWords(own: number, median: number): string {
  const said = (v: number, full: boolean) => (pctAbs(v / 100) === '0%' ? 'held its 5–20K pace' : `ran ${pctAbs(v / 100)} ${v > 0 ? 'slower' : 'faster'}${full ? ' than its 5–20K pace' : ''}`);
  return `From 30K this race ${said(own, true)}; the group’s median ${said(median, false)}.`;
}

/** Where the finish sits among this edition's finishes in the chosen group, then the pace beside similar finish times. */
export function RunnerPeerComparison({ comparison, metrics, units, edition }: { comparison: PeerComparison; metrics: RunnerMetrics; units: UnitSystem; edition: string }) {
  const pace = comparison.pace;
  const p = comparison.percentile;
  // In the race report's own words ("Ahead of 51 in every 100 other …", whole numbers down), so the two never disagree,
  // and without a count, which would stand beside the pace group's different one; the ink segment is the finishes
  // behind this race, the share the sentence names (ink: it is this race's own mark, and orange is kept for a reading;
  // review round 1, December 19, 2026), and both segments are named under the bar.
  const ahead = Math.floor(p);
  const among = comparison.key === 'all' ? `other finishes in ${edition}` : 'other finishes in this group';
  const placement = <>
    <ShareBar labels="under" segments={[{ id: 'behind', label: 'Behind it', share: p / 100, display: `${ahead}%`, tone: 'ink' }, { id: 'ahead', label: 'In front of it', share: 1 - p / 100, display: `${100 - ahead}%`, tone: 'quiet' }]}
      label={`Ahead of ${ahead} in every 100 ${among}`} />
    <p className="rc-copy">Ahead of {ahead} in every 100 {among}.</p>
  </>;
  if (!pace) return <>{placement}<div className="rc-empty"><h3 className="rc-h">The finish comparison is available. The pace group is too small.</h3><p className="rc-copy">Choose a broader age or gender comparison to see a pacing profile.</p></div></>;
  const xs = metrics.sections.map(section => section.end);
  const yours = metrics.sections.map(section => paceValue(section.pace, units));
  const median = pace.median.map(v => paceValue(v, units)), lo = pace.q25.map(v => paceValue(v, units)), hi = pace.q75.map(v => paceValue(v, units));
  const axis = paceTicks(Math.min(...yours, ...lo), Math.max(...yours, ...hi), units, 6);
  const grid = axis ? [...new Set([axis.ticks[0], axis.ticks[Math.floor((axis.ticks.length - 1) / 2)], axis.ticks[axis.ticks.length - 1]])] : [];
  const tick = (v: number) => paceLabel(v / paceValue(1, units), units);
  // The chart grammar of the site-ten spec (section 0.5; review round 1, December 19, 2026): the value axis named in
  // words above the plot, three labelled gridlines (their labels at the left on the page's halo, so a line never strikes
  // one through), each series named on the plot instead of a key under it, and this race in ink with a
  // ring at each end (a ring is the reader's own mark; orange is a reading, and this chart states none).
  const end = xs.length - 1, lastX = xs[end];
  // Each name sits where its line is clearest of the other: this race at the section where it is farthest from the
  // median, on its outer side; the group at the section farthest from that one, on the band's far side. Both are kept to
  // the sections from 25K to 35K, clear of the gridline figures at the left edge ("This race" had been printed over
  // "9:00/mi") and of the plot's right edge.
  const middle = [3, 4, 5, 6];
  const own = middle.reduce((best, i) => Math.abs(yours[i] - median[i]) > Math.abs(yours[best] - median[best]) ? i : best, middle[0]);
  const group = middle.reduce((best, i) => Math.abs(i - own) > Math.abs(best - own) ? i : best, middle[0]);
  return <>
    {placement}
    <section className="rc-peer-pacing">
      <h3 className="rc-h">{joinRanges(lateWords(metrics.lateChange, pace.late_change.median))}</h3>
      <p className="rc-copy">{count(pace.n)} finishes from {runnerDuration(pace.from_sec)} to under {runnerDuration(pace.to_sec)} in this same edition.</p>
      <AxisTitle>{units === 'mi' ? 'Pace per mile' : 'Pace per kilometer'}, slower upward</AxisTitle>
      <LineProfile x={xs} xDomain={[5, 42.195]} yDomain={axis ? axis.domain : undefined}
        xTicks={[5, 10, 20, 30, 42.195].map(km => ({ value: km, label: matLabel(km) }))}
        yTicks={grid.map(v => ({ value: v, label: tick(v) }))} gridSide="left" gridMax={3}
        layers={[{ id: 'pace', label: 'Pace', series: [{ id: 'median', values: median, dashed: true }, { id: 'you', values: yours, tone: 'ink' }], band: { lo, hi },
          points: [{ x: xs[0], y: yours[0], kind: 'best' }, { x: lastX, y: yours[end], kind: 'best' }],
          labels: [{ x: xs[own], y: yours[own], text: 'This race', tone: 'ink', priority: 3, prefer: yours[own] >= median[own] ? 'above' : 'below' },
            { x: xs[group], y: (yours[group] >= median[group] ? lo : hi)[group], text: 'Median, middle 50%', tone: 'quiet', priority: 2, prefer: yours[group] >= median[group] ? 'below' : 'above' }] }]}
        label={`Pace by section, higher is slower: this race beside the group median and its middle 50%. ${lateWords(metrics.lateChange, pace.late_change.median)}`}
        height={220} heightMd={260}
        values={<Values id={`rc-peers-${comparison.key}`} caption="This race beside the group" columns={[{ key: 's', label: 'Section' }, { key: 'y', label: 'This race' }, { key: 'm', label: 'Median' }, { key: 'r', label: 'Middle 50%' }]}
          rows={metrics.sections.map((section, i) => [sectionLabel(section.start, section.end), paceLabel(section.pace, units), paceLabel(pace.median[i], units), `${paceLabel(pace.q25[i], units)}–${paceLabel(pace.q75[i], units)}`])} />} />
    </section>
  </>;
}

/**
 * The morning in one sentence, in whole degrees: the start's temperature and how far it moved four hours in ("54°F near
 * the start, 5°F warmer by 13:00"). The readings to a tenth are in the hourly table.
 */
function morning(weather: RunnerWeather, units: UnitSystem) {
  const deg = (c: number, delta = false) => Math.round(units === 'mi' ? c * 1.8 + (delta ? 0 : 32) : c);
  const unit = units === 'mi' ? '°F' : '°C';
  const by = localHour(weather.four_hour);
  const step = deg(Math.abs(weather.warming_c), true);
  const moved = step === 0 ? `about the same by ${by}` : `${step}${unit} ${weather.warming_c > 0 ? 'warmer' : 'cooler'} by ${by}`;
  return `${deg(weather.temp_c)}${unit} near the start, ${moved}.`;
}

function WeatherContext({ weather, units }: { weather: RunnerWeather; units: UnitSystem }) {
  return <section className="rc-weather"><h3 className="rc-h">{morning(weather, units)}</h3>
    <dl className="rc-cells"><div><dt>Relative humidity</dt><dd>{decimal(weather.humidity_pct)}%</dd></div><div><dt>Start-hour wind</dt><dd>{wind(weather.wind_mps, units)}</dd></div></dl>
    <details className="values rc-details"><summary><span>Hourly readings</span><span className="values-glyph" aria-hidden="true" /></summary><p className="rc-note">Scheduled start: {localHour(weather.scheduled_start)} local time. Start-hour observation: {localHour(weather.start_hour)}. Dew point: {temperature(weather.dewpoint_c, units)}.{weather.feels_like_c !== null && <> Apparent temperature: {temperature(weather.feels_like_c, units)}.</>}</p><div className="rc-table-wrap table-wrap" role="region" aria-label="Hourly recorded weather" tabIndex={0}><table className="table"><caption>Local hourly readings</caption><thead><tr><th scope="col">Time</th><th scope="col">Temperature</th><th scope="col">Humidity</th><th scope="col">Wind</th><th scope="col">Preceding-hour precipitation</th></tr></thead><tbody>{weather.hours.map(hour => <tr key={hour.time}><th scope="row">{localHour(hour.time)}</th><td>{temperature(hour.temp_c, units)}</td><td>{hour.humidity_pct === null ? 'Not available' : decimal(hour.humidity_pct) + '%'}</td><td>{hour.wind_mps === null ? 'Not available' : wind(hour.wind_mps, units)}</td><td>{precipitation(hour.precip_mm, units)}</td></tr>)}</tbody></table></div><p className="rc-note">Cloud cover: {weather.cloud_pct === null ? 'not available' : decimal(weather.cloud_pct) + '%'}. Pressure: {weather.pressure_hpa === null ? 'not available' : decimal(weather.pressure_hpa) + ' hPa'}. Wind direction: {weather.wind_dir_deg === null ? 'not available' : decimal(weather.wind_dir_deg, 0) + '°'}.</p></details>
  </section>;
}

/**
 * The route beside this race's pacing: its two totals as the heading, then each section's net climb beside the pace
 * (side by side, never a cause: round 4 cut the "slowest 5K climbs" heading, which read as one).
 */
function TerrainContext({ terrain, metrics, units }: { terrain: RunnerTerrain; metrics: RunnerMetrics; units: UnitSystem }) {
  const max = Math.max(1, ...terrain.sections.map(section => Math.abs(section.net_m)));
  return <section className="rc-terrain"><h3 className="rc-h">{`The route climbs ${elevationLabel(terrain.gain_m, units).replace(' ', '\u00a0')} and descends ${elevationLabel(terrain.loss_m, units).replace(' ', '\u00a0')}.`}</h3>
    <dl className="rc-cells"><div><dt>Climbing</dt><dd>{elevationLabel(terrain.gain_m, units)}</dd></div><div><dt>Descending</dt><dd>{elevationLabel(terrain.loss_m, units)}</dd></div></dl>
    <figure className="viz rc-terrain-figure">
      <div className="rc-terrain-head" aria-hidden="true"><span>Section</span><span>Net climb</span><span>Pace</span></div>
      <ol className="rc-terrain-rows" aria-label="Each section's net climb and the pace">{terrain.sections.map(section => {
        const pace = metrics.sections.find(row => Math.abs(row.start - section.start_km) < 0.0001 && Math.abs(row.end - section.end_km) < 0.0001)?.pace;
        return <li key={section.end_km}><span>{sectionLabel(section.start_km, section.end_km)}</span><span className="rc-terrain-change"><span className="rc-delta-track" aria-hidden="true"><b className={section.net_m > 0 ? 'is-up' : undefined} style={{ left: section.net_m < 0 ? `${50 - 50 * Math.abs(section.net_m) / max}%` : '50%', width: `${Math.max(0.5, 50 * Math.abs(section.net_m) / max)}%` }} /></span><small>{netLabel(section.net_m, units)}</small></span><strong>{pace === undefined ? 'Not available' : paceLabel(pace, units)}</strong></li>;
      })}</ol>
    </figure>
    <details className="values rc-details"><summary><span>Climbing and descending by section</span><span className="values-glyph" aria-hidden="true" /></summary><div className="rc-table-wrap table-wrap" role="region" aria-label="Terrain by section" tabIndex={0}><table className="table"><caption>Course sections</caption><thead><tr><th scope="col">Section</th><th scope="col">Climbing</th><th scope="col">Descending</th><th scope="col">Net change</th></tr></thead><tbody>{terrain.sections.map(section => <tr key={section.end_km}><th scope="row">{sectionLabel(section.start_km, section.end_km)}</th><td>{elevationLabel(section.gain_m, units)}</td><td>{elevationLabel(section.loss_m, units)}</td><td>{elevationLabel(section.net_m, units)}</td></tr>)}</tbody></table></div></details>
  </section>;
}

/**
 * The edition's weather and route. A missing one is a quiet note, not a finding; a route whose profile reads the water
 * under its bridges (`wet`: New York, Dubai; lib/terrain-reading underWater, as the course pages rank no climb there)
 * shows no climb at all.
 */
export function RunnerConditions({ context, metrics, units, wet = false }: { context: RaceInsights; metrics: RunnerMetrics; units: UnitSystem; wet?: boolean }) {
  return <>{context.weather ? <WeatherContext weather={context.weather} units={units} /> : <p className="rc-note">Weather is not available for this edition.</p>}{wet ? null : context.terrain ? <TerrainContext terrain={context.terrain} metrics={metrics} units={units} /> : <p className="rc-note">Terrain is not available for this edition.</p>}</>;
}

type Tab = 'pacing' | 'peers' | 'conditions';
const TABS: { value: Tab; label: string }[] = [{ value: 'pacing', label: 'Pacing' }, { value: 'peers', label: 'Similar runners' }, { value: 'conditions', label: 'Conditions' }];

/**
 * Every selected finish, year by year (December 23, 2026: a select had stood here, and a runner with nine marathons saw
 * one): each a button that brings its race into view, its time over a dot (slower upward) and its year under it, the
 * race in view an open ring. A phone scrolls it sideways, the race in view in sight. `join` draws one runner's finishes
 * as a line. `label` names a race in full for a screen reader; `under` is what tells two years apart (a city, a name).
 */
function FinishStrip({ rows, focus, manifest, join, label, under, onPick }: { rows: MeasuredRace[]; focus: string; manifest: RunnerManifest; join: boolean; label: (row: MeasuredRace) => string; under: (row: MeasuredRace) => string | null; onPick: (key: string) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current, on = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && on) box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
  }, [focus, rows]);
  const times = rows.map(row => row.metrics.finish), low = Math.min(...times), high = Math.max(...times);
  const top = (finish: number) => high > low ? 100 * (high - finish) / (high - low) : 50;
  return <div className="rc-strip"><AxisTitle>Finish times, slower upward</AxisTitle>
    <div className={rows.some(under) ? 'rc-strip-row is-wide' : 'rc-strip-row'} ref={strip} role="group" aria-label="The race in view" style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(var(--col), 8.75rem))` }}>
      {join ? <svg viewBox={`0 0 ${rows.length} 100`} preserveAspectRatio="none" aria-hidden="true"><polyline points={times.map((time, i) => `${i + 0.5},${top(time).toFixed(1)}`).join(' ')} /></svg> : null}
      {rows.map((row, i) => { const sub = under(row); return <button key={row.race.key} type="button" aria-pressed={row.race.key === focus} aria-label={label(row)} style={{ gridColumn: i + 1 }} onClick={() => onPick(row.race.key)}>
        <span>{runnerDuration(row.metrics.finish)}</span><i><b style={{ top: `${top(row.metrics.finish).toFixed(1)}%` }} /></i><span>{manifest.editions[row.race.edition].year}</span>{sub ? <small>{sub}</small> : null}</button>; })}
    </div></div>;
}

/**
 * The selected races' view: with two or more, the strip of their finishes that picks the race in view; that race's answer,
 * its tabs, then with two or more one comparison beat, and the view's one way on, the race report (round 4: the
 * progression card, its sentence and the race table went; the table's numbers are in the comparison's All numbers).
 * `wet` names the cities whose route profile reads the water under a bridge: no climb shows for them.
 */
export default function RunnerContext({ races: selected, manifest, units, copyEditions = NO_COPIES, report, wet = NO_CITIES, years, named = false, onReport }: { races: RunnerRace[]; /** The races are of more than one name: each says its own. */ named?: boolean; manifest: RunnerManifest; units: UnitSystem; copyEditions?: readonly CopyEdition[]; report?: ReportData; wet?: readonly string[]; years?: LinkedYears;
  /** Told of the way out of an open report, which the page draws in its one row of ways back; null once none is open. */
  onReport?: Dispatch<SetStateAction<(() => void) | null>> }) {
  const id = useId();
  // A copy edition repeats another year's field: it is no focus race, comparison, context row or split-check link.
  const races = useMemo(() => selected.filter(race => !isCopyEdition(manifest.editions[race.edition], copyEditions)), [selected, manifest, copyEditions]);
  const valid = useMemo(() => races.flatMap(race => { const metrics = runnerMetrics(race); return metrics ? [{ race, metrics }] : []; }).sort((a, b) => manifest.editions[a.race.edition].year - manifest.editions[b.race.edition].year || a.race.id - b.race.id), [races, manifest]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('pacing');
  const [groupState, setGroupState] = useState<{ race: string; key: ComparisonKey } | null>(null);
  const [contexts, setContexts] = useState<Record<string, RaceInsights>>({});
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState('');
  const [retry, setRetry] = useState(0);
  // The race whose report is open; another focus race closes it. Only a press moves focus into the report: coming back
  // to that focus race shows it again where it was.
  const [reportFor, setReportFor] = useState<string | null>(null);
  const [reportPressed, setReportPressed] = useState(false);
  // "Save image" in the record's share row opens the report on its share sheet (components/runner/RaceShare.tsx).
  const [shareAsked, setShareAsked] = useState(false);
  // Opening the report shows the page's top, the way back over the runner's name; closing it returns to the analysis's
  // top, which takes focus (the button pressed has gone).
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!reportPressed) return;
    // Nothing is returned: newer browsers' scrollTo gives a promise, which React would call as this effect's cleanup.
    if (reportFor !== null) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else {
      sectionRef.current?.scrollIntoView({ block: 'start' });
      sectionRef.current?.focus({ preventScroll: true });
    }
  }, [reportFor, reportPressed]);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setFailure(''); setContexts({});
    loadRaceInsights(races, manifest, controller.signal).then(data => { if (!controller.signal.aborted) { setContexts(data); setLoading(false); } }).catch(error => { if (!controller.signal.aborted) { setFailure(loadErrorText(error, 'Race context could not load. Try again.')); setLoading(false); } });
    return () => controller.abort();
  }, [races, manifest, retry]);
  const focus = valid.find(row => row.race.key === focusId) || valid[valid.length - 1];
  const reporting = reportFor !== null && reportFor === focus?.race.key;
  useEffect(() => {
    onReport?.(() => reporting ? () => setReportFor(null) : null);
    return () => onReport?.(null);
  }, [reporting, onReport]);
  if (!focus) return null;
  const context = contexts[focus.race.key];
  // The peers open on every eligible finish in the edition, the group the race report places this race in, so the two
  // say one placement; the select narrows it.
  const selectedGroup = groupState?.race === focus.race.key ? groupState.key : 'all';
  const comparison = context?.comparisons[selectedGroup];
  const age = runnerAgeBand(focus.race.age), gender = runnerGender(focus.race.sex);
  // Only the groups this record can be placed in are choices (review round 1, December 19, 2026: the select listed
  // "Usable exact age unavailable" and "Age and gender comparison unavailable" as disabled options); what the record
  // lacks is one quiet line under the select. "Everyone" is every eligible finish in the edition, as before.
  const groupOptions: { key: ComparisonKey; label: string }[] = [
    { key: 'all', label: 'Everyone' },
    ...(gender ? [{ key: 'gender' as const, label: gender }] : []),
    ...(age ? [{ key: 'age' as const, label: `Ages ${age.replace('-', '–')}` }] : []),
    ...(age && gender ? [{ key: 'age_gender' as const, label: `${gender}, ages ${age.replace('-', '–')}` }] : []),
  ];
  const lacks = [gender ? null : 'gender', age ? null : focus.race.age === null ? 'age' : 'usable age'].filter(Boolean);
  const groupNote = !lacks.length ? null : `No ${lacks.join(' or ')} on this record, so no ${lacks.length === 2 ? 'gender or age-group' : gender ? 'age-group' : 'gender'} comparison.`;
  const others = valid.filter(row => row.race.key !== focus.race.key);
  const reference = others.find(row => row.race.key === referenceId) || others.find(row => manifest.editions[row.race.edition].city === manifest.editions[focus.race.edition].city) || others[0];
  const unavailable = <>{loading && <p className="rc-copy" role="status">Loading this edition’s comparisons and conditions…</p>}{failure && <div className="runner-error" role="alert"><p>{failure}</p><button type="button" className="btn btn-secondary is-compact" onClick={() => setRetry(value => value + 1)}>Try again</button></div>}{!loading && !failure && !context && <p className="rc-copy rc-none">No comparison is available for this edition.</p>}</>;
  const edition = manifest.editions[focus.race.edition];
  const wetFocus = wet.includes(edition.city);
  const reportTimes = report ? wholeSeconds(focus.metrics) : null;
  // The split check with these times is in the report's share sheet, the view's one way on.
  const splitHref = splitCheckHref(focus.metrics.sections.map(section => section.cumulative), edition.city);
  // The report's own link for this record, as its share sheet copies it (reportLink in lib/report-shared.ts): the nine
  // mat times, the course and the handoff marker; never a name, a record number or a year.
  const recordHref = reportTimes ? reportHref(reportTimes, edition.city) : null;
  const recordLink = recordHref ? runnerHandoffHref(recordHref) : null;
  const showReport = reporting && report && reportTimes && focus.race.counted;
  // A race is named by its edition and finish, and its runner where the races are of more than one name; the record
  // number is added only where two races would read the same.
  const raceName = ({ race, metrics }: MeasuredRace) => `${titleFor(race, manifest)} · ${runnerDuration(metrics.finish)}${named ? ` · ${displayName(race.name)}` : ''}`;
  const cities = new Set(valid.map(row => manifest.editions[row.race.edition].city)).size > 1;
  const optionText = (row: MeasuredRace, rows: MeasuredRace[]) => rows.filter(other => raceName(other) === raceName(row)).length > 1 ? `${raceName(row)} · record ${row.race.key}` : raceName(row);
  // With the race report open it takes the view's place, whole (its card carries the finish, the sentence and the mats):
  // its way back is in the page's one row (RunnerSearch), at the width /report gives it.
  return <section ref={sectionRef} tabIndex={-1} className={`runner-context ph-no-capture${showReport ? ' report-wide' : ''}`} aria-labelledby={`${id}-${showReport ? 'report-title' : 'title'}`}>
    {showReport ? null : <>
    {valid.length > 1 ? <FinishStrip rows={valid} focus={focus.race.key} manifest={manifest} join={!named} label={row => optionText(row, valid)}
      under={row => [cities ? manifest.editions[row.race.edition].city : null, named ? displayName(row.race.name).split(' · ')[0] : null].filter(Boolean).join(', ') || null}
      onPick={key => { setReportPressed(false); setFocusId(key); }} /> : null}
    {/* The answer, as the race report opens (review round 1, December 19, 2026: the finish sat inside a serif heading of
        the weight of everything under it, and the two surfaces read as two products): on night, the race as the kicker,
        the finish as the figure, one serif sentence with the verdict, then the edition's labels. One heading: the race
        in view and its finish. The sentence's italic is orange whichever way the verdict went, as on the report. From 900 px
        the panel stays at the left while its tabs and sections read at the right. */}
    <header className="rc-heading rc-hero night">
      <h2 id={`${id}-title`} className="rc-hero-title"><span className="rc-hero-race">{titleFor(focus.race, manifest)}{named ? ` · ${displayName(focus.race.name)}` : ''}</span><span className="sr-only">, </span><BigNumber value={runnerDuration(focus.metrics.finish)} sr={runnerDuration(focus.metrics.finish)} size="l" /><span className="rc-hero-average"><span className="sr-only">, </span>average {paceLabel(focus.metrics.pace, units)}</span></h2>
      <p className="rc-hero-sentence">{verdictSentence(focus.metrics, phrase => <em>{phrase}</em>)}</p>
      {/* Every race in view shows its edition's tier (D16); a race of an edition that is not counted keeps its own pacing and is compared with no one (R4). */}
      <p className="rc-labels"><EditionLabels edition={edition} link /></p>
      {focus.race.counted ? null : <p className="rc-copy rc-own">{RECORD_OFFER_WORDS.own_pacing}: this race is compared with no other finishes.</p>}</header></>}
    <div className="rc-body">
    {showReport ? null : <>
    {focus.race.counted ? <Segmented className="rc-tabs" label="Race detail view" options={TABS} value={tab} onChange={setTab} block /> : null}
    <div className="rc-panel" id={`${id}-panel`}>
      {(tab === 'pacing' || !focus.race.counted) && <PacingReadings {...focus} manifest={manifest} units={units} heading={false} />}
      {tab === 'peers' && focus.race.counted && <><label className="rc-group-control" htmlFor={`${id}-group`}>Compare with runners in this edition<select id={`${id}-group`} className="select" value={selectedGroup} onChange={event => setGroupState({ race: focus.race.key, key: event.target.value as ComparisonKey })}>{groupOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select>{groupNote ? <span className="rc-group-note">{groupNote}</span> : null}</label>{unavailable}{context && (comparison ? <RunnerPeerComparison comparison={comparison} metrics={focus.metrics} units={units} edition={titleFor(focus.race, manifest)} /> : <div className="rc-empty"><h3 className="rc-h">This group is too small for a reliable comparison.</h3><p className="rc-copy">The recorded pacing is under “Pacing.”</p>{selectedGroup !== 'all' && <button type="button" className="btn btn-secondary is-compact" onClick={() => setGroupState({ race: focus.race.key, key: 'all' })}>Compare with everyone</button>}</div>)}</>}
      {tab === 'conditions' && focus.race.counted && <>{unavailable}{context && <RunnerConditions context={context} metrics={focus.metrics} units={units} wet={wetFocus} />}</>}
    </div>
    {reference && <section className="rc-multi" aria-labelledby={`${id}-comparison-title`}>
      <SectionComparison focus={focus} reference={reference} manifest={manifest} id={`${id}-comparison-title`} />
      {others.length > 1 ? <label className="rc-focus" htmlFor={`${id}-reference`}>Compared with<select id={`${id}-reference`} className="select" value={reference.race.key} onChange={event => setReferenceId(event.target.value)}>{others.map(row => <option key={row.race.key} value={row.race.key}>{optionText(row, others)}</option>)}</select></label> : null}
      <Values id={`${id}-races`} caption="The selected races side by side" count={valid.length}>
        <table className="table"><thead><tr><th scope="col">Race</th><th scope="col">Finish</th><th scope="col">Average pace</th><th scope="col">From 30K, against 5–20K</th><th scope="col">Ahead of, in every 100</th><th scope="col">Start temperature</th><th scope="col">Humidity</th><th scope="col">Wind</th><th scope="col">Start-hour precipitation</th><th scope="col">Climbing</th></tr></thead><tbody>{valid.map(({ race, metrics }) => {
          const data = loading || failure ? undefined : contexts[race.key], demographic = data?.comparisons[defaultGroup(race)];
          const none = loading ? '…' : 'Not available';
          return <tr key={race.key}><th scope="row">{titleFor(race, manifest)}</th><td>{runnerDuration(metrics.finish)}</td><td>{paceLabel(metrics.pace, units)}</td><td>{signed(metrics.lateChange)}</td><td>{demographic ? <>{Math.floor(demographic.percentile)}<small>{demographic.label}</small></> : none}</td><td>{data?.weather ? temperature(data.weather.temp_c, units) : none}</td><td>{data?.weather ? decimal(data.weather.humidity_pct) + '%' : none}</td><td>{data?.weather ? wind(data.weather.wind_mps, units) : none}</td><td>{data?.weather ? precipitation(data.weather.precip_mm, units) : none}</td><td>{data?.terrain && !wet.includes(manifest.editions[race.edition].city) ? elevationLabel(data.terrain.gain_m, units) : none}</td></tr>;
        })}</tbody></table>
      </Values>
    </section>}
    </>}
    {report && reportTimes && focus.race.counted && <section className="rc-report" aria-labelledby={`${id}-report-title`}>
      <h3 id={`${id}-report-title`} className={showReport ? 'sr-only' : 'rc-h'}>{titleFor(focus.race, manifest)} on one page, to print or share.</h3>
      {/* Marked for section_viewed: the section tracker watches sections that join the page after it first looked. */}
      {showReport
        ? <div data-track-section="report"><Suspense fallback={<p className="rc-copy" role="status">Loading the race report…</p>}><RaceReport times={reportTimes} course={courseSlug(edition.city)} gender="all" data={report} level={3}
          record={{ edition: { city: edition.city, year: edition.year, tier: TIERS[edition.tier] }, year: linkedYearOf(years, edition.city, edition.year), context: context && wetFocus ? { ...context, terrain: null } : context ?? null, error: failure || null, lateChange: focus.metrics.lateChange }} focusOnOpen={reportPressed && !shareAsked} openShare={shareAsked} onward={splitHref ? runnerHandoffHref(splitHref) : null} /></Suspense></div>
        : <><button type="button" className="btn btn-secondary" onClick={() => { setShareAsked(false); setReportPressed(true); setReportFor(focus.race.key); }}>Make a race report</button>
          <RaceShare link={recordLink} onImage={() => { setShareAsked(true); setReportPressed(true); setReportFor(focus.race.key); }} /></>}
    </section>}
    </div>
  </section>;
}
