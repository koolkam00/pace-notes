import type { CopyEdition } from '@/lib/duplicate-editions-shared';
import { LinkTerm, TierTerm } from '@/components/ui/TierTag';
import { POSSIBLE_MATCHES } from '@/lib/tiers';
import { displayName, raceFinish, searchWords, runnerDuration, runnerLists, type RunnerList, type RunnerManifest, type RunnerProfile, type RunnerRace } from '@/lib/runner-search';
import { CompareDoor, NO_COPIES, RecordedDetails, RunnerRecordDetails, analysed, distanceWords, linkSaid, onlyFinish, raceLabel } from './records';

// A runner's profile as /runners lists it (lookup version 2): the name forms on record, then marathons and half
// marathons in two lists, each with its own count, span and fastest recorded finish; in each list the possible matches
// apart, under their own heading, never ticked by the page. Nothing is counted across the two distances and no possible
// match enters a figure (lead decisions D10, D16 and D24.3).

const count = (value: number) => value.toLocaleString('en-US');
const HEADINGS = { marathon: ['Marathon', 'Marathons'], half: ['Half marathon', 'Half marathons'] } as const;

/**
 * A list's own results: how many and the years they span, its heading ("4 marathons, 2021–2025"), and the fastest
 * recorded finish among them, with the race it was recorded at (`best`, a line under it). The numbers are the list's own (lib/runner-search runnerLists): never one statistic
 * over both distances, never a possible match.
 */
export function listSummary(list: RunnerList, manifest: Pick<RunnerManifest, 'editions'>): { said: string; best: string | null } | null {
  const summary = list.summary;
  if (!summary || summary.count < 2) return null;
  const span = summary.firstYear === summary.lastYear ? String(summary.firstYear) : `${summary.firstYear}–${summary.lastYear}`;
  return { said: `${count(summary.count)} ${distanceWords(list.distance, summary.count)}, ${span}`,
    best: summary.best ? `Fastest recorded finish ${runnerDuration(raceFinish(summary.best))}, ${raceLabel(summary.best, manifest)}` : null };
}

/**
 * The link confidence most of these results share, which one line says for the rows (a row that differs says its own),
 * and that line's words: ": Medium for all 9.", ": High unless the row says otherwise."
 */
export function linkKey(races: readonly RunnerRace[]): { said: string; words: string } {
  const all = races.map(linkSaid), times = (words: string) => all.filter(other => other === words).length;
  const said = all.reduce((best, words) => times(words) > times(best) ? words : best, all[0] ?? '');
  const n = all.length;
  return { said, words: `: ${said}${times(said) < n ? ' unless the row says otherwise' : n === 1 ? '' : n === 2 ? ' for both' : ` for all ${count(n)}`}.` };
}

/**
 * The name forms on record, in order. Forms that differ only in word order, case, accents or a trailing code ("Smith,
 * Anne", "Anne Smith · GBR") are one form: the first is kept, and each record's own spelling stays in its details.
 */
