'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Ask from '@/components/Ask';
import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { trackAnalytics } from '@/lib/analytics';
import type { AnalyticsEvents } from '@/lib/analytics-policy';
import { POSSIBLE_MATCHES, possibleMatchCount } from '@/lib/tiers';
import { RUNNER_PAGE_SIZE, displayName, exactName, matchResults, normalizeRunnerName, onlyPossible, queryTokens, runnerSearchPage, type RunnerManifest, type RunnerMatch, type RunnerSearchResult } from '@/lib/runner-search';
import { distanceWords, editionRace } from './records';
import { raceSearchWords } from '@/lib/race-names';

// What a name search lists on /runners (lookup version 2, split out of components/RunnerSearch.tsx): one row per
// profile and recorded spelling, and the states of a search that cannot list everything at once. A search runs on whole
// words first; names that start with the typed words are listed when nothing matches or on a press; a step past
// 300 KB waits for a press, and nothing past 1 MB is ever loaded. The press says what it lists in a visitor's words
// ("Show all names"), never the download's size (review round 1, December 19, 2026: "(460 KB)" and "these words" were
// the page talking to itself). The module is loaded with the first search (components/RunnerSearch.tsx), not with the page.

const count = (value: number) => value.toLocaleString('en-US');
/** A row's identity on the page: its profile and its spelling. */
export const matchKey = (row: RunnerMatch): string => `${row.shard}:${row.position}:${row.name}`;
/** A row's name, its country code quiet after it ("Brian Suozzo · USA"). */
export const shownName = (name: string): ReactNode => { const [person, country] = displayName(name).split(' · '); return country ? <>{person}<span className="runner-country"> · {country}</span></> : person; };
type Editions = Pick<RunnerManifest, 'editions'>['editions'];
// The words a race's label ends on that only say what was run ("Marathon & Half Marathon", "Half Marathon and 5k"): a row
// leaves them out, since its second line says the distance, and keeps the label whole where nothing else would be left.
const DISTANCE_WORDS = /(?:[\s,&+/-]|\band\b|\bhalf\b|\bmar(?:athon)?\b|\b\d+(?:\.\d+)?\s?k\b|\brelay\b)+$/i;
const place = (edition: Editions[number]) => { const label = editionRace(edition), short = label.replace(DISTANCE_WORDS, ''); return short.length > 2 ? short : label; };
/** A place in a row that mixes distances, or says none: a half marathon is said as one. */
const placeName = (edition: Editions[number]) => place(edition) + (edition.distance === 'half' ? ' half marathon' : '');
/**
 * Where and when a row's results were run, what tells one row from the next in a list of one name: "New York City · 2006
 * to 2021", "Berlin 2006 to Chicago 2021", "Boston and London · 2020". The first and the latest race are the index's
 * columns f and l, ordered by year only; without them, the bare years. A half marathon is said as one unless the row is
 * one race, whose second line says its distance.
 */
export function racesLine(row: RunnerMatch, editions: Editions): string {
  if (row.edition !== null) return `${place(editions[row.edition])} · ${editions[row.edition].year}`;
  const first = row.firstEdition === null ? undefined : editions[row.firstEdition], latest = row.latestEdition === null ? undefined : editions[row.latestEdition];
  if (!first || !latest) return row.firstYear === row.lastYear ? String(row.firstYear) : `${row.firstYear} to ${row.lastYear}`;
  const a = placeName(first), b = placeName(latest);
  if (a === b) return `${a} · ${first.year === latest.year ? first.year : `${first.year} to ${latest.year}`}`;
  return first.year === latest.year ? `${a} and ${b} · ${first.year}` : `${a} ${first.year} to ${b} ${latest.year}`;
}

/**
 * How many results a row stands for, each distance on its own ("3 marathons · 2 half marathons"), the possible matches
 * counted apart. A row of possible matches alone says how many results it holds: the heading over those rows says what
 * they are (a possible match is never presented as the runner's).
 */
