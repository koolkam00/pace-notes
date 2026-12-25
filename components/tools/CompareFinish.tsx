'use client';

import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { EvidenceTag } from '@/components/tools/EvidenceTag';
import GoalField from '@/components/tools/GoalField';
import { Choice, useCopyLink } from '@/components/tools/ui';
import { useQueryState } from '@/components/tools/useQueryState';
import Arrow from '@/components/ui/Arrow';
import Sheet from '@/components/ui/Sheet.client';
import { loadVerified } from '@/lib/insights';
import { saveImage as savePicture, shareLink } from '@/lib/share';
import {
  COMPARE_AGES, COMPARE_ALL, COMPARE_DIR, COMPARE_SEXES, MIDDLE_SHARE, NEIGHBOUR_MIN, ageWords, axisTitle, clock, columns, compareRacePath, countOf, courseLine, crowdedEnd, drawnOf, endLine,
  gridlines, groupFinishes, groupKey, groupParts, isAge, isSex, middleHalf, minuteOf, noneFaster, pctWords, samePct, standing, undrawn, undrawnWords, whoLine, widerLine,
  type CompareAge, type CompareAll, type CompareDist, type CompareRaceFile, type CompareSex, type CourseLine,
} from '@/lib/tools/compare';
import { fmtGoal } from '@/lib/tools/pace-band-data';
import { PLAN_GOAL_MAX_S, PLAN_GOAL_MIN_S, readPlanGoal } from '@/lib/tools/plan';
import { count } from '@/lib/viz/format';
import { raceNoun, inRace, theRace } from '@/lib/race-names';

// Loaded only where a picture can be neither shared nor downloaded.
const HoldPicture = lazy(() => import('@/components/share/HoldPicture.client'));

/** The address: the time and the group it is compared with. A value equal to its default stays out. */
const DEFAULTS = { t: '4:00', race: 'all', sex: 'all', age: 'all' };
const SHEET_ID = 'compare-with';
const UNDER = 'Too few finishes';
const NO_AGES = 'No age groups for this race';
const TITLE = 'Compare your finish';
const NOT_A_PREDICTION = 'Not a prediction';
/** From this width the page is two columns and the filters open in the left one, beside the answer. */
const WIDE = '(min-width: 900px)';
type Save = 'idle' | 'busy' | 'done' | 'failed';
const errorText = (e: unknown) => (e instanceof Error && e.message.startsWith('This data') ? e.message : 'This data could not be loaded. Check the connection and try again.');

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

/** From the ring's centre to a share's words (compare.css, .cmp-you-faster). */
const LABEL_OFF = 16;
/** A race's name longer than this many letters may break inside: whole, it would leave "finishes." alone on a phone's last line. */
const LONG_NAME = 24;