export function nameForms(names: readonly string[]): string[] {
  const seen = new Set<string>();
  return names.map(displayName).filter(name => {
    const key = searchWords(name.replace(/ · [^·]*$/, '')).slice().sort().join(' ') || name;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}
/** A profile's names: of the runner's own results, or the spelling of the row that opened it. */
export const profileNames = (profile: RunnerProfile, opened: string): string[] => {
  const own = new Set(profile.races.filter(race => !race.possible).map(race => race.name));
  return nameForms(own.size ? profile.names.filter(name => own.has(name)) : [opened]);
};

type RowProps = { manifest: RunnerManifest; copyEditions: readonly CopyEdition[]; selected: ReadonlySet<string>; onToggle: (race: RunnerRace) => void; /** No race here has pacing: said once for the profile. */ unpaced: boolean };

function Rows({ races, said, names, possible = false, ...row }: RowProps & { races: RunnerRace[]; /** The link confidence said once for the list. */ said: string; names: readonly string[]; possible?: boolean }) {
  const { manifest, copyEditions, selected, onToggle, unpaced } = row;
  return <ul className={possible ? 'runner-races runner-possible' : 'runner-races'}>{races.map(race => {
    // A possible match says the name it was recorded under unless the heading is that one name.
    const recordedAs = possible && !(names.length === 1 && names[0] === displayName(race.name));
    // What the row offers once selected (D20): the race report for a counted marathon, its own pacing, or recorded times.
    const paced = analysed({ race, manifest }, copyEditions), offer = !paced ? 'times' : race.counted ? 'report' : 'pacing';
    const body = <span className="runner-race-body"><RunnerRecordDetails race={race} manifest={manifest} copyEditions={copyEditions} linked={linkSaid(race) !== said} recordedAs={recordedAs} said={unpaced} /></span>;
    return <li className={possible ? 'runner-race is-possible' : 'runner-race'} key={race.key} data-offer={offer}>
      {/* Only a race with a pacing view has a box to tick (December 23, 2026: ticking the others led to a second list of
          the same rows, which said there was nothing to see). */}
      {paced ? <label className="runner-race-row"><input type="checkbox" checked={selected.has(race.key)} onChange={() => onToggle(race)} />{body}</label> : <div className="runner-race-row">{body}</div>}
      {possible || !paced ? <RecordedDetails race={race} manifest={manifest} copyEditions={copyEditions} /> : null}
    </li>;
  })}</ul>;
}

/**
 * The opened profile, under the runner's name (the page's heading, RunnerSearch): a list per distance, each led by how
 * many races it holds, their years and the fastest, then the one door on, and last the line that says what the rows'
 * labels mean (December 23, 2026, review round 5: that there was nothing to show, and two technical links, had come
 * before the first race). `opened` is the spelling of the search row that opened it.
 */
export default function ProfileView({ profile, manifest, opened, copyEditions = NO_COPIES, selected, onToggle }: {
  profile: RunnerProfile; manifest: RunnerManifest; opened: string; copyEditions?: readonly CopyEdition[];
  /** The keys of the races the visitor has ticked, across profiles. */
  selected: ReadonlySet<string>; onToggle: (race: RunnerRace) => void;
}) {
  const lists = runnerLists(profile, manifest);
  const several = profile.races.length > 1;
  const one = profile.races.length === 1 && !profile.races[0].possible;
  const ownRaces = lists.flatMap(list => list.own);
  const names = profileNames(profile, opened), link = linkKey(ownRaces);
  // The finish a profile with nothing to pace opens a door for: its latest own marathon, else its latest half (the lists
  // are marathons first, newest first).
  const door = ownRaces.find(race => raceFinish(race) !== null);
  // With no race that has a pacing view, the line says so instead of asking for ticks that lead nowhere.
  const paced = profile.races.some(race => analysed({ race, manifest }, copyEditions));
  const row = { manifest, copyEditions, selected, onToggle, unpaced: !paced };
  return <section className="runner-profile" aria-label="Recorded races">
    {/* A name with one race of its own has nothing to choose: its reading opens at once (RunnerSearch), and no line
        tells the visitor to tick it (review round 1, December 19, 2026). */}
    {one || !paced && ownRaces.length ? null : <p className="runner-note">{!paced ? `${count(profile.races.length)} results that may belong together.` : ownRaces.length ? 'Tick the races to look at. You can add races from other matches too.' : `${count(profile.races.length)} results that may belong together. Tick only the races you recognize.`}</p>}
    {lists.map(list => {
      const id = `runner-list-${list.distance}`, summary = listSummary(list, manifest), maybe = linkKey(list.possible);
      const heading = HEADINGS[list.distance][list.own.length + list.possible.length === 1 ? 0 : 1];
      return <section className="runner-list" key={list.distance} aria-labelledby={id} data-distance={list.distance}>
        <h2 id={id} className="runner-list-h">{summary ? summary.said : heading}</h2>
        {summary?.best ? <p className="runner-list-sum">{summary.best}</p> : null}
        {list.own.length > 0 && <Rows races={list.own} said={several ? link.said : linkSaid(list.own[0])} names={names} {...row} />}
        {list.possible.length > 0 && <div className="runner-possible-block">
          <h3 id={`${id}-possible`} className="runner-possible-h">{POSSIBLE_MATCHES}</h3>
          <p className="runner-note">{list.own.length ? 'Not joined to the results above. ' : ''}{list.possible.some(race => analysed({ race, manifest }, copyEditions)) ? 'Tick one only if you recognize it. ' : ''}<LinkTerm>Link confidence</LinkTerm>{maybe.words}{ownRaces.length ? null : <> <TierTerm>What the results label means</TierTerm>.</>}</p>
          <Rows races={list.possible} said={maybe.said} possible names={names} {...row} />
        </div>}
      </section>;
    })}
    {!paced && !one && door ? <CompareDoor race={door} manifest={manifest} /> : null}
    {/* The labels' definitions, linked once for both lists (m10, November 20, 2026; a row is a checkbox label, so its own
        labels are bare), after why no race has pacing. The link part is counted over the runner's own results of both
        lists, and a row shows its link words only where they are not the confidence this line states. */}
    {ownRaces.length > 0 && <p className="runner-list-key">{paced || one ? null : profile.races.every(onlyFinish) ? 'Only finishes were recorded, so there is no pacing to show. ' : 'These races have no pacing to show. '}<TierTerm>What the results label means</TierTerm>.{several ? <> <LinkTerm>Link confidence</LinkTerm>{link.words}</> : null}</p>}
  </section>;
}
