'use client';

import type { ReactNode } from 'react';
import TimeField, { type TimeFieldProps } from '@/components/tools/TimeField';
import { fmtGoal } from '@/lib/tools/pace-band-data';
import { GOAL_HINT, MARATHON_GOAL } from '@/lib/tools/plan';

/** One minute: the goal field's step. */
export const GOAL_FIELD_STEP_S = 60;
/** The help under the goal field: the three forms most typed, the one wording of every goal field (lib/tools/plan.ts). */
export const GOAL_FIELD_HINT = GOAL_HINT;

/**
 * The goal field (the site-ten spec, section 2): one large time between two round steppers, for any page that asks for a
 * finish time (the planner first; the home form and the compare page reuse it). It is the tools' one time field
 * (TimeField, `big`) with a marathon goal's defaults, so the reading ("4" is 4:00, "345" is 3:45, "3:59:30" kept), the
 * range and the one message for text it cannot use are the shared ones. − and + move one minute, as do the Down and Up
 * arrow keys (five with Shift); a tool whose data sits on a coarser grid passes its own `step` and `stepNames` (the
 * course chooser's five minutes). Every tool that asks for a goal uses it (December 22, 2026: the pace band, the course
 * chooser and the weather match had a second drawing of it). Pass `context`, `min` and `max` for another distance or a finish outside 1:30 to 8:00.
 * Styles: app/styles/components/goal-field.css.
 */
export default function GoalField({ label = 'Goal time', note = 'hours : minutes', hint = GOAL_FIELD_HINT, result, ...rest }: {
  label?: ReactNode; note?: ReactNode; hint?: ReactNode;
} & Pick<TimeFieldProps, 'value' | 'onChange' | 'id' | 'className' | 'error' | 'rejected' | 'result' | 'problemWords' | 'onProblem' | 'onEditing'>
  & Partial<Pick<TimeFieldProps, 'context' | 'min' | 'max' | 'format' | 'stepStart' | 'step' | 'stepNames'>>) {
  return (
    <TimeField big label={label} note={note} hint={hint} result={result} {...MARATHON_GOAL} format={fmtGoal} stepStart={4 * 3600}
      step={GOAL_FIELD_STEP_S} stepNames={['One minute quicker', 'One minute slower']} keypadHint={false} {...rest} />
  );
}
