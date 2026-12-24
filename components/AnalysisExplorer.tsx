'use client';
import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useUnits } from './UnitsProvider';
import { unitText, type UnitSystem } from '@/lib/units';
import { findingText } from '@/lib/analysis-display';
import type { CityData, PersonalSummary } from '@/lib/personalized-types';
import { AGE_OPTIONS, GOAL_MIN, GOAL_MAX, type Profile } from '@/lib/personalized-catalog';
import { buildGuide, clock, parseMinutes, targetBucket, type GuideAnswer } from '@/lib/personalized';
import { againstElsewhere, terrainReading, TERRAIN_CLIMB_M } from '@/lib/terrain-reading';
import { keypadInput } from '@/lib/keypad';
import { type AnalysisDefinition } from '@/lib/ten-analyses';
import { EXAMPLE_PROFILE, profileSearch, readAnalysisProfile, sameProfile } from '@/lib/analysis-profile';
import { loadAnalysisAggregate } from '@/lib/analysis-aggregates';
import { MARATHON_SECTION_ENDS, sectionLabel } from '@/lib/section-labels';
import KeypadHint from './KeypadHint';
import { keepTogether } from './ui/keepTogether';
import MakeItYours from './ui/MakeItYours.client';
import ExplorerChart, { explorerParts, mss, paceGap, wholeElevation, type TerrainExtras } from './analysis/ExplorerChart';
import { AnswerAbove, ExploreSubmit } from './analysis/ExploreSubmit';
import { sendHero, showAnswerCard } from './analysis/hero-event';
import { trackAnalytics } from '@/lib/analytics';
import { unitHref } from '@/lib/unit-preference';
import { loadErrorText } from '@/lib/error-text';
import { displayCity as cityName, inRace } from '@/lib/race-names';

const one = (value: number) => Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: 1 });
/** A % pace or finish change in words: "2.1% faster", "3.4% slower", "about the same". */
const change = (value: number) => Math.abs(value) < 0.05 ? 'about the same' : `${one(value)}% ${value < 0 ? 'faster' : 'slower'}`;
type Row = { label: string; value: number };
const extremes = (rows: Row[]) => rows.reduce((range, row) => ({ low: row.value < range.low.value ? row : range.low, high: row.value > range.high.value ? row : range.high }), { low: rows[0], high: rows[0] });

/**
 * The page's own example, which a selection is measured against: the hero's answer, its finish time and course, and
 * (hills) every course combined at that time.
 */
export type HeadlineReference = { answer: GuideAnswer; goal: number; city: string; baseline?: number[] };

/**
 * The section paces' gaps against even pace, as the paces print: whole seconds a mile or km. `fast` is the fastest 5K up
 * to 20K and `slow` the slowest section after it, so "early" and "late" say where they are. `first` is the first 5K's own
 * gap where it ran slower than even pace by at least half the late gap, else 0: "fast early" alone would be untrue there
 * (Prague, whose first 5K is its slowest section, where the chart's readout opens). null, for the stored answer, where the
 * race was not fast early and slow late, or where another early section was the slowest.
 */
function paceShape(answer: GuideAnswer, goal: number, units: UnitSystem): { fast: number; slow: number; first: number } | null {
  const chart = answer.charts[0];
  const p = (chart?.rows ?? []).map(row => Number(row.value) * 60).filter(Number.isFinite);
  const even = (goal * 60) / 42.195;
  if (p.length !== MARATHON_SECTION_ENDS.length) return null;
  const gaps = p.map(s => paceGap(s, even, units)), late = gaps.splice(4);
  const fast = -Math.min(...gaps), slow = Math.max(...late), early = Math.max(...gaps);
  if (!(fast > 0 && slow > 0) || (early > slow && early > gaps[0])) return null;
  return { fast, slow, first: gaps[0] * 2 >= slow ? gaps[0] : 0 };
}

/** The gap between finishes just over and just under the goal, in seconds, and its share after 20K (or null). */
function gapShape(answer: GuideAnswer): { total: number; share: number } | null {
  const rows = answer.charts[0]?.rows ?? [];
  const d = rows.map(row => (Number(row.above) - Number(row.below)) * 60);
  if (d.length !== MARATHON_SECTION_ENDS.length || !d.every(Number.isFinite)) return null;
  const total = d.reduce((a, b) => a + b, 0), after = d.filter((_, i) => MARATHON_SECTION_ENDS[i] > 20).reduce((a, b) => a + b, 0);
  return total > 0 ? { total, share: after / total } : null;
}