/** The crowd: every finish minute of the picture as a step area, the faster side quiet, the slower side ink, a ring at the time. */
function Crowd({ dist, minute, said, hint, onPick }: { dist: CompareDist; minute: number; said: string; hint: boolean; onPick: (minute: number) => void }) {
  const drawn = useMemo(() => drawnOf(dist), [dist]);
  const [from, to] = drawn, span = to - from;
  const cols = useMemo(() => columns(dist, drawn), [dist, drawn]);
  const mid = useMemo(() => middleHalf(dist, drawn), [dist, drawn]);
  const cap = useMemo(() => undrawnWords(undrawn(dist, drawn), drawn), [dist, drawn]);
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
  // The gridline labels sit at the right, over the thin end of the crowd, and move left when the time or tall columns are there.
  const left = x > 75 || crowdedEnd(cols.values, lines);
  const hours: number[] = [];
  for (let m = from; m <= to; m += 60) hours.push(m);
  const label = `${axisTitle(cols.step)} from ${clock(from)} to ${clock(to)}. ${pctWords(s.rest)} finished faster than ${clock(minute)} and ${pctWords(s.pct)} at ${clock(minute)} or slower.`
    + (mid ? ` The middle ${MIDDLE_SHARE}% of finishes were between ${clock(mid.q25)} and ${clock(mid.q75)}.` : '');

  // Dragging on the picture moves the time, a minute at a time; a vertical drag still scrolls the page (touch-action: pan-y).
  // A finger moves the time once it has moved sideways, or on a tap, so scrolling past the picture leaves the time alone.
  const plot = useRef<HTMLDivElement>(null);
  const pick = (e: { clientX: number }) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    onPick(Math.round(from + Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * span));
  };
  // Each share stands on its own side of the ring while its words fit there; where one does not, both stand on the open side.
  // The widths are read from the page, so the rule holds at every screen and text size.
  const quickLabel = useRef<HTMLElement>(null), slowLabel = useRef<HTMLElement>(null);
  const [room, setRoom] = useState({ plot: 350, quick: 70, slow: 80 });
  useEffect(() => {
    const parts = [plot.current, quickLabel.current, slowLabel.current];
    if (typeof ResizeObserver !== 'function') return;
    const seen = new ResizeObserver(() => { const [p, a, b] = parts.map((el) => el?.offsetWidth ?? 0); setRoom({ plot: p, quick: a, slow: b }); });
    parts.forEach((el) => { if (el) seen.observe(el); });
    return () => seen.disconnect();
  }, []);
  const px = (x / 100) * room.plot;
  const near = pinned ?? (px < room.quick + LABEL_OFF ? 'left' : room.plot - px < room.slow + LABEL_OFF ? 'right' : null);
  const press = useRef<{ x: number; live: boolean } | null>(null);
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button > 0) return;
    const live = e.pointerType !== 'touch';
    press.current = { x: e.clientX, live };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (live) pick(e);
  };
  const onMove = (e: ReactPointerEvent) => {
    const p = press.current;
    if (!p) return;
    if (!p.live && Math.abs(e.clientX - p.x) > 6) p.live = true;
    if (p.live) pick(e);
  };
  const onUp = (e: ReactPointerEvent) => { if (press.current && !press.current.live) pick(e); press.current = null; };
  // The picture is also a slider: Left and Right move one minute, Home and End go to the picture's ends.
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    const next = e.key === 'ArrowLeft' ? minute - 1 : e.key === 'ArrowRight' ? minute + 1 : e.key === 'Home' ? from : e.key === 'End' ? to : null;
    if (next === null) return;
    e.preventDefault();
    onPick(next);
  };

  return (
    <figure className="cmp-crowd">
      <p className="cmp-axis-title" aria-hidden="true"><span>{axisTitle(cols.step)}</span><span className={`cmp-hint no-print${hint ? '' : ' is-done'}`}>Drag to change the time</span></p>
      <p className="sr-only">{label}</p>
      <div className="cmp-chart">
        <div className="cmp-plot" ref={plot} role="slider" tabIndex={0} aria-label="Finish time" aria-orientation="horizontal"
          aria-valuemin={from} aria-valuemax={to} aria-valuenow={at} aria-valuetext={said} onKeyDown={onKey}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { press.current = null; }}>
          {lines.map((v) => (
            <span key={v} className={`cmp-grid${left ? ' is-left' : ''}`} style={{ bottom: `${(v / top) * 100}%` }} aria-hidden="true"><i>{count(v)}</i></span>
          ))}
          <svg viewBox={`0 0 ${span} 1000`} preserveAspectRatio="none" focusable="false" aria-hidden="true">
            <path className="cmp-faster" d={area(from, at)} vectorEffect="non-scaling-stroke" />
            <path className="cmp-slower" d={area(at, to)} />
          </svg>
          <span className="cmp-needle" style={{ left: `${x}%` }} aria-hidden="true" />
          {/* The ring always stands on its needle: at either edge it overhangs the picture by its radius, inside the page's
              gutter. Where a share has no room on its side both stand on the open one; with the ring pinned at an edge, the share with nothing drawn is left out. */}
          <span className={`cmp-you${pinned ? ` is-pinned-${pinned}` : ''}${near ? ` is-near-${near}` : ''}`} style={{ '--x': `${x}%` } as CSSProperties} aria-hidden="true">
            <i className="cmp-ring" />
            <span className="cmp-you-pair">
              <b className="cmp-you-faster" ref={quickLabel}>{pctWords(s.rest)} faster</b>
              <i className="cmp-you-dot">·</i>
              <b className="cmp-you-slower" ref={slowLabel}>{pctWords(s.pct)} slower</b>
            </span>
          </span>
        </div>
        <div className="cmp-axis" aria-hidden="true">
          {hours.map((h, k) => <span key={h} className={k === 0 ? 'is-first' : k === hours.length - 1 ? 'is-last' : undefined} style={{ left: `${((h - from) / span) * 100}%` }}>{clock(h)}</span>)}
        </div>
        {mid ? (
          <div className="cmp-middle" aria-hidden="true">
            <span className="cmp-bracket" style={{ left: `${((mid.q25 - from) / span) * 100}%`, width: `${((mid.q75 - mid.q25) / span) * 100}%` }} />
            <span className="cmp-middle-label" style={{ '--mid': `${((((mid.q25 + mid.q75) / 2) - from) / span) * 100}%` } as CSSProperties}>Middle {MIDDLE_SHARE}% of finishes, {clock(mid.q25)} to {clock(mid.q75)}</span>
          </div>
        ) : null}
      </div>
      {cap ? <figcaption className="cmp-cap">{cap}</figcaption> : null}
    </figure>
  );
}

