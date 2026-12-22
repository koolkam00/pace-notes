import type { ReactNode } from 'react';
import ChartFrame from '@/components/viz/ChartFrame';
import Axis from '@/components/viz/Axis';
import Plot, { Baseline, Gridlines } from '@/components/viz/Plot';
import { areaPath, linear, linePath, pc } from '@/components/viz/scale';
import { REF_WIDTH, textWidth } from '@/components/viz/labels';

/**
 * The pacing types by finish time (the redesign spec, section 3.6, stacked river, calmed under section 00): every
 * finish band split into the six types, fastest bands on the left. The streams are the quiet fill with hairline seams; the type the H2 names is
 * the signal, with its name and its share at both ends; every other stream that holds a line of text carries its name, and the
 * scale is labelled at 0, 50 and 100%. There is no control: the headline is about one type, so the chart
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
  const last = edges[subject][edges[subject].length - 1];
  const a = bands[0].shares[subject], b = bands[bands.length - 1].shares[subject];
  // Each stream's name where it has the most height over the name's whole width (at the narrowest phone); a stream that
  // nowhere holds a line of text goes unnamed (every type's shares are in the page's tables).
  const place = (j: number, text: string, size: number, start = false) => {
    const w = (textWidth(text, size) + 8) / REF_WIDTH, at = (px: number, key: 'lo' | 'hi') => {
      const i = Math.max(1, bands.findIndex((q) => x(q.x) >= px - 1e-9)), x0 = x(bands[i - 1].x), x1 = x(bands[i].x);
      return edges[j][i - 1][key] + (edges[j][i][key] - edges[j][i - 1][key]) * ((px - x0) / (x1 - x0));
    };
    let best = { x: 0, y: 0, room: -Infinity };
    const lo0 = x(from) + w / 2, hi0 = 1 - w / 2, steps = 40;
    for (let k = 0; k <= (start ? 0 : steps); k++) {
      const cx = lo0 + ((hi0 - lo0) * k) / steps, span = Array.from({ length: 9 }, (_, m) => cx - w / 2 + (w * m) / 8);
      const lo = Math.max(...span.map((v) => at(v, 'lo'))), hi = Math.min(...span.map((v) => at(v, 'hi')));
      if (hi - lo > best.room) best = { x: cx, y: y((lo + hi) / 2), room: hi - lo };
    }
    return { ...best, fits: best.room * (1 - TOP) * HEIGHT >= size + 3 };
  };
  const said = place(subject, `${types[subject].name} ${pct(a)}`, 14, true);
  const names = types.flatMap((s, j) => { if (j === subject) return []; const at = place(j, s.name, 13); return at.fits ? [{ id: s.id, name: s.name, ...at }] : []; });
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
      <text className="river-end is-on" x={pc(said.x)} y={pc(said.y)} dy={5} textAnchor="middle">{types[subject].name} {pct(a)}</text>
      {/* The right end's share, where the stream is thin, stands just above its top edge. */}
      <text className="river-end is-plain" x="100%" y={pc(y(last.hi))} dx={-4} dy={-7} textAnchor="end">{pct(b)}</text>
      {names.map((n) => <text key={n.id} className="river-other" x={pc(n.x)} y={pc(n.y)} dy={4} textAnchor="middle">{n.name}</text>)}
      <Baseline />
    </Plot>
  );
  return (
    <ChartFrame className="type-river" label={label} height={HEIGHT} heightMd={300}
      plot={plot} axis={<Axis ticks={ticks.map((tk) => ({ x: x(tk.value), label: tk.label }))} title={{ start: 'Quicker finishes', end: 'Slower finishes' }} />}
      axisTitle="Share of finishes at each finish time, by pacing type" values={values} />
  );
}
