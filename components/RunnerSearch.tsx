'use client';

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { UnitLink as Link, useUnits } from './UnitsProvider';
import type { UnitSystem } from '@/lib/units';
import RunnerContext from './RunnerContext';
import Arrow from './ui/Arrow';
import BigNumber from './ui/BigNumber';
import { LinkTerm } from './ui/TierTag';
import type { CopyEdition } from '@/lib/duplicate-editions-shared';
import type { ReportData } from '@/lib/report';
import type { LinkedYears } from '@/lib/report-year';
import { trackAnalytics } from '@/lib/analytics';
import { runnerHandoffHref } from '@/lib/analytics-policy';
import { unitHref } from '@/lib/unit-preference';
import { loadErrorText } from '@/lib/error-text';
import { POSSIBLE_MATCH, inline, possibleMatchCount } from '@/lib/tiers';
import {
  loadRunnerManifest, loadRunnerProfile, normalizeRunnerName, raceFinish, runnerProgression, searchRunnerNames,
  type RunnerManifest, type RunnerMatch, type RunnerProfile, type RunnerRace, type RunnerSearchAllow, type RunnerSearchResult,
} from '@/lib/runner-search';
import ProfileView from './runner/ProfileView';
import { EditionLabels, NO_COPIES, RecordList, RecordedDetails, analysed, finishLabel, inCopyEdition, onlyFinish, raceLabel } from './runner/records';
import { displayName } from '@/lib/runner-search';

// The record pieces moved to components/runner/ with lookup version 2; they are still reached from here by the verifiers
// that render them. What a search lists is loaded with the first search, not with the page (its first-load budget).
export { RunnerRecordDetails, RecordedDetails } from './runner/records';
const loadResults = () => import('./runner/SearchResults');
const SearchResults = lazy(() => loadResults().catch(() => ({ default: () => <p className="runner-note" role="alert">The list didn’t load. Reload the page to try again.</p> })));
/** A row's identity on the page (as matchKey in runner/SearchResults.tsx): its profile and its spelling. */
const matchKey = (row: RunnerMatch): string => `${row.shard}:${row.position}:${row.name}`;

const count = (value: number) => value.toLocaleString('en-US');
/** Above this many names the results ask for a first name, so a common surname never means paging through thousands. */
const NARROW_ABOVE = 100;
const errorMessage = (error: unknown) => loadErrorText(error, 'The records could not load. Please try again.');
/** How many matches a search found, in the bands analytics allows: never the names or the exact count. */
const resultBucket = (n: number) => n === 0 ? '0' : n === 1 ? '1' : n <= 5 ? '2-5' : '6+';
const MAX_QUERY = 120;

/**
 * Runner names never go in the page address. A search is kept in this tab's history entry (history.state.runnerQuery),
 * so Back, Forward and reload restore it without the name reaching a shared link, the host's logs or analytics.
 * Old links carried the name as ?q=; that value is still read once.
 */
function savedRunnerQuery(): string {
  const legacy = new URLSearchParams(window.location.search).get('q');
  const state: unknown = window.history.state;
  const kept = state && typeof state === 'object' ? (state as { runnerQuery?: unknown }).runnerQuery : undefined;
  return (legacy ?? (typeof kept === 'string' ? kept : '')).slice(0, MAX_QUERY);
}

/** Takes an old ?q= out of the address, keeping the search in this history entry only. */
function stripLegacyQuery(value: string) {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('q')) return;
  url.searchParams.delete('q');
  // A fresh state object: Next.js's patched replaceState then copies its own router state and adopts the clean address.
  window.history.replaceState({ runnerQuery: value }, '', url.pathname + url.search + url.hash);
}

