/**
 * Row forms of the Top 100 charts: ranked bars, dumbbells (a gap or a change), ranges, slopes, pyramids and 100%
 * stacked bars. Each returns its height and its marks on the 340-unit canvas (components/charts/kit.tsx).
 */
import type { ReactNode } from 'react';
import type { BarsSpec, DumbbellSpec, PyramidSpec, RangeSpec, SlopeSpec, StackedSpec, Tone } from '@/lib/charts/spec';
import {
  T, Txt, clearOfRing, isTall, isWideCard, isWide, namesInRow, roomRight, widthOf, XTicks, axisTicks, clamp, fillOf, keyLayout, r1, relax, scale, strokeOf, textTone, tw, valueText, wrap, Notes, figureText, refText, type Ctx,
} from './kit';
import { PRINTED_MAX } from '@/lib/charts/walk';

/**
 * Where a mark's selection ring sits on the canvas (units), for the page's readout (lib/charts/walk.ts: mark i is row i
 * of the table): on the axis under or beside the mark, or `around` the dot that stands for the row's value; `from` is
 * where a needle rises to (a line's own point above the axis).
 */
export type Mark = { x: number; y: number; around?: boolean; from?: number };
export type Drawn = { height: number; node: ReactNode; marks?: Mark[] };

const rowHeight = (n: number) => (n <= 6 ? 34 : n <= 10 ? 30 : n <= 14 ? 25 : 21);
/** The same on a chart's page: rows a finger can pick, and room for the ring; more of it on the wide canvas. */
const pageRowHeight = (n: number, wide: boolean) => (wide ? clamp(Math.round(430 / n), 36, 64) : n <= 6 ? 44 : n <= 10 ? 36 : 30);
/** A row height that fills a fixed frame (the card) when one is set: from 18 units up to a third over the natural one. */
const fitRows = (n: number, chrome: number, ctx: Ctx, min = 18) => (ctx.fit ? clamp(Math.floor((ctx.fit - chrome) / n), min, rowHeight(n) * 1.3) : ctx.page ? pageRowHeight(n, isWide(ctx)) : rowHeight(n));
/** A domain that holds every value, so no mark runs off its track. */
const span = (lo: number, hi: number, values: number[]): [number, number] => [Math.min(lo, ...values), Math.max(hi, ...values)];
const labelGutter = (labels: string[], cap = 160) => Math.min(cap, Math.max(...labels.map((l) => tw(l, T.label))) + 12);

/**
 * The length one unit of value takes so that the furthest bar, its value beside it, ends at the edge of its room: a page
 * gives its bars the whole width (December 22, 2026, round 3: chart 64's longest bar stopped 90 px short of the column).
 * `ends` holds each bar's value and the width of what stands after it.
 */
const fullScale = (ends: { v: number; after: number }[], room: number) => Math.min(...ends.filter((e) => e.v > 0).map((e) => (room - e.after) / e.v));

/** A strong fill takes text of the surface's own colour inside it, the signal takes night (4.5:1 in both themes); others take ink. */
const STRONG: Tone[] = ['ink', 'ink2', 'o3', 'o4'];
const insideText = (t: Tone) => (t === 'signal' ? 'cx-inside is-on-signal' : STRONG.includes(t) ? 'cx-inside is-dark' : 'cx-inside');

/**
 * Six bars or fewer on a chart's page (December 22, 2026): every bar carries its name and its value, large, and there
 * is no readout to say them again. Up to four stand 48 units tall under their names; five or six, or bars either side
 * of zero, keep their names in the gutter. A portrait share card draws its two or three bars the same way (`isTall`): the
 * bars fill the room the words leave, where two short bars had stood in the middle of an empty half card (December 23,
 * 2026; the site-ten review, round 4). A wide card does the same since round 5: two 50 px bars in the middle of its right
 * half were two dashes in a message.
 */
