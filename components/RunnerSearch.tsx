'use client';

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useUnits } from './UnitsProvider';
import { useEarlyEntry } from './useEarlyEntry';
import type { UnitSystem } from '@/lib/units';
import RunnerContext from './RunnerContext';
import Arrow from './ui/Arrow';
import BigNumber from './ui/BigNumber';
import { LinkTerm } from './ui/TierTag';
import type { CopyEdition } from '@/lib/duplicate-editions-shared';
import type { ReportData } from '@/lib/report';
import type { LinkedYears } from '@/lib/report-year';
import type { RaceDoor } from './runner/SearchResults';
import { trackAnalytics } from '@/lib/analytics';
import { unitHref } from '@/lib/unit-preference';
import { loadErrorText } from '@/lib/error-text';
import { POSSIBLE_MATCH, inline, possibleMatchCount } from '@/lib/tiers';
import {
  loadRunnerManifest, loadRunnerProfile, normalizeRunnerName, raceFinish, searchRunnerNames,
  type RunnerManifest, type RunnerMatch, type RunnerProfile, type RunnerRace, type RunnerSearchAllow, type RunnerSearchResult,
} from '@/lib/runner-search';
import { CompareDoor, EditionLabels, NO_COPIES, RecordedDetails, analysed, finishLabel, nameForms, profileNames, raceLabel, whyNoPacing } from './runner/records';

// The record pieces moved to components/runner/ with lookup version 2; they are still reached from here by the verifiers
// that render them. What a search lists, and a profile's races, are loaded with the first search, not with the page (its first-load budget).
export { RunnerRecordDetails, RecordedDetails } from './runner/records';
const loadResults = () => import('./runner/SearchResults');
const failed = () => ({ default: () => <p className="runner-note" role="alert">The list didn’t load. Reload the page to try again.</p> });
const SearchResults = lazy(() => loadResults().catch(failed));
const ProfileView = lazy(() => loadResults().then(module => ({ default: module.ProfileView })).catch(failed));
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
 * What a history entry of this page holds (December 23, 2026: Back from an opened result lost the search): the search,
 * the list's filter, page and the steps pressed for, the row that is open (its matchKey) and the race whose report is.
 */
type Kept = { runnerQuery: string; runnerFilter?: string; runnerPage?: number; runnerAllow?: RunnerSearchAllow; runnerOpen?: string; runnerReport?: string };
/**
 * Runner names never go in the page address. A view is kept in this tab's history entry (history.state), so Back,
 * Forward and reload restore it without the name reaching a shared link, the host's logs or analytics.
 * Old links carried the name as ?q=; that value is still read once.
 */
function saved(): Kept {
  const kept: Kept | null = window.history.state, query = new URLSearchParams(window.location.search).get('q') ?? kept?.runnerQuery;
  return { ...kept, runnerQuery: String(query ?? '').slice(0, MAX_QUERY) };
}

/** Takes an old ?q= out of the address, keeping the search in this history entry only. */
function stripLegacyQuery(value: string) {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('q')) return;
  url.searchParams.delete('q');
  // A fresh state object: Next.js's patched replaceState then copies its own router state and adopts the clean address.
  window.history.replaceState({ runnerQuery: value }, '', url.pathname + url.search + url.hash);
}

/**
 * One race with nothing to pace, as its own panel: the race and year, the finish as the page's figure, its edition's
 * labels (each a link to what it means), why there is no pacing, and, for a marathon, one door on (December 22, 2026).
 */
function RecordOnly({ race, manifest, copyEditions }: { race: RunnerRace; manifest: RunnerManifest; copyEditions: readonly CopyEdition[] }) {
  return <section className="runner-analysis runner-record" aria-labelledby="runner-analysis-title"><div>
    <h2 id="runner-analysis-title" className="rc-hero-race">{raceLabel(race, manifest)}</h2>
    <p className="runner-record-finish">{raceFinish(race) === null ? finishLabel(race) : <BigNumber value={finishLabel(race)} sr={`Finish ${finishLabel(race)}`} size="l" />}</p>
    <p className="runner-race-tags tier-plain"><EditionLabels edition={manifest.editions[race.edition]} link />{race.distance === 'half' ? <span>Half marathon</span> : null}</p>
    <p className="runner-record-why">{whyNoPacing({ race, manifest }, copyEditions)}</p>
    <CompareDoor race={race} manifest={manifest} /></div>
    <RecordedDetails race={race} manifest={manifest} copyEditions={copyEditions} explain={false} />
  </section>;
}

