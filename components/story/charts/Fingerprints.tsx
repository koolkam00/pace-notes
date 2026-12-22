import type { ReactNode } from 'react';
import ChartFrame from '@/components/viz/ChartFrame';
import Axis from '@/components/viz/Axis';
import Plot, { Baseline, RefLine } from '@/components/viz/Plot';
import Annotation from '@/components/viz/Annotation';
import { placeLabels, type LabelItem } from '@/components/viz/labels';
import { linear, linePath, pc, yScale } from '@/components/viz/scale';

/**
 * Every course's pacing shape at once (the redesign spec, section 7.10, #fingerprint, under section 00): each course's
 * section pace against its own average as a quiet line and the typical course in ink. The courses whose slowest 5K is
 * the section the sentence names are one signal bracket over that column, with its one label; the courses whose slowest
 * 5K fell elsewhere are ink dots named beside them (the key names them). Up is slower, said once at
 * the top left ("slower ↑"). No lens: the claim is read from the figure at a glance.
 */
export type Fingerprint = { id: string; label: string; curve: number[] };

export default function Fingerprints({ x, xDomain, courses, typical, common, commonLabel, xTicks, label, values, height = 260, heightMd = 320 }: {
  x: number[]; xDomain: [number, number]; courses: Fingerprint[]; typical: number[];
  /** The section index most courses peak in, and its label ("35–40K · 25 courses"). */
  common: number; commonLabel: string;
  xTicks: { value: number; label: string }[]; label: string; values?: ReactNode; height?: number; heightMd?: number;
}) {
  const sx = linear(xDomain);
  const all = [...typical, ...courses.flatMap((c) => c.curve), 0];
  const lo = Math.floor(Math.min(...all)) - 1, hi = Math.ceil(Math.max(...all)) + 1;
  const y = yScale(lo, hi, { top: 0.14, bottom: 0.04 });
  // The last section, 40K to the finish, is no 5K: a course slowest there is read by its slowest 5K (December 22, 2026: a
  // fourth dot stood there with no name beside the three the sentence leaves out).
  const peakOf = (curve: number[]) => { const fives = curve.slice(0, -1); return fives.indexOf(Math.max(...fives)); };
  const peaks = courses.map((c) => ({ c, k: peakOf(c.curve) }));
  const dots = peaks.map(({ c, k }) => ({ id: c.id, label: c.label, k, x: sx(x[k]), y: y(c.curve[k]), on: k === common }));
  // The courses whose slowest 5K is the common section are one bracket over that column (round 4: 25 orange dots
  // stacked there crowded the one place the eye should rest), labelled once; the others stay ink dots, named.
  const on = dots.filter((d) => d.on);
  const bracket = on.length ? { x: on[0].x, y0: Math.min(...on.map((d) => d.y)), y1: Math.max(...on.map((d) => d.y)) } : null;
  // Their names stand at the left of their dots, each level with its own, spread to one line's height where two dots are
  // closer than that; the order down the column is the dots' order.
  const off = dots.filter((d) => !d.on);
  const LINE = 15 / height;
  const named = Array.from(new Set(off.map((d) => d.k))).flatMap((k) => {
    const column = off.filter((d) => d.k === k).sort((a, b) => a.y - b.y), at = column.map((d) => d.y);
    for (let pass = 0; pass < 20; pass++) for (let i = 1; i < at.length; i++) {
      const lack = LINE - (at[i] - at[i - 1]);
      if (lack > 1e-6) { at[i - 1] -= lack / 2; at[i] += lack / 2; }
    }
    return column.map((d, i) => ({ ...d, ty: at[i] }));
  });
  const items: LabelItem[] = [
    ...(bracket ? [{ id: 'common', text: commonLabel, x: bracket.x, y: bracket.y0, priority: 3, tone: 'signal' as const, prefer: 'above' as const }] : []),
  ];
  // The direction cue sits at the top left, so no label is placed over it.
  const cue = [0.02, 0.06, 0.1].map((cx) => ({ x: cx, y: 8 / height, r: 8 }));
  const avoid = [...off.map((d) => ({ x: d.x, y: d.y, r: 5 })), ...named.flatMap((d) => [0.04, 0.1, 0.16].map((dx) => ({ x: d.x - dx, y: d.ty, r: 7 }))), ...typical.map((v, i) => ({ x: sx(x[i]), y: y(v), r: 3 })), ...cue,
    ...(bracket ? [0, 0.25, 0.5, 0.75, 1].map((f) => ({ x: bracket.x, y: bracket.y0 + f * (bracket.y1 - bracket.y0), r: 6 })) : [])];
  // The ink line's own name, on its fastest stretch, where the courses run closest together under it.
  const calm = typical.indexOf(Math.min(...typical));
  items.push({ id: 'typical', text: 'Typical course', x: sx(x[calm]), y: Math.max(y(typical[calm]), ...courses.map((c) => y(c.curve[calm]))), priority: 3, tone: 'ink', size: 13, prefer: 'below' });
  const placed = placeLabels(items, { height, avoid });
  const pts = (values: number[]) => values.map((v, i) => [sx(x[i]), y(v)] as [number, number]);
  const plot = (
    <Plot>
      {/* Over the line on the left, where every course still runs under its own average. */}
      <RefLine y={y(0)} label="Own average pace" at={0.1} />
      <text className="tick" x="0" y="0" dy={13}>slower ↑</text>
      <svg className="viz-paths" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="100%" height="100%" overflow="visible">
        {courses.map((c) => <path key={c.id} className="l-faint" d={linePath(pts(c.curve))} />)}
        <path className="l-ink" d={linePath(pts(typical))} />
      </svg>
      {off.map((d) => <circle key={d.id} className="m-ink fp-dot" cx={pc(d.x)} cy={pc(d.y)} r={4} />)}
      {bracket ? (
        <g className="fp-bracket">
          <rect className="m-signal" x={pc(bracket.x)} y={pc(bracket.y0)} width={2} height={pc(Math.max(0, bracket.y1 - bracket.y0))} transform="translate(-1 0)" />
          <rect className="m-signal" x={pc(bracket.x)} y={pc(bracket.y0)} width={10} height={2} transform="translate(-5 -1)" />
          <rect className="m-signal" x={pc(bracket.x)} y={pc(bracket.y1)} width={10} height={2} transform="translate(-5 -1)" />
        </g>
      ) : null}
      {named.map((d) => <text key={`n-${d.id}`} className="viz-label is-sm" x={pc(d.x)} y={pc(d.ty)} dx={-9} dy={4} textAnchor="end">{d.label}</text>)}
      <Annotation labels={placed} />
      <Baseline />
    </Plot>
  );
  return (
    <ChartFrame className="fingerprints" label={label} height={height} heightMd={heightMd} plot={plot}
      axis={<Axis ticks={xTicks.map((t) => ({ x: sx(t.value), label: t.label }))} />}
      axisTitle="Pace in each section against the course’s own average. Each line is a course."
      values={values} />
  );
}
