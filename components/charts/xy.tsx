/**
 * Forms on an x–y plane: lines (with direct end labels), histograms, columns, scatters, strips (beeswarms), small
 * multiples and ridgelines. The value axis is gridlines with their labels sitting on the left end, so the plot keeps the
 * canvas width; series are named at their ends, never in a legend.
 */
import type { ReactNode } from 'react';
import type { Axis, Band, ColumnsSpec, HistogramSpec, LinesSpec, MultiplesSpec, Ref, RidgelineSpec, ScatterSpec, StripSpec } from '@/lib/charts/spec';
import {
  Notes, T, Txt, clearOfLines, roomRight, isWide, plotHeight, widthOf, XTicks, YGrid, axisTicks, yLabelBoxes, fillOf, gutterFor, r1, relax, scale, strokeOf, textTone, tickText, tw, valueText, xTickLayout, figureText, refText, type Ctx,
} from './kit';
import { fmt } from '@/lib/charts/fmt';
import type { Drawn } from './rows';
import { PRINTED_MAX, mainSeries } from '@/lib/charts/walk';

const path = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join('');

/** The plot box of an x–y form: the value labels sit inside it, the x ticks (and title) under it. */
function box(W: number, height: number, x: Axis, rightGutter = 0) {
  const top = 22;
  const bottom = height - 26 - (x.title ? 20 : 0);
  return { top, bottom, left: 0, right: W - rightGutter };
}

function XTitle({ a, y, w: W }: { a: Axis; y: number; w: number }) {
  return a.title ? <Txt x={W / 2} y={y} cls="cx-tick is-quiet" anchor="middle">{a.title}</Txt> : null;
}

function Bands({ bands, xs, ys, b }: { bands?: Band[]; xs: (v: number) => number; ys: (v: number) => number; b: ReturnType<typeof box> }) {
  if (!bands?.length) return null;
  return (
    <g>
      {bands.map((band, i) => {
        if (band.axis === 'x') {
          const x0 = Math.max(b.left, xs(band.from)), x1 = Math.min(b.right, xs(band.to));
          return (
            <g key={i}>
              {/* From the top gridline down, so the band never runs into the axis title written on that line. */}
              <rect className={band.tone === 'signal' ? 'cx-band is-signal' : 'cx-band'} x={r1(x0)} y={b.top + 8} width={r1(Math.max(0, x1 - x0))} height={r1(Math.max(0, b.bottom - b.top - 8))} />
              {band.label ? <Txt x={x1 - 4} y={b.top + 24} cls={`cx-tick${band.tone === 'signal' ? ' is-signal' : ''}`} anchor="end">{band.label}</Txt> : null}
            </g>
          );
        }
        const y0 = ys(band.to), y1 = ys(band.from);
        return (
          <g key={i}>
            <rect className={band.tone === 'signal' ? 'cx-band is-signal' : 'cx-band'} x={b.left} y={r1(y0)} width={r1(b.right - b.left)} height={r1(Math.max(0, y1 - y0))} />
            {band.label ? <Txt x={b.right - 4} y={y0 + 16} cls="cx-tick" anchor="end">{band.label}</Txt> : null}
          </g>
        );
      })}
    </g>
  );
}

function Refs({ refs, xs, ys, b, ctx }: { refs?: Ref[]; xs: (v: number) => number; ys: (v: number) => number; b: ReturnType<typeof box>; ctx: Ctx }) {
  if (!refs?.length) return null;
  return (
    <g>
      {refs.map((ref, i) => {
        const cls = `cx-ref ${strokeOf(ref.tone ?? 'ink2')}`;
        if (ref.axis === 'x') {
          const x = xs(ref.value);
          const anchor = x > b.right - 60 ? 'end' : x < b.left + 60 ? 'start' : 'middle';
          return (
            <g key={i}>
              {/* The line starts a few units under its label's baseline, clear of descenders. */}
              <line className={cls} x1={r1(x)} x2={r1(x)} y1={ref.label ? b.top : b.top - 4} y2={b.bottom} />
              {ref.label ? <Txt x={anchor === 'end' ? x - 4 : anchor === 'start' ? x + 4 : x} y={b.top - 8} cls={`cx-tick ${ref.tone === 'signal' ? 'is-signal' : 'is-strong'}`} anchor={anchor}>{refText(ref, ctx)}</Txt> : null}
            </g>
          );
        }
        const y = ys(ref.value);
        return (
          <g key={i}>
            <line className={cls} x1={b.left} x2={b.right} y1={r1(y)} y2={r1(y)} />
            {ref.label ? <Txt x={b.right} y={y - 8} cls={`cx-tick ${ref.tone === 'signal' ? 'is-signal' : 'is-strong'}`} anchor="end" halo>{refText(ref, ctx)}</Txt> : null}
          </g>
        );
      })}
    </g>
  );
}

