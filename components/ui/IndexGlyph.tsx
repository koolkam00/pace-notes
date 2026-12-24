import type { Glyph, GlyphTone } from '@/lib/index/glyph';

/**
 * An index row's glyph drawn (the site-ten spec, section 5): 96 × 48, no text, hidden from screen readers (the row's
 * title and line say what it shows). The marks are the glyph's own values, scaled to the box and nothing else; marks of
 * one tone share a path, so a hundred glyphs on /charts stay light. A server component.
 *
 * Classes (app/styles/components/index-row.css): ig-signal / ig-ink / ig-quiet fill a mark, igs-* stroke one,
 * ig-base is the baseline, ig-ring the open ink ring (a selection, never the reading).
 *
 * A bar or a column is a bar at any count (December 22, 2026): at most BAR thick, however few there are, so two or three
 * values never fill the box as blocks of colour; the baseline runs the width of the box under them.
 */
export const GLYPH_W = 96;
export const GLYPH_H = 48;
const W = GLYPH_W, H = GLYPH_H;
/** The most a bar or a column is thick. */
export const BAR = 12;
const TONES: GlyphTone[] = ['quiet', 'ink', 'signal'];

const r = (n: number) => String(Math.round(n * 10) / 10);
const rect = (x: number, y: number, w: number, h: number) => `M${r(x)} ${r(y)}h${r(w)}v${r(h)}h${r(-w)}z`;
const disc = (cx: number, cy: number, rad: number) => `M${r(cx - rad)} ${r(cy)}a${r(rad)} ${r(rad)} 0 1 0 ${r(rad * 2)} 0a${r(rad)} ${r(rad)} 0 1 0 ${r(-rad * 2)} 0z`;
const scale = (d0: number, d1: number, r0: number, r1: number) => (v: number) => (d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));
const line = (points: [number, number][]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${r(x)} ${r(y)}`).join('');

/**
 * How far each dot of a row stands from the row's middle so that no two touch (a pixel between them): each takes the
 * nearest free place above or below, from the left. Null when a dot would leave the row's half height, `room`.
 */
function swarm(at: number[], rad: number, room: number): number[] | null {
  const off: number[] = new Array(at.length).fill(0), placed: number[] = [], apart = rad * 2 + 1;
  for (const i of at.map((_, k) => k).sort((a, b) => at[a] - at[b])) {
    const near = placed.filter((k) => Math.abs(at[k] - at[i]) < apart);
    const free = (o: number) => near.every((k) => Math.hypot(at[k] - at[i], off[k] - o) >= apart - 1e-6);
    const tries = [0, ...near.flatMap((k) => { const d = Math.sqrt(apart ** 2 - (at[k] - at[i]) ** 2); return [off[k] + d, off[k] - d]; })].sort((a, b) => Math.abs(a) - Math.abs(b));
    const o = tries.find(free);
    if (o === undefined || Math.abs(o) + rad > room) return null;
    off[i] = o; placed.push(i);
  }
  return off;
}

/** Filled marks grouped by tone: one path each, the quiet ones first so the reading is drawn last, on top. */
function Fills({ marks }: { marks: { tone: GlyphTone; d: string }[] }) {
  return <>{TONES.map((tone) => {
    const d = marks.filter((m) => m.tone === tone).map((m) => m.d).join('');
    return d ? <path key={tone} className={`ig-${tone}`} data-mark={tone} data-n={marks.filter((m) => m.tone === tone).length} d={d} /> : null;
  })}</>;
}
const Base = ({ y = H - 0.5, x0 = 0, x1 = W }: { y?: number; x0?: number; x1?: number }) => <path className="ig-base" d={`M${r(x0)} ${r(y)}H${r(x1)}`} />;
const Ring = ({ cx, cy }: { cx: number; cy: number }) => <circle className="ig-ring" cx={r(cx)} cy={r(cy)} r="3.5" />;

function draw(g: Glyph): JSX.Element {
  switch (g.kind) {
    case 'cols': {
      const n = g.values.length, lo = Math.min(0, ...g.values), hi = g.max ?? Math.max(0, ...g.values);
      const top = g.ring !== undefined ? 9 : 2, y = scale(lo, hi, H - 1, top), gap = n > 40 ? 0.3 : n > 12 ? 0.8 : 3;
      // Few columns stand together, with room between them; many divide the width.
      const slot = Math.min(W / n, BAR * 2), wide = Math.min(BAR, Math.max(0.6, slot - gap)), left = (W - slot * n) / 2, least = n > 12 ? 1 : 2;
      const marks = g.values.map((v, i) => ({ tone: g.tones[i], d: rect(left + i * slot + (slot - wide) / 2, v < 0 ? y(0) : y(0) - Math.max(least, y(0) - y(v)), wide, Math.max(least, Math.abs(y(v) - y(0)))) }));
      return <>
        <Fills marks={marks} />
        <Base y={y(0) + (lo < 0 ? 0 : 0.5)} />
        {g.needle !== undefined ? <path className={`ig-needle${g.needleTone === 'signal' ? ' is-signal' : g.needleTone === 'quiet' ? ' is-quiet' : ''}`} {...(g.needleTone === 'signal' ? { 'data-mark': 'signal' } : {})} d={`M${r(g.needle * W)} 0V${H}`} /> : null}
        {g.ring !== undefined ? <><path className="ig-needle" d={`M${r(g.ring * W)} 8V${H}`} /><Ring cx={g.ring * W} cy={4.5} /></> : null}
      </>;
    }
    case 'bars': {
      const n = g.values.length, lo = Math.min(0, ...g.values), hi = Math.max(0, ...g.values);
      const x = scale(lo, hi, lo < 0 ? 1 : 0, W), gap = n > 8 ? 1.2 : n > 4 ? 2 : 5;
      const each = Math.min((H - 2) / n, BAR + gap), top = (H - each * n) / 2;
      const marks = g.values.map((v, i) => ({ tone: g.tones[i], d: rect(Math.min(x(0), x(v)), top + i * each + gap / 2, Math.max(1, Math.abs(x(v) - x(0))), Math.max(1, each - gap)) }));
      return <><Fills marks={marks} /><path className="ig-base" d={`M${r(x(0) + (lo < 0 ? 0 : 0.5))} 0V${H}`} />
        {g.ref !== undefined ? <path className="ig-needle" d={`M${r(x(g.ref))} 0V${H}`} /> : null}</>;
    }
    case 'stack': {
      const n = g.rows.length, full = Math.max(...g.rows.map((row) => row.reduce((a, b) => a + b, 0)), 1e-9), gap = n > 3 ? 2 : 4, each = Math.min(BAR + gap, (H - 2) / n), top = n === 1 ? 2 - gap / 2 : (H - each * n) / 2; // one bar hangs from the top, level with the title's first line
      const marks = g.rows.flatMap((row, i) => {
        let at = 0;
        return row.map((v, k) => { const x0 = (at / full) * W; at += v; const w = (v / full) * W; return { tone: g.tones[k], d: w > 0.4 ? rect(x0 + 0.5, top + i * each + gap / 2, Math.max(0.5, w - 1), each - gap) : '' }; });
      });
      return <Fills marks={marks.filter((m) => m.d)} />;
    }
    case 'units': {
      const rows = Math.ceil(g.total / g.cols), ch = Math.min(W / g.cols, H / rows), cw = ch, left = W - cw * g.cols, top = (H - ch * rows) / 2, pad = Math.min(0.6, cw * 0.12);
      const toneAt = (i: number): GlyphTone | null => { let at = 0; for (const p of g.parts) { at += p.n; if (i < at) return p.tone; } return null; };
      const cells = Array.from({ length: g.total }, (_, i) => ({ lit: toneAt(i), d: rect(left + (i % g.cols) * cw + pad, top + Math.floor(i / g.cols) * ch + pad, cw - pad * 2, ch - pad * 2) }));
      const unlit = cells.filter((c) => !c.lit).map((c) => c.d).join('');
      return <>
        {unlit ? <path className="ig-unlit" data-mark="unlit" data-n={cells.filter((c) => !c.lit).length} d={unlit} /> : null}
        <Fills marks={cells.filter((c) => c.lit).map((c) => ({ tone: c.lit!, d: c.d }))} />
      </>;
    }
    case 'dumbbell': {
      const n = g.rows.length, x = scale(g.min, g.max, g.base ? 1 : 5, W - (g.base ? 1 : 5)), each = (H - 4) / n, rad = n > 5 ? 2.2 : n > 2 ? 3 : 4.5;
      const y = (i: number) => 2 + each * (i + 0.5);
      // A drawing with no reading is quiet throughout; beside one, the filled ends of the other rows are ink.
      const plain = g.rows.every((row) => row.tone === 'quiet');
      return <>
        {g.base ? <path className="ig-base" d={`M0 ${H - 0.5}H${W}M0.5 ${H - 6}V${H}M${W - 0.5} ${H - 6}V${H}`} /> : null}
        <path className="ig-link" d={g.rows.map((row, i) => `M${r(x(row.a))} ${r(y(i))}H${r(x(row.b))}`).join('')} />
        {/* a is the open end, b the filled one; the lit row's b is the reading. */}
        <path className="ig-open" data-mark="open" data-n={n} d={g.rows.map((row, i) => disc(x(row.a), y(i), rad - 0.5)).join('')} />
        <Fills marks={g.rows.map((row, i) => ({ tone: row.tone === 'quiet' && !plain ? 'ink' as GlyphTone : row.tone, d: disc(x(row.b), y(i), rad) }))} />
      </>;
    }
    case 'range': {
      const n = g.rows.length, x = scale(g.min, g.max, 2, W - 2), each = (H - 4) / n, y = (i: number) => 2 + each * (i + 0.5);
      return <>
        {TONES.map((tone) => {
          const d = g.rows.map((row, i) => (row.tone === tone ? `M${r(x(row.lo))} ${r(y(i))}H${r(x(row.hi))}` : '')).join('');
          return d ? <path key={tone} className={`igs-${tone} ig-span`} data-mark={`span-${tone}`} d={d} /> : null;
        })}
        {g.caps ? <path className="ig-tick" data-mark="cap" data-n={n * 2} d={g.rows.map((row, i) => `M${r(x(row.lo))} ${r(y(i) - 7)}V${r(y(i) + 7)}M${r(x(row.hi))} ${r(y(i) - 7)}V${r(y(i) + 7)}`).join('')} /> : null}
        <Fills marks={g.rows.map((row, i) => ({ tone: row.tone, d: disc(x(row.mid), y(i), n > 5 ? 2.2 : n === 1 ? 4 : 3) }))} />
      </>;
    }
    case 'fan': {
      const y = scale(g.y[0], g.y[1], 4, H - 4), x0 = g.from * W, x1 = W - 2.5;
      return <>
        <Base y={y(g.at)} x1={x0} />
        <path className="a-silhouette" d={`M${r(x0)} ${r(y(g.at))}L${r(x1)} ${r(y(g.lo))}V${r(y(g.hi))}Z`} />
        <path className="igs-quiet ig-line" d={`M${r(x0)} ${r(y(g.at))}L${r(x1)} ${r(y(g.mid))}`} />
        <path className={`igs-${g.tone} ig-edge`} data-mark={g.tone} d={`M${r(x1)} ${r(y(g.lo))}V${r(y(g.hi))}`} />
        <path className="ig-ink" d={disc(x0, y(g.at), 2.6)} />
      </>;
    }
    case 'lines': {
      const marked = g.series.some((s) => s.dots || s.points.length === 1), x = scale(g.x[0], g.x[1], marked ? 3 : 1.5, W - (marked ? 3 : 1.5)), y = scale(g.y[0], g.y[1], H - 2, 3);
      const order = [...g.series].sort((a, b) => TONES.indexOf(a.tone) - TONES.indexOf(b.tone));
      return <>
        {g.zero !== undefined ? <Base y={y(g.zero)} /> : null}
        {order.map((s, i) => {
          const pts = s.points.map(([px, py]) => [x(px), y(py)] as [number, number]);
          if (pts.length === 1) return <path key={i} className={`ig-${s.tone}`} data-mark={s.tone} d={disc(pts[0][0], pts[0][1], 2.6)} />;
          return <g key={i}>
            {s.area ? <path className="a-silhouette" d={`${line(pts)}L${r(pts[pts.length - 1][0])} ${H}L${r(pts[0][0])} ${H}Z`} /> : null}
            <path className={`igs-${s.tone} ig-line`} data-mark={s.tone} data-n={pts.length} d={line(pts)} />
            {s.dots ? <path className={`ig-${s.tone}`} data-mark="dot" data-n={pts.length} d={pts.map(([cx, cy]) => disc(cx, cy, 2.6)).join('')} /> : null}
          </g>;
        })}
        {g.ticks ? <><path className="ig-tick" data-mark="tick" data-n={g.ticks.length} d={g.ticks.map((t) => `M${r(x(t))} ${H - 7}V${H}`).join('')} /><Base /></> : null}
      </>;
    }
    case 'dots': {
      const n = g.rows.length, x = scale(g.min, g.max, 4, W - 4), each = (H - 4) / n, y = (i: number) => 1 + each * (i + 0.5);
      // The largest dots that fit without touching: rows share one size.
      const size = [3.2, 2.6, 2.1, 1.6].find((rad) => g.rows.every((row) => swarm(row.map((d) => x(d.v)), rad, each / 2) !== null)) ?? 1.6;
      return <>
        <Base />
        {g.ref !== undefined ? <path className="ig-needle is-quiet" d={`M${r(x(g.ref))} 1V${H - 1}`} /> : null}
        <Fills marks={g.rows.flatMap((row, i) => {
          const off = swarm(row.map((d) => x(d.v)), size, each / 2) ?? row.map(() => 0);
          return row.map((d, k) => ({ tone: d.tone, d: disc(x(d.v), y(i) + off[k], size) }));
        })} />
      </>;
    }
    case 'points': {
      const x = scale(g.x[0], g.x[1], 4, W - 4), y = scale(g.y[0], g.y[1], H - 5, 4);
      return <><Fills marks={g.points.map((p) => ({ tone: p.tone, d: disc(x(p.x), y(p.y), 2.4) }))} /><Base /></>;
    }
    case 'cells': {
      const rows = g.cells.length, cols = Math.max(...g.cells.map((row) => row.length)), cw = W / cols, ch = H / rows;
      const level = (v: number) => Math.max(0, Math.min(1, (v - g.domain[0]) / (g.domain[1] - g.domain[0] || 1)));
      const lit = (i: number, j: number) => g.lit.some(([a, b]) => a === i && b === j);
      return <>{g.cells.flatMap((row, i) => row.map((v, j) => (v === null ? null : (
        <rect key={`${i}-${j}`} className={lit(i, j) ? 'ig-signal' : 'ig-cell'} data-mark={lit(i, j) ? 'signal' : 'cell'} x={r(j * cw + 0.75)} y={r(i * ch + 0.75)} width={r(cw - 1.5)} height={r(ch - 1.5)}
          style={lit(i, j) ? undefined : { fillOpacity: r(0.14 + 0.86 * level(v)) }} />
      ))))}</>;
    }
    case 'pyramid': {
      const n = g.rows.length, each = (H - 2) / n, mid = W / 2, half = W / 2 - 1.5, gap = n > 6 ? 1.2 : 2;
      const marks = g.rows.flatMap((row, i) => [
        { tone: row.toneLeft, d: rect(mid - 1 - (row.left / g.max) * half, 1 + i * each + gap / 2, Math.max(0.6, (row.left / g.max) * half), each - gap) },
        { tone: row.toneRight, d: rect(mid + 1, 1 + i * each + gap / 2, Math.max(0.6, (row.right / g.max) * half), each - gap) },
      ]);
      return <Fills marks={marks} />;
    }
    case 'band':
      return <>
        <rect className="ig-strap" x="0.75" y="13" width={W - 1.5} height="22" rx="2" />
        <path className="ig-tick" data-mark="tick" data-n={g.cuts.length} d={g.cuts.map((c) => `M${r(c * W)} 13V35`).join('')} />
        <Ring cx={g.ring * W} cy={24} />
      </>;
    case 'ticks': {
      const x = scale(g.min, g.max, 1, W - 1);
      return <><path className="ig-tick" data-mark="tick" data-n={g.at.length} d={g.at.map((t) => `M${r(x(t))} 16V${H - 1}`).join('')} /><Base /></>;
    }
  }
}

export default function IndexGlyph({ glyph }: { glyph: Glyph }) {
  return <svg className="iglyph" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" focusable="false" data-glyph={glyph.kind}>{draw(glyph)}</svg>;
}
