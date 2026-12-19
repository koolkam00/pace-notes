// "Your race": the last course and goal a visitor planned, remembered on this device only (the site-ten programme,
// December 19, 2026). The planner (components/tools/RacePlan.tsx) writes it once the visitor has chosen a course or a
// goal; the home page and /tools read it and offer it back as one quiet row (components/tools/MyRaceRow.client.tsx) with
// a Clear control. It lives in localStorage under one key, every read and write is wrapped (a browser that blocks
// storage simply has no row), it is never sent anywhere and never named in an analytics event, and the row's text is
// masked in recordings (`.my-race`, lib/replay-policy.ts). Holds no name, no birth date and no splits: a course slug and
// a goal, the two values the planner's own address carries.

export const MY_RACE_KEY = 'pace-notes-my-race';
/** The attribute the head script puts on <html> when a race is stored, so the row's place is held before the page runs. */
export const MY_RACE_ATTRIBUTE = 'data-my-race';

export interface MyRace {
  /** A planner course slug, or `all`. */
  course: string;
  /** The goal as the planner's address writes it: H:MM, or H:MM:SS with seconds. */
  goal: string;
}

// The planner's goals, 1:30 to 8:00 (lib/tools/plan.ts PLAN_GOAL_MIN_S and PLAN_GOAL_MAX_S; verify-tools holds them together).
const GOAL_MIN_S = 5400, GOAL_MAX_S = 28800;

/** A stored value as a race, or null when it is not one the planner could have written. */
export function parseMyRace(raw: string | null | undefined): MyRace | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<MyRace> | null;
    if (!value || typeof value.course !== 'string' || typeof value.goal !== 'string') return null;
    if (!/^[a-z0-9-]{1,40}$/.test(value.course)) return null;
    const m = /^(\d):([0-5]\d)(?::([0-5]\d))?$/.exec(value.goal);
    if (!m) return null;
    const seconds = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
    if (seconds < GOAL_MIN_S || seconds > GOAL_MAX_S) return null;
    return { course: value.course, goal: value.goal };
  } catch { return null; }
}

/** The remembered race, or null: nothing stored, storage blocked, or a value the planner never wrote. */
export function readMyRace(): MyRace | null {
  try { return parseMyRace(window.localStorage.getItem(MY_RACE_KEY)); } catch { return null; }
}

/** Remembers the race on this device. A value the planner could not have written is not stored. */
export function saveMyRace(race: MyRace): void {
  const text = JSON.stringify({ course: race.course, goal: race.goal });
  if (!parseMyRace(text)) return;
  try { if (window.localStorage.getItem(MY_RACE_KEY) !== text) window.localStorage.setItem(MY_RACE_KEY, text); } catch { /* storage unavailable: nothing is remembered */ }
}

/** Forgets the race and gives the row's place back. */
export function clearMyRace(): void {
  try { window.localStorage.removeItem(MY_RACE_KEY); } catch { /* storage unavailable: nothing was remembered */ }
  try { document.documentElement.removeAttribute(MY_RACE_ATTRIBUTE); } catch { /* no document */ }
}

/** The planner's address for a remembered race (the planner reads and checks both values again). */
export const myRaceHref = (race: MyRace): string => `/tools/plan?course=${race.course}&goal=${race.goal}`;

/**
 * The head script of the pages that show the row (/ and /tools): it marks <html> when a race is stored, before the first
 * paint, so the row's line is already there and nothing moves when the page's script fills it in. It reads one key and
 * sends nothing; old-style JavaScript, so every browser the site supports runs it.
 */
export const MY_RACE_HEAD = `try{if(window.localStorage.getItem('${MY_RACE_KEY}'))document.documentElement.setAttribute('${MY_RACE_ATTRIBUTE}','')}catch(e){}`;