export function Lines(s: LinesSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const height = plotHeight(ctx, s.height ?? 300);
  const ends = s.series.filter((se) => (se.labelAt ?? 'end') === 'end');
  // A note under an end name is that name's second line: it takes the name's left edge and a line's height (chart 9).
  const second = ends.map((se) => s.notes?.find((n) => n.under === se.label));
  const gutter = ends.length ? Math.min(130, Math.max(...ends.map((se) => tw(se.label, T.label, 'i600'))) + 10) : 6;
  const yt = axisTicks(s.y, ctx, 4), xt = axisTicks(s.x, ctx, 5);
  const b = { ...box(W, height, s.x, gutter), left: 0 };
  // On the page the plot starts at its top gridline or its highest point, whichever is higher, as a histogram's does:
  // the drawing's own room over the lines read as an empty band under the axis title (chart 9, December 22, 2026).
  const peak = Math.max(...yt, ...s.series.flatMap((se) => se.points.map((q) => q[1])), ...(s.refs ?? []).filter((rf) => rf.axis === 'y').map((rf) => rf.value));
  const yMax = ctx.page && !s.y.invert ? Math.min(s.y.max, peak) : s.y.max;
  const level = [...yt, ...(s.refs ?? []).filter((rf) => rf.axis === 'y').map((rf) => rf.value)];
  if (ctx.page && !s.y.invert) b.top = pageTop(b.top, s.notes, (top) => scale(s.y.min, yMax, b.bottom, top + 8), level);
  const ys = s.y.invert ? scale(s.y.min, s.y.max, b.top + 8, b.bottom) : scale(s.y.min, yMax, b.bottom, b.top + 8);
  // On a share card the value labels stand in a gutter left of the plot, clear of every line and note (December 22, 2026:
  // "0%" and "same start" sat on the lines of chart 9); on the page they stay on their gridlines' left ends, and take the
  // gutter where a line would run through one (December 23, 2026: "−10%" on chart 65).
  const at0 = scale(s.x.min, s.x.max, 2, b.right), labels0 = yLabelBoxes(s.y, yt, ys, 0, ctx, s.y.title);
  const struck = s.series.some((se) => se.points.some(([x, y], i) => i > 0 && labels0.some((l) => crosses([at0(se.points[i - 1][0]), ys(se.points[i - 1][1])], [at0(x), ys(y)], l))));
  const gut = !ctx.page || struck ? gutterFor(s.y, yt, ctx) : 0;
  b.left = gut;
  b.right = roomRight(s.notes, ctx, b.left + 2, b.right, (n) => (n.x === undefined ? null : (n.x - s.x.min) / (s.x.max - s.x.min)));
  const xs = scale(s.x.min, s.x.max, b.left + 2, b.right);
  const order = [...s.series].sort((a, c) => rank(a.tone) - rank(c.tone));
  const endY = relax(ends.map((se) => ys(se.points[se.points.length - 1][1])), second.some(Boolean) ? 38 : 17, b.top, b.bottom - (second.some(Boolean) ? 17 : 0));
  const node = (
    <g>
      <Bands bands={s.bands} xs={xs} ys={ys} b={b} />
      <YGrid a={s.y} ticks={yt} at={ys} left={b.left} right={b.right} ctx={ctx} title={s.y.title} gutter={gut} />
      <Refs refs={s.refs} xs={xs} ys={ys} b={b} ctx={ctx} />
      {order.map((se) => {
        const pts = se.points.map(([x, y]) => [xs(x), ys(y)] as [number, number]);
        return (
          <g key={se.label}>
            {se.area ? <path className={`cx-area ${fillOf(se.tone)}`} d={`${path(pts)}L${r1(pts[pts.length - 1][0])} ${r1(b.bottom)}L${r1(pts[0][0])} ${r1(b.bottom)}Z`} /> : null}
            <path className={`cx-line ${strokeOf(se.tone)}${se.dash ? ' is-dash' : ''}`} d={path(pts)} style={se.width ? { strokeWidth: se.width } : undefined} />
            {se.dots ? pts.map(([x, y], k) => <circle key={k} className={fillOf(se.tone)} cx={r1(x)} cy={r1(y)} r={3} />) : null}
            {se.labelAt === 'start' ? <Txt x={pts[0][0] + 4} y={pts[0][1] - 8} cls={`cx-label ${textTone(se.tone)}`} halo>{se.label}</Txt> : null}
          </g>
        );
      })}
      {ends.map((se, i) => {
        const n = second[i];
        return (
          <g key={se.label}>
            <Txt x={b.right + 6} y={endY[i] + 5} cls={`cx-label is-end ${textTone(se.tone)}`}>{se.label}</Txt>
            {n ? <Txt x={b.right + 6} y={endY[i] + 22} cls={`cx-note${n.tone === 'signal' ? ' is-signal' : n.tone === 'quiet' ? ' is-quiet' : ''}`}>{n.value !== undefined && n.fmt ? n.text.replace('{v}', fmt(n.value, n.fmt, ctx.units)) : n.text}</Txt> : null}
          </g>
        );
      })}
      <line className="cx-axis" x1={b.left} x2={b.right} y1={b.bottom} y2={b.bottom} />
      <XTicks a={s.x} ticks={xt} at={xs} y={b.bottom} left={b.left} right={b.right} ctx={ctx} />
      <XTitle a={s.x} y={height - 4} w={W} />
      <Notes notes={s.notes} ctx={ctx} px={(n) => (n.x === undefined || n.y === undefined ? null : [xs(n.x), ys(n.y)])} avoid={gut ? undefined : yLabelBoxes(s.y, yt, ys, b.left, ctx, s.y.title)} rules={level.map(ys)} />
    </g>
  );
  const main = mainSeries(s);
  return { height, node, marks: main.points.map(([x, y]) => ({ x: xs(x), y: b.bottom, from: ys(y) })) };
}

