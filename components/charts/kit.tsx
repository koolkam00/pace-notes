/**
 * The drawing kit of the Top 100 charts: a fixed 340-unit-wide canvas, so a chart is laid out once on the server and
 * reads the same on the page (scaled to the card) and on the 1080 × 1350 card. Text is measured with lib/charts/measure,
 * so gutters, end labels and value labels are placed, never guessed. Sizes are in canvas units; the card draws one unit
 * as one CSS pixel, and the page never shrinks a canvas below the width that keeps 14-unit text at 12 px.
 */
import type { ReactNode } from 'react';
import { fmt, ticksFor } from '@/lib/charts/fmt';
import { textWidth, type Face } from '@/lib/charts/measure';
import type { Axis, Fmt, KeyItem, Note, Ref, Tone } from '@/lib/charts/spec';
import type { UnitSystem } from '@/lib/units';

export const W = 340;
/** Type sizes (canvas units): ticks and value text, direct labels, notes. */
export const T = { tick: 14, label: 15, value: 14, note: 14, head: 15 } as const;

export const r1 = (n: number) => Math.round(n * 10) / 10;
export const tw = (text: string, size: number = T.label, face: Face = 'i500') => textWidth(text, size, face);

/** `fit`: the height the chart must fill (units), when a fixed frame (the card) sets it. */
/** `bare`: the page states the value axis's title in words above the plot (lib/charts/walk.ts), so a gutter's title is left out of the drawing. */
/** `w`: the canvas width (units) when it is not the card's 340: a chart's page lays the drawing out again on a wider
 * canvas for each of its two column widths (components/charts/ChartFrame.tsx), so its type is drawn near 12 to 13 px
 * instead of growing with the column. `page`: the drawing sits under the page's readout and axis title, so a value
 * plot starts at its top gridline and a big figure is left to the readout. */
export type Ctx = { units: UnitSystem; fit?: number; bare?: boolean; w?: number; page?: boolean };
/** Whether a drawing is on the page's wide canvas (lib/charts/page.ts): its plots stand taller and its rows further apart. */
export const isWide = (ctx: Ctx) => !!ctx.page && widthOf(ctx) > 500;
/** The height of a value plot: the frame's, else the chart's own (`own`), taller on the page's wide canvas. */
export const plotHeight = (ctx: Ctx, own: number) => ctx.fit ?? (isWide(ctx) ? Math.max(440, Math.round(own * 1.4)) : own);
/** The canvas width a drawing is laid out on. */
export const widthOf = (ctx: Ctx) => ctx.w ?? W;

/** Whether a drawing is a portrait share card's: the canvas of 340 units or more across the card's full width. */
export const isTall = (ctx: Ctx) => !ctx.page && !!ctx.fit && widthOf(ctx) >= 340;
/** Whether a drawing is a wide share card's: the narrow canvas in a frame tall enough for large bars. */
export const isWideCard = (ctx: Ctx) => !ctx.page && widthOf(ctx) < 340 && (ctx.fit ?? 0) >= 150;

/** A value between bounds. */
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function scale(d0: number, d1: number, r0: number, r1v: number) {
  const span = d1 - d0 || 1;
  return (v: number) => r0 + ((v - d0) / span) * (r1v - r0);
}

/** Tick values of an axis: its own, or round ones for its format. */
export function axisTicks(a: Axis, ctx: Ctx, count = 4): number[] {
  if (a.cats) return a.ticks ?? a.cats.map((_, i) => i);
  return (a.ticks ?? ticksFor(a.min, a.max, a.fmt, count, ctx.units)).filter((v) => v >= a.min - 1e-9 && v <= a.max + 1e-9);
}

export const tickText = (a: Axis, v: number, ctx: Ctx) => (a.cats ? a.cats[Math.round(v)] ?? '' : fmt(v, a.fmt, ctx.units));

/** Fill and stroke classes of a tone. */
export const fillOf = (t: Tone | undefined, fallback: Tone = 'quiet') => `tf-${t ?? fallback}`;
export const strokeOf = (t: Tone | undefined, fallback: Tone = 'quiet') => `ts-${t ?? fallback}`;
/** The text class that goes with a mark's tone: the signal mark's text is signal ink, the rest read as ink. */
export const textTone = (t: Tone | undefined) => (t === 'signal' ? 'is-signal' : t === 'ink' ? 'is-strong' : t === 'quiet' || t === 'faint' ? 'is-quiet' : '');

