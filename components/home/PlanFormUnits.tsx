'use client';

import { useEffect, useRef, useState } from 'react';
import { useUnits } from '@/components/UnitsProvider';
import { keypadInput } from '@/lib/keypad';
import { unitHref } from '@/lib/unit-preference';
import { KM_PER_MILE, MARATHON_KM } from '@/lib/units';

/** The planner's goals, 1:30 to 8:00 (lib/tools/plan.ts PLAN_GOAL_MIN_S and PLAN_GOAL_MAX_S; verify-tools holds the two together). */
const GOAL = { context: 'marathon', min: 5400, max: 28800 } as const;

/** Why a goal is not sent: a time outside the planner's range, or text that is no time. */
type Problem = 'range' | 'unread';

/**
 * The home page's course-and-goal form is a plain GET form to /tools/plan, so it works before (and without) the page's
 * JavaScript. Once this has run it adds the things only the browser can do: the visitor's units, as `units=km` when
 * they are not the ones their place starts with, or the page's address names them (a disabled field is not sent; lib/unit-preference.ts), and an empty goal left out,
 * so the planner opens at its 4:00 example, as the field's placeholder shows (with "Any course" left out too, since that
 * is the planner's default). Before then, or without JavaScript, an
 * empty goal is sent as `goal=`, which the planner reads as no goal and asks for one (S1 checks both). It also
 * makes the goal's dot key type a colon (lib/keypad.ts: the numeric keypad has no colon); without it a typed "3.30" is
 * sent as it is, and the planner reads it as 3:30 too.
 * The goal is read before it is sent (December 18, 2026), by the tools' one reader (lib/tools/time.ts readTime, loaded when
 * the field takes focus, so the page does not carry it): "345" goes as goal=3:45, and a goal the planner cannot use
 * (9:00, abc) is not sent at all: the form stays, the field is marked (aria-invalid, described by the message) and the
 * message (`problemWords`, lib/home.ts HOME_GOAL_PROBLEMS) says why: the range for a time outside it, what can be typed
 * for text that is no time. It stands right under the goal, in line with its label and value and in the value's colour, until the goal is typed again
 * (December 23, 2026, review rounds 4 and 5; home.css). Without JavaScript the text goes as typed and the planner reads it the same way.
 * Nothing is read or sent anywhere else.
 *
 * Since December 19, 2026 (the site-ten spec, section 1) it also draws the form's button, "Plan this race · 9:09 /mi":
 * the even pace of the goal in the field, in the visitor's units, recomputed as the goal is typed (by the same reader)
 * and left off while the field is empty or holds no goal the planner can use. The server draws it for the goal the
 * field opens on, in miles. The goal is selected when the field takes focus, so a typed goal replaces the example.
 * When the field is left, a goal that can be read is rewritten as the clock time it was read as ("345" becomes "3:45"),
 * so the field and the button's pace visibly agree; one that cannot be read stays as typed (review round 1).
 */