function FewBars(s: BarsSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx), n = s.rows.length, wide = isWide(ctx);
  const texts = s.rows.map((r) => valueText(r.value, s.fmt, ctx));
  const over = n <= 4 && s.rows.every((r) => r.value >= 0), small = isWideCard(ctx), card = isTall(ctx) || small;
  const size = small ? 25 : over ? (wide ? 43 : 30) : wide ? 26 : 20;
  // On a wide canvas two to four bars share at least 350 units, so the plot stands as tall as the words beside it.
  const rh = card ? clamp(Math.floor((ctx.fit! - 6) / n), 62, 104) : over ? (wide ? clamp(Math.round(350 / n), 92, 150) : 92) : wide ? 60 : 50, bar = card ? clamp(rh - 38, 26, 58) : over ? Math.min(80, rh - 44) : wide ? 38 : 28;
  const top = s.ref?.label ? 24 : 2;
  const CAP = over ? W : wide ? 220 : 128;
  const labels = s.rows.map((r) => (over ? [r.label] : wrap(r.label, CAP - 12).slice(0, 2)));
  const lw = over ? 0 : labelGutter(labels.flat(), CAP);
  const after = card ? 22 : 12, vw = Math.max(...texts.map((t) => tw(t, size, 'b660'))) + after;
  const min = Math.min(0, ...s.rows.map((r) => r.value)), max = Math.max(0, ...s.rows.map((r) => r.value), s.ref?.value ?? 0);
  const k = min < 0 || s.ref || !max ? 0 : fullScale(s.rows.map((r, i) => ({ v: r.value, after: tw(texts[i], size, 'b660') + after })), W - lw);
  const x = k ? (v: number) => lw + v * k : scale(min, max, lw + (min < 0 ? vw : 0), W - (max > 0 ? vw : 4));
  const zero = x(0);
  const cyOf = (i: number) => top + i * rh + (over ? 26 + bar / 2 : rh / 2);
  const height = top + n * rh - (over ? 14 : 0) + 4;
  const node = (
    <g>
      {s.rows.map((r, i) => {
        const cy = cyOf(i), tone = r.tone ?? 'quiet', xv = x(r.value), neg = r.value < 0;
        return (
          <g key={r.label} className={tone === 'signal' ? 'is-lit' : undefined}>
            {labels[i].map((l, k) => <Txt key={k} x={0} y={over ? cy - bar / 2 - 9 : cy + 5 + (k - (labels[i].length - 1) / 2) * 17} cls={`cx-label ${textTone(tone)}`}>{l}</Txt>)}
            <rect className={fillOf(tone)} x={r1(Math.min(zero, xv))} y={r1(cy - bar / 2)} width={r1(Math.max(1, Math.abs(xv - zero)))} height={bar} />
            <Txt x={neg ? xv - 10 : xv + 10} y={cy + size * 0.35} size={size} cls={`cx-figure ${textTone(tone === 'quiet' ? undefined : tone)}`} anchor={neg ? 'end' : 'start'}>{figureText(texts[i], size)}</Txt>
          </g>
        );
      })}
      {min < 0 ? <line className="cx-axis" x1={r1(zero)} x2={r1(zero)} y1={top} y2={height - 2} /> : null}
      {s.ref ? (
        <g>
          <line className={`cx-ref ${strokeOf(s.ref.tone ?? 'ink')}`} x1={r1(x(s.ref.value))} x2={r1(x(s.ref.value))} y1={top - 6} y2={height - 2} />
          {s.ref.label ? <Txt x={x(s.ref.value)} y={top - 10} cls="cx-tick is-strong" anchor={x(s.ref.value) > W * 0.7 ? 'end' : 'middle'}>{refText(s.ref, ctx)}</Txt> : null}
        </g>
      ) : null}
    </g>
  );
  return { height, node };
}

