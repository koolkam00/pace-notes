/** Tolerant time parsing and formatting for the runner tools. Pure functions; seconds everywhere. */

export type DurationMode = 'race' | 'pace';

/** The dot key types a colon in clock-style time fields, and digits alone are read as a clock (lib/keypad.ts, kept apart so pages without this reader stay small). */
export { keypadColons, digitsToClock } from '@/lib/keypad';
import { digitsToClock } from '@/lib/keypad';

const NUM = /^\d+(?:\.\d+)?$/;

/**
 * Parse a duration typed the way runners type it.
 * - race mode: "3:30" = 3 h 30 min, "3:30:15", "1:45:00", "3h30", "3h 30m 15s", "45m", "45:00:00"
 * - pace mode: "8:05" = 8 min 5 s, "8.5" = 8.5 minutes
 * Digits alone are the clock they stand for (digitsToClock): "345" is 3:45 and "4" is 4:00, hours and minutes in race mode
 * and minutes and seconds in pace mode ("845" is 8:45). Until December 18, 2026 a bare number was a count of minutes, so a
 * phone's "345" read 5:45.
 * Dots or commas between groups ("3.30.15", "8.05", keypads without a colon) are read as separators; "8.5" is 8.5 minutes.
 * Returns seconds or null.
 */
export function parseDuration(input: string, mode: DurationMode = 'race'): number | null {
  // A comma is a dot: keypads in some locales have a comma where others have the dot, so "8,5" is 8.5 minutes too.
  let text = input.trim().toLowerCase().replace(/\s+/g, ' ').replace(/,/g, '.');
  if (!text) return null;
  if (/^\d+$/.test(text)) {
    const clock = digitsToClock(text);
    if (clock === null) return null;
    text = clock;
  }
  // A clock time with a unit after it reads as the clock, the unit naming its first group: "3:30h" is 3 h 30 min and
  // "25:50 min" is 25 min 50 s.
  const clock = text.match(/^(\d+):([0-5]\d)(?::([0-5]\d))?\s*(h(?:rs?|ours?)?|m(?:in(?:utes?|s)?)?)$/);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] === undefined ? null : Number(clock[3])];
    if (clock[4].startsWith('h')) return a * 3600 + b * 60 + (c ?? 0);
    return c === null ? a * 60 + b : null;
  }
  // In a race time the dot key types a colon as it is typed (lib/keypad.ts), before any unit letter arrives, so a typed
  // "3.5h" reaches here as "3:5h" and "3.75 hours" as "3:75 hours". With a unit, a colon that no clock time could have
  // (before a single digit, or before 60 or more) is read as the dot it was.
  const unitText = mode === 'race' && /[a-z]/.test(text) ? text.replace(/:(?=\d(?!\d)|[6-9]\d(?!\d))/g, '.') : text;
  const units = unitText.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?|s)?)?)?\s*(?:(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?|s)?)?)?$/);
  if (units && (units[1] || units[2] || units[3])) {
    const total = Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0);
    return Number.isFinite(total) && total > 0 ? Math.round(total * 1000) / 1000 : null;
  }
  // "3h30" without a trailing unit
  const hm = text.match(/^(\d+)\s*h\s*(\d{1,2})$/);
  if (hm) return Number(hm[2]) < 60 ? Number(hm[1]) * 3600 + Number(hm[2]) * 60 : null;
  // A dot (or comma) followed by exactly two digits is a separator typed on a keypad without a colon:
  // "8.05" is 8:05 in pace mode and "3.30" is 3:30 (h:mm) in race mode. Other decimals are minutes ("8.5" = 8:30).
  const keypad = text.match(/^(\d+)[.,](\d{2})$/);
  if (keypad) {
    const [a, b] = [Number(keypad[1]), Number(keypad[2])];
    if (b >= 60) return null;
    return mode === 'race' ? a * 3600 + b * 60 : a * 60 + b;
  }
  // The keypad types a race time's dot as a colon before the next key arrives (lib/keypad.ts), so "45.5" reaches here as
  // "45:5" and "3.5" as "3:5". A lone colon before a single last digit is read as that dot: decimal minutes, as typed.
  const decimal = mode === 'race' ? /^(\d+):(\d)$/.exec(text) : null;
  if (NUM.test(text) || decimal) {
    const minutes = Number(decimal ? `${decimal[1]}.${decimal[2]}` : text);
    return minutes > 0 ? Math.round(minutes * 60 * 1000) / 1000 : null;
  }
  let parts = text.split(':');
  // Dots or commas before the last colon separate groups too: a pasted "1.12" with ":55" typed after it is 1:12:55.
  if (parts.length > 1) parts = [...parts.slice(0, -1).flatMap((p) => p.split(/[.,]/)), parts[parts.length - 1]];
  else {
    const dotted = text.split(/[.,]/);
    if ((dotted.length === 3) || (dotted.length === 2 && mode === 'pace')) parts = dotted;
    else return null;
  }
  if (parts.length > 3 || parts.some((p) => !/^\d+(?:\.\d+)?$/.test(p))) return null;
  const nums = parts.map(Number);
  if (nums.length === 3) {
    const [h, m, s] = nums;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  const [a, b] = nums;
  if (b >= 60) return null;
  return mode === 'race' ? a * 3600 + b * 60 : a * 60 + b;
}