export interface CompareInitial {
  /** all.json's digest (public/data/compare/index.json), and every finish of every race: the group the page opens on. */
  sha: string; dist: CompareDist;
  /** The course line at the example time, read at build time; any other time waits for all.json. */
  example: { minute: number; line: CourseLine | null };
  /** The races the planner has no course for: their door opens the planner on the time alone. */
  unplanned: string[];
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
  // A race whose records carry no age band of the floor's size has no age choice at all.
  const hasAges = !counts || COMPARE_AGES.some((v) => v !== 'all' && countOf(counts, 'all', v) >= floor);
  // One line under the row when the page widened the group it was asked for; a choice made on the page clears it.
  const [notice, setNotice] = useState<string | null>(null);
  const choose = (patch: Partial<typeof DEFAULTS>) => { setNotice(null); setQuery(patch); };
  // A group the address names that the data does not publish (an unknown race, a group under the floor) falls back to everyone.
  useEffect(() => {
    if (!ready || !all.data) return;
    const patch: Partial<typeof DEFAULTS> = {};
    if (q.race !== 'all' && !race) patch.race = 'all';
    if (!isSex(q.sex)) patch.sex = 'all';
    if (!isAge(q.age)) patch.age = 'all';
    // A group too small to show widens one step at a time: all ages first, then everyone, then every race.
    if (!Object.keys(patch).length && counts && countOf(counts, sex, age) < floor) {
      if (age !== 'all' && countOf(counts, sex, 'all') >= floor) { patch.age = 'all'; setNotice(`Showing all ages: ${hasAges ? `${UNDER.toLowerCase()} in that group` : NO_AGES.toLowerCase()}.`); }
      else if (sex !== 'all' || age !== 'all') { Object.assign(patch, { sex: 'all', age: 'all' }); setNotice(`Showing everyone: ${UNDER.toLowerCase()} in that group.`); }
      else { patch.race = 'all'; setNotice(`Showing all races: ${UNDER.toLowerCase()} in that race.`); }
    }
    if (Object.keys(patch).length) setQuery(patch);
  }, [ready, all.data, q.race, q.sex, q.age, race, counts, sex, age, floor, hasAges, setQuery]);