export function Bars(s: BarsSpec, ctx: Ctx): Drawn {
  if (ctx.page && s.rows.length <= PRINTED_MAX) return FewBars(s, ctx);
  if ((isTall(ctx) || isWideCard(ctx)) && s.rows.length <= 3 && !s.ref && s.rows.every((r) => r.value >= 0)) return FewBars(s, ctx);
  const W = widthOf(ctx);
  const n = s.rows.length;
  // A page's bars print their values large and have no readout (December 23, 2026: up to twelve, six until then).
  const size = ctx.page ? (isWide(ctx) ? 20 : 18) : T.value;
  const face = ctx.page ? 'b660' : 'i600';
  const off = ctx.page ? 9 : 6;
  const top = s.ref?.label ? 24 : 4;
  const rh = fitRows(n, top + 6, ctx);
  const bar = Math.round(rh * 0.56);
  // A label wider than the gutter's cap takes two lines, so it ends before its bar begins (December 19, 2026: "After a
  // quicker 20–40K" ran under the bar of chart 53). 164 since December 24, 2026 (160 until then): "Marine Corps ’08–18" on chart 51 is 164 wide with
  // its gap, and two lines of it touched the rows either side.
  const CAP = 164;
  const labels = s.rows.map((r) => (tw(r.label, T.label) + 12 > CAP ? wrap(r.label, CAP - 12).slice(0, 2) : [r.label]));
  const lw = labelGutter(labels.flat(), CAP);
  const texts = s.rows.map((r) => valueText(r.value, s.fmt, ctx));
  const vw = Math.max(...texts.map((t) => tw(t, size, face))) + off + 2;
  const [min, max] = span(Math.min(s.x.min, 0), s.x.max, s.rows.map((r) => r.value).concat(s.ref ? [s.ref.value] : []));
  const left = lw + (s.rows.some((r) => r.value < 0) ? vw : 0);
  const k = ctx.page && min >= 0 && s.rows.some((r) => r.value > 0)
    ? fullScale([...s.rows.map((r, i) => ({ v: r.value, after: tw(texts[i], size, face) + off + 2 })), ...(s.ref ? [{ v: s.ref.value, after: 2 }] : [])], W - left) : 0;
  const x = k ? (v: number) => left + v * k : scale(min, max, left, W - vw);
  const zero = x(Math.max(min, 0));
  const height = top + n * rh + 6;
  const cyOf = (i: number) => top + i * rh + rh / 2;
  // The ref runs over the bars but behind the value text, which knocks it out with a halo of the card.
  const node = (
    <g>
      {s.rows.map((r, i) => {
        const cy = cyOf(i);
        const tone = r.tone ?? 'quiet';
        const xv = x(r.value);
        return (
          <g key={r.label} className={tone === 'signal' ? 'is-lit' : undefined}>
            {labels[i].length > 1
              ? <text className={`cx-label ${textTone(tone)}`} x={0} y={r1(cy - 3.5)}>{labels[i].map((l, k) => <tspan key={k} x={0} dy={k ? 17 : 0}>{l}</tspan>)}</text>
              : <Txt x={0} y={cy + 5} cls={`cx-label ${textTone(tone)}`}>{r.label}</Txt>}
            <rect className={fillOf(tone)} x={r1(Math.min(zero, xv))} y={r1(cy - bar / 2)} width={r1(Math.max(1, Math.abs(xv - zero)))} height={bar} rx={ctx.page ? undefined : 1.5} />
          </g>
        );
      })}
      <line className="cx-axis" x1={r1(zero)} x2={r1(zero)} y1={top - 2} y2={height - 4} />
      {s.ref ? (
        <g>
          <line className={`cx-ref ${strokeOf(s.ref.tone ?? 'ink')}`} x1={r1(x(s.ref.value))} x2={r1(x(s.ref.value))} y1={top - 6} y2={height - 4} />
          {s.ref.label ? <Txt x={x(s.ref.value)} y={top - 10} cls="cx-tick is-strong" anchor={x(s.ref.value) > W * 0.7 ? 'end' : 'middle'}>{refText(s.ref, ctx)}</Txt> : null}
        </g>
      ) : null}
      <g className="cx-values">
        {s.rows.map((r, i) => {
          const xv = x(r.value);
          const neg = r.value < 0;
          return <Txt key={r.label} x={neg ? xv - off : xv + off} y={cyOf(i) + (ctx.page ? size * 0.35 : 5)} size={ctx.page ? size : undefined} cls={ctx.page ? `cx-figure ${textTone(r.tone === 'signal' ? 'signal' : undefined)}` : `cx-value ${textTone(r.tone ?? 'quiet')}`} anchor={neg ? 'end' : 'start'} halo>{texts[i]}</Txt>;
        })}
      </g>
      <Notes notes={clearOfRing(s.notes, ctx)} ctx={ctx} px={(nt) => (nt.row === undefined ? null : [x(nt.x ?? 0), top + nt.row * rh + rh / 2])} />
    </g>
  );
  return { height, node, marks: s.rows.map((r, i) => ({ x: x(r.value), y: cyOf(i) })) };
}

