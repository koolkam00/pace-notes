'use client';

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import KeypadHint from '@/components/KeypadHint';
import { useEarlyEntry } from '@/components/useEarlyEntry';
import { keypadInput } from '@/lib/keypad';
import { formatDuration, readTime, readWith, stepTime, timeProblem, type TimeContext } from '@/lib/tools/time';

/** A readable time is taken this long after the last key, so "3" on the way to "345" never flashes a 3:00 result. */
export const TIME_COMMIT_MS = 400;
/** A problem with the text shows this long after the last key (and at once on leaving the field), never mid-word. */
export const TIME_PAUSE_MS = 900;

export interface TimeFieldProps {
  label: ReactNode;
  /** The time in use, in seconds: the last one the field gave, or the parent's own (a preset, a link, a stepper). */
  value: number | null;
  /**
   * Called only with a time the field can use: readable and inside the range. Text it cannot use is never passed on, so
   * the parent's results, and the address they are kept in, stay at the last good time. Null only from an `optional`
   * field that was emptied.
   */
  onChange: (seconds: number | null) => void;
  /** What the field is for (lib/tools/time.ts, TimeContext): it settles how "345" or "3:45" is read. */
  context: TimeContext;
  /**
   * A tool's own reader of the text, for a field with readings the shared one has not (a mile's hundredths): built on
   * parseDuration, so digits alone read the same. The field still applies the range.
   */
  reader?: (text: string) => number | null;
  /** The range, in seconds, both ends allowed. */
  min: number;
  max: number;
  /** Seconds a press of − or + moves the time (the `big` form, the one with buttons). */
  step?: number;
  /** The time a first press of − or + starts from when the field has none (default: the middle of the range). */
  stepStart?: number;
  /** The noun in "Showing your last valid …" (default "result"). */
  result?: string;
  /** The caller's own words for the message, in place of the shared one: a page that names the time it still shows. */
  problemWords?: string;
  /** The format help under the field; it should match what the field takes. */
  hint?: ReactNode;
  /** A message from the caller about a time the field accepted (e.g. it does not agree with another field). */
  error?: ReactNode;
  /** How a time is written back into the field (a goal reads "4:00", not "4:00:00"). */
  format?: (seconds: number) => string;
  /** How the range's ends are written in the message (default: `format`). */
  formatRange?: (seconds: number) => string;
  /**
   * Text the parent holds that the field cannot use, from a link (goal=9:00) or a time another field's change left
   * outside the range: shown in the field with the message while `value` is null.
   */
  rejected?: string;
  /** An empty field is a value of its own (null), not a problem. */
  optional?: boolean;
  /** The value is worked out from other fields: shown quieter, and selected on focus so typing replaces it. */
  solved?: boolean;
  placeholder?: string;
  id?: string;
  large?: boolean;
  autoFocus?: boolean;
  /** A class for the field's outer box, beside its own. */
  className?: string;
  inputRef?: RefObject<HTMLInputElement>;
  /** False where the caller places the "Tap . for :" line itself (a grid whose button sits between). */
  keypadHint?: boolean;
  /** The message on show (the field's own problem, not `error`), or null: for a parent that says it elsewhere too. */
  onProblem?: (message: string | null) => void;
  /** Told when the visitor starts typing (true) and when they leave the field (false). */
  onEditing?: (editing: boolean) => void;
  /**
   * The goal field's form (components/tools/GoalField.tsx; the site-ten spec, section 2): the time as one large figure
   * on an ink underline between two 52 px round steppers, the label over it with `note` at the right, the hint centred
   * under it. The reading, the range, the message and the steppers' rule are the field's own, unchanged; in this form the
   * Up and Down arrow keys also step (with Shift, five steps) and the text is selected on focus, so typing replaces it.
   */
  big?: boolean;
  /** Beside the label in the `big` form: what the figure's groups are ("hours : minutes" where a goal is kept to the
   *  minute); by default the field's own, with its seconds. */
  note?: ReactNode;
  /** The two buttons' whole names in the `big` form ("One minute quicker", "One minute slower"). */
  stepNames?: [string, string];
}

/**
 * The one time field of the runner tools: a goal, a finish time, a race time or a pace.
 *
 * - Reading: lib/tools/time.ts readTime, for the field's context and range. Digits alone are read as the clock they stand
 *   for ("345" is 3:45, "4" is 4:00), so a phone's number pad needs no colon; its dot key types one too (lib/keypad.ts).
 * - Text the field cannot use (empty, unreadable, outside the range) is never passed to the parent: the results stay at
 *   the last good time and the message under the field names the range ("Enter a time from 1:30 to 8:00. Showing your
 *   last valid plan."; the goal field, `big`, names the range alone). The message waits for a pause in typing or for the field to be left, sets aria-invalid, is the
 *   field's description (aria-describedby) and is announced politely (a role="status" copy for screen readers).
 * - − and + (the `big` form, with `step`): 52 px round buttons beside the field that move the time to the next multiple of the step, inside the
 *   range. They work from the time in use, so they also get a visitor out of text the field could not read.
 */