/** Why a selected race has no pacing to show, in one sentence: "only the finish" is said only where it is true. */
function whyNoPacing(race: RunnerRace, shown: { manifest: RunnerManifest }, copies: readonly CopyEdition[]): string {
  if (onlyFinish(race)) return 'Only the finish was recorded, so there is no pacing to show.';
  if (race.distance === 'half') return 'Half marathons are listed with their recorded times, without a pacing view.';
  if (race.eligible && inCopyEdition({ race, ...shown }, copies)) return 'This race is shown with its recorded times only, without pacing or peer comparisons.';
  return `${race.reason ?? 'The timings or edition need further verification.'} There is no pacing to show for this race.`;
}

/** The goal field on /tools/compare reads 1:30 to 7:59 (lib/tools/plan.ts); a finish outside it opens the page bare. */
const compareLink = (seconds: number | null) => { const minutes = Math.floor((seconds ?? 0) / 60); return minutes < 90 || minutes >= 480 ? '/tools/compare' : runnerHandoffHref(`/tools/compare?t=${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`); };

/**
 * A selection with nothing to pace. One race is its own panel: the race and year, the finish as the page's figure, its
 * edition's label, why there is no pacing, and, for a marathon, one door on (December 22, 2026: a heading, a paragraph
 * and the profile's own row again had said the same thing three times). Several are listed under what they share.
 */
function RecordsOnly({ races, marathons, halves, manifest, copyEditions, includes }: { races: RunnerRace[]; marathons: RunnerRace[]; halves: RunnerRace[]; manifest: RunnerManifest; copyEditions: readonly CopyEdition[]; includes: ReactNode }) {
  if (races.length === 1) {
    const race = races[0], finish = raceFinish(race);
    return <section className="runner-analysis runner-record" aria-labelledby="runner-analysis-title">
      <h2 id="runner-analysis-title" className="runner-h">{raceLabel(race, manifest)}</h2>
      <p className="runner-record-finish">{finish === null ? finishLabel(race) : <BigNumber value={finishLabel(race)} sr={`Finish ${finishLabel(race)}`} size="l" />}</p>
      <p className="runner-race-tags tier-plain"><EditionLabels edition={manifest.editions[race.edition]} />{race.distance === 'half' ? <span>Half marathon</span> : null}</p>
      <p className="runner-record-why">{whyNoPacing(race, { manifest }, copyEditions)}</p>{includes}
      {race.distance === 'marathon' && finish !== null ? <Link className="runner-start runner-record-door" href={compareLink(finish)}><b>Compare this finish</b><span>See where it sits among recorded marathons.</span><Arrow /></Link> : null}
      <RecordedDetails race={race} manifest={manifest} copyEditions={copyEditions} explain={false} />
    </section>;
  }
  const finishes = races.every(onlyFinish);
  return <section className="runner-analysis" aria-labelledby="runner-analysis-title">
    <header className="runner-analysis-head"><h2 id="runner-analysis-title">{`${count(races.length)} recorded ${finishes ? 'finishes' : 'races'}`}</h2>
      <p>{finishes ? 'Only the finishes were recorded, so there is no pacing to show.' : 'None of these races has pacing to show. Each says why.'}</p>{includes}</header>
    {marathons.length > 0 && <>{halves.length > 0 && <h3 className="runner-h runner-records-h">Marathons</h3>}<RecordList races={marathons} manifest={manifest} copyEditions={copyEditions} /></>}
    {halves.length > 0 && <>{marathons.length > 0 && <h3 className="runner-h runner-records-h">Half marathons</h3>}<RecordList races={halves} manifest={manifest} copyEditions={copyEditions} /></>}
  </section>;
}

/**
 * The selected races. Marathon records with their own pacing view lead, in the race view (RunnerContext). Every other
 * selected record is listed with what was recorded: marathon records without a pacing report, with the lookup's reason,
 * and half marathons, which are listed with their finish and labels. The two distances are never set in one list or one
 * figure, and a possible match the visitor ticked is named as one.
 */