export function Dumbbell(s: DumbbellSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const n = s.rows.length;
  const lw = labelGutter(s.rows.map((r) => r.label), 130);
  const gaps = s.gap ? s.rows.map((r) => valueText(r.b - r.a, s.gap!, ctx)) : [];
  const gw = s.gap ? Math.max(...gaps.map((g) => tw(g, T.value, 'i600'))) + 10 : 8;
  const [x0, x1] = span(s.x.min, s.x.max, s.rows.flatMap((r) => [r.a, r.b]).concat(s.ref ? [s.ref.value] : []));
  const right = roomRight(s.notes, ctx, lw + 8, W - gw - 8, (nt) => (nt.row === undefined ? null : ((nt.x ?? 0) - x0) / (x1 - x0)));
  const x = scale(x0, x1, lw + 8, right);
  // The two marks are always named over the first row's own two, in their colours, never in a key of dots (on the page
  // since December 22, 2026; on the share cards since December 23, the site-ten review, round 4).
  const r0 = s.rows[0];
  // A ref's label takes its own line over the plot, under the key and over the mark names, so it never meets them.
  // Set at the axis's foot instead, it is one of the tick labels.
  const foot = !!s.ref?.foot, refLabel = !!s.ref?.label && !foot;
  const refY = 14;
  const head = refLabel ? 20 : 0;
  // A value set over a mark of the first row (a card's) takes a line of its own between the row and the names.
  const values0 = !ctx.page && s.notes?.some((nt) => nt.row === 0 && (nt.anchor ?? 'middle') === 'middle' && (nt.dy ?? -10) < 0) ? 14 : 0;
  const top = head + 24 + values0, nameY = top - 8 - values0;
  const titleH = s.x.title ? 20 : 0;
  const rh = fitRows(n, top + 30 + titleH, ctx, 20);
  const plotH = n * rh;
  const ticks = axisTicks({ ...s.x, min: x0, max: x1 }, ctx, 4);
  const height = top + plotH + 30 + titleH;
  const xr = s.ref ? x(s.ref.value) : 0;
  const [na, nb] = namesInRow([{ text: s.a, x: x(r0.a) }, { text: s.b, x: x(r0.b) }], W);
  const node = (
    <g>
      {ticks.map((v) => <line key={v} className="cx-grid" x1={r1(x(v))} x2={r1(x(v))} y1={top} y2={top + plotH} />)}
      {s.ref ? (
        <g>
          <line className={`cx-ref ${strokeOf(s.ref.tone ?? 'ink')}`} x1={r1(xr)} x2={r1(xr)} y1={refLabel ? refY + 8 : top - 4} y2={top + plotH} />
          {refLabel ? <Txt x={xr} y={refY} cls={`cx-tick ${s.ref.tone === 'signal' ? 'is-signal' : 'is-strong'}`} anchor={xr > W * 0.7 ? 'end' : xr < W * 0.3 ? 'start' : 'middle'}>{refText(s.ref, ctx)}</Txt> : null}
        </g>
      ) : null}
      <g>
        <Txt x={na} y={nameY} cls="cx-tick" anchor="middle" halo={!!s.ref}>{s.a}</Txt>
        <Txt x={nb} y={nameY} cls={`cx-tick ${!ctx.page && r0.tone === 'signal' ? 'is-signal' : 'is-strong'}`} anchor="middle" halo={!!s.ref}>{s.b}</Txt>
      </g>
      {s.rows.map((r, i) => {
        const cy = top + i * rh + rh / 2;
        const lit = r.tone === 'signal';
        const xa = x(r.a), xb = x(r.b);
        const dir = Math.sign(xb - xa) || 1;
        // An arrow shorter than its head and its start's dot shrinks both, the head over the dot (chart 84's Boston on a phone).
        const head = clamp(Math.abs(xb - xa), 5.5, 8);
        return (
          <g key={r.label}>
            <Txt x={0} y={cy + 5} cls={`cx-label ${textTone(r.tone)}`}>{r.label}</Txt>
            {s.arrow ? (
              <g>
                <circle className="tf-quiet" cx={r1(xa)} cy={r1(cy)} r={r1(clamp(Math.abs(xb - xa) - 8, 3, 4.5))} />
                <line className={`cx-stem ${lit ? 'ts-signal' : 'ts-ink2'}`} x1={r1(xa)} x2={r1(xb - dir * (head - 2))} y1={r1(cy)} y2={r1(cy)} />
                <path className={lit ? 'tf-signal' : 'tf-ink2'} d={`M${r1(xb)} ${r1(cy)}L${r1(xb - dir * head)} ${r1(cy - head * 0.625)}L${r1(xb - dir * head)} ${r1(cy + head * 0.625)}Z`} />
              </g>
            ) : (
              <g>
                <line className={`cx-stem ${lit ? 'ts-signal' : 'ts-quiet'}`} x1={r1(xa)} x2={r1(xb)} y1={r1(cy)} y2={r1(cy)} />
                <circle className="tf-quiet" cx={r1(xa)} cy={r1(cy)} r={5.5} />
                <circle className={lit ? 'tf-signal' : 'tf-ink'} cx={r1(xb)} cy={r1(cy)} r={5.5} />
              </g>
            )}
            {s.gap ? <Txt x={W} y={cy + 5} cls={`cx-value ${textTone(r.tone)}`} anchor="end">{gaps[i]}</Txt> : null}
          </g>
        );
      })}
      <line className="cx-axis" x1={lw + 8} x2={r1(right)} y1={top + plotH} y2={top + plotH} />
      <XTicks a={s.x} ticks={foot ? ticks.filter((v) => v !== s.ref!.value) : ticks} at={x} y={top + plotH} left={lw} right={Math.min(W - gw, right + 8)} ctx={ctx} />
      {foot ? <Txt x={xr} y={top + plotH + 20} cls="cx-tick is-strong" anchor="middle">{refText(s.ref!, ctx)}</Txt> : null}
      {s.x.title ? <Txt x={(lw + 8 + W - gw - 8) / 2} y={height - 4} cls="cx-tick is-quiet" anchor="middle">{s.x.title}</Txt> : null}
      {/* On the page the readout says a row's two values, and one set over the first row would meet the column names. */}
      <Notes notes={clearOfRing(ctx.page ? s.notes?.filter((nt) => nt.row !== 0 || (nt.anchor ?? 'middle') !== 'middle') : s.notes, ctx)} ctx={ctx} px={(nt) => (nt.row === undefined ? null : [x(nt.x ?? 0), top + nt.row * rh + rh / 2])} />
    </g>
  );
  return { height, node, marks: s.rows.map((r, i) => ({ x: x(r.b), y: top + i * rh + rh / 2, around: true })) };
}