/**
 * The races to read. Only a marathon with a pacing view can be chosen from several (ProfileView), so the race view
 * (RunnerContext) holds marathons alone; a name whose one race has nothing to pace opens that race's own panel. A
 * possible match the visitor ticked is named as one. `named`: the races are of more than one name, so each says its own.
 */
export function SelectedAnalysis({ races, manifest, units, copyEditions = NO_COPIES, report, named, wet, years, reporting, onReport }: {
  races: RunnerRace[]; manifest: RunnerManifest; units: UnitSystem; copyEditions?: readonly CopyEdition[]; report?: ReportData; years?: LinkedYears; named?: boolean; reporting?: string | null; onReport?: (key: string) => void;
  /** Cities whose route profile reads the water under a bridge: the view shows no climb for them. */
  wet?: readonly string[];
}) {
  // A copy edition's record has no pacing view: no count, comparison or finish on the strip comes from it.
  const pacing = useMemo(() => races.filter(race => analysed({ race, manifest }, copyEditions)), [races, manifest, copyEditions]);
  if (!pacing.length) return <RecordOnly race={races[0]} manifest={manifest} copyEditions={copyEditions} />;
  // What the visitor's own tick added: said where the selection is summed up, never left to read as the runner's.
  const possible = races.filter(race => race.possible).length;
  return <section className="runner-analysis" aria-label={pacing.length === 1 ? 'The selected race' : 'The selected races'}>
    {possible ? <p className="runner-note runner-includes">Includes <LinkTerm>{possibleMatchCount(possible, count)}</LinkTerm> you selected.</p> : null}
    <RunnerContext races={pacing} manifest={manifest} units={units} copyEditions={copyEditions} report={report} wet={wet} years={years} named={named} reporting={reporting} onReport={onReport} />
  </section>;
}

/**
 * The name search, its records and the selected races' analysis. The page (app/runners/page.tsx) writes the heading and
 * what the page is for (`head`; an opened runner's name takes its place as the page's one h1), and passes a drawn example of a reading (`example`, until a search is made) and the ways in
 * without a name (`starts`): under the search until one is made, then under the matches until a race is chosen (a search
 * that finds none has its own next steps). From 900 px the search stands at the left and what it finds at the right, as
 * on the tools. `report` is what the race report needs from the build.
 * The field works from the first paint: a name typed before the page's scripts are ready is kept (Search pressed that
 * early does nothing: the form's own submission would load the page again without the name), and a search made while the
 * search data still loads waits for it.
 */
