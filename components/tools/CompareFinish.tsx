'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { EvidenceTag } from '@/components/tools/EvidenceTag';
import GoalField from '@/components/tools/GoalField';
import { Choice, useCopyLink } from '@/components/tools/ui';
import { useQueryState } from '@/components/tools/useQueryState';
import Arrow from '@/components/ui/Arrow';
import Sheet from '@/components/ui/Sheet.client';
import { loadVerified } from '@/lib/insights';
import {
  COMPARE_AGES, COMPARE_ALL, COMPARE_DIR, COMPARE_SEXES, DRAWN, NEIGHBOUR_MIN, ageWords, clock, columns, compareRacePath, countOf, courseLine,
  gridlines, groupFinishes, groupKey, groupLine, isAge, isSex, middleHalf, minuteOf, pctWords, standing, undrawn,
  type CompareAge, type CompareAll, type CompareDist, type CompareRaceFile, type CompareSex, type CourseLine,
} from '@/lib/tools/compare';
import { fmtGoal } from '@/lib/tools/pace-band-data';
import { PLAN_GOAL_MAX_S, PLAN_GOAL_MIN_S, readPlanGoal } from '@/lib/tools/plan';
import { count } from '@/lib/viz/format';

/** The address: the time and the group it is compared with. A value equal to its default stays out. */
const DEFAULTS = { t: '4:00', race: 'all', sex: 'all', age: 'all' };
const SHEET_ID = 'compare-with';
const UNDER = 'Fewer than 100 finishes';
const errorText = (e: unknown) => (e instanceof Error && e.message.startsWith('This data') ? e.message : 'This data could not be loaded. Check the connection and try again.');
const some = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** A verified file of the compare family; `retry` asks again after a failure. */
function useFile<T>(name: string | null, sha: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ name: string; data: T | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!name || !sha) return;
    let live = true;
    loadVerified<T>(COMPARE_DIR, name, sha).then((data) => { if (live) setState({ name, data, error: null }); }, (e: unknown) => { if (live) setState({ name, data: null, error: errorText(e) }); });
    return () => { live = false; };
  }, [name, sha, attempt]);
  const retry = useCallback(() => { setState(null); setAttempt((a) => a + 1); }, []);
  const current = state && state.name === name ? state : null;
  return { data: current?.data ?? null, error: current?.error ?? null, retry };
}