/** A range's names over its first row: the legend's, or those of its key where the card carries one ("10th–90th" names the two ends). */
function rangeNames(s: RangeSpec): RangeSpec['legend'] {
  if (s.legend.mid || !s.key) return s.legend;
  const of = (mark: string) => s.key!.find((k) => k.mark === mark)?.label ?? '';
  const [lo, hi] = of('line').split(/ to |–/);
  return { lo: lo ?? '', mid: of('dot'), hi: hi ?? '', ...(of('square') ? { box: of('square') } : {}) };
}

export function Range(s: RangeSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const n = s.rows.length;
  const lw = labelGutter(s.rows.map((r) => r.label), 120);
  const [x0, x1] = span(s.x.min, s.x.max, s.rows.flatMap((r) => [r.lo, r.hi]));
  const right = roomRight(s.notes, ctx, lw + 8, W - 8, (nt) => (nt.row === undefined ? null : ((nt.x ?? 0) - x0) / (x1 - x0)));
  const x = scale(x0, x1, lw + 8, right);
  const r0 = s.rows[0];
  // The box is named on its own line over the end and middle names, centred on the first row's box. That line costs
  // 12 units at the top (its text box stays inside the canvas) and takes 6 from the axis margin (the tick text ends 20
  // under the axis), so in a fixed frame the rows keep nearly all their height and notes set between rows still fit.
  const legend = ctx.page ? rangeNames(s) : s.legend;
  const boxed = !!legend.box && r0.q1 !== undefined && r0.q3 !== undefined;
  const boxW = boxed ? tw(legend.box!, T.tick) : 0;
  const midW = tw(legend.mid, T.tick, 'i600'), loW = tw(legend.lo, T.tick), hiW = tw(legend.hi, T.tick), GAP = 8;
  // The page's own names stand on one line where they fit (December 23, 2026): the middle's centred on its dot, the
  // box's over the box's far end, so neither pushes the other off its mark.
  const line = (() => {
    if (!ctx.page || !boxed) return null;
    const m = clamp(x(r0.mid) - midW / 2, 0, W - midW), b = Math.max(x(r0.q3!) - boxW / 2, m + midW + GAP);
    const l = Math.max(0, Math.min(x(r0.lo) - loW / 2, m - GAP - loW)), h = Math.min(W - hiW, Math.max(x(r0.hi) - hiW / 2, b + boxW + GAP));
    return l + loW + GAP <= m && b + boxW + GAP <= h ? { l, m, b, h } : null;
  })();
  const top = boxed && !line ? 38 : 26, bottom = boxed ? 24 : 30;
  const rh = fitRows(n, top + bottom, ctx, 20);
  const plotH = n * rh;
  const ticks = axisTicks({ ...s.x, min: x0, max: x1 }, ctx, 4);
  const height = top + plotH + bottom;
  const boxX = boxed ? clamp(x((r0.q1! + r0.q3!) / 2), boxW / 2, W - boxW / 2) : 0;
  // The three names sit centred over the first row's ends and middle. Where they would touch they keep their order and
  // stand side by side, 8 apart, as near their marks as the canvas allows (December 19, 2026: "lowestmedian" on the
  // card of chart 80, "typical editionhighest edition" on chart 67's).
  let m0 = clamp(x(r0.mid) - midW / 2, 0, W - midW);
  let l0 = Math.min(x(r0.lo) - loW / 2, m0 - GAP - loW);
  let h0 = Math.max(x(r0.hi) - hiW / 2, m0 + midW + GAP);
  if (h0 + hiW > W) { h0 = W - hiW; m0 = Math.min(m0, h0 - GAP - midW); l0 = Math.min(l0, m0 - GAP - loW); }
  if (l0 < 0) { l0 = 0; m0 = Math.max(m0, loW + GAP); h0 = Math.max(h0, m0 + midW + GAP); }
  if (line) ({ l: l0, m: m0, h: h0 } = line);
  const node = (
    <g>
      {ticks.map((v) => <line key={v} className="cx-grid" x1={r1(x(v))} x2={r1(x(v))} y1={top} y2={top + plotH} />)}
      {boxed ? <Txt x={line ? line.b + boxW / 2 : boxX} y={line ? top - 8 : top - 24} cls="cx-tick" anchor="middle">{legend.box}</Txt> : null}
      <Txt x={l0 + loW / 2} y={top - 8} cls="cx-tick" anchor="middle">{legend.lo}</Txt>
      <Txt x={m0 + midW / 2} y={top - 8} cls="cx-tick is-strong" anchor="middle">{legend.mid}</Txt>
      <Txt x={h0 + hiW / 2} y={top - 8} cls="cx-tick" anchor="middle">{legend.hi}</Txt>
      {s.rows.map((r, i) => {
        const cy = top + i * rh + rh / 2;
        const lit = r.tone === 'signal';
        // An ink row's box and dot read in ink (the box in the comparator's softer light), a signal row's in signal.
        const ink = r.tone === 'ink';
        const boxedRow = r.q1 !== undefined && r.q3 !== undefined;
        return (
          <g key={r.label}>
            <Txt x={0} y={cy + 5} cls={`cx-label ${textTone(r.tone)}`}>{r.label}</Txt>
            <line className={`cx-stem ${lit ? 'ts-signal' : 'ts-quiet'}`} x1={r1(x(r.lo))} x2={r1(x(r.hi))} y1={r1(cy)} y2={r1(cy)} />
            {r.q1 !== undefined && r.q3 !== undefined
              ? <rect className={lit ? 'tf-signal is-soft' : ink ? 'tf-ink' : 'tf-o2'} x={r1(x(r.q1))} y={r1(cy - 5)} width={r1(Math.max(1, x(r.q3) - x(r.q1)))} height={10} rx={ctx.page ? undefined : 2} /> : null}
            <line className="cx-tickmark" x1={r1(x(r.lo))} x2={r1(x(r.lo))} y1={r1(cy - 5)} y2={r1(cy + 5)} />
            <line className="cx-tickmark" x1={r1(x(r.hi))} x2={r1(x(r.hi))} y1={r1(cy - 5)} y2={r1(cy + 5)} />
            <circle className={`${lit ? 'tf-signal' : 'tf-ink'}${ink && boxedRow ? ' cx-mid' : ''}`} cx={r1(x(r.mid))} cy={r1(cy)} r={5.5} />
          </g>
        );
      })}
      <line className="cx-axis" x1={lw + 8} x2={r1(right)} y1={top + plotH} y2={top + plotH} />
      <XTicks a={s.x} ticks={ticks} at={x} y={top + plotH} left={lw} right={Math.min(W, right + 8)} ctx={ctx} />
      {/* On the page the names stand over the first row, and the sentence says the figure the card's note prints there. */}
      <Notes notes={clearOfRing(ctx.page ? s.notes?.filter((nt) => nt.row !== 0 || (nt.anchor ?? 'middle') !== 'middle') : s.notes, ctx)} ctx={ctx} px={(nt) => (nt.row === undefined ? null : [x(nt.x ?? 0), top + nt.row * rh + rh / 2])} />
    </g>
  );
  return { height, node, marks: s.rows.map((r, i) => ({ x: x(r.mid), y: top + i * rh + rh / 2, around: true })) };
}