/** Whether a line from p to q runs through a label's box (or within 2 units of it). */
function crosses(p: [number, number], q: [number, number], l: { x0: number; x1: number; y0: number; y1: number }): boolean {
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const x = p[0] + ((q[0] - p[0]) * i) / steps, y = p[1] + ((q[1] - p[1]) * i) / steps;
    if (x >= l.x0 && x <= l.x1 + 2 && y >= l.y0 - 1 && y <= l.y1 + 2) return true;
  }
  return false;
}

/**
 * The top margin of a value plot on the page: `base`, grown until every note set over a mark keeps its text inside the
 * canvas (a note's first line is about 12 units tall over its baseline).
 */
function pageTop(base: number, notes: { y?: number; dy?: number; text: string }[] | undefined, ysAt: (top: number) => (v: number) => number, level: number[] = []): number {
  let top = base;
  for (let pass = 0; pass < 4; pass++) {
    const ys = ysAt(top);
    const lowest = Math.min(Infinity, ...(notes ?? []).filter((n) => n.y !== undefined).map((n) => clearOfLines(ys(n.y!) + (n.dy ?? -10), n.dy ?? -10, n.text.split('\n').length, level.map(ys)) - 12));
    if (lowest >= 1) break;
    top += Math.ceil(1 - lowest);
  }
  return top;
}

const rank = (t: string) => (t === 'signal' ? 3 : t === 'ink' ? 2 : t === 'ink2' ? 1 : 0);

export function Histogram(s: HistogramSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const height = plotHeight(ctx, s.height ?? 280);
  const tallest = Math.max(...s.bins.map((bin) => bin.v));
  const full = Math.max(s.y.max, tallest);
  const yt = axisTicks({ ...s.y, max: full }, ctx, 3), xt = axisTicks(s.x, ctx, 5);
  // On the page the plot starts at its top gridline (the axis title sits right over it): the domain ends at the top
  // tick when every bar fits under it, and the top margin is only what a label over the plot needs.
  const yMax = ctx.page && yt.length && tallest <= yt[yt.length - 1] ? yt[yt.length - 1] : full;
  const gut = gutterFor(s.y, yt, ctx);
  const b = { ...box(W, height, s.x), left: gut };
  if (ctx.page) b.top = pageTop(s.refs?.some((rf) => rf.axis === 'x' && rf.label) ? 22 : 4, s.notes, (top) => scale(s.y.min, yMax, b.bottom, top + 8), yt);
  b.right = roomRight(s.notes, ctx, b.left, b.right, (n) => (n.x === undefined ? null : (n.x - s.x.min) / (s.x.max - s.x.min)));
  const xs = scale(s.x.min, s.x.max, b.left, b.right);
  const ys = scale(s.y.min, yMax, b.bottom, b.top + 8);
  // Two units between bars on the page, where a bar has the width for it; the card keeps its hairline.
  const slot = xs(s.bins[0].x1) - xs(s.bins[0].x0);
  const gap = ctx.page && slot >= 8 ? 2 : slot > 5 ? 0.8 : 0;
  const node = (
    <g>
      <Bands bands={s.bands} xs={xs} ys={ys} b={b} />
      <YGrid a={s.y} ticks={yt} at={ys} left={b.left} right={b.right} ctx={ctx} title={ctx.bare ? undefined : s.y.title} gutter={gut} />
      {s.bins.map((bin, i) => {
        const x0 = xs(bin.x0) + gap / 2, x1 = xs(bin.x1) - gap / 2, y = ys(bin.v);
        return <rect key={i} className={fillOf(bin.tone)} x={r1(x0)} y={r1(y)} width={r1(Math.max(0.6, x1 - x0))} height={r1(Math.max(0, b.bottom - y))} />;
      })}
      {s.overlay ? <path className={`cx-line ${strokeOf(s.overlay.tone ?? 'ink')} ${s.overlay.solid ? 'is-thin' : 'is-dash'}`} d={path(s.overlay.points.map(([x, y]) => [xs(x), ys(y)]))} /> : null}
      <Refs refs={s.refs} xs={xs} ys={ys} b={b} ctx={ctx} />
      <line className="cx-axis" x1={b.left} x2={b.right} y1={b.bottom} y2={b.bottom} />
      <XTicks a={s.x} ticks={xt} at={xs} y={b.bottom} left={b.left} right={b.right} ctx={ctx} />
      <XTitle a={s.x} y={height - 4} w={W} />
      <Notes notes={s.notes} ctx={ctx} px={(n) => (n.x === undefined || n.y === undefined ? null : [xs(n.x), ys(n.y)])} rules={yt.map(ys)} card />
    </g>
  );
  return { height, node, marks: s.bins.map((bin) => ({ x: (xs(bin.x0) + xs(bin.x1)) / 2, y: b.bottom })) };
}