/**
 * What a time field is for, which settles the readings a clock of two groups can have ("3:45" is hours and minutes for a
 * marathon, minutes and seconds for a mile):
 * - 'marathon', 'half', 'long': hours first. The other reading (minutes and seconds) is taken only when the hours reading
 *   is outside the field's range and it is inside: "90" in a marathon goal is 90:00, which as hours is no marathon and as
 *   minutes is 1:30, and "59:30" in a half-marathon field is 59 minutes 30 seconds.
 * - 'short': minutes first (a 5K's "22:30"), hours when only that is in range (a 10K walked in "1:05").
 * - 'pace': minutes and seconds per mile or kilometre, never hours ("845" is 8:45).
 */
export type TimeContext = 'marathon' | 'half' | 'long' | 'short' | 'pace';

export interface TimeRange { context: TimeContext; min: number; max: number }

/**
 * A field's reading of its text: `seconds` is the time when it is readable and inside the range, else null; `read` is what
 * the text says when it is readable at all (so a field can tell "9:00 is outside 1:30 to 8:00" from "abc"); `problem` is
 * why there is no time.
 */
export interface TimeReading { seconds: number | null; read: number | null; problem: 'empty' | 'unreadable' | 'range' | null }

/**
 * The one reader every time field uses: the text (digits alone, a clock, "3h45", a keypad's dots) read for the field's
 * context and checked against its range, in whole seconds. Of a context's readings the first inside the range is the
 * time; when none is, `read` is the context's own reading and the problem is the range.
 */
export function readTime(text: string, { context, min, max }: TimeRange): TimeReading {
  if (!text.trim()) return { seconds: null, read: null, problem: 'empty' };
  const modes: DurationMode[] = context === 'pace' ? ['pace'] : context === 'short' ? ['pace', 'race'] : ['race', 'pace'];
  const readings = modes.map((mode) => parseDuration(text, mode)).filter((s): s is number => s !== null).map((s) => Math.round(s));
  if (!readings.length) return { seconds: null, read: null, problem: 'unreadable' };
  const inside = readings.find((s) => s >= min && s <= max);
  return inside === undefined ? { seconds: null, read: readings[0], problem: 'range' } : { seconds: inside, read: inside, problem: null };
}

/** A tool's own reader (the predictor's, the projector's: both built on parseDuration) with a field's emptiness and range. */
export function readWith(read: (text: string) => number | null, text: string, { min, max }: { min: number; max: number }): TimeReading {
  if (!text.trim()) return { seconds: null, read: null, problem: 'empty' };
  const seconds = read(text);
  if (seconds === null) return { seconds: null, read: null, problem: 'unreadable' };
  return seconds >= min && seconds <= max ? { seconds, read: seconds, problem: null } : { seconds: null, read: seconds, problem: 'range' };
}

/**
 * The one message a time field shows for text it cannot use (empty, unreadable or outside its range): the range, in the
 * field's own format, and that the results are still the last good ones when there are any. "Enter a time from 1:30 to
 * 8:00. Showing your last valid plan."
 */
export function timeProblem({ what = 'time', min, max, format, result, kept }: {
  what?: string; min: number; max: number; format: (seconds: number) => string; result?: string; kept: boolean;
}): string {
  return `Enter a ${what} from ${format(min)} to ${format(max)}.${kept ? ` Showing your last valid ${result ?? 'result'}.` : ''}`;
}

/**
 * A pace field's range in the visitor's units: 2:00 to 20:00 per kilometre, 3:00 to 32:00 per mile (the same paces in
 * round numbers). Faster than any road record at the fast end; a slow walk at the other.
 */