export function Slope(s: SlopeSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const height = ctx.fit ?? s.height ?? 330;
  const top = 30, bottom = height - 12;
  const vals = s.rows.flatMap((r) => [r.a, r.b]);
  const lo = s.y?.min ?? Math.min(...vals), hi = s.y?.max ?? Math.max(...vals);
  const y = scale(lo, hi, bottom, top + 8);
  const many = s.rows.length > 6;
  const leftTexts = s.rows.map((r) => `${r.label}  ${valueText(r.a, s.fmt, ctx)}`);
  const rightTexts = s.rows.map((r) => (many ? valueText(r.b, s.fmt, ctx) : `${valueText(r.b, s.fmt, ctx)}  ${r.label}`));
  const lw = Math.max(...leftTexts.map((t) => tw(t, T.label))) + 12;
  const rw = Math.max(...rightTexts.map((t) => tw(t, T.label))) + 12;
  const xa = Math.min(lw, 150), xb = W - Math.min(rw, 150);
  const ly = relax(s.rows.map((r) => y(r.a)), 17, top + 8, bottom);
  const ry = relax(s.rows.map((r) => y(r.b)), 17, top + 8, bottom);
  const order = s.rows.map((_, i) => i).sort((i, j) => (s.rows[i].tone === 'signal' ? 1 : 0) - (s.rows[j].tone === 'signal' ? 1 : 0));
  const node = (
    <g>
      <line className="cx-axis" x1={xa} x2={xa} y1={top} y2={bottom + 4} />
      <line className="cx-axis" x1={xb} x2={xb} y1={top} y2={bottom + 4} />
      <Txt x={xa} y={top - 12} cls="cx-head" anchor="middle">{s.left}</Txt>
      <Txt x={xb} y={top - 12} cls="cx-head" anchor="middle">{s.right}</Txt>
      {order.map((i) => {
        const r = s.rows[i];
        const tone = r.tone ?? 'quiet';
        return (
          <g key={r.label}>
            <line className={`cx-slope ${strokeOf(tone)}`} x1={xa} x2={xb} y1={r1(y(r.a))} y2={r1(y(r.b))} />
            <circle className={fillOf(tone)} cx={xa} cy={r1(y(r.a))} r={4} />
            <circle className={fillOf(tone)} cx={xb} cy={r1(y(r.b))} r={4} />
            <Txt x={xa - 9} y={ly[i] + 5} cls={`cx-label ${textTone(tone)}`} anchor="end">{leftTexts[i]}</Txt>
            <Txt x={xb + 9} y={ry[i] + 5} cls={`cx-label ${textTone(tone)}`}>{rightTexts[i]}</Txt>
          </g>
        );
      })}
    </g>
  );
  return { height, node };
}