/** The share of finishes under a time from the curve's rows (whole percent at the nearest row), or NaN. */
function shareUnder(answer: GuideAnswer, goal: number): number {
  const p = (answer.charts[0]?.rows ?? []).map(r => ({ x: Number(r.label), share: Number(r.value) })).filter(r => Number.isFinite(r.x) && Number.isFinite(r.share));
  if (!p.length) return NaN;
  return Math.round(p.reduce((b, r) => (Math.abs(r.x - goal) < Math.abs(b.x - goal) ? r : b)).share);
}

/** Each section's climb and its pace against every course, and the reading (lib/terrain-reading.ts). */
function terrainShape(answer: GuideAnswer, baseline?: number[]) {
  const pace = answer.charts.find(c => c.unit === 'min/km');
  const climbs = answer.charts.find(c => c.series.some(s => s.key === 'gain'));
  if (!pace || !climbs || !baseline?.length) return null;
  const gain = MARATHON_SECTION_ENDS.map(end => Number(climbs.rows.find(r => r.label === sectionLabel(end))?.gain));
  const vs = againstElsewhere(pace.rows.map(r => Number(r.value) * 60), baseline);
  if (vs.length !== MARATHON_SECTION_ENDS.length) return null;
  return { gain, vs, reading: terrainReading(gain, vs) };
}

/**
 * The headline for a selection, in the grammar of the page's own answer and measured against it (critic round 5: the
 * second sentence dropped the comparison the hero taught). Read from the chart rows on screen, so it always matches
 * them. `reference` is the page's example; without it the sentence states the selection alone. Returns '' to keep the
 * stored answer. Pinned by verify-ten-analyses.
 */