export function countLine(row: RunnerMatch, manifest: Pick<RunnerManifest, 'editions'>): string {
  if (row.edition !== null) return `1 ${distanceWords(manifest.editions[row.edition].distance)}`;
  if (onlyPossible(row)) return `${count(row.possible)} ${row.possible === 1 ? 'result' : 'results'}`;
  return [row.marathons ? `${count(row.marathons)} ${distanceWords('marathon', row.marathons)}` : null, row.halves ? `${count(row.halves)} ${distanceWords('half', row.halves)}` : null,
    row.possible ? possibleMatchCount(row.possible, count) : null].filter(Boolean).join(' · ');
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'], NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six'];
/**
 * Rows a runner could not tell apart: the same shown name, races and count (two runners of one name in one race, say).
 * The index holds nothing more for a row (its finish is in the profile, a file of its own), so each such row is
 * numbered in the list's order, "first of four results alike" (results, never "runners": the list does not know how
 * many people they are), and the visitor knows to open each (M7, November 20, 2026).
 * Keys are matchKey; a row that reads unlike every other has no entry.
 */
export function alikeRows(rows: readonly RunnerMatch[], manifest: Pick<RunnerManifest, 'editions'>): Map<string, string> {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const reads = `${displayName(row.name)}\n${onlyPossible(row)}\n${racesLine(row, manifest.editions)}\n${countLine(row, manifest)}`;
    const group = groups.get(reads);
    if (group) group.push(matchKey(row)); else groups.set(reads, [matchKey(row)]);
  }
  const out = new Map<string, string>();
  for (const keys of groups.values()) if (keys.length > 1) keys.forEach((key, at) => out.set(key, `${ORDINALS[at] ?? count(at + 1)} of ${ORDINALS[at] && keys.length <= NUMBERS.length ? NUMBERS[keys.length - 1] : count(keys.length)} results alike`));
  return out;
}

const person = (name: string) => displayName(name).split(' · ')[0];
const nameWords = (name: string) => normalizeRunnerName(person(name)).split(' ').sort().join(' ');
/** The one name every row was recorded under (case, accents, word order and a country code aside), or null: the heading then says it once and its rows lead with their races. */
export const oneName = (rows: readonly RunnerMatch[]): string | null => rows.length > 0 && new Set(rows.map(row => nameWords(row.name))).size === 1 ? person(rows[0].name) : null;

const NONE_ALIKE: ReadonlyMap<string, string> = new Map();

/**
 * The rows of one page of results (sorted by sortMatches; `alike`, alikeRows of every match, numbers the rows that read
 * the same). A row leads with what tells it from the next: its races and years where it holds the name
 * the results' heading says (`named`), else its name, under "Longer names" after the first. The rows of possible matches alone stand after the others under
 * their own small heading, so what they are is said once.
 */
export function MatchRows({ rows, manifest, openKey, loadingKey, onOpen, alike = NONE_ALIKE, named = null, unsure }: { rows: RunnerMatch[]; manifest: Pick<RunnerManifest, 'editions'>; openKey: string | null; loadingKey: string | null; onOpen: (row: RunnerMatch) => void; alike?: ReadonlyMap<string, string>; named?: string | null;
  /** The rows a race filter cannot settle (filterRows): under a heading that says so. */
  unsure?: ReadonlySet<RunnerMatch> }) {
  const runs: RunnerMatch[][] = [];
  const said = named ? nameWords(named) : null, same = (row: RunnerMatch) => nameWords(row.name) === said;
  for (const row of rows) { const last = runs[runs.length - 1]; if (last && onlyPossible(last[0]) === onlyPossible(row) && !unsure?.has(last[0]) === !unsure?.has(row) && (same(last[0]) === same(row) || (unsure?.has(row) && !onlyPossible(row)))) last.push(row); else runs.push([row]); }
  const longer = (run: RunnerMatch[]) => said !== null && !same(run[0]);
  return <>{runs.map((run, at) => <div key={matchKey(run[0])} className="runner-match-run">
    {onlyPossible(run[0]) ? <><h3 className="runner-possible-h">{POSSIBLE_MATCHES}{longer(run) ? ', longer names' : ''}</h3><p className="runner-note">Results that may belong to one person. Open a row to check them.</p></> : unsure?.has(run[0]) ? <><h3 className="runner-possible-h">Runners with more races</h3><p className="runner-note">Their rows do not list every race. Open one to check.</p></> : (said === null ? at > 0 : longer(run)) ? <h3 className="runner-possible-h">Longer names</h3> : null}
    <ul className="runner-matches">{run.map(row => {
      const key = matchKey(row), number = alike.get(key), inHeading = same(row), races = racesLine(row, manifest.editions), [, country] = displayName(row.name).split(' · ');
      const under = [inHeading ? country : races, countLine(row, manifest), number].filter(Boolean).join(' · ');
      return <li key={key}><button className="runner-match" type="button" aria-expanded={openKey === key} aria-controls="runner-profile" onClick={() => onOpen(row)}><span><strong>{inHeading ? races : shownName(row.name)}</strong><small>{under}</small></span><span className="runner-match-action">{loadingKey === key ? 'Loading…' : <span className="sr-only">See races</span>}<Arrow /></span></button></li>;
    })}</ul>
  </div>)}</>;
}

