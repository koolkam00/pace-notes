import { matLabel } from '@/lib/units';
import { copyEditionOf, type CopyEdition } from '@/lib/duplicate-editions-shared';
import { LinkTier, RecordTag, SplitTierTag, TagGroup, TierTag, TimingClassTag } from '@/components/ui/TierTag';
import Arrow from '@/components/ui/Arrow';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { runnerHandoffHref } from '@/lib/analytics-policy';
import { linkQuietWords, recordWords, type NoReportReason, type RecordOffer } from '@/lib/tiers';
import { NO_FINISH, POINTS_KM, TIERS, displayName, raceFinish, raceTitle, runnerDuration, runnerLink, searchWords, type RunnerEdition, type RunnerManifest, type RunnerProfile, type RunnerRace } from '@/lib/runner-search';
import { displayCity, raceNoun } from '@/lib/race-names';

// One recorded result as the runner pages show it (split out of components/RunnerSearch.tsx for lookup version 2): its
// race and year, its finish, its edition's labels, its link's confidence and its recorded details. The tier and link
// words are drawn by components/ui/TierTag.tsx alone; inside a row that is a checkbox label they are bare labels
// (a label holds no link), and the list's key line links the words to their definitions once.

export const NO_COPIES: readonly CopyEdition[] = [];
type Shown = { race: RunnerRace; manifest: Pick<RunnerManifest, 'editions'> };

/** "Berlin 2019": the race's label and year. A marathon and a half marathon can share both, so a list says which it holds. */
export const raceLabel = (race: RunnerRace, manifest: Pick<RunnerManifest, 'editions'>): string => editionLabel(manifest.editions[race.edition]);
const PARTICLES = /^(?:a|al|and|da|de|del|della|di|do|du|e|el|et|la|le|of|the|y)$/i;
/**
 * A race's name as the page shows it (December 22, 2026; display only, the recorded name stays in "Recorded details"): a
 * sponsor's "presented by" tail is left out, and a word the organiser typed in capitals reads in title case. A word of
 * five letters or more is one anywhere; a shorter one only where the whole name is in capitals, and one of three letters
 * or fewer stays, so an acronym ("EDP", "TCS") keeps its form.
 */
export function tidyRace(name: string): string {
  const cut = name.replace(/[\s,–-]*\b(?:presented|powered|sponsored) by\b.*$/i, '').trim() || name;
  const shouted = !/\p{Ll}/u.test(cut);
  return cut.replace(/\p{L}{2,}/gu, (word, at: number) => word !== word.toUpperCase() || word === word.toLowerCase() ? word
    : shouted && at && PARTICLES.test(word) ? word.toLowerCase()
      : word.length > 4 || (shouted && word.length > 3) ? word[0] + word.slice(1).toLowerCase() : word);
}
/** An edition's race as its rows name it, without the year. */
export const editionRace = (edition: Pick<RunnerEdition, 'city' | 'distance'>): string => edition.distance === 'marathon' && displayCity(edition.city) !== edition.city ? displayCity(edition.city) : tidyRace(raceTitle(edition.city));
export const editionLabel = (edition: Pick<RunnerEdition, 'city' | 'year' | 'distance'>): string => `${editionRace(edition)} ${edition.year}`;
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
/** The distance in a row's own words. */
export const distanceWords = (distance: RunnerRace['distance'], count = 1): string => `${distance === 'marathon' ? 'marathon' : 'half marathon'}${count === 1 ? '' : 's'}`;
/** A record's finish as recorded, in the page's one clock; a result without one says so. */
export const finishLabel = (race: RunnerRace): string => raceFinish(race) === null ? NO_FINISH : runnerDuration(raceFinish(race));

/** A copy edition (lib/duplicate-editions-shared.ts) repeats another year's marathon field, so its records show recorded times only. */
export const inCopyEdition = ({ race, manifest }: Shown, copies: readonly CopyEdition[]): boolean => race.distance === 'marathon' && !!copyEditionOf(manifest.editions[race.edition], copies);
/** Nothing but a finish was recorded: no checkpoint time. */
export const onlyFinish = (race: RunnerRace): boolean => raceFinish(race) !== null && race.times.slice(0, -1).every(time => time === null);
/** A race the pacing and comparison views use: a marathon record with its own pacing view, not in a copy edition. */
export const analysed = (shown: Shown, copies: readonly CopyEdition[]): boolean => shown.race.eligible && !inCopyEdition(shown, copies);

/** What one result offers, in the tier module's codes (lib/tiers.ts RECORD_OFFERS, decision D49). */
export type RecordStatus = { offer: RecordOffer; reason?: NoReportReason; notCompared?: boolean };
const NO_REPORT_STATUS: Readonly<Record<number, NoReportReason>> = { 2: 'duplicate', 3: 'missing_checkpoints', 4: 'times_out_of_order', 5: 'outside_bounds' };

