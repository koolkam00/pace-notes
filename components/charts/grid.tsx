/**
 * Grid and figure forms of the Top 100 charts: heatmaps (a one-hue ramp of the ink, the reading ringed in signal),
 * waffles (100 squares), big figures with a comparison, and two-column flows.
 */
import type { BigSpec, FlowSpec, HeatmapSpec, WaffleSpec } from '@/lib/charts/spec';
import { fmt } from '@/lib/charts/fmt';
import { T, Txt, isWide, widthOf, fillOf, r1, textTone, tw, valueText, wrap, type Ctx } from './kit';
import type { Drawn } from './rows';
import { bigInBars } from '@/lib/charts/walk';

/** The row title's lines: the last is the longest run of final words that fits `gutter`, the rest wrap to `above`. */
function rowTitleLines(text: string, gutter: number, above: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  let k = words.length - 1;
  while (k > 0 && tw(words.slice(k - 1).join(' '), T.tick) <= gutter) k--;
  const head = words.slice(0, k).join(' ');
  return [...(head ? wrap(head, Math.max(gutter, above), T.tick) : []), words.slice(k).join(' ')];
}

/**
 * A cell's ink at a level from 0 to 1, and what its value is written in. Up to 40% ink the value is ink; from 61% it is
 * the surface's own colour; around 50% it is ink on paper and the surface's colour on a dark ground (`is-mid`). Between
 * those no text reads at 4.5:1 in both themes, so a level that falls there takes the nearest shade that does (at most
 * 5 points away). scripts/verify-charts.cjs measures every cell of every heatmap in both themes (December 22, 2026: the
 * dark cells took night text on paper too, 1.1:1).
 */
export const cellOpacity = (l: number) => {
  const o = 0.07 + l * 0.86;
  const fit = o > 0.4 && o < 0.49 ? (o < 0.445 ? 0.4 : 0.49) : o > 0.51 && o < 0.61 ? (o < 0.56 ? 0.51 : 0.61) : o;
  return Math.round(fit * 100) / 100;
};
export const cellInk = (l: number): '' | ' is-mid' | ' is-dark' => { const o = cellOpacity(l); return o <= 0.4 ? '' : o <= 0.51 ? ' is-mid' : ' is-dark'; };