/**
 * "Add a first name": the field under a one-word search that lists too much to read (a very common surname, or more
 * than a page or two of names). The first name is searched together with the word already typed; nothing is sent
 * anywhere (the search runs on this device's copy of the index). It takes focus only after a search the visitor pressed
 * for (`focus`), so a restored search never opens a phone's keyboard. Its button is the screen's filled one: the form of
 * the first search folds to a row above it (RunnerSearch).
 */
export function NarrowForm({ focus, busy, onNarrow }: { focus: boolean; busy: boolean; onNarrow: (first: string) => void }) {
  const [first, setFirst] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) input.current?.focus({ preventScroll: true }); }, [focus]);
  return <form className="runner-narrow-form ph-no-capture" onSubmit={event => { event.preventDefault(); if (first.trim()) onNarrow(first); else input.current?.focus(); }}>
    <label htmlFor="runner-first-name" className="runner-search-label">Add a first name</label>
    <div className="runner-search-fields"><input ref={input} id="runner-first-name" className="input" type="search" enterKeyHint="search" autoComplete="given-name" maxLength={60} value={first} onChange={event => setFirst(event.target.value)} placeholder="First name" /><button className="btn btn-primary runner-search-go" type="submit" aria-busy={busy || undefined}>Search</button></div>
  </form>;
}

/**
 * What a search could not list by itself, in one message with, where a press may load it, the button that says what
 * it lists: names that start with the typed words, a list too long to load unasked, and a search too large to load at
 * all. One very common word typed alone has its count in the results' heading and the first-name field under it
 * (RunnerSearch), so nothing here repeats them.
 */
export function SearchMore({ result, searched, busy, onMore }: { result: RunnerSearchResult; searched: string; busy: boolean; onMore: (step: 'whole' | 'beginnings') => void }) {
  const { matches, alone, more, capped } = result;
  const word = searched.trim();
  const button = (label: string) => more ? <button type="button" className="btn btn-secondary is-compact runner-more-go" aria-busy={busy || undefined} onClick={() => onMore(more.step)}>{busy ? 'Loading…' : label}</button> : null;
  return <>
    {more?.step === 'whole' ? <div className="runner-more"><p className="runner-note">{alone ? 'Or list every one of them.' : 'Many names match.'}</p>{button('Show all names')}</div> : null}
    {more?.step === 'beginnings' ? <div className="runner-more">{matches.length || alone ? null : <p className="runner-note">No recorded name has exactly “{word}”.</p>}{button(`Show names that start with “${word}”`)}</div> : null}
    {capped === 'whole' && !alone ? <p className="runner-note runner-narrow">Too many recorded names match to list. Add another name.</p> : null}
    {capped === 'beginnings' && !matches.length && !alone ? <p className="runner-note runner-narrow">Too many recorded names start with “{word}” to list. Type more of the name.</p> : null}
  </>;
}

/** A marathon with a page: its name, its page's slug, and its other names (label, city, aliases). */
export type RaceDoor = readonly [name: string, slug: string, names: readonly string[]];
/** Words that say a race was meant, never which one. */
const RACE_WORDS = new Set(['the', 'marathon', 'marathons', 'race', 'results', 'full']);
const telling = (text: string) => plain(text).filter(word => !RACE_WORDS.has(word));
/**
 * The marathons a search names, when it is a race and not a runner (December 26, 2026: two in five searches found nobody,
 * and "boston marathon" was told to check its spelling). A search names a race when it holds one of its names whole (its
 * name, label, city or alias) and, a year and the words above aside, nothing that is not in one of them. So "de", "city
 * marathon", a half ("boston half") and a person who shares a city's name ("Boston Smith") name none. It runs on this
 * device over the list the page came with: nothing typed goes anywhere (AGENTS rule 18).
 */
export function racesNamed(searched: string, races: readonly RaceDoor[]): RaceDoor[] {
  const words = telling(searched).filter(word => !/^(?:19|20)\d\d$/.test(word));
  if (!words.length) return [];
  return races.filter(([name, , others]) => {
    const names = [name, ...others].map(telling).filter(own => own.length), own = new Set(names.flat());
    return words.every(word => own.has(word)) && names.some(one => one.every(word => words.includes(word)));
  });
}

