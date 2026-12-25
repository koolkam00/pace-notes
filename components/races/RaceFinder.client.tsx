'use client';

import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CourseRows } from '@/components/course/CourseSort.client';
import { ColumnHeads, SPLIT_YEARS } from '@/components/course/CourseColumns';
import { UnitLink as Link } from '@/components/UnitsProvider';
import Arrow from '@/components/ui/Arrow';
import { dataFetch } from '@/lib/data-fetch';
import { loadErrorText } from '@/lib/error-text';
import { raceSearchWords } from '@/lib/race-names';
import { raceDisplayName, type DirectoryRace, type RaceDirectory } from '@/lib/races-types';

/**
 * Every marathon on /courses, on demand: the list is one file of several hundred races (public/data/races/directory.json),
 * so the page's first load holds none of its rows; this island fetches it (no referrer; the bytes checked against the
 * digest the build recorded). A row is the race's name (its label where the platform's title misleads: docs/RACES.md
 * rule 6), its place, its years and its recorded results (December 22, 2026: its count of editions and their tier line
 * went; a race's page gives each edition's status); a race with a page is a link with an arrow, any other plain text in
 * a lighter weight. The
 * order is by recorded results, most first (December 19, 2026: A to Z opened the list on names that start with a digit),
 * never by tier (an order by tier would read as a ranking).
 *
 * A search lists what opens first (December 23, 2026): the races with a full course page and then those with a results
 * page, each in the row and under the column heads the page's own lists give it, so every median finish the page prints
 * shows in the search too; then a page that prints no time; and last, under one line that says so, the races with no page.
 * Browsing has one order, by recorded results, and the count line names it.
 *
 * Two modes, one file fetched once. `search` (the top of the page): the box, and under it the races that match, none
 * while the box is empty; it fetches when the box takes focus. While the box holds text the page's own lists step
 * aside (the attribute `data-searching` on .courses-page, which says only that, never what), so the results are what
 * the page shows; "Clear", in the field, brings them back. `browse` (the foot of the page): every race, no box, and
 * no row until the visitor asks for them, fifty at a time (the course pages' review of the same day reached the same
 * rule: fifty rows nobody asked for were five phone screens). Names that tie in recorded results are ordered with a
 * leading edition number set aside ("10th", "34éme", "1a"), so such a race files under its name; the names themselves
 * are printed as recorded, never rewritten.
 *
 * The search is typed text (AGENTS.md rule 18): it goes into no URL, no analytics event and no request, and the whole
 * island carries `ph-no-capture`, so a session recording holds neither the box nor the rows it leaves (which would
 * spell out what was typed). Each typed word must start a word of the name, label, place or a reviewed search alias
 * (Milan for Milano), or a word of a name or place the race had in other years (`words`: "levis" finds Québec), accents
 * and case aside ("berlin" finds Berlin, never Timberline); neither is ever shown.
 */

const STEP = 50;
/** The matches a search shows first: a screen of them, over the lists below. */
const SEARCH_STEP = 10;
/** Accents, case and punctuation aside (the directory's search folds accents itself: docs/RACES.md rule 7). */
const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
/** A folded name without the edition number some recorded names open on ("10th hatyai …", "34eme marathon …", "1a maratona …"), for the order only. */
const sortKey = (text: string) => { const f = fold(text); return f.replace(/^\d+ ?(?:st|nd|rd|th|a|o|e|er|eme|ieme|\.)? (?=\S)/, '') || f; };
const whole = new Intl.NumberFormat('en-US');