export function Heatmap(s: HeatmapSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const nr = s.rows.length, nc = s.cols.length;
  const lw = Math.min(120, Math.max(...s.rows.map((l) => tw(l, T.label))) + 10);
  const colTitle = s.colTitle ? 22 : 0;
  // The row title sits top left, its last line level with the column headers and inside the label gutter; the words
  // that do not fit there wrap onto lines above it, left of the column title, and the head grows to hold them.
  const rowTitle = s.rowTitle ? rowTitleLines(s.rowTitle, lw - 6, s.colTitle ? lw + (W - lw - tw(s.colTitle, T.tick)) / 2 - 10 : W) : [];
  const head = Math.max(colTitle + 22, rowTitle.length ? 22 + 16 * (rowTitle.length - 1) : 0);
  const cw = (W - lw) / nc;
  const ch = ctx.fit ? Math.max(22, Math.min(48, (ctx.fit - head - 6) / nr)) : Math.max(24, Math.min(isWide(ctx) ? 58 : 40, cw * 0.8));
  const [d0, d1] = s.domain;
  const level = (v: number) => Math.max(0, Math.min(1, (v - d0) / (d1 - d0 || 1)));
  const lit = new Set((s.highlight ?? []).map(([a, b]) => `${a}:${b}`));
  const showValues = s.values ?? cw >= 34;
  const height = head + nr * ch + 6;
  const node = (
    <g>
      {s.colTitle ? <Txt x={lw + (W - lw) / 2} y={14} cls="cx-tick is-quiet" anchor="middle">{s.colTitle}</Txt> : null}
      {s.cols.map((c, j) => { const past = lw + cw * (j + 0.5) + tw(c, T.tick) / 2 > W - 1; return <Txt key={c} x={past ? W : lw + cw * (j + 0.5)} y={head - 7} cls="cx-tick" anchor={past ? 'end' : 'middle'}>{c}</Txt>; })}
      {rowTitle.map((l, k) => <Txt key={`rt${k}`} x={0} y={head - 7 - 16 * (rowTitle.length - 1 - k)} cls="cx-tick is-quiet">{l}</Txt>)}
      {s.rows.map((rl, i) => (
        <g key={rl}>
          <Txt x={0} y={head + ch * (i + 0.5) + 5} cls="cx-label">{rl}</Txt>
          {s.cells[i].map((v, j) => {
            const x = lw + cw * j, y = head + ch * i;
            if (v === null) return <rect key={j} className="cx-cell is-empty" x={r1(x + 1)} y={r1(y + 1)} width={r1(cw - 2)} height={r1(ch - 2)} />;
            const l = level(v);
            const on = lit.has(`${i}:${j}`);
            return (
              <g key={j}>
                <rect className="cx-cell" x={r1(x + 1)} y={r1(y + 1)} width={r1(cw - 2)} height={r1(ch - 2)} style={{ fillOpacity: cellOpacity(l) }} />
                {on ? <rect className="cx-cell-ring" x={r1(x + 2)} y={r1(y + 2)} width={r1(cw - 4)} height={r1(ch - 4)} /> : null}
                {showValues ? <Txt x={x + cw / 2} y={y + ch / 2 + 5} cls={`cx-inside${cellInk(l)}${on ? ' is-on' : ''}`} anchor="middle">{fmt(v, s.fmt, ctx.units)}</Txt> : null}
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
  return { height, node };
}

/**
 * Whole squares for shares that add to at most 1: the signal part keeps its own rounded count (the number the takeaway
 * prints), the others share what is left by largest remainder, so the lit squares never pass 100 or fall short of the
 * parts' total. Shares that add to less than 1 leave the rest unlit.
 */
function squares(shares: number[], keep: boolean[]): number[] {
  const total = Math.min(100, Math.round(shares.reduce((a, v) => a + v, 0) * 100));
  const counts = shares.map((v, k) => (keep[k] ? Math.min(total, Math.round(v * 100)) : Math.floor(v * 100)));
  const order = shares.map((v, k) => k).filter((k) => !keep[k]).sort((a, b) => (shares[b] * 100 % 1) - (shares[a] * 100 % 1) || a - b);
  let left = total - counts.reduce((a, v) => a + v, 0);
  for (let i = 0; left > 0 && order.length; i = (i + 1) % order.length, left--) counts[order[i]]++;
  for (let i = order.length - 1; left < 0 && i >= 0; i--) { while (left < 0 && counts[order[i]] > 0) { counts[order[i]]--; left++; } }
  return counts;
}

export function Waffle(s: WaffleSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const items = [...s.parts.map((p) => ({ label: p.label, share: p.share, tone: p.tone as string })), ...(s.rest ? [{ label: s.rest, share: 1 - s.parts.reduce((a, p) => a + p.share, 0), tone: 'faint' }] : [])];
  // The grid takes the frame's height (or 230 units) and the legend the width left beside it, 120 units at least.
  // On a card the grid leaves its names the width of their longest word ("3:00–4:00" ran past the margin).
  const word = ctx.page ? 0 : Math.max(...items.flatMap((it) => it.label.split(' ')).map((l) => tw(l, T.label))) + 2;
  const target = isWide(ctx) ? 400 : Math.min(230, (ctx.fit ?? 230) - 4, ...(word ? [W - 18 - word] : []));
  const gapR = 0.18;
  const size = target / (10 + 9 * gapR);
  const gap = size * gapR;
  const grid = 10 * size + 9 * gap;
  const counts = squares(items.map((it) => it.share), items.map((it) => it.tone === 'signal')).slice(0, s.parts.length);
  const tones: string[] = [];
  s.parts.forEach((p, k) => { for (let c = 0; c < counts[k]; c++) tones.push(p.tone); });
  const legendX = grid + (isWide(ctx) ? 48 : 18);
  const lw = W - legendX;
  let ly = 4;
  const legend = items.map((it) => {
    const lines = wrap(it.label, lw, T.label);
    const at = ly;
    ly += 34 + lines.length * 19 + (ctx.page ? 14 : 8);
    return { ...it, lines, at };
  });
  const height = Math.max(grid, ly) + 4;
  const node = (
    <g>
      {Array.from({ length: 100 }, (_, k) => {
        const row = Math.floor(k / 10), col = k % 10;
        const tone = tones[k] ?? 'faint';
        return <rect key={k} className={`${fillOf(tone as never)}${tone === 'faint' ? ' cx-unlit' : ''}`} x={r1(col * (size + gap))} y={r1(row * (size + gap))} width={r1(size)} height={r1(size)} rx={2.5} />;
      })}
      {legend.map((it) => (
        <g key={it.label}>
          <Txt x={legendX} y={it.at + 26} cls={`cx-figure ${it.tone === 'signal' ? 'is-signal' : it.tone === 'faint' ? 'is-quiet' : ''}`}>{fmt(it.share, 'share')}</Txt>
          {it.lines.map((l, k) => <Txt key={k} x={legendX} y={it.at + 48 + k * 19} cls="cx-label">{l}</Txt>)}
        </g>
      ))}
    </g>
  );
  void ctx;
  return { height, node };
}

/**
 * A big figure on its chart's page (the site-ten spec, sections 0.5 and 4): the comparison bars are the picture, each
 * 48 units tall under its own name with its value large at its end, so there is no readout to step through. Where the
 * bars are another measure than the figure, the figure stands over them with its caption, in ink.
 */
function BigOnPage(s: BigSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const inBars = bigInBars(s);
  const cmp = s.compare ?? [];
  const texts = cmp.map((c) => valueText(c.value, s.compareFmt ?? s.fmt, ctx));
  const size = isWide(ctx) ? 36 : 30;
  const vw = cmp.length ? Math.max(...texts.map((t) => tw(t, size, 'b660'))) + 12 : 0;
  const max = Math.max(...cmp.map((c) => c.value), 0);
  const capLines = inBars ? [] : wrap(s.caption, W, 17, 'i500');
  const head = inBars ? 2 : 44 + 8 + capLines.length * 22 + 14;
  const rh = 92, bar = 48;
  const cyOf = (i: number) => head + i * rh + 26 + bar / 2;
  const height = head + cmp.length * rh - (cmp.length ? 14 : 0) + 4;
  const node = (
    <g>
      {inBars ? null : <text className="cx-big is-strong" x={0} y={40} style={{ fontSize: '44px', fontWeight: 660 }}>{fmt(s.value, s.fmt, ctx.units)}</text>}
      {capLines.map((l, k) => <Txt key={k} x={0} y={44 + 24 + k * 22} cls="cx-caption">{l}</Txt>)}
      {cmp.map((c, i) => {
        const cy = cyOf(i);
        const w = max > 0 ? ((W - vw) * c.value) / max : 0;
        return (
          <g key={c.label} className={c.tone === 'signal' ? 'is-lit' : undefined}>
            <Txt x={0} y={cy - bar / 2 - 9} cls={`cx-label ${textTone(c.tone)}`}>{c.label}</Txt>
            <rect className={fillOf(c.tone)} x={0} y={r1(cy - bar / 2)} width={r1(Math.max(1, w))} height={bar} />
            <Txt x={w + 10} y={cy + size * 0.35} size={size} cls={`cx-figure ${textTone(c.tone === 'quiet' ? undefined : c.tone)}`}>{texts[i]}</Txt>
          </g>
        );
      })}
    </g>
  );
  return { height, node };
}

export function Big(s: BigSpec, ctx: Ctx): Drawn {
  if (ctx.page) return BigOnPage(s, ctx);
  const W = widthOf(ctx);
  const figure = fmt(s.value, s.fmt, ctx.units);
  const size = Math.min(120, (W / Math.max(1, tw(figure, 1, 'b660'))) * 0.92);
  const capLines = wrap(s.caption, W, 17, 'i500');
  // The baseline sits just under one em from the top, so the figure's text box (its ascent) stays inside the canvas.
  const top = size * 0.98;
  let y = top + 16 + capLines.length * 22;
  const cmp = s.compare ?? [];
  const max = Math.max(...cmp.map((c) => c.value), 0);
  const lw = cmp.length ? Math.max(...cmp.map((c) => tw(c.label, T.label))) + 12 : 0;
  const texts = cmp.map((c) => valueText(c.value, s.compareFmt ?? s.fmt, ctx));
  const vw = cmp.length ? Math.max(...texts.map((t) => tw(t, T.value, 'i600'))) + 8 : 0;
  const barsTop = y + 14;
  const rh = 32;
  if (cmp.length) y = barsTop + cmp.length * rh;
  const height = y + 6;
  const node = (
    <g>
      {/* The figure is the chart's accent; without its reading (s.plain) it is drawn in ink at the same weight. */}
      <text className={s.plain ? 'cx-big is-strong' : 'cx-big'} x={0} y={r1(top)} style={s.plain ? { fontSize: `${r1(size)}px`, fontWeight: 660 } : { fontSize: `${r1(size)}px` }}>{figure}</text>
      {capLines.map((l, k) => <Txt key={k} x={0} y={top + 30 + k * 22} cls="cx-caption">{l}</Txt>)}
      {cmp.map((c, i) => {
        const cy = barsTop + i * rh + rh / 2;
        const w = max > 0 ? ((W - lw - vw) * c.value) / max : 0;
        return (
          <g key={c.label}>
            <Txt x={0} y={cy + 5} cls={`cx-label ${textTone(c.tone)}`}>{c.label}</Txt>
            <rect className={fillOf(c.tone)} x={lw} y={r1(cy - 8)} width={r1(Math.max(1, w))} height={16} rx={1.5} />
            <Txt x={lw + w + 6} y={cy + 5} cls={`cx-value ${textTone(c.tone)}`}>{texts[i]}</Txt>
          </g>
        );
      })}
    </g>
  );
  return { height, node };
}

export function Flow(s: FlowSpec, ctx: Ctx): Drawn {
  const W = widthOf(ctx);
  const height = ctx.fit ?? s.height ?? 330;
  const top = 26, bottom = height - 4;
  const nodeW = 10, gap = 6;
  const lTotals = s.flows.map((row) => row.reduce((a, b) => a + b, 0));
  const rTotals = s.right.map((_, j) => s.flows.reduce((a, row) => a + row[j], 0));
  const lw = Math.max(...s.left.map((l) => tw(l, T.label))) + 8;
  const rw = Math.max(...s.right.map((l) => tw(l, T.label))) + 8;
  const xl = Math.min(lw, 110), xr = W - Math.min(rw, 110) - nodeW;
  const avail = (n: number) => bottom - top - gap * (n - 1);
  const lH = avail(s.left.length), rH = avail(s.right.length);
  const lTop: number[] = [], rTop: number[] = [];
  let acc = top;
  lTotals.forEach((t, i) => { lTop[i] = acc; acc += t * lH + gap; });
  acc = top;
  rTotals.forEach((t, j) => { rTop[j] = acc; acc += t * rH + gap; });
  const lCursor = [...lTop], rCursor = [...rTop];
  const lit = new Set((s.highlight ?? []).map(([a, b]) => `${a}:${b}`));
  const ribbons: { d: string; on: boolean }[] = [];
  s.flows.forEach((row, i) => row.forEach((f, j) => {
    if (f <= 0) return;
    const h1 = f * lH, h2 = f * rH;
    const y1 = lCursor[i], y2 = rCursor[j];
    lCursor[i] += h1; rCursor[j] += h2;
    const xa = xl + nodeW, xb = xr, mx = (xa + xb) / 2;
    const d = `M${r1(xa)} ${r1(y1)}C${r1(mx)} ${r1(y1)} ${r1(mx)} ${r1(y2)} ${r1(xb)} ${r1(y2)}L${r1(xb)} ${r1(y2 + h2)}C${r1(mx)} ${r1(y2 + h2)} ${r1(mx)} ${r1(y1 + h1)} ${r1(xa)} ${r1(y1 + h1)}Z`;
    ribbons.push({ d, on: lit.has(`${i}:${j}`) });
  }));
  const node = (
    <g>
      <Txt x={xl + nodeW} y={14} cls="cx-head" anchor="end">{s.leftTitle}</Txt>
      <Txt x={xr} y={14} cls="cx-head">{s.rightTitle}</Txt>
      {ribbons.filter((rb) => !rb.on).map((rb, k) => <path key={k} className="cx-ribbon" d={rb.d} />)}
      {ribbons.filter((rb) => rb.on).map((rb, k) => <path key={`on${k}`} className="cx-ribbon is-signal" d={rb.d} />)}
      {s.left.map((l, i) => (
        <g key={l}>
          <rect className="tf-ink2" x={xl} y={r1(lTop[i])} width={nodeW} height={r1(Math.max(1, lTotals[i] * lH))} />
          <Txt x={xl - 6} y={lTop[i] + (lTotals[i] * lH) / 2 + 5} cls="cx-label" anchor="end">{l}</Txt>
        </g>
      ))}
      {s.right.map((l, j) => (
        <g key={l}>
          <rect className="tf-ink2" x={xr} y={r1(rTop[j])} width={nodeW} height={r1(Math.max(1, rTotals[j] * rH))} />
          <Txt x={xr + nodeW + 6} y={rTop[j] + (rTotals[j] * rH) / 2 + 5} cls="cx-label">{l}</Txt>
        </g>
      ))}
    </g>
  );
  return { height, node };
}