export function Pyramid(s: PyramidSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const n = s.rows.length;
  const rh = fitRows(n, 32, ctx);
  const bar = Math.round(rh * 0.62);
  const cw = Math.max(...s.rows.map((r) => tw(r.label, T.label))) + 18;
  const texts = s.rows.map((r) => [valueText(r.left, s.fmt, ctx), valueText(r.right, s.fmt, ctx)]);
  const vw = Math.max(...texts.flat().map((t) => tw(t, T.value, 'i600'))) + 6;
  const half = (W - cw) / 2 - vw;
  // On the page each side takes the room its own longest bar needs, on one scale, so the first value starts at the left
  // edge and the last ends at the right one (December 22, 2026, round 3: chart 27 left a third of its width empty).
  const ends = (side: 0 | 1) => s.rows.map((r, i) => ({ v: side ? r.right : r.left, after: 5 + tw(texts[i][side], T.value, 'i600') }));
  const reach = (side: 0 | 1, k: number) => Math.max(...ends(side).map((e) => e.v * k + e.after));
  const k = ctx.page ? Math.min(...ends(0).flatMap((a) => ends(1).map((b) => (W - cw - a.after - b.after) / Math.max(1e-9, a.v + b.v)))) : half / s.max;
  const cx = ctx.page ? reach(0, k) + cw / 2 : W / 2;
  const len = (v: number) => v * k;
  const top = 26;
  const height = top + n * rh + 6;
  const node = (
    <g>
      <Txt x={cx - cw / 2 - 4} y={14} cls="cx-head" anchor="end">{s.left}</Txt>
      <Txt x={cx + cw / 2 + 4} y={14} cls="cx-head">{s.right}</Txt>
      {s.rows.map((r, i) => {
        const cy = top + i * rh + rh / 2;
        const lit = r.tone === 'signal';
        // Each side takes its own tone when given, else the row's: a signal row lights both, any other reads quiet | ink2.
        const lt: Tone = r.toneLeft ?? (lit ? 'signal' : 'quiet'), rt: Tone = r.toneRight ?? (lit ? 'signal' : 'ink2');
        const ll = len(r.left), rl = len(r.right);
        return (
          <g key={r.label}>
            <rect className={fillOf(lt)} x={r1(cx - cw / 2 - ll)} y={r1(cy - bar / 2)} width={r1(Math.max(1, ll))} height={bar} rx={ctx.page ? undefined : 1.5} />
            <rect className={fillOf(rt)} x={r1(cx + cw / 2)} y={r1(cy - bar / 2)} width={r1(Math.max(1, rl))} height={bar} rx={ctx.page ? undefined : 1.5} />
            <Txt x={cx} y={cy + 5} cls={`cx-label ${textTone(r.tone)}`} anchor="middle">{r.label}</Txt>
            <Txt x={cx - cw / 2 - ll - 5} y={cy + 5} cls={`cx-value ${lt === 'signal' ? 'is-signal' : ''}`} anchor="end">{texts[i][0]}</Txt>
            <Txt x={cx + cw / 2 + rl + 5} y={cy + 5} cls={`cx-value ${rt === 'signal' ? 'is-signal' : ''}`}>{texts[i][1]}</Txt>
          </g>
        );
      })}
    </g>
  );
  return { height, node };
}