/** A large figure's sign (%, ×) at half its size in its own face and ink, as every figure of 2 rem or more on the site has it (app/styles/components/reading.css). */
export const figureText = (text: string, size: number): ReactNode => {
  const sign = /[%×]$/.exec(text)?.[0];
  return sign && size >= 28 ? <>{text.slice(0, -1)}<tspan style={{ fontSize: `${Math.max(16, Math.round(size * 0.5))}px` }}>{sign}</tspan></> : text;
};

/** A reference line's label, its own value printed where the label holds `{v}`. */
export const refText = (ref: Ref, ctx: Ctx) => (ref.fmt ? ref.label?.replace('{v}', fmt(ref.value, ref.fmt, ctx.units)) : ref.label);

export function Txt({ x, y, children, cls = 'cx-label', anchor = 'start', size, weight, halo = false, dy }: {
  x: number; y: number; children: ReactNode; cls?: string; anchor?: 'start' | 'middle' | 'end'; size?: number; weight?: number;
  halo?: boolean; dy?: string;
}) {
  return (
    <text x={r1(x)} y={r1(y)} dy={dy} className={`${cls}${halo ? ' has-halo' : ''}`} textAnchor={anchor === 'start' ? undefined : anchor}
      style={size || weight ? { fontSize: size ? `${size}px` : undefined, fontWeight: weight } : undefined}>{children}</text>
  );
}

/**
 * Horizontal tick labels that never collide: every tick whose label would touch its neighbour is dropped (keeping the
 * ends), and the end labels turn inward so they stay on the canvas. With `ends` (a share card, read without the page
 * around it) the first and the last always print, with the even steps between them that fit: chart 1's card had read
 * "2:40 3:00" with its right end unnamed (the site-ten review, round 4, December 23, 2026).
 */
export function xTickLayout(values: number[], at: (v: number) => number, text: (v: number) => string, left: number, right: number, ends = false) {
  const items = values.map((v) => ({ v, x: at(v), t: text(v), w: tw(text(v), T.tick) }));
  const place = (list: typeof items) => list.map((it) => {
    let anchor: 'start' | 'middle' | 'end' = 'middle';
    if (it.x - it.w / 2 < left) anchor = 'start';
    else if (it.x + it.w / 2 > right) anchor = 'end';
    const tx = anchor === 'start' ? Math.max(left, it.x - 2) : anchor === 'end' ? Math.min(right, it.x + 2) : it.x;
    const x0 = anchor === 'start' ? tx : anchor === 'end' ? tx - it.w : tx - it.w / 2;
    return { ...it, anchor, tx, x0, x1: x0 + it.w };
  });
  let keep = place(items);
  if (ends && items.length > 1) {
    for (let step = 1; step < items.length; step++) {
      if ((items.length - 1) % step) continue;
      keep = place(items.filter((_, i) => i % step === 0));
      if (keep.every((it, i) => i === 0 || keep[i - 1].x1 + 8 <= it.x0)) break;
    }
    return keep;
  }
  for (let step = 1; step <= items.length; step++) {
    // Keep every step-th tick, always ending on the last one when it is a step away, so both ends stay labelled.
    const picked = items.filter((_, i) => i % step === 0);
    keep = place(picked);
    if (keep.every((it, i) => i === 0 || keep[i - 1].x1 + 8 <= it.x0)) break;
  }
  return keep;
}

/** Spread label centres apart by at least `gap`, keeping each as near its anchor as it can, inside [lo, hi]. */
export function relax(ys: number[], gap: number, lo: number, hi: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const pos = order.map((o) => o.y);
  for (let pass = 0; pass < 200; pass++) {
    let moved = false;
    for (let k = 1; k < pos.length; k++) {
      const d = pos[k] - pos[k - 1];
      if (d < gap) { const push = (gap - d) / 2; pos[k - 1] -= push; pos[k] += push; moved = true; }
    }
    for (let k = 0; k < pos.length; k++) pos[k] = Math.min(hi, Math.max(lo, pos[k]));
    if (!moved) break;
  }
  for (let k = 1; k < pos.length; k++) if (pos[k] - pos[k - 1] < gap - 0.01) pos[k] = pos[k - 1] + gap;
  const out = new Array<number>(ys.length);
  order.forEach((o, k) => { out[o.i] = pos[k]; });
  return out;
}

/** Notes in pixel space: text with a halo of the surface, an optional leader to the point. */
export type Avoid = { x0: number; x1: number; y0: number; y1: number };

