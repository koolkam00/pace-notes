/**
 * The readout (the redesign spec, section 3.5): the fixed block above the plot that is the tooltip on every screen.
 * Left, the key and the value under the needle; right, up to two side values. 64 px reserved so nothing moves when it
 * changes, tabular figures so it does not jitter. A pure component: the server draws it for a still chart and the
 * Scrubber island redraws it as the needle moves (its live region is a separate sr-only line that settles first).
 * Since December 18, 2026 (the site-ten spec, sections 0.5 and 4) the value is the 2.5 rem figure and a scrubbed chart's
 * readout carries two 48 px steppers at its right, previous and next mark.
 */
import type { ReactNode } from 'react';
import { splitUnit, unitClass } from '@/components/ui/BigNumber';

export type ReadoutProps = {
  keyText: string;
  value: string;
  side?: { label: string; value: string }[];
  tone?: 'ink' | 'signal';
  hidden?: boolean;
  /** The previous and next steppers (components/viz/Steppers.tsx), at the readout's right: a Scrubber passes its own. */
  steps?: ReactNode;
};

export default function Readout({ keyText, value, side, tone = 'ink', hidden, steps }: ReadoutProps) {
  // A value too long for the 2.5 rem figure beside the steppers ("+1.2 min per °F") steps down a size.
  const long = value.length > 8;
  // Its unit follows the one rule for a figure's unit (BigNumber.tsx).
  const parts = splitUnit(value);
  const text = (
    <>
      <div className="readout-main">
        <span className="readout-key">{keyText}</span>
        <span className={`readout-value${tone === 'signal' ? ' is-signal' : ''}${long ? ' is-long' : ''}`}>{parts ? <>{parts.number}{parts.space}<span className={`big-number-unit ${unitClass(`${parts.space}${parts.unit}`)}`}>{parts.unit}</span></> : value}</span>
      </div>
      {side?.length ? (
        <dl className="readout-side">
          {side.slice(0, 2).map((s, i) => <div key={i}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}
        </dl>
      ) : null}
    </>
  );
  // With steppers the words are hidden from assistive tech on their own (the slider speaks them); the buttons are not.
  if (steps) return <div className="readout has-steps"><div className="readout-text" aria-hidden={hidden || undefined}>{text}</div>{steps}</div>;
  return <div className="readout" aria-hidden={hidden || undefined}>{text}</div>;
}