export default function TimeField({
  label, value, onChange, context, reader, min, max, step, stepStart, result, problemWords, hint, error, format, formatRange,
  rejected = '', optional = false, solved = false, placeholder, id, large = false, autoFocus, className, inputRef, keypadHint = true, onProblem, onEditing,
  big = false, note, stepNames,
}: TimeFieldProps) {
  const auto = useId();
  const inputId = id ?? auto;
  const pace = context === 'pace';
  const show = (s: number) => (format ? format(s) : formatDuration(s, !pace));
  const range = { context, min, max };
  // Whole seconds, whichever reader: the field writes its time back in whole seconds, so nothing finer is kept.
  const read = (typed: string) => (reader ? readWith((t) => { const sec = reader(t); return sec === null ? null : Math.round(sec); }, typed, range) : readTime(typed, range));

  const [text, setText] = useState(value === null ? rejected : show(value));
  // A problem shows once the field has been left with it, or the typing has paused on it, and only for text the visitor
  // typed or a link supplied (`own`): a value the parent worked out is never judged against the range.
  const [left, setLeft] = useState(value === null && rejected !== '');
  const [paused, setPaused] = useState(false);
  const [own, setOwn] = useState(value === null && rejected !== '');
  // The value last seen from, or given to, the parent: the text follows the parent only when its value changes by
  // another hand (a stepper, a preset, the address, the units), never in answer to the field's own typing.
  const seen = useRef(value);
  const seenRejected = useRef(rejected);
  const commitTimer = useRef<number | undefined>(undefined);
  const pauseTimer = useRef<number | undefined>(undefined);
  const editing = useRef(false);
  const ownBox = useRef<HTMLInputElement>(null);
  const box = inputRef ?? ownBox;
  useEffect(() => () => { window.clearTimeout(commitTimer.current); window.clearTimeout(pauseTimer.current); }, []);
  useEffect(() => {
    const fresh = value === null && rejected !== '' && rejected !== seenRejected.current && !editing.current;
    seenRejected.current = rejected;
    if (value === seen.current && !fresh) return;
    seen.current = value;
    // A parent that answers a typed time with a slightly different one (a pace kept inside its band) never rewrites the
    // text under the visitor's fingers; the field shows the parent's value once it changes by another hand.
    if (editing.current && value !== null) return;
    window.clearTimeout(commitTimer.current);
    const held = value === null && rejected !== '';
    setText(value === null ? rejected : show(value));
    setLeft(held);
    setOwn(held);
    setPaused(false);
  }, [value, rejected]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = (s: number | null) => { if (s !== seen.current) { seen.current = s; onChange(s); } };
  const reading = read(text);
  // The goal field emptied is not a wrong entry: its time stays in use, shown as the placeholder, and comes back when the
  // field is left (review of December 23, 2026). Text that cannot be read, or lies outside the range, still has the message.
  const kept = (problem: string | null) => big && !optional && value !== null && problem === 'empty';
  const usable = reading.problem === null || (optional && reading.problem === 'empty') || kept(reading.problem);
  // The goal field's message is the range alone, on one line: the answer under it already names the time it shows
  // (the site-ten spec, section 2; review of December 19, 2026).
  const problem = usable ? null : problemWords ?? timeProblem({ what: pace ? 'pace' : 'time', min, max, format: formatRange ?? show, result, kept: value !== null && !big });
  const shown = problem !== null && own && (left || paused) ? problem : null;
  useEffect(() => { onProblem?.(shown); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A change of the text by the visitor: a usable time is taken after a short pause, a problem shows after a longer one. */
  const type = (typed: string) => {
    setText(typed);
    setOwn(true);
    if (!editing.current) { editing.current = true; onEditing?.(true); }
    setPaused(false);
    window.clearTimeout(pauseTimer.current);
    pauseTimer.current = window.setTimeout(() => setPaused(true), TIME_PAUSE_MS);
    window.clearTimeout(commitTimer.current);
    const r = read(typed);
    if (r.seconds !== null) { const s = r.seconds; commitTimer.current = window.setTimeout(() => latest.current.send(s), TIME_COMMIT_MS); }
    else if (optional && r.problem === 'empty') commitTimer.current = window.setTimeout(() => latest.current.send(null), TIME_COMMIT_MS);
  };
  /** Leaving the field or Enter: take a usable time now and write it out in the field's own form. */
  const settle = (typed: string, mine = own) => {
    if (!mine) return;
    window.clearTimeout(commitTimer.current);
    const r = read(typed);
    if (r.seconds !== null) { setText(show(r.seconds)); setOwn(false); send(r.seconds); } else if (kept(r.problem) && value !== null) { setText(show(value)); setOwn(false); } else if (optional && r.problem === 'empty') send(null);
  };
  const leave = (typed: string, mine = own) => { setLeft(true); settle(typed, mine); if (editing.current) { editing.current = false; onEditing?.(false); } };
  // What a timer does, it does with the field and the page as they are by then: a page still opening may have read its
  // address since the timer was set.
  const latest = useRef({ send, leave });
  useEffect(() => { latest.current = { send, leave }; });
  // A time typed before the page's scripts were ready is typed now. If the visitor has moved on it is left a moment later,
  // once the page has read its address, so it is the time in use and not the link's.
  useEarlyEntry(box, text, () => {
    const input = box.current;
    if (!input) return;
    const typed = keypadInput(input, undefined, pace ? 'pace' : 'race');
    type(typed);
    window.setTimeout(() => { if (document.activeElement !== input) latest.current.leave(typed, true); }, 0);
  });
  const press = (delta: number) => {
    window.clearTimeout(commitTimer.current);
    window.clearTimeout(pauseTimer.current);
    const next = stepTime(value, delta, { min, max, start: stepStart ?? Math.round((min + max) / 2) });
    setText(show(next));
    setLeft(false);
    setPaused(false);
    setOwn(false);
    send(next);
  };

  const message = shown ?? (error || null);
  const hintId = `${inputId}-hint`;
  const keypad = pace || !keypadHint ? null : <KeypadHint />;
  const atEnd = (delta: number) => value !== null && (delta < 0 ? value <= min : value >= max);
  const input = (
    <input id={inputId} ref={box} inputMode="decimal" autoComplete="off" spellCheck={false} enterKeyHint="done" placeholder={placeholder ?? (big && value !== null ? show(value) : undefined)}
      autoFocus={autoFocus} value={text} aria-invalid={message ? true : undefined} aria-describedby={message || hint ? hintId : undefined}
      onFocus={solved || big ? (e) => e.currentTarget.select() : undefined}
      onChange={(e) => type(keypadInput(e.target, e.nativeEvent, pace ? 'pace' : 'race'))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); settle(text); setLeft(true); }
        // The goal field: Up is a step slower and Down a step quicker, five with Shift, inside the range.
        else if (big && step && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          const dir = e.key === 'ArrowUp' ? 1 : -1;
          if (!atEnd(dir)) press(dir * step * (e.shiftKey ? 5 : 1));
        }
      }}
      onBlur={() => leave(text)} />
  );
  if (big) {
    // One line under the figure, so nothing below it moves when the message comes and goes: the range alone. The card
    // under the field still shows the plan in use.
    return (
      <div className={`goalfield${message ? ' is-invalid' : ''}${text.length > 5 ? ' is-long' : ''}${className ? ` ${className}` : ''}`}>
        <div className="goalfield-top"><label htmlFor={inputId}>{label}</label><span>{note ?? `${pace || context === 'short' ? '' : 'hours : '}minutes : seconds`}</span></div>
        <div className="goalfield-row">
          {step ? <button type="button" aria-label={stepNames?.[0] ?? 'Quicker'} aria-disabled={atEnd(-1) || undefined} onClick={() => { if (!atEnd(-1)) press(-step); }}><span aria-hidden="true">−</span></button> : <span />}
          {input}
          {step ? <button type="button" aria-label={stepNames?.[1] ?? 'Slower'} aria-disabled={atEnd(1) || undefined} onClick={() => { if (!atEnd(1)) press(step); }}><span aria-hidden="true">+</span></button> : <span />}
        </div>
        <p className="goalfield-hint" id={hintId}>{message ?? hint}</p>
        <span className="sr-only" role="status">{shown ?? ''}</span>
      </div>
    );
  }
  return (
    <div className={`tool-field${large ? ' is-large' : ''}${large && text.length > 5 ? ' is-long' : ''}${solved ? ' is-solved' : ''}${className ? ` ${className}` : ''}`}>
      <label htmlFor={inputId}>{label}</label>
      {input}
      {message ? <p className="tool-field-hint is-error" id={hintId}>{message}{keypad}</p>
        : hint ? <p className="tool-field-hint" id={hintId}>{hint}{keypad}</p> : pace || !keypadHint ? null : <KeypadHint block />}
      {/* The same words for a screen reader the moment they show: a live region that is always in the page. */}
      <span className="sr-only" role="status">{shown ?? ''}</span>
    </div>
  );
}
