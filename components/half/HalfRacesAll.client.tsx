'use client';

import { useMemo, useState } from 'react';
import { loadHalf } from '@/lib/half';
import { loadErrorText } from '@/lib/error-text';
import type { HalfRaceDirectory } from '@/lib/half-types';
import { RaceFold } from './HalfRaceRows';

/**
 * Every half race, on demand (/half/races): the list is one file of several thousand races, so the page's first load
 * holds only the races listed in full and this island fetches the rest when the visitor asks (lib/half.ts loadHalf: no
 * referrer, the bytes checked against the digest the build recorded). The search box opens the page (review round M8,
 * November 20, 2026: it had appeared only after "Show all 4,432 races", under every year of the short list, so a race
 * off the short list could be found only through a hidden control); the list loads when the box takes focus or a key,
 * or when the visitor asks to see every race. What the visitor types to find a race stays in this component: it goes
 * into no URL, no analytics event and no request (AGENTS.md rule 18). The whole island, the box and the rows it leaves
 * (which would spell out what was typed), carries `ph-no-capture`, so a session recording holds neither (November 19,
 * 2026, as the course list's finder does).
 */

const STEP = 40;
/** Accents, case and punctuation aside, as the marathons' finder folds them ("tromso" finds Tromsø). */
const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
/** What a reader types before or after a race's name and many recorded names leave out: "berlin half marathon" is listed as "Berlin". */
const BEFORE = new Set(['the', 'half', 'semi', 'mezza', 'marathon', 'maratona', 'de', 'di']);
const AFTER = ['half', 'marathon', 'halfmarathon', 'halbmarathon'];
/** The race's name in a folded search, whole again while its last word is still being typed ("berlin half mar"). */
const nameIn = (wanted: string) => {
  const words = wanted.replace(/\bnyc\b/g, 'new york').split(' ');
  while (words.length > 1 && AFTER.some((word) => word.startsWith(words[words.length - 1]))) words.pop();
  while (words.length > 1 && BEFORE.has(words[0])) words.shift();
  return words;
};
/**
 * Which races a folded search finds: those that hold the phrase as typed (or without its "the"), with any race called just its name ("oslo half
 * marathon" is Oslo too). Only when no race holds the phrase, those that hold the name inside it, then those with a word
 * starting on every word of it. The looser ways never mix into the closer one: "big half" is London Big Half alone.
 */
const found = (races: string[], names: string[], wanted: string) => {
  const words = nameIn(wanted), name = words.join(' ');
  for (const phrase of [wanted, wanted.replace(/^the /, '')]) {
    const typed = races.map((race) => race.includes(phrase));
    if (typed.includes(true)) return typed.map((hit, i) => hit || names[i] === name);
  }
  const named = races.map((race) => ` ${race}`.includes(` ${name}`));
  return named.includes(true) ? named : races.map((race) => words.every((word) => ` ${race}`.includes(` ${word}`)));
};

export default function HalfRacesAll({ sha, total }: { sha: string; total: string }) {
  const [directory, setDirectory] = useState<HalfRaceDirectory | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [browse, setBrowse] = useState(false);
  const [limit, setLimit] = useState(STEP);

  const open = () => {
    if (directory || state === 'loading') return;
    setState('loading');
    loadHalf<HalfRaceDirectory>('half/races/directory.json', sha)
      .then((d) => { setDirectory(d); setState('idle'); })
      .catch((error: unknown) => { setMessage(loadErrorText(error, 'This data could not be loaded.')); setState('error'); });
  };

  const index = useMemo(() => (directory ? directory.races.map((race) => fold([race.name, race.place ?? '', ...(race.aliases ?? [])].join(' '))) : []), [directory]);
  const names = useMemo(() => (directory ? directory.races.map((race) => fold(race.name)) : []), [directory]);
  const wanted = fold(query);
  const matches = useMemo(() => {
    if (!directory || !wanted) return directory?.races ?? [];
    // The list is of races, so a year typed with the name ("berlin half marathon 2024") is left out where nothing holds it.
    let hits = found(index, names, wanted);
    const timeless = wanted.replace(/\b(?:19|20)\d\d\b/g, ' ').replace(/ +/g, ' ').trim();
    if (timeless && timeless !== wanted && !hits.includes(true)) hits = found(index, names, timeless);
    return directory.races.filter((_, i) => hits[i]);
  }, [directory, index, names, wanted]);
  const listing = !!directory && (!!wanted || browse);
  const shown = listing ? matches.slice(0, limit) : [];

  return (
    <div className="half-races-all ph-no-capture">
      <div className="field">
        <label className="field-label" htmlFor="half-race-find">Find a race</label>
        <input id="half-race-find" className="input" type="search" autoComplete="off" maxLength={80} value={query}
          placeholder="Name or place" onFocus={open}
          onChange={(event) => { open(); setQuery(event.target.value); setLimit(STEP); }} />
      </div>
      {state === 'error' ? <p className="field-error" role="alert">{message}</p> : null}
      <p className="field-hint" role="status">
        {state === 'loading' ? 'Loading the list…'
          : !listing ? ''
            : !matches.length ? `No half marathon called “${query.trim()}” here. Try the city, or one word of the name.`
              : matches.length === 1 ? '1 race' : `${matches.length.toLocaleString('en-US')} races${matches.length > shown.length ? `, the first ${shown.length} shown` : ''}`}
      </p>
      {shown.length ? <div className="half-race-folds">{shown.map((race) => <RaceFold key={race.label} race={race} codes={directory!.codes} />)}</div> : null}
      {listing && matches.length > shown.length ? <button type="button" className="btn btn-secondary is-compact" onClick={() => setLimit(limit + STEP)}>Show more</button> : null}
      {(!listing && !wanted) || (listing && !matches.length) ? (
        <button type="button" className="btn btn-secondary is-compact half-races-browse" onClick={() => { setQuery(''); setBrowse(true); open(); }} disabled={state === 'loading'}>{`Show all ${total} races`}</button>
      ) : null}
    </div>
  );
}
