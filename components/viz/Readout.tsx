/**
 * The readout (the redesign spec, section 3.5): the fixed block above the plot that is the tooltip on every screen. One
 * design on the whole site since December 22, 2026 (the site-ten spec, sections 0.5 and 4), the Top 100 charts' own
 * (components/charts/ChartWalk.client.tsx): what is read on a small line, the 2.5 rem figure with its unit beside it,
 * then one comparison line in words. A scrubbed chart's two 48 px steppers, previous and next mark, stand level with the
 * figure. Until then the comparisons were label-over-value columns that wrapped differently on every page.
 * 64 px reserved so nothing moves when it changes, tabular figures so it does not jitter. A pure component: the server
 * draws it for a still chart and the Scrubber island redraws it as the needle moves (its live region is a separate
 * sr-only line that settles first).
 */
import { Fragment, type ReactNode } from 'react';
import { splitUnit, unitClass } from '@/components/ui/BigNumber';

/** One comparison: its figure between the words that say what it is ("**1.73×** the curve"); without words of its own,
 *  "Label: figure". */
export type ReadoutSide = { label: string; value: string; before?: string; after?: string };

export type ReadoutProps = {
  keyText: string;
  value: string;
  /** What the figure counts, beside it ("finishes", "of half finishes"). */
  unit?: string;
  side?: ReadoutSide[];
  tone?: 'ink' | 'signal';
  hidden?: boolean;
  /** The previous and next steppers (components/viz/Steppers.tsx): a Scrubber passes its own. */
  steps?: ReactNode;
};

export default function Readout({ keyText, value, unit, side, tone = 'ink', hidden, steps }: ReadoutProps) {
  // A value too long for the 2.5 rem figure beside the steppers ("+1.2 min per °F") steps down a size.
  const long = value.length > 8;
  // Its own unit ("163 ft", "37%") follows the one rule for a figure's unit (BigNumber.tsx).
  const parts = splitUnit(value);
  const said = side?.slice(0, 2) ?? [];
  return (
    <div className={`readout${steps ? ' has-steps' : ''}`} aria-hidden={(!steps && hidden) || undefined}>
      {/* With steppers the words are hidden from assistive tech on their own (the slider speaks them); the buttons are not. */}
      <div className="readout-text" aria-hidden={(steps && hidden) || undefined}>
        <span className="readout-key">{keyText}</span>
        <span className="readout-figure">
          <span className={`readout-value${tone === 'signal' ? ' is-signal' : ''}${long ? ' is-long' : ''}`}>{parts ? <>{parts.number}{parts.space}<span className={`big-number-unit ${unitClass(`${parts.space}${parts.unit}`)}`}>{parts.unit}</span></> : value}</span>
          {unit && value ? <span className="readout-unit">{unit}</span> : null}
        </span>
        {said.length ? (
          <span className="readout-cmp">
            {said.map((s, i) => (
              <Fragment key={i}>{i ? ' ' : null}<span>{s.before ?? (s.after === undefined ? `${s.label}: ` : '')}<b>{s.value}</b>{s.after ?? ''}</span></Fragment>
            ))}
          </span>
        ) : null}
      </div>
      {steps}
    </div>
  );
}