/** Words that say a half marathon was meant. */
const HALF_WORDS = new Set(['half', 'halfmarathon', 'halbmarathon']);
/**
 * Whether a search that found nobody names a half marathon this search covers (December 31, 2026: "berlin half marathon"
 * was told to check its spelling). It says "half", and every other word but a year is a word of one such race's name:
 * so "Boston Smith half marathon" names none, and a runner's name alone never reads the races at all. With "half" and no
 * "marathon" it holds the whole name, since a person can be called Half. Read on this device from the list the search
 * already loaded; nothing typed goes anywhere (AGENTS rule 18).
 */
export function namesHalf(searched: string, editions: Editions): boolean {
  const typed = plain(searched);
  if (!typed.some(word => HALF_WORDS.has(word))) return false;
  const loose = typed.some(word => word.startsWith('marathon') || word === 'halfmarathon' || word === 'halbmarathon');
  const own = (text: string) => telling(text).flatMap(word => word === 'nyc' ? ['new', 'york'] : HALF_WORDS.has(word) || /^(?:19|20)\d\d$/.test(word) ? [] : [word]);
  const wanted = new Set(own(searched));
  if (!wanted.size) return false;
  for (const race of new Set(editions.filter(edition => edition.distance === 'half').map(edition => edition.city))) {
    const words = new Set(own(race));
    if ((loose || words.size === wanted.size) && [...wanted].every(word => words.has(word))) return true;
  }
  return false;
}

/**
 * After a search finds no name: three ways on that need no name, the first two as the page named them before the search
 * (December 23, 2026, review round 5: five doors, two of them under other names); the races the search covers are links in
 * the hint above. A search that names a marathon leads with its page (racesNamed), one that names a half with the list
 * of half marathons (namesHalf). The links are fixed addresses, so the
 * search text never travels with them.
 */
export function NoMatchNext({ named = [], half = false }: { named?: readonly RaceDoor[]; half?: boolean }) {
  return <nav className="runner-nomatch runner-nomatch-next" aria-label="Start without a name"><ul className="runner-rows">
    {named.map(([name, slug]) => <li key={slug}><Link className="runner-row" href={`/courses/${slug}`}><b>{name}</b><span>What its recorded results show.</span><Arrow /></Link></li>)}
    {half ? <li><Link className="runner-row" href="/half/races"><b>Half marathons</b><span>Find the race by its name.</span><Arrow /></Link></li> : null}
    <li><Link className="runner-row" href="/tools/compare"><b>Compare your finish</b><span>Only know the time? See where it sits.</span><Arrow /></Link></li>
    <li><Link className="runner-row" href="/tools/split-check"><b>Split check</b><span>Enter your 5K splits and see where the race slowed.</span><Arrow /></Link></li>
    <li><Link className="runner-row" href="/request-analysis?about=/runners"><b>Ask for your race</b><span>Tell Andrew which race or year is missing.</span><Arrow /></Link></li>
  </ul></nav>;
}

type Missed = AnalyticsEvents['runner_search_missed']['looking_for'];
const MISSED: readonly [Missed, string][] = [['marathon', 'A marathon'], ['half', 'A half marathon'], ['other_distance', 'Another distance'], ['not_sure', 'Not sure']];
/** Whether this page load's visitor has answered (the module lives as long as the page). */
let told = false;
/**
 * What an empty search was after, asked under its ways on (December 25, 2026: two in five of that month's searches found
 * nobody, and nothing said whether a race, a distance or only a spelling was missing). The visitor's own choice of four
 * fixed answers, never anything read from the search text. Once answered, a later empty search does not ask again.
 */
function WhatWasMissing() {
  const [asks] = useState(!told);
  const [given, setGiven] = useState<Missed>();
  if (!asks) return null;
  const tell = (value: Missed) => { told = true; setGiven(value); trackAnalytics('runner_search_missed', { looking_for: value }); };
  return <div className="runner-missed">
    <Ask id="runner-missed" question="Which race did you expect to find?" answers={MISSED} given={given} onAnswer={tell} />
    <p className="page-feedback-thanks" role="status">{given ? 'Thank you. That helps us choose what to add next.' : ''}</p>
  </div>;
}