/** The crowd: every finish minute from 2:00 to 7:00 as a step area, the faster side quiet, the slower side ink, a ring at the time. */
function Crowd({ dist, minute, onPick }: { dist: CompareDist; minute: number; onPick: (minute: number) => void }) {
  const [from, to] = DRAWN, span = to - from;
  const cols = useMemo(() => columns(dist), [dist]);
  const mid = useMemo(() => middleHalf(dist), [dist]);
  const out = useMemo(() => undrawn(dist), [dist]);
  const s = standing(dist, minute);
  const at = Math.max(from, Math.min(to, minute));
  const x = ((at - from) / span) * 100;
  const pinned = minute < from ? 'left' : minute > to ? 'right' : null;
  const top = Math.max(1, cols.peak) * 1.02;
  const y = (v: number) => 1000 - (v / top) * 1000;
  // One closed step path between two minutes of the picture; a column the time falls in is cut at the time.
  const area = (a: number, b: number) => {
    if (b <= a) return '';
    let d = `M${a - from} 1000`;
    cols.values.forEach((v, i) => {
      const x0 = Math.max(a, from + i * cols.step), x1 = Math.min(b, from + (i + 1) * cols.step);
      if (x1 > x0) d += `L${x0 - from} ${y(v).toFixed(1)}L${x1 - from} ${y(v).toFixed(1)}`;
    });
    return `${d}L${b - from} 1000Z`;
  };
  const lines = gridlines(cols.peak);
  const per = cols.step === 1 ? 'minute' : `${cols.step} minutes`;
  const hours = [2, 3, 4, 5, 6, 7];
  const label = `Finishes in each ${per} from ${clock(from)} to ${clock(to)}. ${pctWords(s.rest)} finished faster than ${clock(minute)} and ${pctWords(s.pct)} at ${clock(minute)} or slower.`
    + (mid ? ` The middle half finished between ${clock(mid.q25)} and ${clock(mid.q75)}.` : '');

  // Dragging on the picture moves the time, a minute at a time; a vertical drag still scrolls the page (touch-action: pan-y).
  const plot = useRef<HTMLDivElement>(null);
  const pick = (e: ReactPointerEvent) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    onPick(Math.round(from + Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * span));
  };
  const dragging = useRef(false);

  const captions = [
    out.before ? `${some(out.before, 'finish', 'finishes')} before ${clock(from)}` : null,
    out.after ? `${count(out.after)}${out.before ? '' : out.after === 1 ? ' finish' : ' finishes'} from ${clock(to)} on` : null,
  ].filter(Boolean) as string[];
  const hidden = out.before + out.after;

  return (
    <figure className="cmp-crowd">
      <p className="cmp-axis-title" aria-hidden="true">Finishes in each {per}</p>
      <div className="cmp-chart" role="img" aria-label={label}>
        <div className="cmp-plot" ref={plot} aria-hidden="true"
          onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); pick(e); }}
          onPointerMove={(e) => { if (dragging.current) pick(e); }}
          onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}>
          {lines.map((v, i) => (
            <span key={v} className="cmp-grid" style={{ bottom: `${(v / top) * 100}%` }}><i>{count(v)}</i></span>
          ))}
          <svg viewBox={`0 0 ${span} 1000`} preserveAspectRatio="none" focusable="false">
            <path className="cmp-faster" d={area(from, at)} vectorEffect="non-scaling-stroke" />
            <path className="cmp-slower" d={area(at, to)} />
          </svg>
          <span className={`cmp-you${pinned ? ` is-pinned-${pinned}` : ''}${x < 27 ? ' is-near-left' : ''}${x > 73 ? ' is-near-right' : ''}`} style={{ left: `${x}%` }}>
            <i className="cmp-ring" />
            <b className="cmp-you-faster">{pctWords(s.rest)} faster</b>
            <b className="cmp-you-slower">{pctWords(s.pct)} slower</b>
          </span>
        </div>
        <div className="cmp-axis" aria-hidden="true">
          {hours.map((h, k) => <span key={h} className={k === 0 ? 'is-first' : k === hours.length - 1 ? 'is-last' : undefined} style={{ left: `${((h * 60 - from) / span) * 100}%` }}>{h}:00</span>)}
        </div>
        {mid ? (
          <div className="cmp-middle" aria-hidden="true">
            <span className="cmp-bracket" style={{ left: `${((mid.q25 - from) / span) * 100}%`, width: `${((mid.q75 - mid.q25) / span) * 100}%` }}>
              <i style={{ left: `${((mid.q50 - mid.q25) / Math.max(1, mid.q75 - mid.q25)) * 100}%` }} />
            </span>
            <span className="cmp-middle-label" style={{ '--mid': `${((((mid.q25 + mid.q75) / 2) - from) / span) * 100}%` } as CSSProperties}>Middle half, {clock(mid.q25)} to {clock(mid.q75)}</span>
          </div>
        ) : null}
      </div>
      {captions.length ? <figcaption className="cmp-cap">The {captions.join(' and the ')} {hidden === 1 ? 'is' : 'are'} counted, not drawn.</figcaption> : null}
    </figure>
  );
}

export interface CompareInitial {
  /** all.json's digest (public/data/compare/index.json), and every finish of every race: the group the page opens on. */
  sha: string; dist: CompareDist;
  /** The course line at the example time, read at build time; any other time waits for all.json. */
  example: { minute: number; line: CourseLine | null };
}