export const paceRange = (units: 'mi' | 'km'): TimeRange => (units === 'mi' ? { context: 'pace', min: 180, max: 1920 } : { context: 'pace', min: 120, max: 1200 });

/**
 * A range's ends as a message can name them: from an hour up, whole minutes (the start rounded up, the end down), so a
 * range worked out from a distance and a pace reads "1:06:00 to 13:59:00", never "1:05:32 to 13:59:01".
 */
export function roundRange(range: TimeRange): TimeRange {
  const min = range.min >= 3600 ? Math.ceil(range.min / 60) * 60 : Math.ceil(range.min);
  const max = range.max >= 3600 ? Math.floor(range.max / 60) * 60 : Math.floor(range.max);
  return { ...range, min, max };
}

/**
 * A step of a − / + button from a time: to the next multiple of the step in the direction pressed (3:32 goes to 3:35 or
 * 3:30 with a 5-minute step), kept inside the range. With no time yet, the range's nearest multiple to `start`.
 */
export function stepTime(seconds: number | null, delta: number, { min, max, start }: { min: number; max: number; start: number }): number {
  const step = Math.abs(delta);
  const from = seconds ?? start;
  const next = seconds === null ? Math.round(from / step) * step : delta > 0 ? Math.floor(from / step) * step + step : Math.ceil(from / step) * step - step;
  return Math.min(max, Math.max(min, next));
}

/** "3:30:00", or "45:12" when under an hour (unless forceHours). Rounds to whole seconds once. */
export function formatDuration(seconds: number, forceHours = false): string {
  if (!Number.isFinite(seconds)) return '—';
  const sign = seconds < 0 ? '−' : '';
  const s = Math.round(Math.abs(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h || forceHours) return `${sign}${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${sign}${m}:${String(sec).padStart(2, '0')}`;
}

/** "3:30" style hours:minutes, rounding seconds to the nearest minute. */
export function formatHM(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Signed margin "+4:30" / "−1:05" (minutes:seconds, hours when needed). */
export function formatMargin(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  const s = Math.round(seconds);
  return `${s > 0 ? '+' : s < 0 ? '−' : '±'}${formatDuration(Math.abs(s))}`;
}

/** Time of day from seconds after midnight: "9:42 am". */
export function formatClock(secondsAfterMidnight: number): string {
  const s = ((Math.round(secondsAfterMidnight) % 86400) + 86400) % 86400;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** Parse a clock time of day ("8:05", "8:05 am", "20:05", or with keypad dots: "8.05 am") to seconds after midnight. */
export function parseClock(input: string): number | null {
  // Three or four digits alone are the clock they stand for ("941" is 9:41); one or two are the hour, as before.
  const typed = input.trim().toLowerCase();
  const m = (/^\d{3,4}$/.test(typed) ? digitsToClock(typed) ?? typed : typed).match(/^(\d{1,2})(?:[:.,](\d{2}))?(?:[:.,](\d{2}))?\s*(am|pm|a|p)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const sec = Number(m[3] ?? 0);
  if (min >= 60 || sec >= 60) return null;
  const ap = m[4];
  if (ap) {
    if (h < 1 || h > 12) return null;
    if (ap.startsWith('p') && h < 12) h += 12;
    if (ap.startsWith('a') && h === 12) h = 0;
  } else if (h > 23) return null;
  return h * 3600 + min * 60 + sec;
}

export interface MatReading { km: number; elapsed: number }

/**
 * Read official tracker text such as "25K 2:05:31", "25 km 02:05:31 4:59/km" or "30k\t2:31:07".
 * Only the official 5 km mats (5–40 km) are accepted; halfway and mile splits are ignored.
 */
export function parseTrackerText(input: string): MatReading[] {
  const out: MatReading[] = [];
  for (const line of input.split(/[\n;]+/)) {
    const km = line.match(/\b(5|10|15|20|25|30|35|40)\s*(?:k\b|km\b|kilomet)/i);
    const time = line.match(/\b(\d{1,2}:\d{2}:\d{2}|\d{1,2}:\d{2})\b/);
    if (!km || !time) continue;
    const seconds = parseDuration(time[1], time[1].split(':').length === 3 ? 'race' : 'pace');
    if (seconds !== null) out.push({ km: Number(km[1]), elapsed: seconds });
  }
  return out;
}