const plain = (value: string) => normalizeRunnerName(value).split(' ').filter(Boolean);
/** The words a race answers to: its shown and recorded names, its distance and its year. */
const raceWords = (edition: Editions[number]) => plain(`${placeName(edition)} ${edition.city} ${edition.distance === 'marathon' ? raceSearchWords(edition.city) : ''} ${distanceWords(edition.distance)} ${edition.year}`);
/**
 * The rows a typed race or year leaves, and which of them it cannot settle. A row is one when a race it names has every
 * typed word (each the start of a word of the race's name, its distance or its year). A row that holds more races than
 * the index names (its first and its latest) is not dropped for the race it does not name: it is `unsure`, unless a typed
 * year falls outside its years. The order is the list's: rows that hold the race, the unsure ones, then possible matches.
 */
export function filterRows(rows: readonly RunnerMatch[], typed: string, editions: Editions): { rows: RunnerMatch[]; unsure: Set<RunnerMatch>; sure: number } {
  const words = plain(typed), unsure = new Set<RunnerMatch>();
  if (!words.length) return { rows: [...rows], unsure, sure: rows.length };
  const years = words.filter(word => /^(?:19|20)\d\d$/.test(word)).map(Number);
  const known = new Map<number, boolean>();
  const holds = (at: number | null) => {
    if (at === null) return false;
    let is = known.get(at);
    if (is === undefined) { const race = raceWords(editions[at]); is = words.every(word => race.some(part => part.startsWith(word))); known.set(at, is); }
    return is;
  };
  const kept = rows.filter(row => {
    if (row.edition !== null) return holds(row.edition);
    if (holds(row.firstEdition) || holds(row.latestEdition)) return true;
    if ((matchResults(row) < 3 && row.firstEdition !== null) || years.some(year => year < row.firstYear || year > row.lastYear)) return false;
    unsure.add(row); return true;
  });
  const last = (row: RunnerMatch) => onlyPossible(row) ? 2 : unsure.has(row) ? 1 : 0;
  return { rows: kept.sort((a, b) => last(a) - last(b)), unsure, sure: kept.length - unsure.size };
}

/** More matches than one page: the results offer a field for the race or the year. */
export const FILTER_ABOVE = RUNNER_PAGE_SIZE;

// The opened profile's races come in this script too (RunnerSearch): one request, and no module of its own.
export { default as ProfileView } from './ProfileView';

/**
 * What a search found: how many, the race filter where they fill more than a page, the rows and their pages, and what
 * could not be listed. The race or year typed filters the rows already on this device as it is typed: it is a typed
 * value, so it goes in no address and no event (AGENTS rule 18); this tab's own history entry keeps it once a row is
 * opened, as it keeps the search (RunnerSearch). `page` and `filter` are kept by the page, so the way back from a
 * profile returns to the same rows, with `back` (the row that was opened) in focus.
 */
