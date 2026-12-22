import type { ReactNode } from 'react';
import ChartFrame from './ChartFrame';
import Axis from './Axis';
import Plot, { Baseline, Gridlines } from './Plot';
import Scrubber from './Scrubber.client';
import { AxisTitle } from './FrameHead';
import { areaPath, linear, linePath, pc } from './scale';
import { fitClass, textWidth } from './labels';

/**
 * Elevation and pace (the redesign spec, section 3.6): the course profile as a 2 px ink line over a quiet area with an
 * edge, on ONE height scale shared by every course page (0 to the largest relief in the release, rounded up to 50 m,
 * passed in as `relief`), so a flat course looks flat. With `fit`, the plot is only as tall as this course's own relief
 * on that scale (two fifths of the full height at least), so a flat course is a low, compact profile rather than a squiggle
 * at the foot of an empty box, and the needle is only that tall. Under it, one block per section with its
 * value on it, an ink tint where the section is slower and an outline where it is not (each block at least 24 px, so the 2.2 km last one fits its number; on a row too
 * narrow for the last block's "%", no block shows one, and the readout says it); the section the sentence is about is
 * washed above. Scrub along the course: the readout leads with the number the
 * sentence gives (`lead`: the section's pace against the course's own average, or on a course page its climb) and gives
 * the other beside it. A chart on its own course's scale (`reliefLabel`) labels its top line instead.
 */
export type PaceSection = { label: string; startKm: number; endKm: number; pct: number; display: string; climb: string;
  /** The readout's words for the section's pace where the block's signed figure is not enough ("4% slower"); default `display`. */
  said?: string };

/** The lowest a fitted plot goes, as a share of the full height: 48 px of a 120 px phone plot, so the plot (the slider)
 * keeps a 44 px touch target. */
const FIT_MIN = 0.4;