export function Columns(s: ColumnsSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const height = plotHeight(ctx, s.height ?? 280);
  const n = s.cols.length;
  const tallest = Math.max(...s.cols.map((c) => c.value));
  const [y0, full] = [Math.min(s.y.min, ...s.cols.map((c) => c.value)), Math.max(s.y.max, tallest)];
  const yt = axisTicks({ ...s.y, min: y0, max: full }, ctx, 3);
  // On the page the plot starts at its top gridline, as a histogram's does.
  const y1 = ctx.page && yt.length && tallest <= yt[yt.length - 1] ? yt[yt.length - 1] : full;
  const gut = gutterFor(s.y, yt, ctx);
  const b = { top: ctx.page && n <= PRINTED_MAX ? 34 : ctx.page && !s.ref?.label ? 12 : 22, bottom: height - 26, left: gut, right: W };
  const slot = (b.right - b.left) / n;
  const bw = Math.max(2, slot * (n > 24 ? 0.78 : 0.66));
  const cx = (i: number) => b.left + slot * (i + 0.5);
  const ys = scale(y0, y1, b.bottom, b.top + 10);
  // Six columns or fewer on the page print every value, large: there is no readout to say them (lib/charts/walk.ts).
  const few = !!ctx.page && n <= PRINTED_MAX;
  const show = few ? 'all' : s.values ?? 'toned';
  const size = few ? (n <= 3 ? 34 : isWide(ctx) ? 28 : 21) : T.value;
  // A note standing on a column with words of its own for the value ("under 0.1%", where the value rounds to 0%) is what
  // that column prints; both together overprinted.
  const said = (i: number) => (few ? s.notes?.find((nt) => nt.x === i && nt.y === s.cols[i].value && nt.value !== undefined && nt.value !== s.cols[i].value) : undefined);
  const notes = few ? s.notes?.filter((nt) => !s.cols.some((c, i) => c.value === nt.value || said(i) === nt)) : s.notes;
  const labels = xTickLayout(s.cols.map((_, i) => i), cx, (i) => s.cols[i].label, b.left, b.right, !ctx.page);
  const zero = ys(Math.max(s.y.min, 0));
  const node = (
    <g>
      <YGrid a={s.y} ticks={yt} at={ys} left={b.left} right={b.right} ctx={ctx} title={ctx.bare ? undefined : s.y.title} gutter={gut} />
      {s.cols.map((c, i) => {
        const y = ys(c.value);
        const tone = c.tone ?? 'quiet';
        const own = said(i);
        const text = own ? own.text.replace('{v}', fmt(own.value!, own.fmt ?? s.fmt, ctx.units)) : valueText(c.value, s.fmt, ctx);
        // A value prints over its column only when it fits two slots, so it never sits on a neighbour's label.
        const print = (show === 'all' || (show === 'toned' && c.tone && c.tone !== 'quiet')) && (few || tw(text, T.value, 'i600') <= slot * 2 - 4);
        return (
          <g key={`${c.label}-${i}`}>
            <rect className={fillOf(tone)} x={r1(cx(i) - bw / 2)} y={r1(Math.min(y, zero))} width={r1(bw)} height={r1(Math.max(0.8, Math.abs(zero - y)))} rx={bw > 8 && !ctx.page ? 1.5 : 0} />
            {print ? <Txt x={cx(i)} y={c.value >= 0 ? y - (few ? 9 : 6) : y + (few ? size + 2 : 17)} size={few ? (own ? Math.min(size, 20) : size) : undefined} cls={few ? `cx-figure ${textTone(tone === 'quiet' ? undefined : tone)}` : `cx-value ${textTone(tone)}`} anchor="middle" halo>{few ? figureText(text, size) : text}</Txt> : null}
          </g>
        );
      })}
      {s.ref ? <Refs refs={[s.ref]} xs={cx} ys={ys} b={b as ReturnType<typeof box>} ctx={ctx} /> : null}
      <line className="cx-axis" x1={b.left} x2={b.right} y1={r1(zero)} y2={r1(zero)} />
      <g className="cx-xticks">
        {labels.map((t) => <Txt key={t.v} x={t.tx} y={b.bottom + 20} cls={`cx-tick ${s.cols[t.v].tone === 'signal' ? 'is-signal' : ''}`} anchor={t.anchor}>{t.t}</Txt>)}
      </g>
      <Notes notes={notes} ctx={ctx} px={(nt) => (nt.x === undefined || nt.y === undefined ? null : [cx(nt.x), ys(nt.y)])} />
    </g>
  );
  return { height, node, marks: s.cols.map((_, i) => ({ x: cx(i), y: b.bottom })) };
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function Scatter(s: ScatterSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const height = plotHeight(ctx, s.height ?? 320);
  const yt = axisTicks(s.y, ctx, 4), xt = axisTicks(s.x, ctx, 5);
  const gut = ctx.page ? 0 : gutterFor(s.y, yt, ctx); // as in Lines
  const b = { ...box(W, height, s.x), left: gut };
  const xs = scale(s.x.min, s.x.max, b.left + 4, b.right - 4);
  const ys = scale(s.y.min, s.y.max, b.bottom - 4, b.top + 10);
  const order = s.points.map((p, i) => ({ p, i })).sort((a, c) => rank(a.p.tone ?? 'quiet') - rank(c.p.tone ?? 'quiet'));
  // Labels: the first free spot of right, left, above, below; skipped when none is free.
  const placed: Box[] = s.points.map((p) => { const x = xs(p.x), y = ys(p.y), r = p.r ?? 3.5; return { x0: x - r, y0: y - r, x1: x + r, y1: y + r }; });
  const labels: { x: number; y: number; t: string; anchor: 'start' | 'end' | 'middle'; tone?: string }[] = [];
  for (const p of s.points.filter((q) => q.label).sort((a, c) => rank(c.tone ?? 'quiet') - rank(a.tone ?? 'quiet'))) {
    const x = xs(p.x), y = ys(p.y), w = tw(p.label!, T.tick, 'i600'), h = 14;
    const tries: [number, number, 'start' | 'end' | 'middle'][] = [[x + 7, y + 5, 'start'], [x - 7, y + 5, 'end'], [x, y - 9, 'middle'], [x, y + 19, 'middle']];
    for (const [tx, ty, anchor] of tries) {
      const x0 = anchor === 'start' ? tx : anchor === 'end' ? tx - w : tx - w / 2;
      const bb = { x0: x0 - 2, y0: ty - h + 2, x1: x0 + w + 2, y1: ty + 3 };
      if (bb.x0 < 0 || bb.x1 > W || bb.y0 < b.top - 16 || bb.y1 > b.bottom) continue;
      if (placed.some((q) => hits(q, bb))) continue;
      placed.push(bb);
      labels.push({ x: tx, y: ty, t: p.label!, anchor, tone: p.tone });
      break;
    }
  }
  const node = (
    <g>
      <YGrid a={s.y} ticks={yt} at={ys} left={b.left} right={b.right} ctx={ctx} title={s.y.title} gutter={gut} />
      <Refs refs={s.refs} xs={xs} ys={ys} b={b} ctx={ctx} />
      {s.fit ? <line className="cx-fit" x1={r1(xs(s.fit.x0))} y1={r1(ys(s.fit.y0))} x2={r1(xs(s.fit.x1))} y2={r1(ys(s.fit.y1))} /> : null}
      {/* The line's name over its upper end, clear of the last dots; a share card has no room clear of them. */}
      {ctx.page && s.fit?.label ? <Txt x={xs(s.fit.x1)} y={ys(s.fit.y1) - 8} cls="cx-tick is-quiet" anchor="end" halo>{s.fit.label}</Txt> : null}
      {order.map(({ p, i }) => <circle key={i} className={`cx-dot ${fillOf(p.tone)}`} cx={r1(xs(p.x))} cy={r1(ys(p.y))} r={p.r ?? 3.5} />)}
      {labels.map((l) => <Txt key={l.t} x={l.x} y={l.y} cls={`cx-tick is-label ${textTone(l.tone as never)}`} anchor={l.anchor} halo>{l.t}</Txt>)}
      <line className="cx-axis" x1={b.left} x2={b.right} y1={b.bottom} y2={b.bottom} />
      <XTicks a={s.x} ticks={xt} at={xs} y={b.bottom} left={b.left} right={b.right} ctx={ctx} />
      <XTitle a={s.x} y={height - 4} w={W} />
      <Notes notes={s.notes} ctx={ctx} px={(n) => (n.x === undefined || n.y === undefined ? null : [xs(n.x), ys(n.y)])} avoid={gut ? undefined : yLabelBoxes(s.y, yt, ys, b.left, ctx, s.y.title)} rules={[...yt, ...(s.refs ?? []).filter((rf) => rf.axis === 'y').map((rf) => rf.value)].map(ys)} />
    </g>
  );
  return { height, node };
}

/** Beeswarm offsets: each dot as near its row's line as it can sit without touching a placed dot. */
function swarm(xs: number[], r: number): number[] {
  const order = xs.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x);
  const placed: { x: number; y: number }[] = [];
  const out = new Array<number>(xs.length).fill(0);
  const d = 2 * r + 0.6;
  for (const { x, i } of order) {
    const near = placed.filter((p) => Math.abs(p.x - x) < d);
    let y = 0;
    for (let k = 0; k < 400; k++) {
      const cand = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (r * 0.5);
      if (near.every((p) => (p.x - x) ** 2 + (p.y - cand) ** 2 >= d * d)) { y = cand; break; }
    }
    placed.push({ x, y });
    out[i] = y;
  }
  return out;
}