export function Stacked(s: StackedSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  // On a card two parts are named over the first bar, each from where its own part begins and in its colour (December 23,
  // 2026: a legend of squares); of more parts each is named inside its widest stretch, beside its value.
  const heads = !ctx.page && s.parts.length === 2;
  const inside = s.parts.map((_, k) => s.rows.reduce((best, r, i) => (r.parts[k] > s.rows[best].parts[k] ? i : best), 0));
  const room = (t: string, i: number, k: number) => tw(t, T.value, 'i600') + 8 <= s.rows[i].parts[k] * W;
  // The name with its value, or the name alone where only that fits.
  const named = (i: number, k: number) => { const full = `${s.parts[k].label} ${valueText(s.rows[i].parts[k], s.fmt, ctx)}`; return room(full, i, k) ? full : s.parts[k].label; };
  const direct = !ctx.page && !heads && s.parts.every((_, k) => room(named(inside[k], k), inside[k], k));
  const key = heads ? { node: null, height: 20 } : direct ? { node: null, height: 0 } : keyLayout(s.parts.map((p) => ({ label: p.label, tone: p.tone, mark: 'square' as const })), 14, W);
  const top = key.height + 2;
  const secondX = heads ? Math.min(W - tw(s.parts[1].label, T.tick, 'i600'), Math.max(s.rows[0].parts[0] * W, tw(s.parts[0].label, T.tick, 'i600') + 12)) : 0;
  // One bar alone on a card stands twice as tall.
  const rowH = ctx.fit ? clamp(Math.floor((ctx.fit - top) / s.rows.length), 46, s.rows.length === 1 ? 118 : 84) : 58;
  // The row label sits over its bar; the bar keeps the rest of the row (less a 6-unit gap), so its value text fits inside.
  const barH = rowH - 28;
  const height = top + s.rows.length * rowH;
  const node = (
    <g>
      {key.node}
      {heads ? s.parts.map((p, k) => <Txt key={p.label} x={k ? secondX : 0} y={14} cls={`cx-tick is-label ${textTone(p.tone)}`}>{p.label}</Txt>) : null}
      {s.rows.map((r, i) => {
        const y0 = top + i * rowH;
        let at = 0;
        return (
          <g key={r.label}>
            <Txt x={0} y={y0 + 16} cls={`cx-label ${textTone(r.tone)}`}>{r.label}</Txt>
            {r.parts.map((p, k) => {
              const x0 = at * W, w = p * W;
              at += p;
              // On a card the signal part stays orange only in the rows the reading names (`lit`); elsewhere it reads in ink.
              const tone = s.parts[k].tone === 'signal' && s.lit && !s.lit.includes(i) ? 'ink2' : s.parts[k].tone;
              const t = direct && inside[k] === i ? named(i, k) : valueText(p, s.fmt, ctx);
              const fits = s.parts[k].values !== false && tw(t, T.value, 'i600') + 8 <= w;
              return (
                <g key={k}>
                  <rect className={fillOf(tone)} x={r1(x0)} y={y0 + 22} width={r1(Math.max(0, w - 1.5))} height={barH} />
                  {fits ? <Txt x={x0 + 5} y={y0 + 22 + barH / 2 + 5} cls={insideText(tone)}>{t}</Txt> : null}
                </g>
              );
            })}
          </g>
        );
      })}
      <Notes notes={s.notes} ctx={ctx} px={(nt) => (nt.row === undefined ? null : [(nt.x ?? 0) * W, top + nt.row * rowH + 22 + barH / 2])} />
    </g>
  );
  return { height, node };
}
