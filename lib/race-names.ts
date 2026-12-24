// How the site names a race whose data key is not its name (docs/RACES.md). Kept short: tools copy it, comments too.
const SHORT = 'Marine Corps', FULL = 'Marine Corps Marathon';
const isIt = (name: string) => name === 'Washington' || name === SHORT;

export const shortRace = (city: string) => (isIt(city) ? SHORT : city);
export const displayCity = (city: string) => (city === 'New York' ? 'New York City' : shortRace(city));
export const raceNoun = (name: string) => (isIt(name) || name === 'Washington Marathon' ? FULL : name);
export const theRace = (name: string) => (isIt(name) ? `the ${FULL}` : name);
export const TheRace = (name: string) => (isIt(name) ? `The ${FULL}` : name);
export const inRace = (name: string) => `${isIt(name) ? 'at' : 'in'} ${theRace(name)}`;
export const shortLabel = (label: string) => label.replace(/^Washington(?= [’\d]|$)/, SHORT);
export const byRace = (a: string, b: string) => displayCity(a).localeCompare(displayCity(b), 'en');
export const raceSearchWords = (key: string) => (key === 'New York' ? 'NYC' : key === 'Washington' ? 'MCM Washington DC' : '');