export default function PlanFormUnits({ goalSeconds, problemWords }: { goalSeconds: number; problemWords: Record<Problem, string> }) {
  const { units, resolved } = useUnits();
  const field = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [seconds, setSeconds] = useState<number | null>(goalSeconds);
  useEffect(() => {
    const form = field.current?.form;
    if (!form) return;
    // Nothing typed and every course (the defaults) sends nothing, so the planner opens at its example, labelled as one
    // (design review D10, November 11, 2026: course=all alone read as a visitor's own 4:00).
    const dropEmptyGoal = (event: FormDataEvent) => {
      if (String(event.formData.get('goal') ?? '').trim()) return;
      event.formData.delete('goal');
      if (event.formData.get('course') === 'all') event.formData.delete('course');
    };
    const goal = form.elements.namedItem('goal');
    if (!(goal instanceof HTMLInputElement)) {
      form.addEventListener('formdata', dropEmptyGoal);
      return () => form.removeEventListener('formdata', dropEmptyGoal);
    }
    type Reader = typeof import('@/lib/tools/time');
    let reader: Reader | null = null;
    const load = () => import('@/lib/tools/time').then((m) => { reader = m; return m; });
    const mark = (bad: Problem | null) => {
      setProblem(bad);
      form.toggleAttribute('data-problem', bad !== null);
      if (bad) { goal.setAttribute('aria-invalid', 'true'); goal.setAttribute('aria-describedby', 'home-plan-goal-problem'); }
      else { goal.removeAttribute('aria-invalid'); goal.removeAttribute('aria-describedby'); }
    };
    /** True when the goal can go to the planner: empty (its example), or readable, then written as H:MM or H:MM:SS. */
    const check = (m: Reader) => {
      const { seconds, read } = m.readTime(goal.value, GOAL);
      if (seconds === null) { mark(read === null ? 'unread' : 'range'); goal.focus(); return false; }
      goal.value = seconds % 60 ? m.formatDuration(seconds, true) : m.formatHM(seconds);
      return true;
    };
    const submit = (event: Event) => {
      if (!goal.value.trim()) return;
      if (reader) { if (!check(reader)) event.preventDefault(); return; }
      // The reader has not arrived yet (the field never had focus: a restored or autofilled goal): wait for it, then send.
      // If it cannot load, the form goes as it would without JavaScript and the planner reads the goal.
      event.preventDefault();
      // Sent as a press would send it (requestSubmit), so the way on is counted (components/SiteAnalytics.tsx).
      load().then((m) => { if (!check(m)) return; if (typeof form.requestSubmit === 'function') form.requestSubmit(); else form.submit(); }, () => form.submit());
    };
    /** The button's pace follows the field: the goal it holds now, or none. */
    const follow = () => {
      const now = goal.value;
      const read = (m: Reader) => { if (goal.value === now) setSeconds(now.trim() ? m.readTime(now, GOAL).seconds : null); };
      if (reader) read(reader); else load().then(read, () => undefined);
    };
    const typed = (event: Event) => { keypadInput(goal, event); mark(null); follow(); };
    const warm = () => { void load().catch(() => undefined); };
    const select = () => { goal.select(); };
    /** Leaving the field: what was read is what it shows. */
    const tidy = () => {
      if (!reader || !goal.value.trim()) return;
      const { seconds } = reader.readTime(goal.value, GOAL);
      if (seconds !== null) goal.value = seconds % 60 ? reader.formatDuration(seconds, true) : reader.formatHM(seconds);
    };
    // A goal the browser restored (Back from the planner) is not the one the server drew the pace for.
    if (goal.value !== goal.defaultValue) follow();
    form.addEventListener('formdata', dropEmptyGoal);
    form.addEventListener('submit', submit);
    goal.addEventListener('input', typed);
    goal.addEventListener('focus', warm, { once: true });
    goal.addEventListener('focus', select);
    goal.addEventListener('blur', tidy);
    return () => {
      goal.removeEventListener('focus', select);
      goal.removeEventListener('blur', tidy);
      form.removeEventListener('formdata', dropEmptyGoal);
      form.removeEventListener('submit', submit);
      goal.removeEventListener('input', typed);
      goal.removeEventListener('focus', warm);
    };
  }, []);
  const perUnit = seconds === null ? null : Math.round((seconds / MARATHON_KM) * (units === 'mi' ? KM_PER_MILE : 1));
  const pace = perUnit === null ? '' : `${Math.floor(perUnit / 60)}:${String(perUnit % 60).padStart(2, '0')}`;
  return (
    <>
      <input ref={field} type="hidden" name="units" value={units} disabled={!resolved || unitHref('/', units) === '/'} />
      {/* Always in the page, so the words are announced the moment they show; it stands under the field (home.css). */}
      <p className="home-plan-problem" id="home-plan-goal-problem" role="status">{problem ? problemWords[problem] : ''}</p>
      <button type="submit" className="btn btn-primary is-block home-plan-button">
        {/* One run of text, so the space either side of the dot is the same (a second flex item took the button's gap too). */}
        <span className="home-plan-label">Plan this race{pace ? <span className="home-plan-pace"> ·{' '}{pace} /{units}</span> : null}</span>
      </button>
    </>
  );
}
