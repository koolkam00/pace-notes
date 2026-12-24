'use strict';
/**
 * The verifiers' own copy of how the site names a race whose data key is not its name (the pages' is lib/race-names.ts;
 * the two are written apart so a verifier recounts a name instead of reading it back). "Washington" is the Marine Corps
 * Marathon: the owner's decision of 2026-12-24 (docs/OWNER_DECISIONS.md). Keys, addresses and data files keep "Washington".
 */
const MCM = 'Washington';
/** Beside other cities: a list, an axis, a chip, a picker. */
const short = (city) => (city === MCM ? 'Marine Corps' : city);
/** The course page's own name for its course. */
const display = (city) => (city === 'New York' ? 'New York City' : short(city));
/** In a sentence: before a noun, as a subject or object, and after "in". */
const noun = (city) => (city === MCM ? 'Marine Corps Marathon' : display(city));
const the = (city) => (city === MCM ? 'the Marine Corps Marathon' : display(city));
/** A label the data opens with the key ("Washington 2008"). */
const label = (text) => (text === MCM || new RegExp(`^${MCM} [’\\d]`).test(text) ? `Marine Corps${text.slice(MCM.length)}` : text);
module.exports = { MCM, short, display, noun, the, label };