export function SelectedAnalysis({ races, manifest, units, copyEditions = NO_COPIES, report, listed, wet, years }: {
  races: RunnerRace[]; manifest: RunnerManifest; units: UnitSystem; copyEditions?: readonly CopyEdition[]; report?: ReportData; years?: LinkedYears;
  /** Cities whose route profile reads the water under a bridge: the view shows no climb for them. */
  wet?: readonly string[];
  /** The keys of the records the open profile above already lists with their tags and details: the analysis does not list them again. */
  listed?: ReadonlySet<string>;
}) {
  // Copy-edition records join the records without a pacing view: no best, count, year span, change or table row comes from them.
  const pacing = useMemo(() => races.filter(race => analysed({ race, manifest }, copyEditions)), [races, manifest, copyEditions]);
  const progression = useMemo(() => runnerProgression(pacing, manifest), [pacing, manifest]);
  const marathons = races.filter(race => race.distance === 'marathon' && !analysed({ race, manifest }, copyEditions));
  const halves = races.filter(race => race.distance === 'half');
  const possible = races.filter(race => race.possible).length;
  // What the visitor's own tick added: said wherever the selection is summed up, never left to read as the runner's.
  const includes = possible ? <p className="runner-note runner-includes">Includes <LinkTerm>{possibleMatchCount(possible, count)}</LinkTerm> you selected.</p> : null;
  if (!progression) return <RecordsOnly races={races} marathons={marathons} halves={halves} manifest={manifest} copyEditions={copyEditions} includes={includes} />;
  // The records without a pacing view that are not already on screen in the profile (one chosen from another match, say).
  const unlisted = marathons.filter(race => !listed?.has(race.key)), unlistedHalves = halves.filter(race => !listed?.has(race.key));
  // The focus race leads, in the view's own heading (or, with two or more, its select): round 4 cut the progression
  // card, its sentence and the race table (the table's numbers are in the comparison's All numbers).
  // A half ticked beside marathons is listed, never compared with them (m11, November 20, 2026: it dropped out of the
  // analysis without a word): the summary says so whenever one is selected.
  const halvesApart = halves.length ? <p className="runner-note runner-includes">{halves.length === 1 ? 'The half marathon you selected is listed, but it is not part of the comparison, which holds marathons only.' : `The ${count(halves.length)} half marathons you selected are listed, but they are not part of the comparison, which holds marathons only.`}</p> : null;
  return <section className="runner-analysis" aria-label={progression.valid.length === 1 ? 'The selected race' : 'The selected races'}>
    {includes}{halvesApart}
    <RunnerContext races={pacing} manifest={manifest} units={units} copyEditions={copyEditions} report={report} wet={wet} years={years} />
    {unlisted.length > 0 && <section className="runner-limited" aria-labelledby="runner-limited-title"><h3 id="runner-limited-title" className="runner-h">{`${count(unlisted.length)} selected ${unlisted.length === 1 ? 'record has' : 'records have'} limited analysis`}</h3><RecordList races={unlisted} manifest={manifest} copyEditions={copyEditions} /></section>}
    {unlistedHalves.length > 0 && <section className="runner-limited" aria-labelledby="runner-halves-title"><h3 id="runner-halves-title" className="runner-h">{`${count(unlistedHalves.length)} selected half ${unlistedHalves.length === 1 ? 'marathon' : 'marathons'}`}</h3><RecordList races={unlistedHalves} manifest={manifest} copyEditions={copyEditions} /></section>}
  </section>;
}

/**
 * The name search, its records and the selected races' analysis. The page (app/runners/page.tsx) writes the heading and
 * what the page is for, and passes a drawn example of a reading (`example`, until a search is made) and the ways in
 * without a name (`starts`): under the search until one is made, then under the matches until a race is chosen (a search
 * that finds none has its own next steps). From 900 px the search stands at the left and what it finds at the right, as
 * on the tools. `report` is what the race report needs from the build.
 * The field and its button work from the first paint: a search made while the search data still loads waits for it.
 */
