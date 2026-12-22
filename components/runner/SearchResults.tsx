'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { POSSIBLE_MATCHES, possibleMatchCount } from '@/lib/tiers';
import { displayName, normalizeRunnerName, onlyPossible, type RunnerManifest, type RunnerMatch, type RunnerSearchResult } from '@/lib/runner-search';
import { distanceWords, editionRace } from './records';

// What a name search lists on /runners (lookup version 2, split out of components/RunnerSearch.tsx): one row per
// profile and recorded spelling, and the states of a search that cannot list everything at once. A search runs on whole
// words first; names that start with the typed words are listed when nothing matches or on a press; a step past
// 300 KB waits for a press, and nothing past 1 MB is ever loaded. The press says what it lists in a visitor's words
// ("Show all names"), never the download's size (review round 1, December 19, 2026: "(460 KB)" and "these words" were
// the page talking to itself).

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

/**
 * Rows a runner could not tell apart: the same shown name, races and count (two runners of one name in one race, say).
 * The index holds nothing more for a row (its finish is in the profile, a file of its own), so each such row is
 * numbered in the list's order, "1 of 4 listed alike", and the visitor knows to open each (M7, November 20, 2026).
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
  for (const keys of groups.values()) if (keys.length > 1) keys.forEach((key, at) => out.set(key, `${count(at + 1)} of ${count(keys.length)} listed alike`));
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
export function MatchRows({ rows, manifest, openKey, loadingKey, onOpen, alike = NONE_ALIKE, named = null }: { rows: RunnerMatch[]; manifest: Pick<RunnerManifest, 'editions'>; openKey: string | null; loadingKey: string | null; onOpen: (row: RunnerMatch) => void; alike?: ReadonlyMap<string, string>; named?: string | null }) {
  const runs: RunnerMatch[][] = [];
  const said = named ? nameWords(named) : null, same = (row: RunnerMatch) => nameWords(row.name) === said;
  for (const row of rows) { const last = runs[runs.length - 1]; if (last && onlyPossible(last[0]) === onlyPossible(row) && same(last[0]) === same(row)) last.push(row); else runs.push([row]); }
  const longer = (run: RunnerMatch[]) => said !== null && !same(run[0]);
  return <>{runs.map((run, at) => <div key={matchKey(run[0])} className="runner-match-run">
    {onlyPossible(run[0]) ? <><h3 className="runner-possible-h">{POSSIBLE_MATCHES}{longer(run) ? ', longer names' : ''}</h3><p className="runner-note">Results that may belong to one person. Open a row to check them.</p></> : (said === null ? at > 0 : longer(run)) ? <h3 className="runner-possible-h">Longer names</h3> : null}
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
export function NarrowForm({ surname, focus, busy, onNarrow }: { surname: string; focus: boolean; busy: boolean; onNarrow: (first: string) => void }) {
  const [first, setFirst] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) input.current?.focus({ preventScroll: true }); }, [focus]);
  return <form className="runner-narrow-form ph-no-capture" onSubmit={event => { event.preventDefault(); if (first.trim()) onNarrow(first); else input.current?.focus(); }}>
    <label htmlFor="runner-first-name" className="runner-search-label">Add a first name</label>
    <div className="runner-search-fields"><input ref={input} id="runner-first-name" className="input" type="search" enterKeyHint="search" autoComplete="given-name" maxLength={60} value={first} onChange={event => setFirst(event.target.value)} placeholder={`First name, then “${surname.trim()}”`} /><button className="btn btn-primary runner-search-go" type="submit" aria-busy={busy || undefined}>Search</button></div>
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

/**
 * After a search finds no name: three ways on that need no name, then the races the search covers, in one list. The
 * links are fixed addresses, so the search text never travels with them.
 */
export function NoMatchNext() {
  return <nav className="runner-nomatch runner-nomatch-next" aria-label="Start without a name"><ul className="runner-rows">
    <li><Link className="runner-row" href="/analyses/finish-time-context"><b>Compare a finish time</b><span>Where a time falls among comparable recorded finishes.</span><Arrow /></Link></li>
    <li><Link className="runner-row" href="/tools/split-check"><b>Paste your splits</b><span>See how you paced, 5K by 5K.</span><Arrow /></Link></li>
    <li><Link className="runner-row" href="/request-analysis"><b>Ask for your race</b><span>Tell Andrew which race or year is missing.</span><Arrow /></Link></li>
    <li><Link className="runner-row" href="/courses"><b>The marathons searched</b><span>Every marathon with recorded results, and its years.</span><Arrow /></Link></li>
    <li><Link className="runner-row" href="/half"><b>Half marathons</b><span>The half marathon results and what they show.</span><Arrow /></Link></li>
  </ul></nav>;
}