export default function CompareFinish({ initial }: { initial: CompareInitial }) {
  const [q, setQuery, ready] = useQueryState(DEFAULTS);
  const { seconds: goal } = readPlanGoal(q.t);
  // Only a time the field can use is written to the address, as H:MM (or H:MM:SS).
  useEffect(() => { if (ready && goal !== null && fmtGoal(goal) !== q.t) setQuery({ t: fmtGoal(goal) }); }, [ready, goal, q.t, setQuery]);
  const setGoal = (s: number | null) => { if (s !== null) setQuery({ t: fmtGoal(Math.min(PLAN_GOAL_MAX_S, Math.max(PLAN_GOAL_MIN_S, s))) }); };

  const all = useFile<CompareAll>(COMPARE_ALL, initial.sha);
  const sex: CompareSex = isSex(q.sex) ? q.sex : 'all', age: CompareAge = isAge(q.age) ? q.age : 'all';
  const race = q.race === 'all' ? null : all.data?.races.find((r) => r.id === q.race) ?? null;
  const counts = race ? race.counts : all.data?.counts ?? null;
  const floor = all.data?.min_group ?? 100;
  // A group the address names that the data does not publish (an unknown race, fewer than 100 finishes) falls back to everyone.
  useEffect(() => {
    if (!ready || !all.data) return;
    const patch: Partial<typeof DEFAULTS> = {};
    if (q.race !== 'all' && !race) patch.race = 'all';
    if (!isSex(q.sex)) patch.sex = 'all';
    if (!isAge(q.age)) patch.age = 'all';
    // A group too small to show widens one step at a time: all ages first, then everyone, then every race.
    if (!Object.keys(patch).length && counts && countOf(counts, sex, age) < floor) {
      if (age !== 'all' && countOf(counts, sex, 'all') >= floor) patch.age = 'all';
      else if (sex !== 'all' || age !== 'all') Object.assign(patch, { sex: 'all', age: 'all' });
      else patch.race = 'all';
    }
    if (Object.keys(patch).length) setQuery(patch);
  }, [ready, all.data, q.race, q.sex, q.age, race, counts, sex, age, floor, setQuery]);

  const raceFile = useFile<CompareRaceFile>(race ? compareRacePath(race.id) : null, race?.sha256 ?? null);
  const key = groupKey(sex, age);
  const everyone = q.race === 'all' && key === 'all.all';
  const dist: CompareDist | null = everyone ? initial.dist : q.race === 'all' ? all.data?.groups[key] ?? null : raceFile.data?.groups[key] ?? null;
  const error = everyone ? null : q.race === 'all' || !all.data ? all.error : raceFile.error;
  const retry = q.race === 'all' || !all.data ? all.retry : raceFile.retry;

  const minute = goal === null ? null : minuteOf(goal);
  const s = dist && minute !== null ? standing(dist, minute) : null;
  const raceName = race?.race ?? null;
  const line: CourseLine | null = !everyone || minute === null ? null : all.data ? courseLine(all.data, minute) : minute === initial.example.minute ? initial.example.line : null;
  const near = (delta: number) => {
    if (!dist || minute === null) return null;
    const m = minute + delta;
    if (m * 60 < PLAN_GOAL_MIN_S || m * 60 > PLAN_GOAL_MAX_S) return null;
    return { minute: m, pct: standing(dist, m).pct };
  };
  const quicker = near(-NEIGHBOUR_MIN), slower = near(NEIGHBOUR_MIN);

  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { copied, copy } = useCopyLink();
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function'); }, []);
  const share = () => { navigator.share({ title: 'Compare your finish', url: window.location.href }).catch(() => { /* closed without sharing */ }); };

  // In the sheet, an option is offered when the group it would make, with the other two choices as they are, holds 100 finishes.
  const raceOk = (id: string) => { const c = id === 'all' ? all.data?.counts : all.data?.races.find((r) => r.id === id)?.counts; return Boolean(c && countOf(c, sex, age) >= floor); };
  const sexOk = (v: CompareSex) => Boolean(counts && countOf(counts, v, age) >= floor);
  const ageOk = (v: CompareAge) => Boolean(counts && countOf(counts, sex, v) >= floor);
  const races = useMemo(() => [...(all.data?.races ?? [])].sort((a, b) => a.race.localeCompare(b.race, 'en')), [all.data]);
  const sexLabel = (v: CompareSex) => (v === 'all' ? 'Everyone' : v === 'women' ? 'Women' : 'Men');
  const ageLabel = (v: CompareAge) => (v === 'all' ? 'All ages' : ageWords(v));

  return (
    <div className="cmp-root tool-workspace">
      <form className="cmp-form no-print" onSubmit={(e) => e.preventDefault()} aria-label="Your finish">
        <GoalField className="cmp-goal" label="Marathon finish time" value={goal} onChange={setGoal} result="comparison" rejected={goal === null ? q.t : ''} />
        <div className="cmp-among">
          <p><span>Compared with</span><b>{groupLine(raceName, sex, age)}</b></p>
          <button type="button" data-sheet-open={SHEET_ID} aria-haspopup="dialog" aria-expanded={open} aria-controls={SHEET_ID} onClick={() => setOpen(true)}>Change</button>
        </div>
      </form>

      <section className="cmp-answer tool-results" aria-label="Your comparison">
        {s && dist && minute !== null && goal !== null ? (
          <>
            <div className="cmp-lead" aria-live="polite" aria-atomic="true">
              <p className="t-kicker cmp-kicker">A {clock(minute)} marathon is faster than</p>
              <div className="cmp-lead-row">
                <p className="cmp-fig">{s.pct.bound ? <span className="cmp-fig-bound">{s.pct.bound} </span> : null}{s.pct.value}<small>%</small></p>
                <p className="t-sentence cmp-of">of {count(s.n)} recorded {groupFinishes(raceName, sex, age)}.</p>
              </div>
              {goal % 60 ? <p className="cmp-whole">Compared at the whole minute, {clock(minute)}.</p> : null}
            </div>
            <Crowd dist={dist} minute={minute} onPick={(m) => setGoal(m * 60)} />
            {quicker || slower ? (
              <dl className="cmp-near">
                {quicker ? <div><dt>{NEIGHBOUR_MIN} minutes quicker, {clock(quicker.minute)}</dt><dd>faster than {pctWords(quicker.pct)}</dd></div> : null}
                {slower ? <div><dt>{NEIGHBOUR_MIN} minutes slower, {clock(slower.minute)}</dt><dd>faster than {pctWords(slower.pct)}</dd></div> : null}
              </dl>
            ) : null}
          </>
        ) : goal === null ? null : error ? (
          <div className="cmp-state" role="alert"><p>{error}</p><button type="button" className="btn btn-secondary is-compact" onClick={retry}>Try again</button></div>
        ) : (
          <p className="cmp-state" role="status">Loading the finishes…</p>
        )}
      </section>

      <div className="cmp-else">
        {line && minute !== null ? (
          <p className="t-sentence cmp-courses">The same {clock(minute)} is ahead of {pctWords(line.hi.pct)} of finishes in {line.hi.city} and {pctWords(line.lo.pct)} in {line.lo.city}.</p>
        ) : null}
        {goal !== null ? <Link className="cmp-door" href={`/tools/plan?goal=${fmtGoal(goal)}`}><span>Plan a race at {fmtGoal(goal)}</span><Arrow /></Link> : null}
      </div>

      <div className="cmp-foot">
        <div className="cmp-evidence"><EvidenceTag kind="data" /><span>Not a prediction</span></div>
        <div className="cmp-verbs tool-share share-bar no-print">
          {canShare ? <button type="button" onClick={share}>Share</button> : null}
          <button type="button" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
          <span className="sr-only" aria-live="polite">{copied ? 'Link copied to the clipboard' : ''}</span>
        </div>
      </div>

      <Sheet id={SHEET_ID} title="Compared with" open={open} onClose={close} className="cmp-sheet">
        {all.data ? (
          <div className="cmp-filters">
            <label className="cmp-filter">
              <span>Race</span>
              <select value={q.race === 'all' || !race ? 'all' : race.id} onChange={(e) => setQuery({ race: e.target.value })}>
                <option value="all">All races</option>
                {races.map((r) => <option key={r.id} value={r.id} disabled={!raceOk(r.id)}>{r.race}{raceOk(r.id) ? '' : ` · ${UNDER.toLowerCase()}`}</option>)}
              </select>
            </label>
            <div className="cmp-filter">
              <span id="cmp-sex-label">Sex, as recorded</span>
              <Choice label="Sex, as recorded" value={sex} onChange={(v) => setQuery({ sex: v })} className="cmp-sex"
                options={COMPARE_SEXES.map((v) => ({ value: v, label: sexLabel(v), disabled: !sexOk(v), title: UNDER }))} />
              {COMPARE_SEXES.some((v) => !sexOk(v)) ? <p className="cmp-filter-note">{COMPARE_SEXES.filter((v) => !sexOk(v)).map(sexLabel).join(' and ')}: {UNDER.toLowerCase()}</p> : null}
            </div>
            <label className="cmp-filter">
              <span>Age, as recorded</span>
              <select value={age} onChange={(e) => setQuery({ age: e.target.value })}>
                {COMPARE_AGES.map((v) => <option key={v} value={v} disabled={!ageOk(v)}>{ageLabel(v)}{ageOk(v) ? '' : ` · ${UNDER.toLowerCase()}`}</option>)}
              </select>
            </label>
            <p className="cmp-filter-count" aria-live="polite">{counts ? `${count(countOf(counts, sex, age))} finishes` : ''}</p>
            <button type="button" className="btn btn-primary cmp-done" onClick={close}>Done</button>
          </div>
        ) : all.error ? (
          <div className="cmp-state" role="alert"><p>{all.error}</p><button type="button" className="btn btn-secondary is-compact" onClick={all.retry}>Try again</button></div>
        ) : (
          <p className="cmp-state" role="status">Loading the groups…</p>
        )}
      </Sheet>
    </div>
  );
}