/** The boxes of a value axis's labels where they sit on the left end of their gridlines (YGrid without a gutter). */
export function yLabelBoxes(a: Axis, ticks: number[], at: (v: number) => number, left: number, ctx: Ctx, title?: string): Avoid[] {
  return ticks.map((v, i) => {
    const label = tickText(a, v, ctx);
    return { x0: left, x1: left + tw(title && i === ticks.length - 1 ? `${label} ${title}` : label, T.tick), y0: at(v) - 5 - T.tick + 3, y1: at(v) - 3 };
  });
}

/**
 * A note's baseline clear of the horizontal lines behind it (gridlines and reference lines, `ys`): a line of its text
 * never shares a height with one, which read as struck through (December 23, 2026: "+0:45 at 40K" on the dashed 4:00
 * line of chart 14, "minute before" on a gridline of chart 1). A note under its mark steps down past the line, any other up.
 */
export function clearOfLines(base: number, dy: number, lines: number, ys: number[]): number {
  let y = base;
  for (let pass = 0; pass < 6; pass++) {
    const hit = ys.find((g) => Array.from({ length: lines }, (_, k) => y + k * 17).some((t) => g > t - T.note + 1 && g < t + 4));
    if (hit === undefined) return y;
    const under = Array.from({ length: lines }, (_, k) => y + k * 17).findIndex((t) => hit > t - T.note + 1 && hit < t + 4);
    y = dy >= 12 ? hit + T.note - under * 17 : hit - 5 - (lines - 1) * 17;
  }
  return base;
}

