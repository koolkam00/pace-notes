'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { UnitLink as Link, useUnits } from '@/components/UnitsProvider';
import { usePrint } from '@/components/share/usePrint';
import { Choice, ShareBar } from '@/components/tools/ui';
import TimeField from '@/components/tools/TimeField';
import Values from '@/components/ui/Values';
import Arrow from '@/components/ui/Arrow';
import { useQueryState } from '@/components/tools/useQueryState';
import { DISTANCES, HALF_KM, MARATHON_KM, SPLIT_KM, kmh, mph, paceChart, paceFrom, perKm, perUnit, splitTable, unitKm, type SplitInterval } from '@/lib/tools/pace';
import { formatDuration, formatHM, readTime, roundRange, type TimeRange } from '@/lib/tools/time';
import { planHref } from '@/lib/tools/links';
import { KM_PER_MILE, type UnitSystem } from '@/lib/units';

type Field = 'distance' | 'time' | 'pace';

const fmtDistance = (km: number, units: UnitSystem) => {
  const v = units === 'mi' ? km / KM_PER_MILE : km;
  // One decimal, as distances read everywhere on the site; two below one unit, so 400 m rows stay distinct (0.25 mi).
  return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: v < 1 ? 2 : 1 }).format(v)} ${units}`;
};
const fmtPace = (secondsPerKm: number, units: UnitSystem) => `${formatDuration(perUnit(secondsPerKm, units))}/${units}`;
const INTERVALS: { value: SplitInterval; label: string }[] = [
  { value: '400m', label: '400 m' }, { value: 'quarter', label: '¼ mi' }, { value: 'km', label: 'Every km' }, { value: 'mi', label: 'Every mile' }, { value: '5k', label: 'Every 5K' },
];
/** The splits offered as buttons; 400 m and ¼ mi rows stay readable from a link that asks for them. */
const SHOWN_INTERVALS: SplitInterval[] = ['5k', 'mi', 'km'];
const DIFFS = [-300, -180, -120, -60, 0, 60, 120, 180, 300];
const DEFAULTS = { view: 'calc', d: 'marathon', km: '', t: '4:00:00', p: '', solve: 'pace', split: '', diff: '0' };

/* Custom distances: plain decimals only, from 0.1 to 1,000 km, so a typed value or a shared link cannot build a table of many thousands of rows. */
const MIN_KM = 0.1;
const MAX_KM = 1000;
/** Split tables never pass this many rows: shorter intervals are offered only while they fit. */
const MAX_ROWS = 500;
/**
 * The paces the calculator reads, per mile or kilometre: from a sprinter's (a 400 m lap at 1:30/km is 36 seconds) to a slow
 * walk. Round in each unit, so the message can name them. A time is checked against the same paces over its distance, so
 * no pair of fields can give 94,000 mph or a 30-hour marathon.
 */
const calcPace = (units: UnitSystem): TimeRange => (units === 'mi' ? { context: 'pace', min: 150, max: 1920 } : { context: 'pace', min: 90, max: 1200 });
/** With no distance to check it against (the distance is the value worked out): any time from 10 seconds to 99:59:59. */
const ANY_TIME: TimeRange = { context: 'long', min: 10, max: 359999 };
/** The times a distance (in the visitor's units) can take at those paces; hours first from 15 km, minutes first below. */
const timeRange = (km: number, units: UnitSystem): TimeRange => {
  const pace = calcPace(units);
  const d = km / unitKm(units);
  return roundRange({ context: km >= 15 ? 'long' : 'short', min: Math.max(1, d * pace.min), max: d * pace.max });
};
const PLAIN_DECIMAL = /^\d*[.,]?\d*$/;
type DistanceCheck = { km: number | null; problem: 'format' | 'range' | 'incomplete' | null };
/**
 * Read a plain decimal ("26.2", "26,2", ".5") typed in units of `unitLengthKm`, as km rounded to 6 places. Exponents ("1e3"), signs and units are refused.
 * Six places keep the URL free of float noise (13.1 mi is km=21.082406) while whole and quarter miles stay exact (2 mi = 3.218688 km),
 * so a typed distance never lands a hair past a split mark and adds a sliver row.
 */
function readDistance(text: string, unitLengthKm: number): DistanceCheck {
  const t = text.trim();
  if (!t) return { km: null, problem: null };
  if (!PLAIN_DECIMAL.test(t)) return { km: null, problem: 'format' };
  const n = Number(t.replace(',', '.'));
  // ".", "0" and "0." are on the way to a number such as 0.5.
  if (!(n > 0)) return { km: null, problem: 'incomplete' };
  const km = Math.round(n * unitLengthKm * 1e6) / 1e6;
  return km >= MIN_KM && km <= MAX_KM ? { km, problem: null } : { km: null, problem: 'range' };
}
const rangeMessage = (units: UnitSystem) => (units === 'mi' ? 'Type a distance from 0.1 km (0.06 mi) to 621 mi.' : 'Type a distance from 0.1 to 1,000 km.');
const solvedMessage = (km: number, units: UnitSystem) => `That time and pace give ${fmtDistance(km, units)}; the calculator covers ${units === 'mi' ? '0.1 km (0.06 mi) to 621 mi' : '0.1 to 1,000 km'}.`;
const formatMessage = (units: UnitSystem) => `Type the distance as a plain number, such as ${units === 'mi' ? '13.1' : '21.1'}.`;

/** A value that follows `value` once it has stopped changing for `ms` (keeps the status line from announcing every keystroke). */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * `halfRange`: the half times (seconds, whole minutes) the predictor's half panel covers, or null when the half data is not in
 * this build. A half time inside it hands on to the predictor, where the marathons after that half are.
 */
export default function PaceCalculator({ halfRange = null }: { halfRange?: [number, number] | null }) {
  const { units } = useUnits();
  const [q, setQ] = useQueryState(DEFAULTS);
  // The chart's fastest pace, in the units it was chosen in: the units are read after the first paint, and can change.
  const [chart, setChart] = useState<{ units: UnitSystem; from: number } | null>(null);
  const chartFrom = chart?.units === units ? chart.from : units === 'mi' ? 300 : 180;
  // The visitor changed an input on this page (hides the example note and lets the status line speak).
  const [touched, setTouched] = useState(false);
  // The custom distance as typed, kept while it is incomplete ("26.", "0.") or invalid; null shows the stored distance.
  const [distText, setDistText] = useState<string | null>(null);
  const [distBlurred, setDistBlurred] = useState(false);
  const distId = useId();
  useEffect(() => { setDistText(null); }, [units]);

  const preset = DISTANCES.find((d) => d.key === q.d);
  const stored = readDistance(q.km, 1);
  const distCheck = distText !== null ? readDistance(distText, unitKm(units)) : stored;
  const shownDistance = distText ?? (stored.km !== null ? String(Math.round((stored.km / unitKm(units)) * 1000) / 1000) : q.km);
  const distProblem = preset ? null
    : distCheck.problem === 'format' ? formatMessage(units)
    : distCheck.problem === 'range' || (distCheck.problem === 'incomplete' && (distText === null || distBlurred)) ? rangeMessage(units)
    : null;
  const distanceKm = preset ? preset.km : stored.km;
  const solve = (['distance', 'time', 'pace'].includes(q.solve) ? q.solve : 'pace') as Field;
  // Each field has its own range and says so itself: a pace from calcPace, a time from the same paces over the distance.
  const paceField = calcPace(units);
  const timeField = solve !== 'distance' && distanceKm ? timeRange(distanceKm, units) : ANY_TIME;
  const timeS = q.t ? readTime(q.t, timeField).seconds : null;
  const paceUnitS = q.p ? readTime(q.p, paceField).seconds : null;

  // The field being solved is derived from the other two.
  let km = distanceKm;
  let seconds = timeS;
  let paceKm = paceUnitS !== null ? perKm(paceUnitS, units) : null;
  if (solve === 'pace' && km && seconds) paceKm = paceFrom(seconds, km);
  if (solve === 'time' && km && paceKm) seconds = paceKm * km;
  if (solve === 'distance' && seconds && paceKm) km = seconds / paceKm;
  // A solved distance obeys the same limits as a typed one.
  const solvedOutOfRange = solve === 'distance' && km !== null && km > 0 && (km < MIN_KM || km > MAX_KM);
  const ready = !solvedOutOfRange && km !== null && seconds !== null && paceKm !== null && km > 0 && seconds > 0 && paceKm > 0;

  // Timing-mat splits by default, the checkpoints race trackers show.
  const requested = (INTERVALS.some((o) => o.value === q.split) ? q.split : '5k') as SplitInterval;
  const fits = (v: SplitInterval) => !ready || km! / SPLIT_KM[v] <= MAX_ROWS;
  const intervalOptions = INTERVALS.filter((o) => fits(o.value));
  const shownIntervals = intervalOptions.filter((o) => SHOWN_INTERVALS.includes(o.value) || o.value === q.split).sort((a, b) => SPLIT_KM[b.value] - SPLIT_KM[a.value]);
  // A distance too long for the chosen interval uses the next longer one that fits (5 km rows always fit up to 1,000 km).
  const interval = fits(requested) ? requested : (intervalOptions.find((o) => SPLIT_KM[o.value] >= SPLIT_KM[requested])?.value ?? '5k');
  const diff = DIFFS.includes(Number(q.diff)) ? Number(q.diff) : 0;
  const rows = useMemo(() => (ready ? splitTable(seconds!, km!, interval, diff) : []), [ready, seconds, km, interval, diff]);
  const others = DISTANCES.filter((d) => Math.abs(d.km - (km ?? 0)) > 0.01 && !rows.some((r) => Math.abs(r.km - d.km) < 0.01));
  const isMarathon = km !== null && Math.abs(km - MARATHON_KM) < 1e-6;

  const edit = (field: Field, patch: Partial<typeof q>) => {
    // Editing a field makes the oldest-edited of the other two the one we solve for.
    const keep = solve === field ? (field === 'pace' ? 'time' : 'pace') : solve;
    setTouched(true);
    setQ({ ...patch, solve: keep });
  };
  const pickDistance = (patch: Partial<typeof q>) => { setDistText(null); setDistBlurred(false); edit('distance', patch); };

  // Cross-tool goals are whole minutes: the minute at or below the time shown (whole seconds), as H:MM.
  const shownSeconds = ready ? Math.round(seconds!) : null;
  const goalMinutes = shownSeconds !== null && isMarathon ? Math.floor(shownSeconds / 60) : null;
  // A half time (the "Half marathon" preset) inside the half panel's range: the predictor shows the marathons after it.
  const halfMinute = shownSeconds !== null && preset?.key === 'half' && solve !== 'distance' ? Math.round(shownSeconds / 60) * 60 : null;
  const halfHandoff = halfMinute !== null && halfRange !== null && halfMinute >= halfRange[0] && halfMinute <= halfRange[1];

  const planner = goalMinutes === null ? null : planHref(undefined, goalMinutes);
  const door = planner ? { href: planner, title: `Plan a race at ${formatHM(goalMinutes! * 60)}` }
    : halfHandoff ? { href: `/tools/predictor?d=half&t=${formatDuration(shownSeconds!, true)}`, title: `Predict a marathon from a ${formatHM(Math.floor(shownSeconds! / 60) * 60)} half` }
      : null;

  const speedText = ready ? (units === 'mi' ? `${mph(paceKm!).toFixed(1)} mph` : `${kmh(paceKm!).toFixed(1)} km/h`) : '';
  const status = ready
    ? `${preset && solve !== 'distance' ? preset.label : fmtDistance(km!, units)} in ${formatDuration(seconds!, seconds! >= 3600)}: ${formatDuration(perUnit(paceKm!, units))} per ${units === 'mi' ? 'mile' : 'km'}, ${speedText}.`
    : solvedOutOfRange ? solvedMessage(km!, units)
    : distProblem ?? 'Enter two of distance, time and pace to see splits.';
  const settledStatus = useSettled(touched ? status : '', 700);

  return (
    <>
      <p className="sr-only" role="status">{settledStatus}</p>
      <div className="tool-tabs no-print" data-tool-controls>
        <Choice label="View" value={q.view} onChange={(v) => setQ({ view: v })} options={[{ value: 'calc', label: 'Calculator' }, { value: 'chart', label: 'Pace chart' }]} />
      </div>
      {q.view === 'chart' ? <PaceChart units={units} from={chartFrom} setFrom={(from) => setChart({ units, from })} /> : (
        <div className="tool-workspace">
          <form className="tool-inputs" onSubmit={(e) => e.preventDefault()} aria-label="Pace calculator inputs">
            <h2>Any two of three</h2>
            <div className="tool-field">
              <span className="tool-label" id="dist-label">Distance{solve === 'distance' ? ' (solved)' : ''}</span>
              <div className="tool-presets" role="group" aria-labelledby="dist-label">
                {DISTANCES.map((d) => (
                  <button key={d.key} type="button" aria-pressed={q.d === d.key} onClick={() => pickDistance({ d: d.key, km: '' })}>{d.label}</button>
                ))}
                <button type="button" aria-pressed={!preset} onClick={() => pickDistance({ d: 'custom', km: q.km || String(Math.round((km ?? 10) * 1e6) / 1e6) })}>Other</button>
              </div>
              {!preset ? (
                <>
                  <div className="tool-inline">
                    <input id={distId} aria-label={`Custom distance in ${units}`} inputMode="decimal" autoComplete="off" spellCheck={false} value={shownDistance}
                      aria-invalid={distProblem ? true : undefined} aria-describedby={distProblem ? `${distId}-hint` : undefined}
                      onChange={(e) => {
                        const text = e.target.value;
                        const read = readDistance(text, unitKm(units));
                        setDistText(text);
                        setDistBlurred(false);
                        edit('distance', { d: 'custom', km: read.km === null ? '' : String(read.km) });
                      }}
                      onBlur={() => setDistBlurred(true)} />
                    <span>{units}</span>
                  </div>
                  {distProblem ? <p className="tool-field-hint is-error" id={`${distId}-hint`}>{distProblem}</p> : null}
                </>
              ) : null}
            </div>
            {/* The solved box holds the third value, and typing in it makes it one of the two. */}
            <TimeField label={`Time${solve === 'time' ? ' (solved)' : ''}`} big solved={solve === 'time'} {...timeField} step={timeField.context === 'short' ? 10 : 60} stepNames={timeField.context === 'short' ? ['Ten seconds quicker', 'Ten seconds slower'] : ['One minute quicker', 'One minute slower']} stepStart={4 * 3600}
              value={solve === 'time' ? (ready ? Math.round(seconds!) : null) : timeS} rejected={solve === 'time' ? '' : q.t}
              onChange={(s) => { if (s !== null) edit('time', { t: formatDuration(s, true) }); }}
              format={(s) => formatDuration(s, true)} formatRange={(s) => formatDuration(s, s >= 3600)} result="splits"
              hint={timeField.context === 'short' ? 'Type 2230 or 22:30' : 'Type 345 or 3:59:30'} placeholder="4:00:00" />
            <TimeField label={`Pace per ${units === 'mi' ? 'mile' : 'kilometer'}${solve === 'pace' ? ' (solved)' : ''}`} solved={solve === 'pace'} {...paceField}
              value={solve === 'pace' ? (ready ? Math.round(perUnit(paceKm!, units)) : null) : paceUnitS} rejected={solve === 'pace' ? '' : q.p}
              onChange={(s) => { if (s !== null) edit('pace', { p: formatDuration(s) }); }} result="splits"
              hint={units === 'mi' ? 'Type 8:45 or 845' : 'Type 5:30 or 530'} placeholder={units === 'mi' ? '8:00' : '5:00'} />
            {ready ? null : <p className="tool-empty">{solvedOutOfRange ? solvedMessage(km!, units) : 'Enter two of distance, time and pace to see splits.'}</p>}
          </form>

          {/* The three fields, then the answer (December 23, 2026, review round 4: on a phone the pace field stood under the
              card, though "any two of three" asks for it first): the third value of the two typed, on the night card with
              the pace in the other unit and the treadmill speed. */}
          <div className="tool-results tool-answer">
            {ready ? (
              <section className="tool-reading night pace-calculator-headline" aria-labelledby="pace-calculator-title">
                <div className="tool-reading-head">
                  <p className="tool-reading-kicker">{solve === 'distance'
                    ? `${formatDuration(seconds!, seconds! >= 3600)} at ${fmtPace(paceKm!, units)}`
                    : `${preset ? preset.label : fmtDistance(km!, units)} ${solve === 'pace' ? `in ${formatDuration(seconds!, seconds! >= 3600)}` : `at ${fmtPace(paceKm!, units)}`}`}</p>
                  <h2 className="tool-reading-figure" id="pace-calculator-title">
                    {solve === 'distance' ? fmtDistance(km!, units) : solve === 'time' ? formatDuration(Math.round(seconds!), seconds! >= 3599.5) : formatDuration(Math.round(perUnit(paceKm!, units)))}
                    <small>{solve === 'pace' ? `per ${units === 'mi' ? 'mile' : 'km'} · ` : solve === 'time' ? 'finish · ' : ''}{solve === 'pace' ? fmtPace(paceKm!, units === 'mi' ? 'km' : 'mi') : fmtPace(paceKm!, units)} · {speedText}</small>
                  </h2>
                </div>
              </section>
            ) : null}
          </div>

          <div className="tool-results">
            {ready ? (
              <>
                <section className="tool-panel pace-calculator-splits" aria-labelledby="pace-calculator-splits-title">
                  <header className="tool-panel-head">
                    <h2 className="tool-panel-title" id="pace-calculator-splits-title">{diff ? `Splits, second half ${diff < 0 ? 'faster' : 'slower'} by ${Math.abs(diff) / 60} min` : 'Splits at an even pace'}</h2>
                  </header>
                  {/* One control on the beat: the split length. A faster or slower second half folds away below the splits. */}
                  <div className="pace-calculator-controls no-print">
                    <Choice label="Split every" small value={interval} onChange={(v) => setQ({ split: v })} options={shownIntervals} />
                  </div>
                  {intervalOptions.length < INTERVALS.length ? <p className="tool-note no-print">Shorter splits are not offered for {fmtDistance(km!, units)}: they would need more than {MAX_ROWS} rows.</p> : null}
                  {/* The race plan's ruled rows (December 23, 2026, review round 4: a grid of cells here and a table there were
                      two designs for one list). The pace column appears only when the halves differ; at an even pace the
                      card's figure is every row's. */}
                  <table className="plan-splits-table pace-calculator-table">
                    <caption className="sr-only">Elapsed time at each split{diff ? '' : ' at an even pace'}</caption>
                    <thead><tr><th scope="col">Distance</th>{diff ? <th scope="col">Pace</th> : null}<th scope="col">Clock</th></tr></thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={r.km} className={r.finish ? 'is-finish' : undefined}>
                          <th scope="row">{r.finish ? 'Finish' : r.halfway && r.km === HALF_KM ? 'Half' : r.mat ? `${r.km}K` : fmtDistance(r.km, units)}{units === 'mi' && (r.mat || ((r.halfway || r.finish) && rows.some((x) => x.mat))) ? <small>{(r.km / KM_PER_MILE).toFixed(1)} mi</small> : null}</th>
                          {diff ? <td className="is-pace">{fmtPace(r.split / (r.km - (rows[i - 1]?.km ?? 0)), units)}</td> : null}
                          <td className="is-clock">{formatDuration(r.elapsed, r.elapsed >= 3599.5)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <details className="tool-more pace-calculator-more no-print" open={diff !== 0 || undefined}>
                    <summary>A faster or slower second half</summary>
                    <div className="tool-more-body">
                      <div className="tool-field pace-calculator-diff">
                        <label htmlFor="pace-calculator-diff">Second half</label>
                        <select id="pace-calculator-diff" value={String(diff)} onChange={(e) => setQ({ diff: e.target.value })}>
                          {DIFFS.map((v) => <option key={v} value={v}>{v === 0 ? 'Even' : `${v < 0 ? 'Faster' : 'Slower'} by ${Math.abs(v) / 60} min`}</option>)}
                        </select>
                      </div>
                    </div>
                  </details>
                  <Values id="pace-calculator-watch" label="If your watch reads long" caption={`The average pace it shows for ${formatDuration(seconds!, true)}`}>
                    <table className="table">
                      <thead><tr><th scope="col">Watch reads</th><th scope="col">Average it shows</th></tr></thead>
                      <tbody>
                        {[0, 0.005, 0.01, 0.015, 0.02].map((o) => (
                          <tr key={o} className={o === 0 ? 'is-reading' : undefined}>
                            <th scope="row">{fmtDistance(km! * (1 + o), units)}{o ? ` (+${(o * 100).toFixed(1)}%)` : ' (exact)'}</th>
                            <td>{fmtPace(seconds! / (km! * (1 + o)), units)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Values>
                </section>
                <ShareBar print />

                {/* Only the distances the splits above do not already give, and never the distance typed: a block for
                    two or more, else just the pointer to the predictor. */}
                {others.length >= 2 ? (
                  <section className="tool-panel pace-calculator-others" aria-labelledby="pace-calculator-others-title">
                    <header className="tool-panel-head">
                      <h2 className="tool-panel-title" id="pace-calculator-others-title">{fmtPace(paceKm!, units)} at other distances</h2>
                    </header>
                    <dl className="tool-cells pace-calculator-distances">
                      {others.map((d) => <div key={d.key}><dt>{d.label}</dt><dd>{formatDuration(paceKm! * d.km, paceKm! * d.km >= 3599.5)}</dd></div>)}
                    </dl>
                    <p className="tool-note">Not a predicted race time.</p>
                  </section>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      )}
      {/* Where the time goes next, on the page's end: the ruled row every page's way on is (next-card.css), over the All
          tools strip (December 23, 2026: it was a row of its own form under a label). A marathon time opens the planner, a
          half time the predictor. It carries the visitor's time, so it is a left-out region (rule 18). */}
      {q.view !== 'chart' && door ? (
        <nav className="tool-results pace-calculator-door no-print" aria-label="With this time">
          <Link className="next-door" href={door.href}><span className="next-door-title">{door.title}</span><Arrow /></Link>
        </nav>
      ) : null}
    </>
  );
}

function PaceChart({ units, from, setFrom }: { units: UnitSystem; from: number; setFrom: (v: number) => void }) {
  const step = 5;
  const to = from + (units === 'mi' ? 600 : 360);
  const rows = paceChart(from, to, step, units);
  const { print, blocked } = usePrint();
  return (
    <section className="tool-panel panel-plain pace-chart" data-tool-controls aria-labelledby="pace-chart-title">
      <header className="tool-panel-head">
        <h2 className="tool-panel-title" id="pace-chart-title">Finish times from {formatDuration(from)} to {formatDuration(to)} per {units === 'mi' ? 'mile' : 'kilometer'}</h2>
        <p className="tool-panel-meta no-print">Know your goal instead? The <Link href="/tools/marathon-pace-chart">marathon</Link> and <Link href="/tools/half-marathon-pace-chart">half marathon</Link> pace charts list every goal.</p>
      </header>
      <div className="tool-share no-print">
        <button type="button" className="btn btn-secondary is-compact" onClick={() => setFrom(Math.max(units === 'mi' ? 240 : 150, from - (units === 'mi' ? 300 : 180)))}>Faster paces</button>
        <button type="button" className="btn btn-secondary is-compact" onClick={() => setFrom(Math.min(units === 'mi' ? 1200 : 750, from + (units === 'mi' ? 300 : 180)))}>Slower paces</button>
        <button type="button" className="btn btn-secondary is-compact" data-not-edit onClick={() => void print()}>Print chart</button>
      </div>
      {blocked}
      <div className="tool-table-wrap pace-chart-wrap" role="region" aria-label="Pace chart" tabIndex={0}>
        <table className="tool-table pace-chart-table">
          <thead><tr><th scope="col">Pace /{units}</th><th scope="col">/{units === 'mi' ? 'km' : 'mi'}</th>{DISTANCES.map((d) => <th key={d.key} scope="col">{d.label}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.perUnit} className={r.perUnit % 60 === 0 ? 'is-key' : undefined}>
                <th scope="row">{formatDuration(r.perUnit)}</th>
                <td>{formatDuration(units === 'mi' ? r.perKm : r.perKm * KM_PER_MILE)}</td>
                {DISTANCES.map((d) => <td key={d.key}>{formatDuration(r.times[d.key], r.times[d.key] >= 3600)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