export default function RunnerSearch({ copyEditions = NO_COPIES, report, example, starts, wet, years }: { copyEditions?: readonly CopyEdition[]; report?: ReportData; example?: ReactNode; starts?: ReactNode; wet?: string[]; years?: LinkedYears }) {
  const { units } = useUnits();
  const [manifest, setManifest] = useState<RunnerManifest | null>(null);
  const [manifestError, setManifestError] = useState('');
  const [manifestRetry, setManifestRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [waiting, setWaiting] = useState<string | null>(null);
  const [result, setResult] = useState<RunnerSearchResult | null>(null);
  // The steps the visitor pressed for in this search (a larger download): a new search starts with none.
  const [allow, setAllow] = useState<RunnerSearchAllow>({});
  const [moreLoading, setMoreLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [nameError, setNameError] = useState(false);
  // The race or year typed over a long list: with the page, kept while a profile is open. A typed value: in this state only.
  const [filter, setFilter] = useState('');
  const [backTo, setBackTo] = useState<string | null>(null);
  const [profile, setProfile] = useState<RunnerProfile | null>(null);
  // The search row that opened the profile, and the one that is loading.
  const [opened, setOpened] = useState<RunnerMatch | null>(null);
  const [profileLoading, setProfileLoading] = useState<string | null>(null);
  const [profileError, setProfileError] = useState('');
  // Once a match is opened the results and the search form fold to two controls, "All 531 matches" (back to the same page
  // of the list) and "New search", so the profile it opened is the next thing on screen (December 22, 2026: one "Change"
  // stood for both).
  const [listOpen, setListOpen] = useState(true);
  const [selected, setSelected] = useState<RunnerRace[]>([]);
  const [confirmed, setConfirmed] = useState<RunnerRace[] | null>(null);
  // Once the selection is viewed its bar folds to a quiet row ("3 races selected · Edit"): the orange button comes back
  // only when the selection changes (which sets the view aside), and Edit opens the chips to remove one.
  const [editing, setEditing] = useState(false);
  // A surname alone asks for a first name, and that field is then the screen's one search: the first form folds to a row
  // with Change (December 22, 2026: two fields and two Search buttons stood on one screen, the filled one for the old query).
  const [formOpen, setFormOpen] = useState(false);
  const searchController = useRef<AbortController | null>(null);
  const profileController = useRef<AbortController | null>(null);
  const profileHeading = useRef<HTMLHeadingElement>(null);
  const analysisRef = useRef<HTMLDivElement>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  // True once the visitor has pressed Search in this visit: only then does the "add a first name" field take focus
  // (a search restored by Back or a reload must not open a phone's keyboard).
  const pressed = useRef(false);
  const matches = result?.matches ?? [];

  const runSearch = useCallback(async (value: string, source: RunnerManifest) => {
    searchController.current?.abort(); profileController.current?.abort();
    const controller = new AbortController(); searchController.current = controller;
    setProfile(null); setOpened(null); setProfileLoading(null); setProfileError(''); setResult(null); setAllow({}); setMoreLoading(false); setPage(0); setFilter(''); setBackTo(null); setConfirmed(null); setSearchError(''); setListOpen(true); setFormOpen(false);
    if (!normalizeRunnerName(value)) { setSearched(''); setSearchLoading(false); return; }
    void loadResults().catch(() => {});
    setSearched(value.trim()); setSearchLoading(true);
    trackAnalytics('runner_search_submitted', {});
    try {
      const found = await searchRunnerNames(value, source, controller.signal);
      if (!controller.signal.aborted) { setResult(found); setSearchLoading(false); trackAnalytics('runner_search_completed', { outcome: found.matches.length ? 'matches' : 'no_matches', results: resultBucket(found.matches.length) }); }
    } catch (error) { if (!controller.signal.aborted) { setSearchError(errorMessage(error)); setSearchLoading(false); trackAnalytics('runner_search_completed', { outcome: 'error' }); } }
  }, []);
  /** A press for a step the search did not take by itself: the same search again, with that step allowed. It is no new search, so it sends no event. */
  const loadMore = async (step: 'whole' | 'beginnings') => {
    if (!manifest || !searched) return;
    searchController.current?.abort(); profileController.current?.abort();
    const controller = new AbortController(); searchController.current = controller;
    const allowed = { ...allow, [step]: true };
    setAllow(allowed); setMoreLoading(true); setSearchError(''); setProfile(null); setOpened(null); setProfileLoading(null); setProfileError(''); setListOpen(true);
    try {
      const found = await searchRunnerNames(searched, manifest, controller.signal, allowed);
      if (!controller.signal.aborted) { setResult(found); setPage(0); setBackTo(null); setMoreLoading(false); }
    } catch (error) { if (!controller.signal.aborted) { setSearchError(errorMessage(error)); setMoreLoading(false); } }
  };

  useEffect(() => {
    const controller = new AbortController(); setManifestError('');
    loadRunnerManifest(controller.signal).then(source => {
      if (controller.signal.aborted) return;
      setManifest(source);
      // Only a saved search fills the field, so a name typed while the search data loads is kept.
      const initial = savedRunnerQuery();
      if (initial) { setQuery(initial); void runSearch(initial, source); }
    }).catch(error => { if (!controller.signal.aborted) { setManifestError(errorMessage(error)); setWaiting(null); } });
    return () => { controller.abort(); searchController.current?.abort(); profileController.current?.abort(); };
  }, [manifestRetry, runSearch]);
  // A search pressed before the search data arrived runs as soon as it does.
  useEffect(() => {
    if (!manifest || waiting === null) return;
    const value = waiting; setWaiting(null); void runSearch(value, manifest);
  }, [manifest, waiting, runSearch]);
  useEffect(() => {
    // An old ?q= link: clean the address straight away. The timeout lets Next.js finish patching history on first load,
    // so its router adopts the clean address instead of restoring the old one.
    const initial = savedRunnerQuery();
    const timer = window.setTimeout(() => stripLegacyQuery(initial), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!manifest) return;
    let timer = 0;
    const restore = () => {
      const value = savedRunnerQuery();
      window.clearTimeout(timer); timer = window.setTimeout(() => stripLegacyQuery(value), 0);
      setQuery(value); if (value) void runSearch(value, manifest);
      else { searchController.current?.abort(); profileController.current?.abort(); setSearched(''); setResult(null); setSearchError(''); setSearchLoading(false); setMoreLoading(false); setProfileLoading(null); setProfileError(''); setProfile(null); setOpened(null); setConfirmed(null); }
    };
    window.addEventListener('popstate', restore); return () => { window.clearTimeout(timer); window.removeEventListener('popstate', restore); };
  }, [manifest, runSearch]);

  /** Opens the reading of the chosen races and brings the row that names it, with the answer right under it, under the header. */
  const view = (races: RunnerRace[], source: RunnerManifest) => {
    trackAnalytics('race_comparison_opened', { selection: races.length === 1 ? 'one' : 'multiple', availability: races.every(race => analysed({ race, manifest: source }, copyEditions)) ? 'eligible' : races.some(race => analysed({ race, manifest: source }, copyEditions)) ? 'mixed' : 'limited' });
    setConfirmed([...races]); setEditing(false);
    requestAnimationFrame(() => splitRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
  };
  const openProfile = async (row: RunnerMatch) => {
    if (!manifest) return;
    profileController.current?.abort(); const controller = new AbortController(); profileController.current = controller;
    setProfile(null); setOpened(null); setProfileLoading(matchKey(row)); setProfileError('');
    try {
      const value = await loadRunnerProfile(row.shard, row.position, manifest, controller.signal);
      if (controller.signal.aborted) return;
      setProfile(value); setOpened(row); setProfileLoading(null); setListOpen(false); trackAnalytics('runner_profile_opened', {});
      // A name with one recorded race of its own, and nothing chosen yet: its reading opens at once (review round 1,
      // December 19, 2026: ticking the only race and pressing "View the selected race" was two steps of ceremony). The
      // race stays ticked in its profile, behind "Change". A possible match is never ticked by the page (rule 10), and a
      // visitor who is combining races keeps the choice.
      const only = value.races.length === 1 && !value.races[0].possible ? value.races[0] : null;
      if (only && !selected.length) { setSelected([only]); view([only], manifest); }
    } catch (error) { if (!controller.signal.aborted) { setProfileError(errorMessage(error)); setProfileLoading(null); } }
  };
  // The opened profile's heading takes focus; with the list folded to one row above it, the focus scroll brings it up
  // under the header (its scroll margin).
  useEffect(() => { if (profile) profileHeading.current?.focus(); }, [profile]);
  // Once the chosen races' analysis is on screen, focus moves to its first heading, as the profile step's does, so a
  // keyboard or screen-reader user lands where the page scrolled (the scroll itself is the View button's).
  useEffect(() => {
    if (!confirmed) return;
    const heading = analysisRef.current?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [confirmed]);
  // A race is one record: its key names its source database and id, so a marathon and a half never share one.
  const toggleRace = (race: RunnerRace) => {
    setSelected(previous => previous.some(row => row.key === race.key) ? previous.filter(row => row.key !== race.key) : [...previous, race]);
    setConfirmed(null); setEditing(false);
  };
  // Only with matches: the empty page renders no number (a throwing toLocaleString must fail the results, not hydration).
  const selectedKeys = useMemo(() => new Set(selected.map(race => race.key)), [selected]);
  // The records the open profile lists, each with its tags and (without a pacing view) its details.
  const listed = useMemo(() => new Set((profile?.races ?? []).map(race => race.key)), [profile]);
  const busy = searchLoading || waiting !== null;
  // A search that finds no name sets the earlier selection aside (kept in state), so it neither reads as
  // that search's result or covers its next steps; the next search that finds a name brings the selection bar back.
  const noMatch = !!manifest && !!searched && !searchLoading && !searchError && !!result && !matches.length;
  const possibleSelected = selected.filter(race => race.possible).length;
  const selectionCount = !selected.length ? '' : `${count(selected.length)} ${selected.length === 1 ? 'race' : 'races'} selected${possibleSelected ? ` · includes ${possibleMatchCount(possibleSelected, count)} you selected` : ''}`;
  /** A search pressed for: the name stays in this history entry, never in the address (see savedRunnerQuery). Repeating a search adds no entry. */
  const submit = (typed: string) => {
    // An empty search says so at the field it asks for, and leaves what is on screen alone.
    if (!normalizeRunnerName(typed)) { setNameError(true); document.getElementById('runner-name')?.focus(); return; }
    pressed.current = true;
    const value = typed.trim().slice(0, MAX_QUERY);
    const address = new URL(window.location.href); address.searchParams.delete('q');
    const href = unitHref(address.pathname + address.search + address.hash, units);
    const state: unknown = window.history.state;
    if (state && typeof state === 'object' && (state as { runnerQuery?: unknown }).runnerQuery === value) window.history.replaceState({ runnerQuery: value }, '', href);
    else window.history.pushState({ runnerQuery: value }, '', href);
    if (manifest) void runSearch(typed, manifest);
    else { if (manifestError) setManifestRetry(attempt => attempt + 1); setWaiting(typed); }
  };
  /** The first name typed under a surname's results: the two words searched together. */
  const narrow = (first: string) => { const value = `${first.trim()} ${searched}`.slice(0, MAX_QUERY); setQuery(value); submit(value); };
  // One typed word: the results offer a field for a first name (a third word would hide a runner's own two-word
  // records, 72% of recorded names have at most two words, so a name of two or more words gets none).
  const oneWord = new Set(normalizeRunnerName(searched).split(' ').filter(Boolean)).size < 2;
  // A very common word typed alone: the count of names that hold it leads, never the few recorded under the one word.
  const alone = result?.alone ?? null;
  // The reading is open: the steps that led to it fold to one line, so the answer is the first thing under the heading.
  const folded = !!confirmed && !editing && selected.length > 0 && !!profile;
  // A match with one race of its own opened that race itself: there is nothing to change, and the way back undoes it.
  const sole = selected.length === 1 && profile?.races.length === 1 && profile.races[0].key === selected[0].key;
  const foldedLabel = !selected.length ? '' : sole || !manifest ? displayName(selected[0].name) : selected.length === 1 ? `${displayName(selected[0].name)} · ${raceLabel(selected[0], manifest)}` : selectionCount;
  // A profile is open: the form gives way to the two ways back.
  const reading = !!profile && !listOpen;
  const leave = () => { profileController.current?.abort(); setProfile(null); setOpened(null); setProfileError(''); setConfirmed(null); setEditing(false); setListOpen(true); if (sole) setSelected([]); };
  const toList = () => { setBackTo(opened ? matchKey(opened) : null); leave(); };
  const newSearch = () => {
    searchController.current?.abort(); leave();
    setQuery(''); setSearched(''); setResult(null); setBackTo(null); setFilter(''); setPage(0);
    requestAnimationFrame(() => document.getElementById('runner-name')?.focus());
  };
  const narrowing = !!result && !searchLoading && !searchError && (!!alone || matches.length > NARROW_ABOVE) && oneWord;

  return <>
    <div className={`runner-split${folded ? ' is-folded' : reading ? ' is-open' : ''}`} ref={splitRef}>
    <div className="runner-side">
    {reading ? <p className="runner-back">{matches.length > 1 ? <button type="button" className="btn btn-tertiary runner-all" onClick={toList}><Arrow dir="left" />All {count(matches.length)} matches</button> : null}<button type="button" className="btn btn-tertiary runner-new" onClick={newSearch}>New search</button></p> : null}
    {narrowing && !formOpen && !reading ? <p className="runner-results-row"><b>{searched}</b><button type="button" className="btn btn-tertiary" onClick={() => { setFormOpen(true); requestAnimationFrame(() => document.getElementById('runner-name')?.focus()); }}>Change</button></p> : null}
    <form className="runner-search-form ph-no-capture" role="search" hidden={reading || (narrowing && !formOpen)} onSubmit={event => {
      event.preventDefault();
      submit(query);
    }}><label htmlFor="runner-name" className="runner-search-label">Runner’s name</label><div className="runner-search-fields"><input id="runner-name" className="input" type="search" enterKeyHint="search" autoComplete="name" maxLength={120} value={query} onChange={event => { setQuery(event.target.value); setNameError(false); }} placeholder="First and last name" aria-invalid={nameError || undefined} aria-describedby={nameError ? 'runner-name-error' : undefined} />{nameError ? <p id="runner-name-error" className="runner-note runner-name-error" role="alert">Type a first and last name.</p> : null}<button className={`btn ${selected.length && !confirmed ? 'btn-secondary' : 'btn-primary'} runner-search-go`} type="submit" aria-busy={busy || undefined}>{busy ? 'Searching…' : 'Search'}</button></div></form>
    {waiting !== null && <p className="runner-note runner-status" role="status">Finding matching names…</p>}
    {manifestError && <div className="runner-error" role="alert"><p>{manifestError}</p><button type="button" className="btn btn-secondary is-compact" onClick={() => setManifestRetry(value => value + 1)}>Try again</button></div>}
    {searchError && <div className="runner-error" role="alert"><p>{searchError}</p>{searched && <button type="button" className="btn btn-secondary is-compact" onClick={() => manifest && void runSearch(searched, manifest)}>Try again</button>}</div>}
    {searchLoading && <p className="runner-note runner-status" role="status">Finding matching names…</p>}
    {!searched && starts}
    </div>
    <div className="runner-main">
    {!searched && !busy && example}
    <div className="runner-steps" hidden={folded}>
    {manifest && searched && result && !searchLoading && !searchError && !reading && <section className="runner-results ph-no-capture" aria-labelledby="runner-results-title"><Suspense fallback={<p className="runner-note" role="status">Finding matching names…</p>}>
      <SearchResults result={result} searched={searched} manifest={manifest} focusFirst={pressed.current && backTo === null} busy={busy} moreLoading={moreLoading} narrowing={narrowing} beginnings={!!allow.beginnings}
        page={page} onPage={setPage} filter={filter} onFilter={setFilter} loadingKey={profileLoading} back={backTo} onOpen={row => void openProfile(row)} onNarrow={narrow} onMore={step => void loadMore(step)} />
    </Suspense></section>}
    {profileError && <div className="runner-error" role="alert"><p>{profileError} Select the match again to retry.</p></div>}
    <div id="runner-profile" className="ph-no-capture">{manifest && profile && opened && <ProfileView profile={profile} manifest={manifest} opened={opened.name} copyEditions={copyEditions} selected={selectedKeys} onToggle={toggleRace} headingRef={profileHeading} />}</div>
    {searched && matches.length > 0 && !searchLoading && !searchError && !selected.length && !profile && starts}
    </div>
    {/* With the reading open, everything above it is the way back and this one line: whose race it is and, where there
        was something to choose, "Change races", which brings the races back (review round 1, December 19, 2026: the form,
        the match bar, the profile and a "1 race selected" box stood between the heading and the answer). */}
    {manifest && selected.length > 0 && !noMatch && (confirmed && !editing
      ? <section className="runner-selection is-quiet ph-no-capture" aria-labelledby="runner-selection-title"><p className="runner-selection-row"><span id="runner-selection-title">{foldedLabel}</span>{sole ? null : <button type="button" className="btn btn-tertiary runner-edit" aria-expanded={false} onClick={() => setEditing(true)}>Change races</button>}</p></section>
      : <section className="runner-selection ph-no-capture" aria-labelledby="runner-selection-title"><h2 id="runner-selection-title" className="sr-only">{selectionCount}</h2><ul className="runner-chips">{selected.map(race => <li key={race.key}><span>{raceLabel(race, manifest)} · {finishLabel(race)}{race.distance === 'half' ? <small> · half marathon</small> : !analysed({ race, manifest }, copyEditions) ? <small> · recorded times</small> : null}{race.possible ? <small> · {inline(POSSIBLE_MATCH)}</small> : null}</span><button type="button" onClick={() => toggleRace(race)} aria-label={`Remove ${race.name}, ${raceLabel(race, manifest)}, record ${race.key}`}><span aria-hidden="true" className="runner-chip-x" /></button></li>)}</ul>{possibleSelected ? <p className="runner-note runner-selection-note">Includes {possibleMatchCount(possibleSelected, count)} you selected.</p> : null}<div className="runner-selection-actions">{confirmed
        ? <button className="btn btn-tertiary runner-done" type="button" aria-expanded={true} onClick={() => setEditing(false)}>Done</button>
        : <button className="btn btn-primary is-compact button-primary" type="button" onClick={() => view(selected, manifest)}>{selected.length === 1 ? 'View the selected race' : `View ${count(selected.length)} selected races`}<Arrow /></button>}<button className="btn btn-tertiary runner-clear" type="button" onClick={() => { setSelected([]); setConfirmed(null); setEditing(false); }}>Clear</button></div></section>)}
    </div>
    </div>
    {/* The analysis reads under the search and what it found, outside their column (from 900 px it is wider, on the
        same axis). */}
    <div ref={analysisRef} className="runner-reading ph-no-capture">{confirmed && manifest && !noMatch && <SelectedAnalysis races={confirmed} manifest={manifest} units={units} copyEditions={copyEditions} report={report} listed={listed} wet={wet} years={years} />}</div>
  </>;
}