/**
 * What a result offers, from the lookup's codes: a counted marathon its full race report; an own-record marathon its
 * own pacing only; a marathon with recorded times only no pacing report, with the reason (status 2 to 5 their own;
 * status 6 the edition's: finish times only, held for review, or not analysed for pacing; a copy edition's record a
 * copy of another year's field); a half marathon a listing, and whether its edition is compared with no other race.
 */
export function recordStatus({ race, manifest }: Shown, copies: readonly CopyEdition[]): RecordStatus {
  const edition = manifest.editions[race.edition];
  if (race.distance === 'half') return { offer: 'listed', notCompared: edition.noComparison === 2 };
  if (race.eligible) return copyEditionOf(edition, copies) ? { offer: 'no_report', reason: 'copy_edition' } : { offer: race.counted ? 'report' : 'own_pacing' };
  const reason = NO_REPORT_STATUS[race.status ?? -1];
  if (reason) return { offer: 'no_report', reason };
  if (race.status === 6) return { offer: 'no_report', reason: !edition.splits ? 'finish_time_only' : TIERS[edition.tier] === 'held_for_review' ? 'held_for_review' : 'not_analysed' };
  throw new Error(`A marathon record of status ${race.status} has no pacing view and no reason.`);
}

/** A row's words for what it offers (the tier module's), or null for the usual case: the words RecordTag draws. */
export function statusTag(shown: Shown, copies: readonly CopyEdition[]): string | null {
  const { offer, reason, notCompared } = recordStatus(shown, copies);
  return recordWords(offer, { reason, notCompared });
}

/**
 * Why a marathon record has no pacing view, in a visitor's words (December 23, 2026: the panel had printed the edition
 * policy's own sentence, "The producer holds this edition for review", and the details "supplies no pooled statistic").
 * The panel and the record's details say the same one; what a label means is on /methodology.
 */
const NO_PACING: Readonly<Record<NoReportReason, string>> = {
  finish_time_only: 'Too few checkpoint times were recorded to show the pacing.',
  held_for_review: 'This race’s results are still being checked, so there is no pacing to show.',
  duplicate: 'This repeats another recorded result of the same race, so there is no pacing to show.',
  missing_checkpoints: 'A checkpoint time is missing, so there is no pacing to show.',
  times_out_of_order: 'The checkpoint times are out of order, so there is no pacing to show.',
  outside_bounds: 'One of the recorded paces is not possible, so there is no pacing to show.',
  not_analysed: 'This race’s checkpoint times did not pass our checks, so there is no pacing to show.',
  copy_edition: 'This race is shown with its recorded times only.',
};
export function whyNoPacing(shown: Shown, copies: readonly CopyEdition[]): string {
  if (onlyFinish(shown.race)) return 'Only the finish was recorded, so there is no pacing to show.';
  if (shown.race.distance === 'half') return 'Half marathons are listed with their recorded times, without a pacing view.';
  return NO_PACING[recordStatus(shown, copies).reason ?? 'not_analysed'];
}

/**
 * The way on for a marathon finish with no pacing: where it sits among recorded marathons. The goal field on
 * /tools/compare reads 1:30 to 7:59 (lib/tools/plan.ts); a finish outside it opens the page bare. A half's time goes to
 * the finish-time predictor, which holds what recorded runners ran after one (December 23, 2026, review round 5: a half
 * was a dead end). Either way the address carries the time and the handoff marker, nothing else.
 */
export function CompareDoor({ race, manifest }: Shown) {
  const finish = raceFinish(race), minutes = Math.floor((finish ?? 0) / 60);
  if (finish === null) return null;
  if (race.distance === 'half') return <Link className="runner-start runner-record-door" href={runnerHandoffHref(`/tools/predictor?d=half&t=${finishLabel(race)}`)}><b>Finish-time predictor</b><span>A marathon range from this {finishLabel(race)} half.</span><Arrow /></Link>;
  const href = minutes < 90 || minutes >= 480 ? '/tools/compare' : runnerHandoffHref(`/tools/compare?t=${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`);
  return <Link className="runner-start runner-record-door" href={href}><b>Compare {finishLabel(race)}</b><span>See where {raceLabel(race, manifest)} sits among recorded marathons.</span><Arrow /></Link>;
}

/**
 * An edition's labels in one wrapping group: its tier, then the two that apply only to some. "Gun times" comes from the
 * lookup's own timing class of the edition (`timing`, the editions column `tb`). `link` makes
 * each a link to its definition.
 */
export function EditionLabels({ edition, link = false }: { edition: RunnerEdition; link?: boolean }) {
  return <TagGroup link={link}><TierTag tier={TIERS[edition.tier]} link={link} /><SplitTierTag splitTier={edition.splits ? 'splits' : 'finish_time_only'} link={link} /><TimingClassTag timing={edition.timing} link={link} /></TagGroup>;
}

/**
 * A link's confidence as its row shows it, in quiet words, with the screen that left a keyed tier without a runner key
 * (the lookup's `w`, per result).
 */