export default function SearchResults({ result, searched, manifest, focusFirst, busy, moreLoading, narrowing, beginnings, page, onPage, filter, onFilter, loadingKey, back, onOpen, onNarrow, onMore, races = [] }: {
  races?: readonly RaceDoor[];
  result: RunnerSearchResult; searched: string; manifest: RunnerManifest; focusFirst: boolean; busy: boolean; moreLoading: boolean; narrowing: boolean; beginnings: boolean;
  page: number; onPage: (page: number) => void; filter: string; onFilter: (value: string) => void;
  loadingKey: string | null; back: string | null; onOpen: (row: RunnerMatch) => void; onNarrow: (first: string) => void; onMore: (step: 'whole' | 'beginnings') => void;
}) {
  const matches = result.matches, alone = result.alone;
  const list = useRef<HTMLDivElement>(null);
  const alike = useMemo(() => alikeRows(matches, manifest), [matches, manifest]);
  // The heading says the recorded name once and that name's rows lead with their races: the one name of the list, or the
  // name typed in full where longer names follow it.
  const name = useMemo(() => { const typed = queryTokens(searched, 1); return oneName(matches) ?? oneName(matches.filter(row => exactName(row, typed))); }, [matches, searched]);
  const filterable = matches.length > FILTER_ABOVE && !narrowing;
  const typed = filterable ? filter : '';
  const shown = useMemo(() => filterRows(matches, typed, manifest.editions), [matches, typed, manifest]);
  const rows = runnerSearchPage(shown.rows, page), pages = Math.ceil(shown.rows.length / RUNNER_PAGE_SIZE);
  // Back from a profile: the row it was opened from takes focus, which brings it into view.
  useEffect(() => {
    const at = back === null ? -1 : rows.findIndex(row => matchKey(row) === back);
    if (at >= 0) list.current?.querySelectorAll<HTMLElement>('.runner-match')[at]?.focus();
    // Only when the list comes back, never as it is filtered or paged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const found = `${count(matches.length)} ${matches.length === 1 ? 'match' : 'matches'}`;
  // Nothing listed and nothing more a press could list: the search's own next steps show.
  const deadEnd = !matches.length && !result.more;
  const named = useMemo(() => deadEnd && !result.alone && !result.capped ? racesNamed(searched, races) : [], [deadEnd, result, searched, races]);
  const half = useMemo(() => deadEnd && !result.alone && !result.capped && !named.length && namesHalf(searched, manifest.editions), [deadEnd, result, named, searched, manifest]);
  const race = named.length > 0 || half;
  const opening = result.stage === 2 ? (beginnings ? 'Names that start with these words. ' : 'No recorded name has exactly these words, so these are names that start with them. ') : '';
  const filtering = plain(typed).length > 0;
  return <div ref={list}>
    {/* A very common word typed alone leads with how many names hold it and asks for a first name; the few records
        stored under that one word follow, under their own smaller line (review round 1, December 19, 2026: "3
        matching names" read as the whole answer for a surname 44,365 names hold). */}
    <h2 id="runner-results-title" className="runner-h"><span role="status">{alone ? `${count(alone.names)} names include “${searched}”` : matches.length ? `${found} for ${name ?? `“${searched}”`}` : result.more ? 'No name listed yet' : race ? 'That looks like a race' : 'No matching recorded name'}</span></h2>
    {alone ? null : <p className="runner-note">{matches.length ? `${opening}People can share a name, so check the races.` : race ? half ? 'This search finds runners. Open the list of half marathons below, or type a runner’s name. Not every year is here.' : 'This search finds runners. Open the race below, or type a runner’s name. Not every year is here.' : deadEnd && !result.capped ? <>Try the spelling on the original result, a surname, or fewer name parts. Not every race is here: see the <Link href="/courses">marathons</Link> and <Link href="/half/races">half marathons</Link>.</> : `For “${searched}”.`}</p>}
    {filterable && <div className="runner-filter ph-no-capture">
      <label htmlFor="runner-filter" className="runner-search-label">Which race or year?</label>
      <input id="runner-filter" className="input" type="search" enterKeyHint="done" autoComplete="off" maxLength={60} value={filter} onChange={event => { onFilter(event.target.value); onPage(0); }} placeholder="Boston 2015" />
      <p className="runner-note" role="status">{filtering ? `${shown.sure ? count(shown.sure) : 'No'} ${shown.sure === 1 ? 'match' : 'matches'} for “${typed.trim()}”.${shown.unsure.size ? ` ${count(shown.unsure.size)} more ${shown.unsure.size === 1 ? 'runner' : 'runners'} may have one.` : shown.sure ? '' : ' Try only the race or only the year.'}` : ''}</p>
    </div>}
    {narrowing && <NarrowForm key={searched} focus={focusFirst} busy={busy} onNarrow={onNarrow} />}
    {alone && matches.length > 0 && <p className="runner-note runner-under">{`${count(matches.length)} ${matches.length === 1 ? 'is' : 'are'} listed with no other name than “${searched}”:`}</p>}
    {rows.length > 0 && <MatchRows rows={rows} manifest={manifest} openKey={null} loadingKey={loadingKey} onOpen={onOpen} alike={alike} named={name} unsure={shown.unsure} />}
    {pages > 1 && <nav className="runner-pagination" aria-label="Search result pages"><button type="button" className="btn btn-secondary is-compact" disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button><span>{count(page * RUNNER_PAGE_SIZE + 1)}–{count(Math.min(shown.rows.length, (page + 1) * RUNNER_PAGE_SIZE))} of {count(shown.rows.length)}</span><button type="button" className="btn btn-secondary is-compact" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Next</button></nav>}
    <SearchMore result={result} searched={searched} busy={moreLoading} onMore={onMore} />
    {/* What was missing is asked only where the search looked everywhere: a word too many names hold found them all. */}
    {deadEnd && <><NoMatchNext named={named} half={half} />{alone || result.capped ? null : <WhatWasMissing />}</>}
  </div>;
}