export function Notes({ notes, px, ctx, avoid, rules, card }: {
  notes?: Note[]; px: (n: Note) => [number, number] | null; ctx: Ctx;
  /** The heights of the horizontal lines behind the notes, on a chart's page: no note sits on one (clearOfLines). */
  rules?: number[];
  /** The same on a share card, for a note of one line (a histogram's): its gridlines stand closer than two lines. */
  card?: boolean;
  /** Text the notes must stay clear of (the value labels on the gridlines): a note that would touch one slides past it. */
  avoid?: Avoid[];
}) {
  if (!notes?.length) return null;
  return (
    <g className="cx-notes">
      {notes.map((n, i) => {
        const p = px(n);
        if (!p) return null;
        const [x, y] = p;
        let tx = x + (n.dx ?? 0);
        const text = n.value !== undefined && n.fmt ? n.text.replace('{v}', fmt(n.value, n.fmt, ctx.units)) : n.text;
        const lines = text.split('\n');
        const ty = (ctx.page || (card && lines.length === 1)) && rules?.length ? clearOfLines(y + (n.dy ?? -10), n.dy ?? -10, lines.length, rules) : y + (n.dy ?? -10);
        const anchor = n.anchor ?? 'middle';
        // On a card no note runs past the drawing's right edge, the card's margin.
        if (!ctx.page) { const w = Math.max(...lines.map((l) => tw(l, T.note, 'i600'))); tx = Math.min(tx, widthOf(ctx) - 2 - (anchor === 'start' ? w : anchor === 'middle' ? w / 2 : 0)); }
        if (avoid?.length) {
          // The note's own box (a 600-weight line of T.note per line); it moves right past a label it would touch, or
          // left when that would leave the canvas (December 19, 2026: "30%27.6%" on chart 95).
          const w = Math.max(...lines.map((l) => tw(l, T.note, 'i600')));
          const x0 = () => (anchor === 'start' ? tx : anchor === 'end' ? tx - w : tx - w / 2);
          const y0 = ty - T.note + 2, y1 = ty + (lines.length - 1) * 17 + 3;
          for (const a of avoid) {
            if (a.y0 >= y1 || a.y1 <= y0 || a.x0 >= x0() + w + 4 || a.x1 + 4 <= x0()) continue;
            const right = a.x1 + 6 - x0();
            if (x0() + right + w <= widthOf(ctx)) tx += right;
            else tx -= x0() + w + 6 - a.x0;
          }
        }
        // On a chart's page a note in ink names the comparison mark, so it reads in full ink beside the signal's label.
        const cls = `cx-note${n.tone === 'signal' ? ' is-signal' : n.tone === 'quiet' ? ' is-quiet' : n.tone === 'ink' && ctx.page ? ' is-strong' : ''}`;
        // A note about a stretch of the plot has a bracket over it, or under it where the note stands below the marks.
        const span = n.span && [px({ ...n, x: n.span[0] })![0], px({ ...n, x: n.span[1] })![0]];
        return (
          <g key={i}>
            {span ? <path className={`cx-bracket${n.tone === 'signal' ? ' is-signal' : ''}`} d={(n.dy ?? 0) > 0 ? `M${r1(span[0])} ${r1(y + 8)}v6H${r1(span[1])}v-6` : `M${r1(span[0])} ${r1(y - 8)}v-6H${r1(span[1])}v6`} /> : null}
            {n.leader && n.to !== undefined
              ? <line className={`cx-leader${n.tone === 'signal' ? ' is-signal' : ' is-ink'}`} x1={r1(x)} x2={r1(x)} y1={r1(ty + (lines.length - 1) * 17 + 5)} y2={r1((px({ ...n, y: n.to })?.[1] ?? y) - 3)} />
              : n.leader ? <line className={`cx-leader${n.tone === 'signal' ? ' is-signal' : ''}`} x1={r1(x)} y1={r1(y)} x2={r1(tx)} y2={r1(ty + (n.dy !== undefined && n.dy > 0 ? -T.note + 2 : 4))} /> : null}
            <text className={`${cls}${n.to === undefined ? ' has-halo' : ''}`} x={r1(tx)} y={r1(ty)} textAnchor={anchor === 'start' ? undefined : anchor}>
              {lines.map((l, k) => <tspan key={k} x={r1(tx)} dy={k ? 17 : 0}>{l}</tspan>)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/**
 * On a share card, the right end a plot can run to so that every note standing right of its mark keeps inside the canvas
 * (the card's margin): "91 min" on chart 35 and "−17% vs 2:59:00" on chart 76 ran past it (December 23, 2026). `frac` is
 * where a note's mark stands along the plot, 0 to 1.
 */
export function roomRight(notes: Note[] | undefined, ctx: Ctx, left: number, right: number, frac: (n: Note) => number | null): number {
  if (ctx.page) return right;
  let end = right;
  for (const n of notes ?? []) {
    const f = frac(n);
    if (f === null || f <= 0) continue;
    const text = n.value !== undefined && n.fmt ? n.text.replace('{v}', fmt(n.value, n.fmt, ctx.units)) : n.text;
    const w = Math.max(...text.split('\n').map((l) => tw(l, T.note, 'i600'))), anchor = n.anchor ?? 'middle';
    const run = (anchor === 'start' ? w : anchor === 'middle' ? w / 2 : 0) + (n.dx ?? 0) + 1;
    end = Math.min(end, left + (widthOf(ctx) - run - left) / f);
  }
  return end;
}

/** A key row (only for encodings a direct label does not name), wrapped to the canvas. Returns its height. */
export function keyLayout(items: KeyItem[] | undefined, y: number, width: number = W) {
  if (!items?.length) return { node: null, height: 0 };
  let x = 0, row = 0;
  const placed = items.map((k) => {
    const w = 18 + tw(k.label, T.tick) + 14;
    if (x + w > width && x > 0) { x = 0; row++; }
    const at = { k, x, y: y + row * 20 };
    x += w;
    return at;
  });
  const node = (
    <g className="cx-key">
      {placed.map(({ k, x: kx, y: ky }) => (
        <g key={k.label}>
          {k.mark === 'line' || k.mark === 'dash' ? <line className={`${strokeOf(k.tone)}${k.mark === 'dash' ? ' is-dash' : ''} cx-keyline`} x1={kx} x2={kx + 12} y1={ky - 4.5} y2={ky - 4.5} />
            : k.mark === 'ring' ? <circle className={`cx-ring ${strokeOf(k.tone)}`} cx={kx + 6} cy={ky - 4.5} r={4.5} />
              : k.mark === 'band' ? <rect className="cx-band" x={kx} y={ky - 10} width={12} height={11} />
                : k.mark === 'square' ? <rect className={fillOf(k.tone)} x={kx} y={ky - 10} width={11} height={11} />
                  : k.mark === 'arrow' ? <path className={fillOf(k.tone)} d={`M${kx + 12} ${ky - 4.5}L${kx + 4} ${ky - 9.5}L${kx + 4} ${ky + 0.5}Z`} />
                  : <circle className={fillOf(k.tone)} cx={kx + 6} cy={ky - 4.5} r={5} />}
          <Txt x={kx + 18} y={ky} cls="cx-tick">{k.label}</Txt>
        </g>
      ))}
    </g>
  );
  return { node, height: (row + 1) * 20 + 6 };
}

/** Gridlines with labels sitting on their left end, above the line (the value axis of an x–y chart). */
export function YGrid({ a, ticks, at, left, right, ctx, title, gutter = 0 }: { a: Axis; ticks: number[]; at: (v: number) => number; left: number; right: number; ctx: Ctx; title?: string; gutter?: number }) {
  return (
    <g className="cx-ygrid">
      {ticks.map((v, i) => {
        const y = at(v);
        const label = tickText(a, v, ctx);
        return (
          <g key={v}>
            <line className={Math.abs(v) < 1e-12 && a.min < 0 ? 'cx-zero' : 'cx-grid'} x1={left} x2={right} y1={r1(y)} y2={r1(y)} />
            {gutter
              // Bars fill the plot's left edge, so their scale sits in a gutter beside it, the title over the top label.
              ? <Txt x={left - 6} y={y + 5} cls="cx-tick" anchor="end">{label}</Txt>
              : <Txt x={left} y={y - 5} cls="cx-tick">{title && i === ticks.length - 1 ? `${label} ${title}` : label}</Txt>}
          </g>
        );
      })}
      {gutter && title ? <Txt x={left - 6 - gutter + 6} y={at(ticks[ticks.length - 1]) - 14} cls="cx-tick">{title}</Txt> : null}
    </g>
  );
}

/** The width a value axis's labels need in a gutter; none for an axis with no ticks (a card whose bars say their own values). */
export const gutterFor = (a: Axis, ticks: number[], ctx: Ctx) => (ticks.length === 0 ? 0 : Math.ceil(Math.max(...ticks.map((v) => tw(tickText(a, v, ctx), T.tick)))) + 8);

/** Tick labels under the plot, colliding labels dropped. */
export function XTicks({ a, ticks, at, y, left, right, ctx, marks = true }: { a: Axis; ticks: number[]; at: (v: number) => number; y: number; left: number; right: number; ctx: Ctx; marks?: boolean }) {
  const laid = xTickLayout(ticks, at, (v) => tickText(a, v, ctx), left, right, !ctx.page);
  return (
    <g className="cx-xticks">
      {laid.map((t) => (
        <g key={t.v}>
          {marks ? <line className="cx-tickmark" x1={r1(t.x)} x2={r1(t.x)} y1={y} y2={y + 5} /> : null}
          <Txt x={t.tx} y={y + 20} cls="cx-tick" anchor={t.anchor}>{t.t}</Txt>
        </g>
      ))}
    </g>
  );
}

/**
 * Names side by side on one line, each centred over its mark; where two would touch they keep their order and stand
 * `gap` apart, as near their marks as the canvas allows. Returns each name's centre, in the order given.
 */
export function namesInRow(items: { text: string; x: number }[], width: number, gap = 10): number[] {
  const order = items.map((it, i) => ({ i, w: tw(it.text, T.tick, 'i600'), x: it.x })).sort((a, b) => a.x - b.x);
  const left = order.map((o) => clamp(o.x - o.w / 2, 0, Math.max(0, width - o.w)));
  for (let pass = 0; pass < 60; pass++) {
    for (let k = 1; k < left.length; k++) {
      const over = left[k - 1] + order[k - 1].w + gap - left[k];
      if (over > 0) { left[k - 1] -= over / 2; left[k] += over / 2; }
    }
    for (let k = 0; k < left.length; k++) left[k] = clamp(left[k], 0, Math.max(0, width - order[k].w));
  }
  const out = new Array<number>(items.length);
  order.forEach((o, k) => { out[o.i] = left[k] + o.w / 2; });
  return out;
}

/**
 * On a page the reader's ring sits round the dot of the selected row (11 units), so a value written beside a dot starts
 * clear of it, and one written over a dot sits above it.
 */
export const clearOfRing = (notes: Note[] | undefined, ctx: Ctx): Note[] | undefined => (!ctx.page ? notes : notes?.map((n) => {
  if (n.row === undefined || n.value === undefined) return n;
  if (n.anchor === 'start' && (n.dx ?? 0) >= 0) return { ...n, dx: Math.max(18, n.dx ?? 0) };
  if (n.anchor === 'end' && (n.dx ?? 0) <= 0) return { ...n, dx: Math.min(-18, n.dx ?? 0) };
  return (n.dy ?? -10) < 0 ? { ...n, dy: Math.min(-17, n.dy ?? -10) } : n;
}));

/** Wrap text to a width; returns the lines. */
export function wrap(text: string, width: number, size: number = T.label, face: Face = 'i500'): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && tw(next, size, face) > width) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export const valueText = (v: number, f: Fmt, ctx: Ctx) => fmt(v, f, ctx.units);