export function Strip(s: StripSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const many = s.groups.length > 1;
  const xt = axisTicks(s.x, ctx, 5);
  const titleH = s.x.title ? 20 : 0;
  // Labelled dots are named over the swarm, each on its own line, with a leader down to its dot.
  const labelled = s.groups.flatMap((g, gi) => g.dots.map((d, k) => ({ d, gi, k })).filter((x) => x.d.label));
  const labelRows = many ? 0 : labelled.length;
  const head = labelRows * 18 + (labelRows ? 6 : 0);
  // The dot radius shrinks (to 2.5) until every swarm fits the frame.
  const avail = plotHeight(ctx, s.height ?? 300) - 28 - titleH - head - 8;
  let r = (s.r ?? 4.5) * (isWide(ctx) ? 1.5 : 1), rows: { g: StripSpec['groups'][number]; offs: number[]; lo: number; hi: number }[] = [];
  // A mean marked at its place on the axis (a note with `mark`) is named under its row.
  const footOf = (i: number) => (s.notes?.some((n) => n.mark && (n.row ?? 0) === i) ? 20 : 0);
  const layout = () => {
    const xs = scale(s.x.min, s.x.max, r + 2, W - r - 2);
    rows = s.groups.map((g) => {
      const offs = swarm(g.dots.map((d) => xs(d.v)), r);
      return { g, offs, lo: Math.min(0, ...offs) - r, hi: Math.max(0, ...offs) + r };
    });
    return rows.reduce((h, row, i) => h + (many ? 20 : 0) + (row.hi - row.lo) + 12 + footOf(i), 0);
  };
  let need = layout();
  while (need > avail && r > 2.5) { r = Math.max(2.5, r - 0.25); need = layout(); }
  const xs = scale(s.x.min, s.x.max, r + 2, W - r - 2);
  // In a fixed frame a single swarm sits midway between its labels and the axis (the leaders grow to reach it).
  // Rows of dots share a taller frame's spare height evenly, so they never crowd into its top half.
  const between = ctx.fit && many ? Math.max(0, ctx.fit - 28 - titleH - (4 + head) - need) / rows.length : 0;
  const spare = ctx.fit && !many ? Math.max(0, ctx.fit - 28 - titleH - (4 + head) - need) : 0;
  // A note set above the first swarm needs room over it, which a page (no spare height) does not otherwise give.
  const lo0 = rows[0]?.lo ?? 0;
  const lift = Math.max(0, ...(s.notes ?? []).filter((n) => !n.mark && (n.row ?? 0) === 0 && (n.dy ?? -10) < 0)
    .map((n) => 0.75 * T.note + 2 - (n.dy ?? -10) + lo0 - 4 - head));
  // On the page a named reference line's name stands clear over the first swarm, and a note under a swarm over the axis.
  const over = ctx.page && !head && s.refs?.some((rf) => rf.label) ? 26 : 0;
  const below = (i: number, hi: number) => (ctx.page ? Math.max(0, ...(s.notes ?? []).filter((n) => (n.row ?? 0) === i && (n.dy ?? -10) > hi).map((n) => (n.dy ?? 0) - hi - 4)) : 0);
  let y = 4 + head + Math.max(lift, over, spare / 2);
  // Under a group's name, a note set over a flat swarm (small dots in a short frame, as on a share card) would run
  // into the name, so the swarm drops by what the note lacks.
  const under = (i: number, lo: number) => (many ? Math.max(0, ...(s.notes ?? []).filter((n) => !n.mark && (n.row ?? 0) === i && (n.dy ?? -10) < 0)
    .map((n) => 0.75 * T.note - (n.dy ?? -10) + lo - 4)) : 0);
  const laid = rows.map((row, i) => {
    const top = y, pad = under(i, row.lo);
    const centre = y + between / 2 + (many ? 20 : 0) + pad - row.lo + 2;
    y += between + (many ? 20 : 0) + pad + (row.hi - row.lo) + 12 + footOf(i) + below(i, row.hi);
    return { ...row, centre, top: top + between / 2 };
  });
  const bottom = Math.max(y, ctx.fit ? ctx.fit - 28 - titleH : 0);
  const height = bottom + 28 + titleH;
  // Label lines over the swarm, in the order of their dots from left to right.
  const named = [...labelled].sort((a, b) => a.d.v - b.d.v);
  const node = (
    <g>
      {xt.map((v) => <line key={v} className="cx-grid" x1={r1(xs(v))} x2={r1(xs(v))} y1={head} y2={bottom} />)}
      <Refs refs={s.refs} xs={xs} ys={() => 0} b={{ top: head + 12 + (!head && s.refs?.some((rf) => rf.label) ? 10 : 0), bottom, left: 0, right: W }} ctx={ctx} />
      {laid.map(({ g, offs, centre, top }) => (
        <g key={g.label}>
          {/* A ref line passes behind the group heading, which knocks it out. */}
          {/* On a share card the name stands on a patch of the ground, so no gridline runs up to its letters. */}
          {many && !ctx.page ? <rect className="cx-ground" x={0} y={r1(top)} width={r1(tw(g.label, T.label, 'i600') + 8)} height={20} /> : null}
          {many ? <Txt x={0} y={top + 14} cls="cx-label is-strong" halo={!!s.refs?.length}>{g.label}</Txt> : null}
          {g.dots.map((d, k) => ({ d, k })).sort((a, c) => rank(a.d.tone ?? 'quiet') - rank(c.d.tone ?? 'quiet')).map(({ d, k }) => (
            <circle key={k} className={`cx-dot ${fillOf(d.tone)}`} cx={r1(xs(d.v))} cy={r1(centre + offs[k])} r={r1(r)} />
          ))}
          {many ? g.dots.map((d, k) => (d.label ? (
            <Txt key={`l${k}`} x={xs(d.v)} y={centre + offs[k] - r - 6} cls={`cx-tick is-label ${textTone(d.tone)}`} anchor={xs(d.v) < 50 ? 'start' : xs(d.v) > W - 50 ? 'end' : 'middle'} halo>{d.label}</Txt>
          ) : null)) : null}
        </g>
      ))}
      {!many ? named.map(({ d, gi, k }, i) => {
        const x = xs(d.v), ly = 14 + i * 18, dotY = laid[gi].centre + laid[gi].offs[k];
        const anchor = x < 70 ? 'start' : x > W - 70 ? 'end' : 'middle';
        return (
          <g key={`n${i}`}>
            <line className={`cx-leader${d.tone === 'signal' ? ' is-signal' : ''}`} x1={r1(x)} x2={r1(x)} y1={r1(ly + 4)} y2={r1(dotY - r - 1)} />
            <Txt x={anchor === 'start' ? x - 2 : anchor === 'end' ? x + 2 : x} y={ly} cls={`cx-tick is-label ${textTone(d.tone)}`} anchor={anchor} halo>{d.label}</Txt>
          </g>
        );
      }) : null}
      <line className="cx-axis" x1={0} x2={W} y1={bottom} y2={bottom} />
      <XTicks a={s.x} ticks={xt} at={xs} y={bottom} left={0} right={W} ctx={ctx} />
      <XTitle a={s.x} y={height - 4} w={W} />
      {(s.notes ?? []).filter((n) => n.mark && n.x !== undefined).map((n, i) => {
        const row = laid[n.row ?? 0], x = xs(n.x!), tone = n.tone === 'signal' ? 'signal' : 'ink';
        return <line key={`m${i}`} className={`cx-mean ${strokeOf(tone)}`} x1={r1(x)} x2={r1(x)} y1={r1(row.centre + row.lo - 4)} y2={r1(row.centre + row.hi + 5)} />;
      })}
      <Notes notes={s.notes?.map((n) => (n.mark ? { ...n, dy: (laid[n.row ?? 0]?.hi ?? 0) + 19 } : n))} ctx={ctx} px={(n) => (n.x === undefined ? null : [xs(n.x), laid[n.row ?? 0]?.centre ?? 0])} />
    </g>
  );
  return { height, node };
}