async function digest(buffer: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

let pending: Promise<RaceDirectory> | null = null;
function loadDirectory(sha256: string): Promise<RaceDirectory> {
  if (!pending) {
    pending = (async () => {
      const response = await dataFetch((process.env.NEXT_PUBLIC_BASE_PATH || '') + '/data/races/directory.json?v=' + sha256, { referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('This list could not be loaded. Check the connection and try again.');
      const buffer = await response.arrayBuffer();
      if (typeof crypto !== 'undefined' && crypto.subtle && (await digest(buffer)) !== sha256) throw new Error('This list did not match the published file, so it is not shown.');
      return JSON.parse(new TextDecoder().decode(buffer)) as RaceDirectory;
    })();
    pending.catch(() => { pending = null; });
  }
  return pending;
}

/** Two races under one label (Warsaw), by name and years, as its page names them (review m5, November 20, 2026). */
export type RaceSeriesNames = Record<string, { name: string; years: string }[]>;

function RaceRow({ race, series, city }: { race: DirectoryRace; series?: RaceSeriesNames[string]; city?: string }) {
  const name = series && series.length > 1 ? series.map((s) => s.name).join(' and ') : raceDisplayName(race);
  const years = series && series.length > 1 ? series.map((s) => s.years).join(' and ') : race.years[0] === race.years[1] ? String(race.years[0]) : `${race.years[0]}–${race.years[1]}`;
  const at = city ?? race.place, place = at && at !== name ? at : null;
  return (
    <li className={`race-row${race.slug ? ' has-page' : ''}`}>
      {race.slug ? <Link href={`/courses/${race.slug}`} className="race-row-name">{name}<Arrow className="race-row-go" /></Link> : <span className="race-row-name">{name}</span>}
      <span className="race-row-meta">
        {place ? <>{place}{' · '}</> : null}{years}{' · '}{race.results === 1 ? '1 result' : `${whole.format(race.results)} results`}
      </span>
    </li>
  );
}

/** Whether every typed word starts a word of the race's folded words. */
const matchesWords = (words: string[], wanted: string[]) => wanted.every((w) => words.some((word) => word.startsWith(w)));

export default function RaceFinder({ mode, sha, total, series = {}, places = {} }: { mode: 'search' | 'browse'; sha: string; total: string; series?: RaceSeriesNames; places?: Record<string, string> }) {
  const [directory, setDirectory] = useState<RaceDirectory | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(mode === 'search' ? SEARCH_STEP : STEP);
  // Browse mode: whether the visitor asked for every marathon.
  const [all, setAll] = useState(false);
  const search = mode === 'search';
  // A race with a page keeps the row the page's own list gives it.
  const courses = useContext(CourseRows);
  const row = (race: DirectoryRace) => (race.slug ? courses.find((c) => c.id === race.slug)?.node : undefined);
  /** What a race opens on: 0 a course page, 1 a results page, 2 a page with no time to print, 3 nothing. */
  const rank = (race: DirectoryRace) => (!race.slug ? 3 : !row(race) ? 2 : race.page === 'course' ? 0 : 1);

  const open = () => {
    if (directory || state === 'loading') return;
    setState('loading');
    loadDirectory(sha)
      .then((d) => { setDirectory(d); setState('idle'); })
      .catch((error: unknown) => { setMessage(loadErrorText(error, 'This list could not be loaded.')); setState('error'); });
  };

  const sorted = useMemo(() => (directory ? [...directory.races].sort((a, b) => (search ? rank(a) - rank(b) : 0) || b.results - a.results || sortKey(raceDisplayName(a)).localeCompare(sortKey(raceDisplayName(b))) || a.label.localeCompare(b.label)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [directory, courses, search]);
  const index = useMemo(() => sorted.map((race) => fold([raceDisplayName(race), race.label, race.place ?? '', places[race.label] ?? '', ...(race.aliases ?? []), ...(race.words ?? []), raceSearchWords(race.label), ...(series[race.label] ?? []).map((s) => s.name)].join(' ')).split(' ')), [sorted, series, places]);
  const wanted = fold(query).split(' ').filter(Boolean);
  const matches = useMemo(() => (search && !wanted.length ? [] : sorted.filter((_, i) => matchesWords(index[i], wanted))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sorted, index, wanted.join(' '), search]);
  const shown = matches.slice(0, limit);
  const failed = state === 'error'
    ? <p className="field-error" role="alert">{message} <button type="button" className="btn btn-tertiary is-compact" onClick={() => { setState('idle'); open(); }}>Try again</button></p>
    : null;
  const count = <p className="field-hint race-finder-count" role="status">{matches.length === 0 ? `No marathon called “${query.trim()}” here. Try the city name.` : matches.length === 1 ? '1 marathon' : `${whole.format(matches.length)} marathons${search ? '' : ', most results first'}`}{matches.length > shown.length ? `, the first ${whole.format(shown.length)} shown` : ''}</p>;
  const group = (n: number) => shown.filter((race) => rank(race) === n);
  const plainRows = (races: DirectoryRace[]) => (races.length ? <ol className="race-rows">{races.map((race) => <RaceRow key={race.label} race={race} series={series[race.label]} city={places[race.label]} />)}</ol> : null);
  const ownRows = (races: DirectoryRace[], start: string | undefined, className: string, sort: string) => (races.length ? <><ColumnHeads label="Median finish" start={start} n={Math.min(races.length, 2)} /><ol className={className} data-sort={sort}>{races.map((race) => <li key={race.label}>{row(race)}</li>)}</ol></> : null);
  const rows = !search ? plainRows(shown) : <>
    {ownRows(group(0), SPLIT_YEARS, 'course-index', 'az')}
    {ownRows(group(1), undefined, 'course-index is-results', 'reading')}
    {plainRows(group(2))}
    {group(3).length ? <p className="race-rows-label">Results only, no course page yet</p> : null}
    {plainRows(group(3))}
  </>;
  const more = matches.length > shown.length ? <button type="button" className="btn btn-secondary is-compact race-finder-more" onClick={() => setLimit(limit + STEP)}>Show {Math.min(STEP, matches.length - shown.length)} more</button> : null;

  // The page's lists step aside while the box holds text.
  const box = useRef<HTMLInputElement>(null);
  const searching = search && query.trim() !== '';
  useEffect(() => {
    const page = box.current?.closest('.courses-page');
    page?.toggleAttribute('data-searching', searching);
    return () => { page?.removeAttribute('data-searching'); };
  }, [searching]);
  const clear = () => { setQuery(''); setLimit(SEARCH_STEP); box.current?.focus(); };

  /** Nothing matched: back to the page, at its list of every marathon, opened. */
  const browse = () => {
    setQuery('');
    requestAnimationFrame(() => {
      const list = document.getElementById('every-race');
      list?.querySelector<HTMLElement>('.race-finder-all')?.click();
      list?.scrollIntoView();
      list?.focus({ preventScroll: true });
    });
  };

  if (search) {
    return (
      <div className="race-finder is-search ph-no-capture">
        <div className="field race-finder-field">
          <label className="sr-only" htmlFor="race-find">Search {total} marathons by name or place</label>
          <div className="race-finder-box">
          <input ref={box} id="race-find" className="input" type="search" autoComplete="off" spellCheck={false} maxLength={80} value={query} placeholder={`Search ${total} marathons`}
            onFocus={open} onChange={(event) => { open(); setQuery(event.target.value); setLimit(SEARCH_STEP); }} />
          {query ? <button type="button" className="race-finder-clear" onClick={clear}>Clear</button> : null}
          </div>
        </div>
        {failed}
        {searching ? (directory ? <div className="race-finder-found">{count}{rows}{more}{matches.length ? null : <button type="button" className="btn btn-secondary is-compact" onClick={browse}>Browse all {total} marathons</button>}</div> : state === 'loading' ? <p className="field-hint">Loading the list…</p> : null) : null}
      </div>
    );
  }
  return (
    <div className="race-finder ph-no-capture">
      {failed ?? (!all
        ? <button type="button" className="btn btn-secondary is-compact race-finder-all" onClick={() => { open(); setAll(true); }}>Browse the list</button>
        : !directory ? <p className="field-hint race-finder-loading" role="status">Loading the list…</p>
          : <>{count}{rows}{more}</>)}
    </div>
  );
}