  const raceFile = useFile<CompareRaceFile>(race ? compareRacePath(race.id) : null, race?.sha256 ?? null);
  const key = groupKey(sex, age);
  const everyone = q.race === 'all' && key === 'all.all';
  const dist: CompareDist | null = everyone ? initial.dist : q.race === 'all' ? all.data?.groups[key] ?? null : raceFile.data?.groups[key] ?? null;
  const error = everyone ? null : q.race === 'all' || !all.data ? all.error : raceFile.error;
  const retry = q.race === 'all' || !all.data ? all.retry : raceFile.retry;

  const minute = goal === null ? null : minuteOf(goal);
  const s = dist && minute !== null ? standing(dist, minute) : null;
  const raceName = race ? raceNoun(race.race) : null;
  const line: CourseLine | null = !everyone || minute === null ? null : all.data ? courseLine(all.data, minute) : minute === initial.example.minute ? initial.example.line : null;
  // For any narrower comparison the same place holds the same time in the wider group.
  const wider = !everyone && all.data && minute !== null && s ? widerLine(all.data, Boolean(race), sex, age, minute) : null;
  // No finish of the group is faster: a sentence takes the figure's place, and the ways on are the half marathon's.
  const none = dist && minute !== null ? noneFaster(dist, minute, raceName, sex, age) : null;
  // At an end of the scale neither line has anything to say: the group's own finishes past the time are counted instead.
  const end = all.data && dist && minute !== null && !line && !wider ? endLine(dist, minute, raceName, sex, age) : null;
  // A chosen race's door opens the planner on that course, and says so.
  const planned = race && !initial.unplanned.includes(race.id) ? race : null;
  const near = (delta: number) => {
    if (!dist || minute === null) return null;
    const m = minute + delta;
    if (m * 60 < PLAN_GOAL_MIN_S || m * 60 > PLAN_GOAL_MAX_S) return null;
    // A neighbour with every finish on one side of it ("faster than 100%", a time nobody ran) has nothing to tell.
    const at = standing(dist, m);
    return at.faster && at.slower ? { minute: m, pct: at.pct } : null;
  };
  const quicker = near(-NEIGHBOUR_MIN), slower = near(NEIGHBOUR_MIN);
  // Where every neighbour repeats the figure above them ("2%" three times, "under 1%" three times) the pair is left out.
  const pair = Boolean(s && !none && (quicker || slower) && ![quicker, slower].every((n) => !n || samePct(n.pct, s.pct)));
  const kicker = minute === null ? '' : `${minute >= 480 ? 'An' : 'A'} ${clock(minute)} marathon${none ? '' : ' is faster than'}`;
  const of = s ? `of ${count(s.n)} recorded ${groupFinishes(raceName, sex, age)}.` : '';
  const said = none ? `${kicker}. ${none}` : s ? `${kicker} ${pctWords(s.pct)} ${of}` : '';

  // Text the field cannot use leaves the answer at the last time it could: the message names that time, and the answer goes quiet.
  const [held, setHeld] = useState(false);
  const onProblem = useCallback((message: string | null) => setHeld(message !== null), []);
  const stale = held && minute !== null;

