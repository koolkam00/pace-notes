'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { POSSIBLE_MATCH, inline, possibleMatchCount } from '@/lib/tiers';
import { displayName, type RunnerManifest, type RunnerMatch, type RunnerSearchResult } from '@/lib/runner-search';
import { distanceWords, editionLabel, editionRace } from './records';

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
const span = (row: RunnerMatch) => row.firstYear === row.lastYear ? String(row.firstYear) : `${row.firstYear}–${row.lastYear}`;
type Editions = Pick<RunnerManifest, 'editions'>['editions'];
/** A race as a row names it: its label as a one-result row prints it, a half marathon said as one where the label does not say it. */
const raceName = (edition: Editions[number]) => {
  const label = editionRace(edition);
  return edition.distance === 'half' && !/\bhalf\b/i.test(label) ? [label, ' half marathon'] : [label, ''];
};
/**
 * The first and the latest race of the results a row describes (index columns f and l, ordered by year only: first the
 * least year, the latest the greatest; within one year by edition index). Years that differ: "Berlin 2006 to Chicago
 * 2021", or one race named once, "Honolulu 2023 to 2024"; one year, two races: "Berlin and Berlin half marathon, 2019"; one race: "Berlin 2021". Without the columns, the
 * bare years.
 */
export function racesLine(row: RunnerMatch, editions: Editions): string {
  const first = row.firstEdition === null ? undefined : editions[row.firstEdition], latest = row.latestEdition === null ? undefined : editions[row.latestEdition];
  if (!first || !latest) return span(row);
  const [a, aHalf] = raceName(first), [b, bHalf] = raceName(latest);
  if (first.index === latest.index) return `${a} ${first.year}${aHalf}`;
  if (first.year === latest.year) return `${a}${aHalf} and ${b}${bHalf}, ${first.year}`;
  // One race in two years is named once: "Honolulu 2023 to 2024" (a marathon and a half of one label are two races).
  if (a === b && first.distance === latest.distance) return `${a} ${first.year} to ${latest.year}${aHalf}`;
  return `${a} ${first.year}${aHalf} to ${b} ${latest.year}${bHalf}`;
}

/**
 * A row as a runner recognizes it. One result reads as its race and distance ("Chicago 2019 · marathon"); several read
 * by their counts, each distance on its own, and their first and latest race ("3 marathons · 2 half marathons · Berlin
 * 2011 to Chicago 2025", racesLine), with the
 * possible matches counted apart. A spelling that occurs only on possible matches says so, and a group with no result
 * of its own is "results that may belong together": a possible match is never presented as the runner's.
 */
export function matchLine(row: RunnerMatch, manifest: Pick<RunnerManifest, 'editions'>): string {
  if (row.edition !== null) {
    const edition = manifest.editions[row.edition];
    return `${editionLabel(edition)} · ${distanceWords(edition.distance)}${row.onlyPossible ? ` · ${inline(POSSIBLE_MATCH)}` : ''}`;
  }
  const races = racesLine(row, manifest.editions);
  if (row.onlyPossible) return `${possibleMatchCount(row.possible, count)} · ${races}`;
  if (row.marathons + row.halves === 0) return `${count(row.possible)} results that may belong together · ${races}`;
  return [row.marathons ? `${count(row.marathons)} ${distanceWords('marathon', row.marathons)}` : null, row.halves ? `${count(row.halves)} ${distanceWords('half', row.halves)}` : null,
    races, row.possible ? possibleMatchCount(row.possible, count) : null].filter(Boolean).join(' · ');
}

/**
 * Rows a runner could not tell apart: the same shown name and the same line (two runners of one name in one race, say).
 * The index holds nothing more for a row (its finish is in the profile, a file of its own), so each such row is
 * numbered in the list's order, "1 of 4 listed alike", and the visitor knows to open each (M7, November 20, 2026).
 * Keys are matchKey; a row that reads unlike every other has no entry.
 */