export function insightHeadline(id: string, answer: GuideAnswer, goal: number, units: UnitSystem, city = '', baseline?: number[], reference?: HeadlineReference): string {
  const chart = answer.charts[0];
  if (!chart?.rows.length) return '';
  const rows = (key: string) => chart.rows.map(row => ({ label: String(row.label).replace(' (selected)', ''), value: Number(row[key]) })).filter(row => Number.isFinite(row.value));
  const name = cityName(city), near = clock(goal * 60), opening = inRace(name).replace(/^./, c => c.toUpperCase());
  const course = city && city !== 'All courses';
  // Where the example differs from the selection, in the words of the comparison: "on every course", "near 4:00".
  const against = (ref: HeadlineReference) => {
    const where = ref.city !== city ? (ref.city === 'All courses' ? 'on every course' : inRace(cityName(ref.city))) : '';
    const when = ref.goal !== goal ? `near ${clock(ref.goal * 60)}` : '';
    return [where, when].filter(Boolean).join(' ') || 'for every finish';
  };
  if (id === 'age') {
    const values = rows('value');
    if (values.length < 2) return '';
    const { low, high } = extremes(values);
    return `Across ${values.length} age groups, the second 20K ranged from ${change(low.value)} (${low.label}) to ${change(high.value)} (${high.label}) than the first.`;
  }
  if (id === 'sections') {
    // As the H1 says it: the share of the gap that opened after 20K.
    const g = gapShape(answer);
    if (!g) return '';
    const ref = reference ? gapShape(reference.answer) : null;
    const lead = course ? `${opening}, near ${near}, ` : reference && reference.goal !== goal ? `Near ${near}, ` : '';
    const said = `${Math.round(g.share * 100)}% of the ${mss(g.total)} gap opened after 20K`;
    return `${lead}${said}${ref && reference ? `, against ${Math.round(ref.share * 100)}% ${against(reference)}` : ''}.`;
  }
  if (id === 'profile') {
    // The shape, as the page's H1 says it (fast early, slow late against even pace), against the example's.
    const p = paceShape(answer, goal, units);
    if (!p) return '';
    const ref = reference ? paceShape(reference.answer, reference.goal, units) : null;
    const per = units === 'mi' ? 'mile' : 'kilometer';
    return `${course ? `${opening}, near` : 'Near'} ${near}, finishes ran ${p.first ? `the first 5K ${p.first} seconds a ${per} slow, then up to ${p.fast} fast before 20K and ${p.slow} slow after it` : `${p.fast} seconds a ${per} fast early and ${p.slow} slow late`}${ref && reference ? `, against ${ref.fast} and ${ref.slow} ${against(reference)}` : ''}.`;
  }
  if (id === 'ambition') {
    // Whole percent, as the chart's readout shows it; against the example's curve at the same time.
    const at = shareUnder(answer, goal);
    if (!Number.isFinite(at)) return '';
    const ref = reference ? shareUnder(reference.answer, reference.city === city ? reference.goal : goal) : NaN;
    const cmp = reference && Number.isFinite(ref)
      ? reference.city !== city ? `, against ${ref}% on every course` : reference.goal !== goal ? `, against ${ref}% under ${clock(reference.goal * 60)}` : ''
      : '';
    return `${course ? `${opening}, ` : ''}${at}% of finishes were under ${near}${cmp}.`;
  }
  if (id === 'gains') {
    // As the H1 says it: the share of the time found after 30K, against the example's.
    const share = (a: GuideAnswer) => {
      const v = (a.charts[0]?.rows ?? []).map(r => Number(r.value));
      const total = v.reduce((x, y) => x + y, 0);
      return v.length === 3 && v.every(Number.isFinite) && total > 0 ? Math.round((100 * v[2]) / total) : NaN;
    };
    const mine = share(answer);
    if (!Number.isFinite(mine)) return '';
    const ref = reference ? share(reference.answer) : NaN;
    return `${course ? `${opening}, near` : 'Near'} ${near}, improving finishes found ${mine}% of their time after 30K${reference && Number.isFinite(ref) ? `, against ${ref}% ${against(reference)}` : ''}.`;
  }
  if (id === 'terrain') {
    // Each 5K against the same 5K on every course combined (lib/terrain-reading.ts), as the page's answer reads it.
    const t = terrainShape(answer, baseline);
    if (!t) return '';
    const ref = reference ? terrainShape(reference.answer, reference.baseline) : null;
    const refName = reference ? cityName(reference.city) : '';
    const cmp = ref?.reading?.slower && reference && reference.city !== city ? `, against ${Math.round(ref.reading.vs)}% on ${refName}’s` : '';
    if (!t.reading) {
      // No 5K after the first climbs the floor: say so as a reading, with the course's biggest climb from the data.
      const later = t.gain.map((g, i) => (i > 0 && Number.isFinite(g) ? g : -Infinity));
      const top = Math.max(...later);
      if (!Number.isFinite(top)) return '';
      const first = Number.isFinite(t.gain[0]) && t.gain[0] >= TERRAIN_CLIMB_M;
      return `${first ? 'After the first 5K, ' : ''}${name} has no real climb: its biggest 5K gains ${wholeElevation(top, units)}.`;
    }
    return t.reading.slower
      ? `${name}’s ${sectionLabel(MARATHON_SECTION_ENDS[t.reading.i])} climb ran ${Math.round(t.reading.vs)}% slower than elsewhere${cmp}.`
      : `No climb ${inRace(name)} ran more than 1% slower than elsewhere${cmp}.`;
  }
  return '';
}

type ExplorerProps = {
  definition: AnalysisDefinition; summary: PersonalSummary; initialAnswer: GuideAnswer; start?: Profile;
  /**
   * Hills: each drawable course's supplied elevation profile and its step, every course combined at each finish-time
   * bucket (the comparison's baseline), and the courses never offered (a profile that reads the water under a bridge).
   */
  terrain?: { elevations: Record<string, number[]>; step: number; baselines?: Record<string, number[]>; hidden?: string[] };
  /**
   * What the explorer shows before the visitor changes anything. The page's answer already states the example, so the
   * explorer never repeats its headline: 'chart' draws the example's chart alone (the page's only picture of it),
   * 'none' only the selection row, when the answer above already draws that chart. Any other selection shows its
   * headline and chart; the example set again shows one line back to the answer ('none').
   */
  untouched?: 'chart' | 'none';
  /**
   * The visitor's selection takes over the page's answer card (HeroSwap) instead of drawing a second copy of its chart
   * under the form: the form then shows its one-line headline alone.
   */
  hero?: boolean;
};

/** One explorer's state: its selection row, the form's fields and submit, and what follows the form. */
type GuideExplorerParts = { formId: string; summaryText: string; busy: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void; fields: ReactNode; after: ReactNode };

/**
 * The explorer of a guide analysis as state and parts (the redesign spec, sections 3.5 and 4.2): course, finish time and
 * the refinements in one form (every S2-pinned label kept), then the selection's headline and one chart. The page's
 * default is drawn at build (`initialAnswer` for `start`, the all-course 4:00 example unless the page says otherwise);
 * any other selection loads its course's published aggregate.
 */
