import type { ReactNode } from 'react';
import { pc } from './scale';

/**
 * The plot's SVG (the redesign spec, section 3.6). Marks and labels go straight in it as percentages of the box;
 * `paths` go in a nested 1000 × 1000 viewBox stretched to the box (lines keep their stroke width: non-scaling-stroke in
 * chart-frame.css). The SVG is presentation only: the plot's container carries the accessible name.
 */
export default function Plot({ paths, children, className }: { paths?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <svg className={`viz-svg${className ? ` ${className}` : ''}`} width="100%" height="100%" aria-hidden="true" focusable="false">
      {paths ? <svg className="viz-paths" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="100%" height="100%" overflow="visible">{paths}</svg> : null}
      {children}
    </svg>
  );
}

/**
 * Horizontal hairlines at y fractions (at most three), each labelled inside the plot on the clear side. A label's
 * `className` is a width class (`w240`) when it hides below some plot width. `flipAt` names the scrubber points whose
 * needle runs through the labels' column: while the needle stands on one, the labels move to the other end of their
 * lines (the Scrubber's is-under), so the scale stays named while the needle stands at the plot's edge (one rule for
 * every needle chart; the `labelAt` that only hid them had no caller left and went in round 5). With `flipTo` (an x, such as "6.3%")
 * they stay on their own side instead, starting 6 px past it: a chart whose data fills the other end there; a line marked
 * `crowded` has no copy there, its label meeting the data past the needle (grid-crowded.ts).
 *
 * `max` lifts the three-line limit for a chart whose sentence reads against more (the half profile's four hours,
 * 3:00 to 6:00). `part` draws the lines alone (under the data) or the labels alone (over it, on their halo of the page,
 * so a line of the data that runs through a label's place, as the dashed double-the-half does at the flipped end,
 * passes under it instead of striking it through); the default draws both, under the data.
 */
export function Gridlines({ lines, side = 'left', flipAt = [], flipTo, max = 3, part = 'all' }: { lines: { y: number; label?: string; className?: string; crowded?: boolean }[]; side?: 'left' | 'right'; flipAt?: number[]; flipTo?: string; max?: number; part?: 'all' | 'lines' | 'labels' }) {
  // One wrapper per point, nested, so the label hides under any of them (visibility is inherited); a flipped copy at the
  // other end shows only under them (chart-frame.css: .grid-label.is-flip).
  const nest = (node: ReactNode) => flipAt.reduceRight<ReactNode>((inner, i) => <g data-scrub-i={i}>{inner}</g>, node);
  const left = side === 'left';
  return (
    <g className="viz-grid">
      {lines.slice(0, max).map((l) => (
        <g key={l.y}>
          {part !== 'labels' ? <rect className="grid-line" x="0" y={pc(l.y)} width="100%" height="1" /> : null}
          {part === 'lines' ? null : l.label ? nest(<text className={`tick grid-label${l.className ? ` ${l.className}` : ''}`} x={left ? '0' : '100%'} y={pc(l.y)} dy={-5} textAnchor={left ? 'start' : 'end'}>{l.label}</text>) : null}
          {part !== 'lines' && l.label && flipAt.length && !l.crowded ? nest(<text className="tick grid-label is-flip" x={flipTo || (left ? '100%' : '0')} y={pc(l.y)} dx={flipTo && 6} dy={-5} textAnchor={flipTo || !left ? 'start' : 'end'}>{l.label}</text>) : null}
        </g>
      ))}
    </g>
  );
}

/** The axis baseline at the bottom of the plot (or at a y fraction), in --rule-strong. */
export function Baseline({ y = 1 }: { y?: number }) {
  return <rect className="base-line" x="0" y={pc(y)} width="100%" height="1" transform={y >= 1 ? 'translate(0 -1)' : undefined} />;
}

/** A reference line across the plot: solid ink for zero, 1× or an own average; dashed for even pace, expected or typical. */
export function RefLine({ y, dashed = false, label, side = 'right', at, below = false, inset = 0, labelClass, tone }: {
  /** The line the sentence is about. */
  tone?: 'signal';
  y: number; dashed?: boolean; label?: string; side?: 'left' | 'right';
  /** A width class for the label (`w240`): it hides below that plot width; the line stays. */
  labelClass?: string;
  /** Where the label starts, as a fraction of the plot (left-aligned there), instead of an end of the line. */
  at?: number;
  /** The label sits under the line instead of over it. */
  below?: boolean;
  /** Px kept free at the line's right end (a bracket standing there), so a right-end label never touches it. */
  inset?: number;
}) {
  const lx = at !== undefined ? pc(at) : side === 'left' ? '0' : '100%';
  const right = at === undefined && side !== 'left';
  return (
    <g>
      <line className={`ref-line${dashed ? ' is-dashed' : ''}${tone ? ' is-signal' : ''}`} x1="0" x2="100%" y1={pc(y)} y2={pc(y)} />
      {label ? <text className={`viz-label ${tone ? 'is-signal' : 'is-quiet is-sm'}${labelClass ? ` ${labelClass}` : ''}`} x={lx} y={pc(y)} dx={right && inset ? -inset : undefined} dy={below ? 15 : -6} textAnchor={right ? 'end' : 'start'}>{label}</text> : null}
    </g>
  );
}