  // The hint beside the picture's title goes once the picture has moved the time.
  const [dragged, setDragged] = useState(false);
  const pickMinute = (m: number) => { setDragged(true); setGoal(m * 60); };

  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(WIDE);
    const sync = () => setWide(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const { copied, copy, words: copyWords, said: copySaid } = useCopyLink();
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function'); }, []);
  const share = async () => { if (!(await shareLink('finish', { title: TITLE, url: window.location.href }))) await copy(); };
  // Save image: the answer and the crowd as a picture, drawn in the browser by a module loaded on the first press.
  const [save, setSave] = useState<Save>('idle');
  // The picture itself, where the browser can neither share nor download it (components/share/HoldPicture.client.tsx).
  const [picture, setPicture] = useState<string | null>(null);
  const release = useCallback(() => setPicture((url) => { if (url) URL.revokeObjectURL(url); return null; }), []);
  const saveTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);
  const saveImage = async () => {
    if (save === 'busy' || !s || !dist || minute === null) return;
    setSave('busy');
    window.clearTimeout(saveTimer.current);
    let next: Save = 'failed';
    try {
      const { COMPARE_IMAGE_NAME, renderCompareImage } = await import('@/lib/tools/compare-image');
      const blob = await renderCompareImage({
        title: TITLE, time: clock(minute), none, bound: s.pct.bound, value: s.pct.value, sentence: `${of.slice(0, -1)} were slower than ${clock(minute)}.`, faster: `${pctWords(s.rest)} faster`, slower: `${pctWords(s.pct)} slower`,
        note: NOT_A_PREDICTION, dist, drawn: drawnOf(dist), minute,
      });
      const done = await savePicture('finish', blob, COMPARE_IMAGE_NAME);
      next = done === 'saved' ? 'done' : 'idle';
      if (done === 'hold') setPicture(URL.createObjectURL(blob));
    } catch { /* the row says it could not save */ }
    setSave(next);
    if (next !== 'idle') saveTimer.current = window.setTimeout(() => setSave('idle'), 2000);
  };
  const saveWords = save === 'busy' ? 'Saving' : save === 'done' ? 'Saved' : save === 'failed' ? 'Could not save' : 'Save image';

  // A race can be chosen when it holds the floor's finishes at all (a narrower group it lacks widens, with a line saying so);
  // a sex or an age is offered when the group it would make, with the other choices as they are, holds them.
  const raceOk = (id: string) => { const c = id === 'all' ? all.data?.counts : all.data?.races.find((r) => r.id === id)?.counts; return Boolean(c && countOf(c, 'all', 'all') >= floor); };
  const sexOk = (v: CompareSex) => Boolean(counts && countOf(counts, v, age) >= floor);
  const ageOk = (v: CompareAge) => Boolean(counts && countOf(counts, sex, v) >= floor);
  const races = useMemo(() => [...(all.data?.races ?? [])].sort((a, b) => raceNoun(a.race).localeCompare(raceNoun(b.race), 'en')), [all.data]);
  const sexLabel = (v: CompareSex) => (v === 'all' ? 'Everyone' : v === 'women' ? 'Women' : 'Men');
  const ageLabel = (v: CompareAge) => (v === 'all' ? 'All ages' : ageWords(v));