export function alikeRows(rows: readonly RunnerMatch[], manifest: Pick<RunnerManifest, 'editions'>): Map<string, string> {
  const groups = new Map<string, string[]>();
  for (const row of rows) {
    const reads = `${displayName(row.name)}\n${matchLine(row, manifest)}`;
    const group = groups.get(reads);
    if (group) group.push(matchKey(row)); else groups.set(reads, [matchKey(row)]);
  }
  const out = new Map<string, string>();
  for (const keys of groups.values()) if (keys.length > 1) keys.forEach((key, at) => out.set(key, `${count(at + 1)} of ${count(keys.length)} listed alike`));
  return out;
}

const NONE_ALIKE: ReadonlyMap<string, string> = new Map();

/** The rows of one page of results; `alike` (alikeRows of every match) numbers the rows that read the same. */
export function MatchRows({ rows, manifest, openKey, loadingKey, onOpen, alike = NONE_ALIKE }: { rows: RunnerMatch[]; manifest: Pick<RunnerManifest, 'editions'>; openKey: string | null; loadingKey: string | null; onOpen: (row: RunnerMatch) => void; alike?: ReadonlyMap<string, string> }) {
  return <ul className="runner-matches">{rows.map(row => {
    const key = matchKey(row), same = alike.get(key);
    return <li key={key}><button className="runner-match" type="button" aria-expanded={openKey === key} aria-controls="runner-profile" onClick={() => onOpen(row)}><span><strong>{shownName(row.name)}</strong><small>{matchLine(row, manifest)}{same ? ` · ${same}` : ''}</small></span><span className="runner-match-action">{loadingKey === key ? 'Loading…' : <span className="sr-only">See races</span>}<Arrow /></span></button></li>;
  })}</ul>;
}

/**
 * "Add a first name": the field under a one-word search that lists too much to read (a very common surname, or more
 * than a page or two of names). The first name is searched together with the word already typed; nothing is sent
 * anywhere (the search runs on this device's copy of the index). It takes focus only after a search the visitor pressed
 * for (`focus`), so a restored search never opens a phone's keyboard.
 */
export function NarrowForm({ surname, focus, busy, onNarrow }: { surname: string; focus: boolean; busy: boolean; onNarrow: (first: string) => void }) {
  const [first, setFirst] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) input.current?.focus({ preventScroll: true }); }, [focus]);
  return <form className="runner-narrow-form ph-no-capture" onSubmit={event => { event.preventDefault(); if (first.trim()) onNarrow(first); else input.current?.focus(); }}>
    <label htmlFor="runner-first-name" className="runner-search-label">Add a first name</label>
    <div className="runner-search-fields"><input ref={input} id="runner-first-name" className="input" type="search" enterKeyHint="search" autoComplete="given-name" maxLength={60} value={first} onChange={event => setFirst(event.target.value)} placeholder={`First name, then “${surname.trim()}”`} /><button className="btn btn-secondary runner-search-go" type="submit" aria-busy={busy || undefined}>Search</button></div>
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
 * After a search finds no name: three ways on that need no name, then the races the search covers, by distance. The
 * links are fixed addresses, so the search text never travels with them.
 */
export function NoMatchNext() {
  return <div className="runner-nomatch">
    <nav className="runner-nomatch-next" aria-label="Start without a name"><ul className="runner-rows">
      <li><Link className="runner-row" href="/analyses/finish-time-context"><b>Compare a finish time</b><span>Where a time falls among comparable recorded finishes.</span><Arrow /></Link></li>
      <li><Link className="runner-row" href="/tools/split-check"><b>Have your splits? Check them</b><span>Paste your mat times to see how you paced.</span><Arrow /></Link></li>
      <li><Link className="runner-row" href="/request-analysis"><b>Ask for your race</b><span>Tell Andrew which race or year is missing.</span><Arrow /></Link></li>
    </ul></nav>
    <nav className="runner-covered" aria-label="The races searched"><ul className="runner-rows">
      <li><Link className="runner-row" href="/courses"><b>The marathons searched</b><span>Every marathon with recorded results, and its years.</span><Arrow /></Link></li>
      <li><Link className="runner-row" href="/half"><b>Half marathons</b><span>The half marathon results and what they show.</span><Arrow /></Link></li>
    </ul></nav>
  </div>;
}