export default function RunnerSearch({ copyEditions = NO_COPIES, report, head, example, starts, wet, years, races }: { copyEditions?: readonly CopyEdition[]; report?: ReportData; head?: ReactNode; example?: ReactNode; starts?: ReactNode; wet?: string[]; years?: LinkedYears; races?: readonly RaceDoor[] }) {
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
  // Once the selection is viewed its bar folds to the reading's heading, the runner's name with "Change races" beside it:
  // the orange button comes back only when the selection changes (which sets the view aside).
  const [editing, setEditing] = useState(false);
  // A surname alone asks for a first name, and that field is then the screen's one search: the first form folds to a row
  // with Change (December 22, 2026: two fields and two Search buttons stood on one screen, the filled one for the old query).
  const [formOpen, setFormOpen] = useState(false);
  // The race whose report is open (its key): "Back to the analysis" then takes the place of "All matches".
  const [reporting, setReporting] = useState<string | null>(null);
  // The last list a search loaded, for the entries that hold its query: Back and Forward never search for it again.
  const loaded = useRef<{ query: string; found: RunnerSearchResult } | null>(null);
  const searchController = useRef<AbortController | null>(null);
  const profileController = useRef<AbortController | null>(null);
  const nameHeading = useRef<HTMLHeadingElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  useEarlyEntry(nameField, '', entry => { if (!saved().runnerQuery) setQuery(entry); });
  const analysisRef = useRef<HTMLDivElement>(null);
  // True once the visitor has pressed Search in this visit: only then does the "add a first name" field take focus
  // (a search restored by Back or a reload must not open a phone's keyboard).
  const pressed = useRef(false);
  // True while the selection is the page's own (a profile's races, opened at once): it goes with the profile. A tick
  // makes it the visitor's, which stays across profiles.
  const auto = useRef(false);
  const matches = result?.matches ?? [];
  const setAside = useCallback(() => { if (auto.current) { auto.current = false; setSelected([]); } }, []);

  const runSearch = useCallback(async (value: string, source: RunnerManifest, kept?: Kept) => {
    searchController.current?.abort(); profileController.current?.abort();
    const controller = new AbortController(); searchController.current = controller;
    setAside(); setProfile(null); setOpened(null); setProfileLoading(null); setProfileError(''); setResult(null); setAllow(kept?.runnerAllow ?? {}); setMoreLoading(false); setPage(0); setFilter(''); setBackTo(null); setConfirmed(null); setReporting(null); setSearchError(''); setListOpen(true); setFormOpen(false);
    if (!normalizeRunnerName(value)) { setSearched(''); setSearchLoading(false); return; }
    void loadResults().catch(() => {});
    setSearched(value.trim()); setSearchLoading(true);
    trackAnalytics('runner_search_submitted', {});
    try {
      const found = await searchRunnerNames(value, source, controller.signal, kept?.runnerAllow);
      if (!controller.signal.aborted) { loaded.current = { query: value.trim(), found }; setResult(found); setSearchLoading(false); if (kept) land.current(kept, found); trackAnalytics('runner_search_completed', { outcome: found.matches.length ? 'matches' : 'no_matches', results: resultBucket(found.matches.length) }); }
    } catch (error) { if (!controller.signal.aborted) { setSearchError(errorMessage(error)); setSearchLoading(false); trackAnalytics('runner_search_completed', { outcome: 'error' }); } }
  }, [setAside]);
  /** A press for a step the search did not take by itself: the same search again, with that step allowed. It is no new search, so it sends no event. */
  const loadMore = async (step: 'whole' | 'beginnings') => {
    if (!manifest || !searched) return;
    searchController.current?.abort(); profileController.current?.abort();
    const controller = new AbortController(); searchController.current = controller;
    const allowed = { ...allow, [step]: true };
    setAllow(allowed); setMoreLoading(true); setSearchError(''); setProfile(null); setOpened(null); setProfileLoading(null); setProfileError(''); setListOpen(true);
    try {
      const found = await searchRunnerNames(searched, manifest, controller.signal, allowed);
      if (!controller.signal.aborted) { loaded.current = { query: searched, found }; setResult(found); setPage(0); setBackTo(null); setMoreLoading(false); }
    } catch (error) { if (!controller.signal.aborted) { setSearchError(errorMessage(error)); setMoreLoading(false); } }
  };

  useEffect(() => {
    const controller = new AbortController(); setManifestError('');
    loadRunnerManifest(controller.signal).then(source => {
      if (controller.signal.aborted) return;
      setManifest(source);
      // Only a saved search fills the field, so a name typed while the search data loads is kept.
      const kept = saved();
      if (kept.runnerQuery) { setQuery(kept.runnerQuery); void runSearch(kept.runnerQuery, source, kept); }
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
    const initial = saved().runnerQuery;
    const timer = window.setTimeout(() => stripLegacyQuery(initial), 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!manifest) return;
    let timer = 0;
    const restore = () => {
      const kept = saved(), value = kept.runnerQuery, list = loaded.current;
      window.clearTimeout(timer); timer = window.setTimeout(() => stripLegacyQuery(value), 0);
      setQuery(value);
      if (value && list?.query !== value.trim()) { void runSearch(value, manifest, kept); return; }
      searchController.current?.abort(); profileController.current?.abort(); setProfileLoading(null); setSearchLoading(false); setMoreLoading(false); setSearchError('');
      setSearched(value.trim());
      if (value && list) { setResult(list.found); land.current(kept, list.found); } else { leave(); setResult(null); }
    };
    window.addEventListener('popstate', restore); return () => { window.clearTimeout(timer); window.removeEventListener('popstate', restore); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest, runSearch]);

  /** Opens the reading of the chosen races. */
  const view = (races: RunnerRace[], source: RunnerManifest) => {
    trackAnalytics('race_comparison_opened', { selection: races.length === 1 ? 'one' : 'multiple', availability: races.every(race => analysed({ race, manifest: source }, copyEditions)) ? 'eligible' : races.some(race => analysed({ race, manifest: source }, copyEditions)) ? 'mixed' : 'limited' });
    setConfirmed([...races]); setEditing(false);
  };
  /** Opens a row: pressed for, as a history entry of its own over the list's; `kept`, the entry Back or Forward came to. */
  const openProfile = async (row: RunnerMatch, kept?: Kept) => {
    if (!manifest) return;
    profileController.current?.abort(); const controller = new AbortController(); profileController.current = controller;
    setProfile(null); setOpened(null); setProfileLoading(matchKey(row)); setProfileError('');
    try {
      const value = await loadRunnerProfile(row.shard, row.position, manifest, controller.signal);
      if (controller.signal.aborted) return;
      if (!kept) {
        window.history.replaceState({ ...window.history.state, runnerFilter: filter, runnerPage: page, runnerAllow: allow }, '');
        window.history.pushState({ ...window.history.state, runnerOpen: matchKey(row) }, '');
        trackAnalytics('runner_profile_opened', {});
      }
      setProfile(value); setOpened(row); setProfileLoading(null); setListOpen(false); setReporting(kept?.runnerReport ?? null);
      // With nothing chosen yet, a profile opens on its reading (December 23, 2026: nine ticks and a button had stood
      // between a runner and the first answer): every race of the runner's own that has a pacing view, the latest in
      // view, or the one race on record. The ticks are behind "Change races". A possible match is never ticked by the
      // page (rule 10), and a visitor who is combining races keeps the choice.
      const own = value.races.filter(race => !race.possible), paced = own.filter(race => analysed({ race, manifest }, copyEditions));
      const open = paced.length ? paced : value.races.length === 1 ? own : [];
      if (open.length && !selected.length) { auto.current = true; setSelected(open); view(open, manifest); } else if (kept?.runnerReport && selected.length) view(selected, manifest);
    } catch (error) { if (!controller.signal.aborted) { setProfileError(errorMessage(error)); setProfileLoading(null); } }
  };
  // The opened profile's heading takes focus; with the list folded to one row above it, the focus scroll brings it up
  // under the header (its scroll margin).
  useEffect(() => { if (profile) nameHeading.current?.focus(); }, [profile]);
  // Once the chosen races' analysis is on screen, focus moves to its first heading, as the profile step's does, so a
  // keyboard or screen-reader user lands where the page scrolled.
  useEffect(() => {
    if (!confirmed) return;
    // From the page's top, once the steps have folded: the runner's name with the answer under it.
    window.scrollTo({ top: 0, behavior: 'instant' });
    const heading = analysisRef.current?.querySelector<HTMLElement>('h2');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [confirmed]);
  // A race is one record: its key names its source database and id, so a marathon and a half never share one.
  const toggleRace = (race: RunnerRace) => {
    auto.current = false;
    if (reporting) window.history.back();
    setSelected(previous => previous.some(row => row.key === race.key) ? previous.filter(row => row.key !== race.key) : [...previous, race]);
    setConfirmed(null); setEditing(false);
  };
  // Only with matches: the empty page renders no number (a throwing toLocaleString must fail the results, not hydration).
  const selectedKeys = useMemo(() => new Set(selected.map(race => race.key)), [selected]);
  const busy = searchLoading || waiting !== null;
  // A search that finds no name sets the earlier selection aside (kept in state), so it neither reads as
  // that search's result or covers its next steps; the next search that finds a name brings the selection bar back.
  const noMatch = !!manifest && !!searched && !searchLoading && !searchError && !!result && !matches.length;
  const possibleSelected = selected.filter(race => race.possible).length;
  const selectionCount = !selected.length ? '' : `${count(selected.length)} ${selected.length === 1 ? 'race' : 'races'} selected${possibleSelected ? ` · includes ${possibleMatchCount(possibleSelected, count)} you selected` : ''}`;
  /** A search pressed for: the name stays in this history entry, never in the address (see saved). Repeating a search adds no entry. */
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
  // The reading's heading is the runner's name, with how many races it holds and the way to change them; races of more
  // than one name say how many names, and each race then says its own. One race on record has nothing to change.
  const within = !!profile && selected.every(race => profile.races.some(row => row.key === race.key));
  const names = within ? profileNames(profile, opened?.name ?? '') : nameForms(selected.map(race => race.name)), named = !within && names.length > 1;
  const listedRaces = profile?.races.length ?? 0, sole = within && listedRaces === 1;
  // A profile is open: the form gives way to the two ways back.
  const reading = !!profile && !listOpen;
  const leave = () => { profileController.current?.abort(); setProfile(null); setOpened(null); setProfileError(''); setConfirmed(null); setReporting(null); setEditing(false); setListOpen(true); setAside(); };
  // The view an entry holds, over its loaded list. A row this release's list does not hold shows the list.
  const land = useRef<(kept: Kept, found: RunnerSearchResult) => void>(() => {});
  land.current = (kept, found) => {
    const row = found.matches.find(match => matchKey(match) === kept.runnerOpen);
    setAllow(kept.runnerAllow ?? {}); setFilter(kept.runnerFilter ?? ''); setPage(kept.runnerPage ?? 0);
    if (!row) { if (opened) setBackTo(matchKey(opened)); leave(); }
    else if (profile && opened && matchKey(opened) === kept.runnerOpen) { setReporting(kept.runnerReport ?? null); if (kept.runnerReport && !confirmed && selected.length) view(selected, manifest!); }
    else void openProfile(row, kept);
  };
  // The ways back on the page are the browser's own: each open view stands over the one it was opened from.
  const back = () => window.history.back();
  const newSearch = () => {
    searchController.current?.abort(); leave();
    window.history.pushState({ runnerQuery: '' }, '');
    setQuery(''); setSearched(''); setResult(null); setBackTo(null); setFilter(''); setPage(0);
    requestAnimationFrame(() => document.getElementById('runner-name')?.focus());
  };
  const narrowing = !!result && !searchLoading && !searchError && (!!alone || matches.length > NARROW_ABOVE) && oneWord;

  return <>
    {/* An open runner: one row of ways back, then the name, the page's title at one size whatever the result (December
        23, 2026, review round 5: three rows of small links and a name in two sizes). */}
    {reading ? <header className="runner-open ph-no-capture">
      <p className="runner-back">{reporting && confirmed ? <button type="button" className="btn btn-tertiary rc-report-back" onClick={back}><Arrow dir="left" />Back to the analysis</button>
        : matches.length > 1 ? <button type="button" className="btn btn-tertiary runner-all" onClick={back}><Arrow dir="left" />All {count(matches.length)} matches</button> : null}<button type="button" className="btn btn-tertiary runner-new" onClick={newSearch}>New search</button></p>
      <h1 id="runner-name-title" className="runner-h" tabIndex={-1} ref={nameHeading}>{folded && named ? `${count(selected.length)} races, ${count(names.length)} names` : (folded ? names : profileNames(profile, opened?.name ?? '')).join(' / ')}</h1>
      {/* Where there is something to choose, "Change races" brings the ticks back; it says how many results there are where
          the reading does not hold them all (halves, races without checkpoints, possible matches). */}
      {folded && !sole ? <p className="runner-selection-row">{named ? null : <span>{count(selected.length)} {selected.length === 1 ? 'race' : 'races'}</span>}<button type="button" className="btn btn-tertiary runner-edit" aria-expanded={false} onClick={() => setEditing(true)}>{within && listedRaces > selected.length ? `All ${count(listedRaces)} results` : 'Change races'}</button></p> : null}
    </header> : head}
    <div className={`runner-split${folded ? ' is-folded' : reading ? ' is-open' : ''}`}>
    <div className="runner-side">
    {narrowing && !formOpen && !reading ? <p className="runner-results-row"><b>{searched}</b><button type="button" className="btn btn-tertiary" onClick={() => { setFormOpen(true); requestAnimationFrame(() => document.getElementById('runner-name')?.focus()); }}>Change</button></p> : null}
    <form className="runner-search-form ph-no-capture" role="search" method="dialog" hidden={reading || (narrowing && !formOpen)} onSubmit={event => {
      event.preventDefault();
      submit(query);
    }}><label htmlFor="runner-name" className="runner-search-label">Runner’s name</label><div className="runner-search-fields"><input id="runner-name" ref={nameField} className="input" type="search" enterKeyHint="search" autoComplete="name" maxLength={120} value={query} onChange={event => { setQuery(event.target.value); setNameError(false); }} placeholder="First and last name" aria-invalid={nameError || undefined} aria-describedby={nameError ? 'runner-name-error' : undefined} />{nameError ? <p id="runner-name-error" className="runner-note runner-name-error" role="alert">Type a first and last name.</p> : null}<button className={`btn ${selected.length && !confirmed ? 'btn-secondary' : 'btn-primary'} runner-search-go`} type="submit" aria-busy={busy || undefined}>{busy ? 'Searching…' : 'Search'}</button></div></form>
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
      <SearchResults result={result} searched={searched} manifest={manifest} races={races} focusFirst={pressed.current && backTo === null} busy={busy} moreLoading={moreLoading} narrowing={narrowing} beginnings={!!allow.beginnings}
        page={page} onPage={setPage} filter={filter} onFilter={setFilter} loadingKey={profileLoading} back={backTo} onOpen={row => void openProfile(row)} onNarrow={narrow} onMore={step => void loadMore(step)} />
    </Suspense></section>}
    {profileError && <div className="runner-error" role="alert"><p>{profileError} Select the match again to retry.</p></div>}
    <div id="runner-profile" className="ph-no-capture">{manifest && profile && opened && <Suspense fallback={null}><ProfileView profile={profile} manifest={manifest} opened={opened.name} copyEditions={copyEditions} selected={selectedKeys} onToggle={toggleRace} /></Suspense>}</div>
    {searched && matches.length > 0 && !searchLoading && !searchError && !selected.length && !profile && starts}
    </div>
    {manifest && selected.length > 0 && !noMatch && !folded && (<section className="runner-selection ph-no-capture" aria-labelledby="runner-selection-title"><h2 id="runner-selection-title" className="sr-only">{selectionCount}</h2><ul className="runner-chips">{selected.map(race => <li key={race.key}><span>{raceLabel(race, manifest)} · {finishLabel(race)}{race.possible ? <small> · {inline(POSSIBLE_MATCH)}</small> : null}</span><button type="button" onClick={() => toggleRace(race)} aria-label={`Remove ${race.name}, ${raceLabel(race, manifest)}, record ${race.key}`}><span aria-hidden="true" className="runner-chip-x" /></button></li>)}</ul>{possibleSelected ? <p className="runner-note runner-selection-note">Includes {possibleMatchCount(possibleSelected, count)} you selected.</p> : null}<div className="runner-selection-actions">{confirmed
        ? <button className="btn btn-tertiary runner-done" type="button" aria-expanded={true} onClick={() => setEditing(false)}>Done</button>
        : <button className="btn btn-primary is-compact button-primary" type="button" onClick={() => view(selected, manifest)}>{selected.length === 1 ? 'View the selected race' : `View ${count(selected.length)} selected races`}<Arrow /></button>}<button className="btn btn-tertiary runner-clear" type="button" onClick={() => { if (reporting) back(); setSelected([]); setConfirmed(null); setEditing(false); }}>Clear</button></div></section>)}
    </div>
    </div>
    {/* The analysis reads under the search and what it found, outside their column (from 900 px it is wider, on the
        same axis). */}
    <div ref={analysisRef} className="runner-reading ph-no-capture">{confirmed && manifest && !noMatch && <SelectedAnalysis races={confirmed} manifest={manifest} units={units} copyEditions={copyEditions} report={report} named={named} wet={wet} years={years} reporting={reporting} onReport={key => { window.history.pushState({ ...window.history.state, runnerReport: key }, ''); setReporting(key); }} />}</div>
  </>;
}
