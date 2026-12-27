import { DEFAULT_UNITS, type UnitSystem } from './units';

// The header's miles/km switch works on every page (the site-ten spec, section 9: the header is the same everywhere),
// the 404 and any page added later included, so a page may show text that changes with the units without being listed.
// The exceptions are the moved addresses' stubs below (lib/seo-routes.ts movedTo; components/MovedPage.tsx): a stub
// forwards as it is read and shows no such text, so its switch is an inert, hidden placeholder that keeps the switch's
// room. In the server render (the static export's build) useUnits, UnitText and MarathonDistance
// (components/UnitsProvider.tsx) throw on a stub, so unit-dependent text there stops the build.
// Until December 19, 2026 the rule ran the other way (a list of pages with the working switch, UNIT_PAGES and
// UNIT_SECTIONS, and the placeholder everywhere else), which left the 404 and /half/races with a header of another
// shape: the placeholder is narrower than the switch, so the header's links sat elsewhere on those pages.
const UNIT_INERT_PAGES = ['/htw', '/your-race', '/research/personalized'];
const UNIT_INERT_SECTIONS = ['/packs'];

/** Whether the header's units switch works on this page (a path without the base path, as usePathname gives it). */
export function unitSwitchShown(path: string): boolean {
  return !(UNIT_INERT_PAGES.includes(path) || UNIT_INERT_SECTIONS.some((section) => path === section || path.startsWith(section + '/')));
}

// Time zones where a runner measures the road in miles: the United States with its territories, under both the current
// and the older names browsers give, and the United Kingdom with its islands. A zone that names no place (UTC, which test
// machines and some private browsers report) is one too, so nothing changes there.
const MILES = new RegExp('^(?!.*/)|^(?:Etc|US)/|^Europe/(?:Belfast|Guernsey|Isle_of_Man|Jersey|London)$|^Pacific/(?:Guam|Honolulu|Johnston|Midway|Pago_Pago|Saipan|Samoa|Wake)$'
  + '|^America/(?:Adak|Anchorage|Atka|Boise|Chicago|Denver|Detroit|Fort_Wayne|Indiana|Juneau|Kentucky|Knox_IN|Los_Angeles|Louisville|Menominee|Metlakatla|New_York|Nome|North_Dakota|Phoenix|Puerto_Rico|Shiprock|Sitka|St_Thomas|Virgin|Yakutat)');
/** The units a place's runners use, by its time zone: the device's language is no guide, since English is set everywhere. */
export const placeUnits = (zone: string | undefined): UnitSystem => !zone || MILES.test(zone) ? 'mi' : 'km';
let home: UnitSystem | undefined;
/**
 * The units this visitor starts with, until they choose. December 25, 2026: in 90 days, 33 of 116 visits from Ireland,
 * Canada, France, Australia, Germany, the Netherlands and Spain switched to kilometers by hand, against 10 of 634 from
 * the United States. The time zone is read on the device and goes nowhere. The server draws every page in miles.
 */
export const homeUnits = (): UnitSystem => typeof window === 'undefined' ? DEFAULT_UNITS : home ??= placeUnits(timeZone());
/** None where a browser keeps it to itself, or stops the question with an error. */
const timeZone = (): string | undefined => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } };

export function unitsFromSearch(search: string): UnitSystem | null {
  const value = new URLSearchParams(search).get('units');
  return value === 'mi' || value === 'km' ? value : null;
}

/** The units the address on screen names, if any. None on the server. */
const namedHere = (): UnitSystem | null => typeof window === 'undefined' ? null : unitsFromSearch(window.location?.search ?? '');

// Colons and commas are valid in a query and keep tool links readable (goal=3:30, s=0:25:10,0:50:31).
const readable = (query: URLSearchParams) => query.toString().replace(/%3A/gi, ':').replace(/%2C/gi, ',');

/** Splits a site-relative href into path, query and fragment, or returns null for external, relative and fragment-only links. */
function splitHref(href: string): { path: string; query: URLSearchParams; hash: string } | null {
  if (!href.startsWith('/') || href.startsWith('//')) return null;
  const hashIndex = href.indexOf('#');
  const hash = hashIndex < 0 ? '' : href.slice(hashIndex);
  const pathAndQuery = hashIndex < 0 ? href : href.slice(0, hashIndex);
  const queryIndex = pathAndQuery.indexOf('?');
  const path = queryIndex < 0 ? pathAndQuery : pathAndQuery.slice(0, queryIndex);
  return { path, query: new URLSearchParams(queryIndex < 0 ? '' : pathAndQuery.slice(queryIndex + 1)), hash };
}

/** Always writes `units` into a site link. Shared "Copy link" buttons use it so a recipient opens the same units. */
export function withUnits(href: string, units: UnitSystem): string {
  const parts = splitHref(href);
  if (!parts) return href;
  parts.query.set('units', units);
  return parts.path + '?' + readable(parts.query) + parts.hash;
}

/**
 * The href for an internal link or address. The units the visitor started with (`home`: miles, or kilometres by the
 * device's place) add no `units` parameter, so there is one clean URL per page; the other is written (`units=km`), so the
 * choice travels even without stored preferences. A link with no parameter falls back to the stored preference, which
 * the units switch keeps current, then to `home`.
 * Units the page's own address names stay named, there and in its links, even when they are `home` (December 26, 2026):
 * a reader who once chose miles and opened a link in kilometers in Berlin lost them at the next reload, because the pace
 * band had taken `units=km` out of the address as the place's usual units. A press of the switch on that page tidies them away.
 */
export function unitHref(href: string, units: UnitSystem, home = homeUnits()): string {
  if (units !== home || namedHere() === units) return withUnits(href, units);
  const parts = splitHref(href);
  if (!parts || !parts.query.has('units')) return href;
  parts.query.delete('units');
  const search = readable(parts.query);
  return parts.path + (search ? '?' + search : '') + parts.hash;
}

/** Comparison filters at these values select everything, so links leave them out: every course, every age group, every recorded gender. */
export const FILTER_DEFAULTS: Readonly<Record<string, string>> = { race: 'All courses', age: 'all', gender: 'all' };

/** A query string ('?…', or '' when nothing is left) without the comparison filters that equal their defaults. */
export function dropDefaults(params: URLSearchParams | string | Record<string, string>): string {
  const query = new URLSearchParams(params);
  for (const [key, value] of Object.entries(FILTER_DEFAULTS)) if (query.getAll(key).every(item => item === value)) query.delete(key);
  const search = readable(query);
  return search ? '?' + search : '';
}