export function Multiples(s: MultiplesSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const cols = s.cols;
  const gx = 12, gy = 14;
  const pw = (W - gx * (cols - 1)) / cols;
  const head = 20;
  const rowsN = Math.ceil(s.panels.length / cols);
  const ph = ctx.fit ? Math.max(34, Math.floor((ctx.fit - 26) / rowsN) - head - gy) : s.height ?? 62;
  const cell = head + ph + gy;
  const xt = axisTicks(s.x, ctx, 2);
  const yt = axisTicks(s.y, ctx, 2);
  const height = rowsN * cell + 26;
  const node = (
    <g>
      {s.panels.map((p, i) => {
        const c = i % cols, rw = Math.floor(i / cols);
        const x0 = c * (pw + gx), y0 = rw * cell + head;
        const xs = scale(s.x.min, s.x.max, x0, x0 + pw);
        const ys = s.y.invert ? scale(s.y.min, s.y.max, y0, y0 + ph) : scale(s.y.min, s.y.max, y0 + ph, y0);
        const lit = p.tone === 'signal';
        return (
          <g key={p.label}>
            <Txt x={x0} y={y0 - 6} cls={`cx-label is-panel ${textTone(p.tone)}`}>{p.label}</Txt>
            {yt.map((v) => <line key={v} className={Math.abs(v) < 1e-12 ? 'cx-zero' : 'cx-grid'} x1={r1(x0)} x2={r1(x0 + pw)} y1={r1(ys(v))} y2={r1(ys(v))} />)}
            {s.refs?.filter((rf) => rf.axis === 'y').map((rf, k) => <line key={k} className="cx-ref ts-ink2" x1={r1(x0)} x2={r1(x0 + pw)} y1={r1(ys(rf.value))} y2={r1(ys(rf.value))} />)}
            {[...p.series].sort((a, b) => rank(a.tone) - rank(b.tone)).map((se, k) => (
              <path key={k} className={`cx-line is-thin ${strokeOf(lit && se.tone !== 'quiet' ? 'signal' : se.tone)}${se.dash ? ' is-dash' : ''}`} d={path(se.points.map(([x, y]) => [xs(x), ys(y)]))} />
            ))}
            {rw === rowsN - 1 || i + cols >= s.panels.length ? xt.filter((_, k) => k === 0 || k === xt.length - 1).map((v, k) => (
              <Txt key={v} x={xs(v)} y={y0 + ph + 17} cls="cx-tick" anchor={k === 0 ? 'start' : 'end'}>{tickText(s.x, v, ctx)}</Txt>
            )) : null}
          </g>
        );
      })}
      {yt.length ? <Txt x={W} y={height - 4} cls="cx-tick is-quiet" anchor="end">{s.y.title ?? ''}</Txt> : null}
    </g>
  );
  return { height, node };
}