export function RaceLink({ race }: { race: RunnerRace }) {
  const { confidence, keyed, screened } = runnerLink(race.link);
  if (!confidence) return null;
  // The words say what they describe ("Link confidence: Low, no age"): a bare "Low" could mean anything. A possible
  // match stands under the heading that says it is one, so its row draws no pill (December 22, 2026).
  return <LinkTier confidence={confidence} keyed={keyed} reason={screened ? race.screen : null} labelled />;
}

/** A link's words alone ("Medium, name variant"), for the line that says once what a list's rows share (ProfileView.tsx). */
export const linkSaid = (race: RunnerRace): string => {
  const { confidence, keyed, screened } = runnerLink(race.link);
  return linkQuietWords(confidence, { keyed, reason: screened ? race.screen : null }) ?? '';
};

/**
 * One recorded race as a row: the race and year and its recorded finish, then one quiet line: its edition's labels (every
 * row shows its tier) and only what sets it apart (December 23, 2026: "Verified · Full splits · Link confidence: Medium"
 * on nine rows running): its link's confidence where the list's own line does not say it, and "No pacing report" where a
 * race has none. A possible match also says the name it was recorded under when the heading does not. The recorded age,
 * gender, the reason and the record's key are in its "Recorded details" disclosure (RecordedDetails).
 */
export function RunnerRecordDetails({ race, manifest, copyEditions = NO_COPIES, linked = false, recordedAs = false, said = false }: Shown & {
  copyEditions?: readonly CopyEdition[];
  /** The link's confidence is not the one its list says for every row, so the row shows it. */
  linked?: boolean;
  /** Say the name the result was recorded under (a possible match whose name the heading does not carry). */
  recordedAs?: boolean;
  /** The page has said that none of these races has pacing to show, so no row says "No pacing report" again. */
  said?: boolean;
}) {
  const edition = manifest.editions[race.edition];
  const status = recordStatus({ race, manifest }, copyEditions);
  return <>
    <strong>{raceLabel(race, manifest)}</strong>
    <span className="runner-recorded-finish"><span className="sr-only">Recorded finish: </span>{finishLabel(race)}</span>
    <span className="runner-race-tags tier-plain"><EditionLabels edition={edition} />{linked ? <span className="runner-race-link"><RaceLink race={race} /></span> : null}{said && status.offer === 'no_report' ? null : <RecordTag {...status} brief className={status.reason === 'copy_edition' ? 'runner-ineligible runner-copy' : 'runner-ineligible'} />}</span>
    {recordedAs ? <span className="runner-race-as">Recorded as {displayName(race.name)}</span> : null}
  </>;
}

/**
 * A record opened: the name, race, age and gender as recorded, why a marathon record has no pacing (NO_PACING), the checkpoints that were recorded and the
 * record's key. A half marathon is listed as recorded; nothing here promises more.
 */
export function RecordedDetails({ race, manifest, copyEditions = NO_COPIES, explain = true }: Shown & { copyEditions?: readonly CopyEdition[]; /** false where the page has just said why there is no pacing view. */ explain?: boolean }) {
  const edition = manifest.editions[race.edition];
  const points = POINTS_KM[race.distance];
  const recorded = race.times.slice(0, -1).some(time => time !== null);
  const why = race.distance === 'half' ? (edition.noComparison ? 'This edition’s times are not compared with other races.' : null)
    : !analysed({ race, manifest }, copyEditions) ? whyNoPacing({ race, manifest }, copyEditions)
      : race.counted ? null : 'Its pacing is shown, and it is compared with no other finishes.';
  // In a race's own panel (`explain` false) they are the rest of what is known, so they stand open.
  return <details className="runner-raw values" open={!explain || undefined}><summary><span>Recorded details</span><span className="values-glyph" aria-hidden="true" /></summary>
    <p className="runner-note">{race.name} · {race.distance === 'marathon' ? raceNoun(edition.race) : edition.race}{race.distance === 'half' ? ' · half marathon' : ''} · {race.age === null ? 'Age not recorded' : `Recorded age ${race.age}${race.age < 18 || race.age > 89 ? ' (outside the usable age range)' : ''}`} · {race.sex ? `Recorded gender ${race.sex}` : 'Gender not recorded'}</p>
    {why && explain ? <p className="runner-note">{why}</p> : null}
    {recorded || edition.splits
      ? <div className="runner-table-wrap table-wrap"><table className="table"><caption className="sr-only">Recorded checkpoints for record {race.key}</caption><thead><tr><th scope="col">Checkpoint</th><th scope="col">Recorded elapsed time</th></tr></thead><tbody>{points.map((end, i) => <tr key={end}><th scope="row">{i === points.length - 1 ? 'Finish' : matLabel(end)}</th><td>{i === points.length - 1 && race.times[i] === null ? NO_FINISH : runnerDuration(race.times[i])}</td></tr>)}</tbody></table></div>
      : explain ? <p className="runner-note">Recorded finish: {finishLabel(race)}. No checkpoint time was recorded.</p> : null}
    <p className="runner-note">Record {race.key}.</p></details>;
}
