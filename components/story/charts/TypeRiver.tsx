import type { ReactNode } from 'react';
import ChartFrame from '@/components/viz/ChartFrame';
import Axis from '@/components/viz/Axis';
import Plot, { Baseline, Gridlines } from '@/components/viz/Plot';
import { areaPath, linear, linePath, pc } from '@/components/viz/scale';
import { countWord } from '@/lib/nuggets/format';
import { REF_WIDTH, textWidth } from '@/components/viz/labels';

/**
 * The pacing types by finish time (the redesign spec, section 3.6, stacked river, calmed under section 00): every
 * finish band split into the six types, fastest bands on the left. The streams are the quiet fill with hairline seams; the type the H2 names is
 * the signal, with its name inside it and its share at both ends; the streams over it are named as one ("The other five types"), and the scale is
 * labelled at 0, 50 and 100%. Named one by one, two of the five were too thin or too steep to hold a word (December 22, 2026). There is no control: the headline is about one type, so the chart
 * shows that one (the other types' shares are in Values).
 */
const HEIGHT = 240, TOP = 0.08;
export type RiverBand = { x: number; shares: number[] };

export default function TypeRiver({ bands, types, subject, ticks, label, values }: {
  bands: RiverBand[]; types: { id: string; name: string }[]; subject: number; ticks: { value: number; label: string }[]; label: string; values?: ReactNode;
}) {
  // A ninth of the plot is kept free at the left for the scale's labels, so none sits on a stream.
  const [from, to] = [bands[0].x, bands[bands.length - 1].x];
  const x = linear([from - (to - from) / 8, to]);
  // Each stream's lower and upper edge in every band, as fractions from the top (shares stack from the bottom).
  const edges = types.map((_, j) => bands.map((b) => {
    const total = b.shares.reduce((s, v) => s + v, 0) || 1;
    const lower = b.shares.slice(0, j).reduce((s, v) => s + v, 0) / total;
    return { lo: lower, hi: lower + b.shares[j] / total };
  }));
  /** A share of the field as a fraction from the plot's top: 100% stands under the room its label takes. */
  const y = (v: number) => TOP + (1 - TOP) * (1 - v);
  const pts = (j: number, key: 'lo' | 'hi') => edges[j].map((e, i) => [x(bands[i].x), y(e[key])] as [number, number]);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const first = edges[subject][0];
  const last = edges[subject][edges[subject].length - 1];
  const a = bands[0].shares[subject], b = bands[bands.length - 1].shares[subject];
  // A name where its stream has the most height over the name's whole width (at the narrowest phone).
  const place = (stream: { lo: number; hi: number }[], text: string, size: number) => {
    const w = (textWidth(text, size) + 8) / REF_WIDTH, at = (px: number, key: 'lo' | 'hi') => {
      const i = Math.max(1, bands.findIndex((q) => x(q.x) >= px - 1e-9)), x0 = x(bands[i - 1].x), x1 = x(bands[i].x);
      return stream[i - 1][key] + (stream[i][key] - stream[i - 1][key]) * ((px - x0) / (x1 - x0));
    };
    let best = { x: 0, y: 0, room: -Infinity };
    const lo0 = x(from) + w / 2, hi0 = 1 - w / 2, steps = 40;
    for (let k = 0; k <= steps; k++) {
      const cx = lo0 + ((hi0 - lo0) * k) / steps, span = Array.from({ length: 9 }, (_, m) => cx - w / 2 + (w * m) / 8);
      const lo = Math.max(...span.map((v) => at(v, 'lo'))), hi = Math.min(...span.map((v) => at(v, 'hi')));
      if (hi - lo > best.room) best = { x: cx, y: y((lo + hi) / 2), room: hi - lo };
    }
    return best;
  };
  const said = place(edges[subject], types[subject].name, 14);
  // The other streams together, when the named one is the lowest: over it to the top.
  const rest = subject === 0 ? `The other ${countWord(types.length - 1)} types` : '';
  const others = rest ? place(edges[subject].map((e) => ({ lo: e.hi, hi: 1 })), rest, 13) : null;
  const lines = [1, 0.5, 0].map((v) => ({ y: y(v), label: pct(v) }));
  const plot = (
    <Plot>
      <svg className="viz-paths" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="100%" height="100%" overflow="visible">
        {types.map((s, j) => <path key={s.id} className="river-stream" d={areaPath(pts(j, 'hi'), pts(j, 'lo'))} />)}
        {/* The seams between streams, drawn once each; the river's outer edge is the plot's own, so nothing frames it. */}
        {types.slice(0, -1).map((s, j) => <path key={`seam-${s.id}`} className="river-seam" d={linePath(pts(j, 'hi'))} />)}
        <path className="river-on" d={areaPath(pts(subject, 'hi'), pts(subject, 'lo'))} />
      </svg>
      <Gridlines lines={lines} part="labels" />
      <text className="river-end is-on" x={pc(said.x)} y={pc(said.y)} dy={5} textAnchor="middle">{types[subject].name}</text>
      {/* Each end's share stands just above the stream's top edge at that end (December 23, 2026: the left one was printed
          beside the name, inside the stream, where it read as the share there). */}
      <text className="river-end is-plain" x={pc(x(from))} y={pc(y(first.hi))} dx={4} dy={-7}>{pct(a)}</text>
      <text className="river-end is-plain" x="100%" y={pc(y(last.hi))} dx={-4} dy={-7} textAnchor="end">{pct(b)}</text>
      {others ? <text className="river-other w240" x={pc(others.x)} y={pc(others.y)} dy={4} textAnchor="middle">{rest}</text> : null}
      <Baseline />
    </Plot>
  );
  return (
    <ChartFrame className="type-river" label={label} height={HEIGHT} heightMd={300}
      plot={plot} axis={<Axis ticks={ticks.map((tk) => ({ x: x(tk.value), label: tk.label }))} title={{ start: 'Quicker finishes', end: 'Slower finishes' }} />}
      axisTitle="Share of finishes at each finish time, by pacing type" values={values} />
  );
}