  const filters = all.data ? (
    <div className="cmp-filters">
      <label className="cmp-filter">
        <span>Race</span>
        <select value={q.race === 'all' || !race ? 'all' : race.id} onChange={(e) => choose({ race: e.target.value })}>
          <option value="all">All races</option>
          {races.map((r) => <option key={r.id} value={r.id} disabled={!raceOk(r.id)}>{raceNoun(r.race)}{raceOk(r.id) ? '' : ` · ${UNDER.toLowerCase()}`}</option>)}
        </select>
      </label>
      <div className="cmp-filter">
        <span id="cmp-sex-label">Sex, as recorded</span>
        <Choice label="Sex, as recorded" value={sex} onChange={(v) => choose({ sex: v })} className="cmp-sex"
          options={COMPARE_SEXES.map((v) => ({ value: v, label: sexLabel(v), disabled: !sexOk(v), title: UNDER }))} />
        {COMPARE_SEXES.some((v) => !sexOk(v)) ? <p className="cmp-filter-note">{COMPARE_SEXES.filter((v) => !sexOk(v)).map(sexLabel).join(' and ')}: {UNDER.toLowerCase()}</p> : null}
      </div>
      {hasAges ? (
        <label className="cmp-filter">
          <span>Age, as recorded</span>
          <select value={age} onChange={(e) => choose({ age: e.target.value })}>
            {COMPARE_AGES.map((v) => <option key={v} value={v} disabled={!ageOk(v)}>{ageLabel(v)}{ageOk(v) ? '' : ` · ${UNDER.toLowerCase()}`}</option>)}
          </select>
        </label>
      ) : (
        <div className="cmp-filter">
          <span>Age, as recorded</span>
          <p className="cmp-filter-none">{NO_AGES}</p>
        </div>
      )}
      <p className="cmp-filter-count" aria-live="polite">{counts ? `${count(countOf(counts, sex, age))} finishes` : ''}</p>
      {wide ? null : <button type="button" className="btn btn-primary cmp-done" onClick={close}>Done</button>}
    </div>
  ) : all.error ? (
    <div className="cmp-state" role="alert"><p>{all.error}</p><button type="button" className="btn btn-secondary is-compact" onClick={all.retry}>Try again</button></div>
  ) : (
    <p className="cmp-state" role="status">Loading the groups…</p>
  );
  // "over 99%" goes to the next line whole.
  const whole = (words: string) => words.replace(/ /g, '\u00a0');
  const wholeAges = (words: string) => words.replace(/aged \d+ (to \d+|and over)/, whole);
  // A race's name goes to the next line whole ("of 257,269 recorded / Boston Marathon finishes."); a long one breaks inside.
  const named = (words: string) => {
    const i = raceName ? words.indexOf(raceName) : -1;
    return raceName && i >= 0 ? <>{words.slice(0, i)}<span className={raceName.length > LONG_NAME ? undefined : 'cmp-name'}>{raceName}</span>{wholeAges(words.slice(i + raceName.length))}</> : wholeAges(words);
  };
  // The neighbours: a ruled pair under the picture on a phone, two ruled rows in the left column from 900 px.
  const neighbours = (place: 'side' | 'flow') => (pair ? (
    <dl className={`cmp-near is-${place}`}>
      {quicker ? <div><dt>{NEIGHBOUR_MIN} minutes quicker, {clock(quicker.minute)}</dt><dd>faster than {whole(pctWords(quicker.pct))}</dd></div> : null}
      {slower ? <div><dt>{NEIGHBOUR_MIN} minutes slower, {clock(slower.minute)}</dt><dd>faster than {whole(pctWords(slower.pct))}</dd></div> : null}
    </dl>
  ) : null);
  // The course sentence and the door: beside the answer in the left column from 900 px (with the neighbours between them), after it on a phone.
  const elsewhere = (place: 'side' | 'flow') => (
    <div className={`cmp-else is-${place}`}>
      {line && minute !== null ? (
        <p className="t-sentence cmp-courses">The same {clock(minute)} is ahead of <span className="cmp-name">{pctWords(line.hi.pct)} of finishes {inRace(line.hi.city)}</span> <span className="cmp-name">and {pctWords(line.lo.pct)} {inRace(line.lo.city)}.</span></p>
      ) : wider || end ? <p className="t-sentence cmp-courses">{named(wider ?? end ?? '')}</p> : null}
      {place === 'side' ? neighbours('side') : null}
      {none ? <Link className="cmp-door" href="/half"><span>Ran a half? See half-marathon times</span><Arrow /></Link>
        : goal !== null ? <Link className="cmp-door" href={`/tools/plan?${planned ? `course=${planned.id}&` : ''}goal=${fmtGoal(goal)}`}><span>Plan {planned ? theRace(planned.city) : 'a race'} at {fmtGoal(goal)}</span><Arrow /></Link> : null}
    </div>
  );