export function Ridgeline(s: RidgelineSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const n = s.rows.length;
  const over = s.overlap ?? 1.6;
  const natural = n <= 6 ? 40 : n <= 10 ? 30 : 22;
  const rh = ctx.fit ? Math.max(16, Math.min(natural * 1.4, (ctx.fit - 40 - (s.x.title ? 20 : 0)) / (n - 1 + over))) : natural;
  const lw = Math.min(110, Math.max(...s.rows.map((r) => tw(r.label, T.label))) + 10);
  const top = rh * over + 4;
  const xs = scale(s.x.min, s.x.max, lw, W);
  const peak = Math.max(...s.rows.flatMap((r) => r.points.map((p) => p[1])));
  const bottom = top + (n - 1) * rh + 6;
  const xt = axisTicks(s.x, ctx, 4);
  const height = bottom + 28 + (s.x.title ? 20 : 0);
  const node = (
    <g>
      {xt.map((v) => <line key={v} className="cx-grid" x1={r1(xs(v))} x2={r1(xs(v))} y1={8} y2={bottom} />)}
      {s.rows.map((r, i) => {
        const base = top + i * rh;
        const pts = r.points.map(([x, y]) => [xs(x), base - (y / peak) * rh * over] as [number, number]);
        const d = `${path(pts)}L${r1(pts[pts.length - 1][0])} ${r1(base)}L${r1(pts[0][0])} ${r1(base)}Z`;
        const lit = r.tone === 'signal';
        return (
          <g key={r.label}>
            <path className={`cx-ridge${lit ? ' is-signal' : ''}`} d={d} />
            <path className={`cx-line is-thin ${lit ? 'ts-signal' : strokeOf(r.tone ?? 'ink2')}`} d={path(pts)} />
            <Txt x={0} y={base - 3} cls={`cx-label ${textTone(r.tone)}`}>{r.label}</Txt>
          </g>
        );
      })}
      <Refs refs={s.refs} xs={xs} ys={() => 0} b={{ top: 8, bottom, left: lw, right: W }} ctx={ctx} />
      <line className="cx-axis" x1={lw} x2={W} y1={bottom} y2={bottom} />
      <XTicks a={s.x} ticks={xt} at={xs} y={bottom} left={lw} right={W} ctx={ctx} />
      <XTitle a={s.x} y={height - 4} w={W} />
      <Notes notes={s.notes} ctx={ctx} px={(nt) => (nt.x === undefined ? null : [xs(nt.x), top + (nt.row ?? 0) * rh - rh])} />
    </g>
  );
  return { height, node };
}
