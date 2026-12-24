/**
 * How the site names a race whose data key is not its name, in one place, for pages and for the browser (no imports).
 *
 * The data files key a race by the city the release files it under. Two of those keys are not the race's name. "New York"
 * reads "New York City" in prose. "Washington" is the Marine Corps Marathon: the owner's decision of December 24, 2026
 * ("yes rename it to Marine Corps Marathon", docs/OWNER_DECISIONS.md). Only what a visitor reads changes: the key stays
 * in the data files, in ?race= and course= links, in /courses/washington and in the analytics allowlist, so a key is
 * always looked up first and named last. scripts/verify-race-names.cjs reads the built pages for a slot that forgot.
 *
 * Four forms, because the race's name is not a city's:
 * - shortRace: beside other cities in a list, an axis, a chip or a picker ("Berlin", "Marine Corps").
 * - raceNoun: before a noun ("the median Marine Corps Marathon finish").
 * - theRace: as a subject or an object ("the Marine Corps Marathon sits at 46%").
 * - inRace: where a city takes "in" ("in Valencia", "at the Marine Corps Marathon").
 * The last three take the key or the short form, and hand every other name back unchanged.
 */
const SHORT = 'Marine Corps', FULL = 'Marine Corps Marathon';
const isIt = (name: string) => name === 'Washington' || name === SHORT;

export const shortRace = (city: string) => (isIt(city) ? SHORT : city);
/** A course's name as a page writes it: New York's race is the New York City Marathon. */
export const displayCity = (city: string) => (city === 'New York' ? 'New York City' : shortRace(city));
export const raceNoun = (name: string) => (isIt(name) ? FULL : name);
export const theRace = (name: string) => (isIt(name) ? `the ${FULL}` : name);
/** theRace, where the name opens a sentence. */
export const TheRace = (name: string) => (isIt(name) ? `The ${FULL}` : name);
export const inRace = (name: string) => `${isIt(name) ? 'at' : 'in'} ${theRace(name)}`;
/** A race's full name from the data ("Washington Marathon"), as the site writes it. */
export const fullRace = (name: string) => (name === 'Washington Marathon' ? FULL : name);
/** A label that opens on the key and goes on ("Washington 2008", "Washington ’08–18"). */
export const shortLabel = (label: string) => label.replace(/^Washington(?= [’\d]|$)/, SHORT);
/** The marathon keys inside a sentence the data wrote (a chart's method note), named. */
export const raceProse = (text: string) => text.replace(/\bWashington(?= \d)/g, SHORT).replace(/\bWashington\b/g, `the ${FULL}`);
/** The names of a list, A to Z as a reader meets them, not as the data key files them. */
export const byRace = (a: string, b: string) => displayCity(a).localeCompare(displayCity(b), 'en');
/** The other words a visitor may type for a race, for the search boxes only: never shown. */
export const raceSearchWords = (label: string) => (label === 'New York' ? 'NYC' : label === 'Washington' ? 'MCM Marine Corps Marathon Washington DC' : '');