  return (
    <div className={`cmp-root tool-workspace${stale ? ' is-held' : ''}`}>
      <div className="cmp-side">
        <form className="cmp-form no-print" onSubmit={(e) => e.preventDefault()} aria-label="Your finish">
          <GoalField className="cmp-goal" label="Marathon finish time" value={goal} onChange={setGoal} rejected={goal === null ? q.t : ''} onProblem={onProblem}
            hint={goal !== null && goal % 60 && minute !== null ? `Compared at ${clock(minute)}, the whole minute` : undefined}
            problemWords={minute === null ? undefined : `Enter ${fmtGoal(PLAN_GOAL_MIN_S)} to ${fmtGoal(PLAN_GOAL_MAX_S)}. Still showing ${clock(minute)}.`} />
          <div className="cmp-among">
            <p><span>Compared with</span>{raceName ? <><b>{raceName}</b><small>{whoLine(sex, age)}</small></> : <b>{groupParts(sex, age).map((part, k) => <Fragment key={part}>{k ? ' ' : ''}<i>{part}</i></Fragment>)}</b>}</p>
            {wide
              ? <button type="button" aria-expanded={open} aria-controls={SHEET_ID} onClick={() => setOpen((o) => !o)}>{open ? 'Done' : 'Change'}</button>
              : <button type="button" data-sheet-open={SHEET_ID} aria-haspopup="dialog" aria-expanded={open} aria-controls={SHEET_ID} onClick={() => setOpen(true)}>Change</button>}
          </div>
          <p className="cmp-notice" role="status">{notice}</p>
          {/* From 900 px the choices open here, in the column, so the answer beside them changes in view. */}
          {wide ? <div className="cmp-inline" id={SHEET_ID} role="group" aria-label="Compared with" hidden={!open}>{filters}</div> : null}
        </form>
        {/* The open choices take this place, so the column still ends beside the picture. */}
        {wide && open ? null : elsewhere('side')}
      </div>

      <section className="cmp-answer tool-results" aria-label="Your comparison">
        {s && dist && minute !== null && goal !== null ? (
          <>
            <div className="cmp-lead" aria-live="polite" aria-atomic="true">
              <p className="t-kicker cmp-kicker">{kicker}</p>
              {none ? <p className="cmp-none">{named(none)}</p> : <div className="cmp-lead-row">
                <p className={`cmp-fig${s.pct.bound ? ' has-bound' : ''}`}>{s.pct.bound ? <span className="cmp-fig-bound">{s.pct.bound}</span> : null}<span className="cmp-fig-value">{s.pct.value}<small>%</small></span></p>
                <p className="t-sentence cmp-of">{named(of)}</p>
              </div>}
            </div>
            <Crowd dist={dist} minute={minute} said={said} hint={!dragged} onPick={pickMinute} />
            {neighbours('flow')}
          </>
        ) : goal === null ? null : error ? (
          <div className="cmp-state" role="alert"><p>{error}</p><button type="button" className="btn btn-secondary is-compact" onClick={retry}>Try again</button></div>
        ) : (
          <p className="cmp-state" role="status">Loading the finishes…</p>
        )}
      </section>

      {elsewhere('flow')}

      <div className="cmp-foot">
        <div className="cmp-evidence"><EvidenceTag kind="data" /><span>{NOT_A_PREDICTION}</span></div>
        {/* The share row of every page (share.css), drawn here: its image is the answer on show. .share-bar: no edit. */}
        <div className="share-row share-bar no-print" data-share-row>
          {canShare ? <button type="button" className="share-verb" onClick={share}>Share</button> : null}
          <button type="button" className={`share-verb${copied ? ' is-done' : ''}`} onClick={copy}>{copyWords}</button>
          <button type="button" className={`share-verb${save === 'done' ? ' is-done' : ''}`} aria-disabled={save === 'busy' || !s || undefined} onClick={saveImage}>{saveWords}</button>
          <span className="sr-only" role="status">{copySaid || (save === 'idle' ? '' : saveWords)}</span>
          {picture ? <Suspense fallback={null}><HoldPicture src={picture} alt={TITLE} onClose={release} /></Suspense> : null}
        </div>
      </div>

      {wide ? null : <Sheet id={SHEET_ID} title="Compared with" open={open} onClose={close} className="cmp-sheet">{filters}</Sheet>}
    </div>
  );
}