function useGuideExplorer({ definition, summary, initialAnswer, start = EXAMPLE_PROFILE, terrain, untouched = 'chart', hero = false }: ExplorerProps): GuideExplorerParts {
  const { units } = useUnits();
  const formId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const text = (value: string | undefined) => unitText(value || '', units);
  const [profile, setProfile] = useState<Profile>(start);
  const [draft, setDraft] = useState<Profile>(start);
  const [timeText, setTimeText] = useState(clock(start.goal * 60));
  const [previousText, setPreviousText] = useState('');
  const [data, setData] = useState<CityData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [retry, setRetry] = useState(0);
  const [changed, setChanged] = useState(false);
  const [refining, setRefining] = useState(false);
  const courseOnly = definition.id === 'terrain';
  const city = summary.cities.find(row => row.city === profile.city) ?? summary.cities.find(row => row.city === start.city)!;
  const setSelection = (next: Profile) => {
    setProfile(next); setDraft(next); setTimeText(clock(next.goal * 60)); setPreviousText(next.previous === null ? '' : clock(next.previous * 60));
    setRefining(next.age !== 'all' || next.gender !== 'all' || next.previous !== null);
  };
  useEffect(() => {
    // units=km alone is not a comparison: a kilometres visitor arriving from a link still starts with the example.
    const restore = () => {
      const query = new URLSearchParams(window.location.search); query.delete('units');
      // Without a time in the address, the page's own starting time (finish-time context opens on the H1's 3:00).
      const parsed = readAnalysisProfile(window.location.search, summary);
      const read = query.has('goal') ? parsed : { ...parsed, goal: start.goal };
      // A course-only analysis never shows "All courses": without a course in the address it opens on its own.
      // Hills compares a course with every course at the same time, for all ages and genders: its refinements are not offered.
      const course = courseOnly ? { ...read, age: 'all', gender: 'all', previous: null } : read;
      setSelection(courseOnly && (read.city === EXAMPLE_PROFILE.city || !query.has('race') || terrain?.hidden?.includes(read.city)) ? { ...course, city: start.city } : course);
      setChanged(query.toString() !== ''); setFormError('');
    };
    restore(); window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [summary, courseOnly, start.city, start.goal, terrain?.hidden]);
  useEffect(() => {
    if (sameProfile(profile, start)) { setLoading(false); setError(''); return; }
    const controller = new AbortController();
    setLoading(true); setError('');
    loadAnalysisAggregate<CityData>(city.file, city.city, summary.as_of, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setData(value); setLoading(false); } })
      .catch(reason => { if (!controller.signal.aborted) { setError(loadErrorText(reason, 'The comparison could not load. Check your connection and try again.')); setLoading(false); } });
    return () => controller.abort();
  }, [city.file, city.city, summary.as_of, profile, retry, start]);
  const answer = useMemo(() => {
    if (sameProfile(profile, start)) return initialAnswer;
    if (data?.city !== profile.city) return null;
    return buildGuide(data, summary, profile).find(item => item.id === definition.id)!;
  }, [data, profile, summary, definition.id, initialAnswer, start]);
  const hasResults = !!answer?.charts.length;
  const applyProfile = (nextProfile: Profile) => {
    trackAnalytics('analysis_filters_applied', { analysis: definition.id, course_scope: nextProfile.city === 'All courses' ? 'all' : 'single' });
    setSelection(nextProfile); setChanged(true); setFormError('');
    window.history.pushState(null, '', unitHref(window.location.pathname + profileSearch(nextProfile), units));
    if (hero) showAnswerCard();
  };
  const baseline = terrain?.baselines?.[String(targetBucket(profile.goal))];
  // The page's own example, which the selection's headline is measured against (and, on pacing pattern, drawn beside).
  const reference = useMemo<HeadlineReference>(() => ({ answer: initialAnswer, goal: start.goal, city: start.city, baseline: terrain?.baselines?.[String(targetBucket(start.goal))] }), [initialAnswer, start.goal, start.city, terrain?.baselines]);
  const visibleAnswer = answer ? insightHeadline(definition.id, answer, profile.goal, units, profile.city, baseline, reference) || findingText(answer, units) : '';
  const field = (key: string) => `${formId}-${key}`;
  const timeLabel = ['profile', 'terrain', 'gains', 'age'].includes(definition.id) ? 'Finish time to explore' : 'Target time';
  // Only the choices that matter: the course, the time, and a refinement once one is set (never "All ages").
  // Finish-time context reads its time as a mark ("All courses · under 3:00"), so its 3:00 never reads as the visitor's goal.
  const summaryText = [cityName(profile.city), ...(definition.controls.time ? [`${definition.id === 'ambition' ? 'under ' : ''}${clock(profile.goal * 60)}`] : []), ...(profile.age === 'all' ? [] : [profile.age]),
    ...(profile.gender === 'all' ? [] : [profile.gender]), ...(profile.previous === null ? [] : [`earlier ${clock(profile.previous * 60)}`])].join(' · ');
  const cityOptions = summary.cities.filter(row => !courseOnly || (row.city !== EXAMPLE_PROFILE.city && !terrain?.hidden?.includes(row.city)));
  const terrainExtras: TerrainExtras | undefined = terrain ? { elevation: terrain.elevations[profile.city] ?? null, step: terrain.step, baseline } : undefined;
  const refinements = (
          <div className="explore-fields">
            {definition.controls.age && <div className="field"><label className="field-label" htmlFor={field('age')}>Age group</label><select id={field('age')} className="select" value={draft.age} onChange={event => setDraft({ ...draft, age: event.target.value })}>{AGE_OPTIONS.map(age => <option key={age} value={age}>{age === 'all' ? 'All ages' : age}</option>)}</select></div>}
            <div className="field"><label className="field-label" htmlFor={field('gender')}>Recorded gender</label><select id={field('gender')} className="select" value={draft.gender} onChange={event => setDraft({ ...draft, gender: event.target.value })}><option value="all">All</option><option value="Women">Women</option><option value="Men">Men</option></select></div>
            {definition.controls.previous && <div className="field"><label className="field-label" htmlFor={field('previous')}>Earlier marathon · optional</label><input id={field('previous')} className="input" value={previousText} onChange={event => setPreviousText(keypadInput(event.target, event.nativeEvent))} onBlur={() => { const m = previousText.trim() ? parseMinutes(previousText) : null; if (m !== null) setPreviousText(clock(m * 60)); }} placeholder="e.g. 4:15" inputMode="decimal" spellCheck={false} autoComplete="off" /></div>}
          </div>
  );
  // The form as typed: Update comparison does something only once it differs from the selection on screen (a time that
  // does not parse counts as a change, so its message shows).
  const typedGoal = definition.controls.time ? parseMinutes(timeText) : draft.goal;
  const typedEarlier = definition.controls.previous ? (previousText.trim() ? parseMinutes(previousText) : null) : draft.previous;
  const ready = typedGoal === null || (definition.controls.previous && !!previousText.trim() && typedEarlier === null) || !sameProfile({ ...draft, goal: typedGoal, previous: typedEarlier }, profile);
  // The page's own example, set again after a change: the answer above already draws it.
  const atExample = sameProfile(profile, start);
  const shown = changed || untouched === 'chart';
  // The answer card follows the selection (HeroSwap): the selection drawn on the answer's own chart, in its grammar, its
  // "All numbers" under the card, while it differs from the example (critic round 5: a second chart of the same kind
  // under the form, on paper, doubled the page).
  const selectedAge = profile.age === 'all' ? undefined : profile.age;
  useEffect(() => {
    if (!hero) return;
    const parts = changed && !atExample && answer && hasResults ? explorerParts({ id: definition.id, answer, goal: profile.goal, units, valuesId: `${formId}-values`, selectedAge,
      terrain: terrain ? { elevation: terrain.elevations[profile.city] ?? null, step: terrain.step, baseline } : undefined,
      yours: profile.goal !== start.goal, reference: { answer: reference.answer, goal: reference.goal, label: profile.city !== start.city ? (start.city === EXAMPLE_PROFILE.city ? 'Every course' : cityName(start.city)) : 'Every finish' }, apart: true }) : null;
    // The dek's line while the card draws the selection: what it shows, and whose the H1 is.
    const example = `${start.city === EXAMPLE_PROFILE.city ? 'all courses' : cityName(start.city)}${profile.goal !== start.goal ? ` at ${clock(start.goal * 60)}` : ''}`;
    sendHero(parts ? { kicker: summaryText, chart: parts.chart, values: parts.values, scope: `Showing ${summaryText} below. The headline is for ${example}.` } : null);
  }, [hero, changed, atExample, answer, hasResults, definition.id, profile.goal, profile.city, selectedAge, summaryText, units, terrain, baseline, formId, start.goal, start.city, reference]);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready) return;
    const goal = typedGoal, earlier = typedEarlier;
    if (goal === null || goal < GOAL_MIN || goal > GOAL_MAX) { setFormError('Enter a time between ' + clock(GOAL_MIN * 60) + ' and ' + clock(GOAL_MAX * 60) + ', using hours:minutes.'); return; }
    if (previousText.trim() && definition.controls.previous && (earlier === null || earlier < 90 || earlier > 720)) { setFormError('Enter your earlier marathon time in hours:minutes, or leave it blank.'); return; }
    applyProfile({ ...draft, goal, previous: earlier });
  };
  const fields = <>
    {(definition.controls.course || definition.controls.time) && <div className="explore-fields">
      {definition.controls.course && <div className="field"><label className="field-label" htmlFor={field('course')}>Course</label><select id={field('course')} className="select" value={draft.city} onChange={event => setDraft({ ...draft, city: event.target.value })}>{cityOptions.map(row => <option key={row.city} value={row.city}>{cityName(row.city)}</option>)}</select></div>}
      {definition.controls.time && <div className="field"><label className="field-label" htmlFor={field('time')}>{timeLabel}</label><input id={field('time')} className="input" value={timeText} onChange={event => setTimeText(keypadInput(event.target, event.nativeEvent))} onBlur={() => { const m = parseMinutes(timeText); if (m !== null) setTimeText(clock(m * 60)); }} placeholder="4:00" inputMode="decimal" spellCheck={false} autoComplete="off" aria-describedby={field('time-help')} /><p className="field-hint" id={field('time-help')}>Hours:minutes.<KeypadHint /></p></div>}
    </div>}
    {courseOnly ? null : definition.controls.course || definition.controls.time
      ? <details className="profile-refinements" open={refining} onToggle={event => setRefining(event.currentTarget.open)}><summary>Refine by {definition.controls.age ? 'age, ' : ''}gender{definition.controls.previous ? ' or an earlier marathon' : ''}</summary>{refinements}</details>
      : refinements}
    {formError && <p className="field-error" role="alert">{formError}</p>}
    <ExploreSubmit ready={ready} />
  </>;
  const after = <>
    <div className="sr-only" role="status">{loading ? 'Loading your comparison.' : changed && answer ? `Comparison updated: ${summaryText}.` : ''}</div>
    <div className="miy-results">
      {loading && !answer ? <p className="explore-state">Loading the comparison…</p>
        : error ? <div className="explore-state" role="alert"><p>{error}</p><button className="btn btn-secondary is-compact" onClick={() => setRetry(value => value + 1)} type="button">Try loading again</button></div>
        : changed && atExample && untouched === 'none' ? <AnswerAbove />
        : answer && shown ? <div className="explore-results">
          {changed && !atExample ? <h2 className="explore-title">{keepTogether(text(visibleAnswer))}</h2> : null}
          {answer.widened && <p className="explore-note">{text(answer.widened)}</p>}
          {!hasResults ? <div className="explore-state"><p>Try All courses, fewer refinements or another finish time.</p><button className="btn btn-secondary is-compact" type="button" onClick={() => applyProfile(start)}>Back to the example</button></div>
            : hero ? null
            : <ExplorerChart id={definition.id} answer={answer} goal={profile.goal} units={units} terrain={terrainExtras} valuesId={`${formId}-values`} selectedAge={selectedAge} example={atExample} yours={profile.goal !== start.goal} />}
        </div> : null}
    </div>
  </>;
  return { formId, summaryText, busy: loading, onSubmit, fields, after };
}

/**
 * The explorer of a guide analysis (Make it yours, the redesign spec, sections 3.5 and 4.2): its form in a sheet under
 * 900 px and inline from 900 px, then the selection's results (useGuideExplorer).
 */
export default function AnalysisExplorer(props: ExplorerProps) {
  const x = useGuideExplorer(props);
  return <div className="analysis-layout explorer guide-explorer">
    <MakeItYours id={`${x.formId}-miy`} summary={x.summaryText} busy={x.busy}>
      <form className="explore-form" onSubmit={x.onSubmit}>{x.fields}</form>
    </MakeItYours>
    {x.after}
  </div>;
}