export default function ElevationPace({ km, metres, relief, reliefLabel, sections, focus, focusTo, initial, label, readoutKeys, lead = 'pace', values, height = 150, heightMd = 190, fit = false, blocksTitle, against, heights, title, stretch }: {
  km: number[]; metres: number[]; relief: number; sections: PaceSection[]; focus?: number;
  /** The last section of a washed stretch that starts at `focus` (two neighbouring climbs named as one). */
  focusTo?: number;
  /** The section the readout opens on (the one the sentence names); default the washed one, else the first. */
  initial?: number;
  label: string;
  /** A chart drawn on its own course's scale instead of the shared one names its top: a hairline labelled with the relief. */
  reliefLabel?: string;
  /** The readout's labels: [each section's `climb`, each section's `display`]. */
  readoutKeys: [string, string];
  /** What the readout leads with: the section's pace (`display`, the analyses) or its climb (the course pages, whose
   * heading names the climb); the other is the side value. */
  lead?: 'pace' | 'climb';
  /** What a section's pace is measured against, in the readout's sentence ("the same 5K on every course"). */
  against?: string;
  values?: ReactNode; height?: number; heightMd?: number;
  /** Size the plot to this course's relief on the shared scale (the course pages). */
  fit?: boolean;
  /** What the blocks' figures are, in words with their unit, on a line above the blocks. */
  blocksTitle?: ReactNode;
  /** A height scale: labelled gridlines at these heights (metres, on the profile's own datum), with the axis's `title`. */
  heights?: { value: number; label: string }[];
  title?: ReactNode;
  /** The washed stretch of two or more sections as one stop of its own, where the readout opens: the climb the heading
   *  names ("25–35K, climbing 334 ft"), before the steppers go 5K by 5K. It stands between its sections. */
  stretch?: { label: string; climb: string; said?: string; after?: string };
}) {
  const total = km[km.length - 1] || 42.195;
  const x = linear([0, total]);
  // A labelled height scale stands on its own lowest line and reaches its highest; without one, the profile's extremes.
  const floor = heights?.length ? heights[0].value : Math.min(...metres);
  const ceiling = heights?.length ? heights[heights.length - 1].value : Math.max(...metres);
  // Room over the highest line: its label's 18 px where the heights are labelled.
  const top = reliefLabel ? 0.2 : heights?.length ? 18 / height : 0.08;
  // The share of the full height this course's relief takes on the shared scale (with the same top margin), so a metre
  // is as many pixels here as on every other course page.
  const share = fit ? Math.max(FIT_MIN, Math.min(heights?.length ? Infinity : 1, top + (1 - top) * ((ceiling - floor) / Math.max(1, relief)))) : 1;
  // On its own labelled scale the lowest point stands a little above the baseline, so the line never runs along it and
  // reads as clipped; the labelled top line stays at the lowest point plus the relief.
  const bottom = reliefLabel ? 0.05 : 0;
  const y = (m: number) => 1 - bottom - ((1 - top - bottom) * ((m - floor) / Math.max(1, relief))) / share;
  const line = km.map((k, i) => [x(k), y(metres[i])] as [number, number]);
  const start = initial ?? focus ?? 0;
  const last = focus !== undefined && focusTo !== undefined && sections[focusTo] && focusTo >= focus ? focusTo : focus ?? 0;
  const labelRight = !!sections[start] && x((sections[start].startKm + sections[start].endKm) / 2) < 0.5;
  // The scale's labels stand at the end of the plot where the profile meets fewer of them, never where the needle opens.
  const met = (from: number, to: number) => (heights ?? []).filter((h) => line.some(([px, py]) => px >= from && px <= to && Math.abs(py - (y(h.value) - 9 / (height * share))) * height * share < 11)).length;
  const opensAt = sections[start] ? x((sections[start].startKm + sections[last > start ? last : start].endKm) / 2) : 0.5;
  const heightSide = opensAt < 0.1 ? 'right' : opensAt > 0.9 || met(0, 0.1) <= met(0.9, 1) ? 'left' : 'right';
  const plot = (
    <Plot paths={(
      <>
        <path className="a-silhouette" d={areaPath(line, line.map(([px]) => [px, 1] as [number, number]))} />
        <path className="l-ink" d={linePath(line)} />
      </>
    )}>
      {/* The wash stays inside the plot: under a labelled top line it starts there, not above it. */}
      {focus !== undefined && sections[focus] ? <rect className="a-signal" x={pc(x(sections[focus].startKm))} width={pc(x(sections[last].endKm) - x(sections[focus].startKm))} y={reliefLabel ? pc(top) : '0'} height={reliefLabel ? pc(1 - top) : '100%'} /> : null}
      {/* The top line's label hides below the plot width it fits (200% zoom); the chart's name keeps the relief. */}
      {heights?.length ? <Gridlines max={heights.length} side={heightSide} lines={heights.map((h) => ({ y: y(h.value), label: h.label }))} /> : null}
      {reliefLabel ? <Gridlines lines={[{ y: top }]} /> : null}
      {/* On the side away from where the needle opens, so the needle never runs through it (critic round 5: a flat
          course opened on 5–10K, under a label at the left). */}
      {reliefLabel ? <text className={`tick grid-label ${reliefFit(reliefLabel)}`.trim()} x={labelRight ? '100%' : '0'} textAnchor={labelRight ? 'end' : undefined} y={pc(top)} dy={-5}>{reliefLabel}</text> : null}
      <Baseline />
    </Plot>
  );
  const blocks = (
    <div className="pace-blocks" aria-hidden="true">
      {sections.map((s, i) => {
        // The number, and its % sign apart, so a block too narrow for the sign drops it (chart-frame.css, by the
        // block's own width and the number's length).
        const unit = s.display.endsWith('%');
        const num = unit ? s.display.slice(0, -1) : s.display;
        return (
          <span key={s.label} className={`pace-block ${/^\+/.test(s.display) ? 'is-slower' : /^[−-]/.test(s.display) ? 'is-quicker' : 'is-even'}${focus !== undefined && i >= focus && i <= last ? ' is-focus' : ''}${s.display.length > 3 ? ' is-long' : ''}`} style={{ flexGrow: s.endKm - s.startKm }}>
            <span className={`pace-val n${Math.min(3, num.length)}`}>{num}{unit ? <span className="pace-pct">%</span> : null}</span>
          </span>
        );
      })}
    </div>
  );
  const axis = (
    <>
      {blocksTitle ? <p className="pace-blocks-title" aria-hidden="true">{blocksTitle}</p> : null}
      {blocks}
      <Axis ticks={[0, 10, 20, 30, 40].map((k) => ({ x: x(k), label: k === 0 ? 'Start' : `${k}K` })).concat([{ x: 1, label: 'Finish' }])} />
    </>
  );
  // The stops: the sections, and the washed stretch between the two halves of itself.
  type Stop = { label: string; km: number; pct: string; climb: string; after: string };
  const stops: Stop[] = sections.map((s) => ({ label: s.label, km: (s.startKm + s.endKm) / 2, pct: s.said ?? s.display, climb: s.climb, after: ` ${s.said === 'level' ? 'with' : 'than'} ${against}` }));
  const spot = stretch && focus !== undefined && last > focus ? focus + Math.ceil((last - focus) / 2) : -1;
  if (stretch && spot >= 0) stops.splice(spot, 0, { label: stretch.label, km: (sections[focus!].startKm + sections[last].endKm) / 2, pct: stretch.said ?? '', climb: stretch.climb, after: stretch.after ?? '' });
  const opens = spot >= 0 ? spot : start;
  const points = {
    x: stops.map((s) => x(s.km)),
    keys: stops.map((s) => `${s.label}, ${readoutKeys[lead === 'climb' ? 0 : 1].toLowerCase()}`),
    values: stops.map((s) => (lead === 'climb' ? s.climb : s.pct)),
    // "4% slower than the same 5K on every course" where the page says what the pace is against.
    side: [{ label: readoutKeys[lead === 'climb' ? 1 : 0], values: stops.map((s) => (lead === 'climb' ? s.pct : s.climb)),
      ...(against && lead === 'climb' ? { after: stops.map((s) => s.after) } : {}) }],
  };
  return (
    <ChartFrame className="elevation-pace" label={label} height={Math.round(height * share)} heightMd={Math.round(heightMd * share)}
      scrub={<Scrubber points={points} initial={opens} title={title ? <AxisTitle>{title}</AxisTitle> : undefined} detents={[...new Set([opens, ...(spot < 0 && focus !== undefined ? [focus] : [])])]} label={label} axis={axis} stepName="section">{plot}</Scrubber>}
      values={values}
    />
  );
}

/** The width class for the relief label: fitClass, and below its first step (160 px) any label over 120 px hides, since
 * a 200% zoom plot is about 135 px wide. */
function reliefFit(text: string): string {
  const w = textWidth(text, 12, 500) + 4;
  return fitClass(w) || (w > 120 ? 'w160' : '');
}
