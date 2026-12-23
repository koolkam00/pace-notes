import ChartFrame from '@/components/viz/ChartFrame';
import Axis from '@/components/viz/Axis';
import Plot, { Baseline } from '@/components/viz/Plot';
import Scrubber from '@/components/viz/Scrubber.client';
import { AxisTitle } from '@/components/viz/FrameHead';
import Annotation from '@/components/viz/Annotation';
import { fitClass, keepClearOf, placeLabels, REF_WIDTH, textWidth, widthClass, type LabelItem, type PlacedLabel } from '@/components/viz/labels';

/** The narrowest plot a course chart is drawn at (a 195 px screen, 200% zoom). */
const NARROW = 160;
import { extent, linear, linePath, pc, yScale } from '@/components/viz/scale';
import { yearPad, yearTicks } from '@/components/viz/YearStrip';

/**
 * The median finish, edition by edition (the redesign spec, section 7.10 "#finish-times"): a dot per edition on a
 * time-scaled axis, joined only across consecutive years, so a year with no edition leaves the line broken (no band,
 * which would read as a highlight); the needle steps across it. (Until December 23, 2026 that year also had a faint tick
 * rising from the axis beside the year ticks under it, which nothing explained; review round 4.) The y scale spans at least 20 minutes,
 * centred on the editions, so a few seconds never draw as a climb or a drop (a steady course draws flat), and two to
 * four round-minute gridlines bracket the editions, one at or below the quickest and one at or above the slowest, each
 * labelled above its own line at the plot's left edge (hidden, never moved, where it would meet a mark).
 * The edition the sentence accents (`reading`) is signal and unlabelled, since the readout opens on it and names it. Where
 * the sentence accents no edition nothing is orange but the reading it does state, and the edition read out wears the
 * open ink ring, as every selection does (December 23, 2026, review round 4: until then whichever edition the readout
 * opened on was orange, a selection in the reading's colour). A sentence that sets the first editions against the last
 * has both averages drawn (`averages`): a bar across each set's years at its average, the first in ink and the last in
 * signal, each labelled with its time on its outer side (its inner, where that is nearer), over the editions in grey. The other edition the sentence names is labelled in one format, on a leader where
 * the editions crowd it, and hides while the needle sits on it. Scrub the years: each edition's median and finishes.
 */
/** The average of a set of editions, drawn as a bar across their years ("Last three: 3:35"). */
export type EditionAverage = { from: number; to: number; seconds: number; text: string; reading?: boolean };
export type EditionPoint = { year: number; seconds: number; display: string; side: string };

/** The fewest minutes the y scale spans. */
const MIN_SPAN_S = 20 * 60;
/** Gridline steps, in minutes: the first whose lines bracket the editions in four lines or fewer. */
const GRID_STEPS = [5, 10, 15, 30, 60];
/** The most gridlines a step may draw to bracket the editions. */
const MAX_LINES = 4;
/** The px the gridlines' labels take at the plot's left ("4:00"). */
const GRID_GUTTER = 44;
const hm = (seconds: number) => { const m = Math.round(seconds / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

export default function EditionLine({ points, selected, reading, averages = [], from, label, sideLabel, height = 170, heightMd = 220, axisTitle }: {
  points: EditionPoint[]; selected: number; /** The edition the sentence accents, in signal; none, no edition is. */ reading?: number; averages?: EditionAverage[]; from?: number; label: string; sideLabel: string; height?: number; heightMd?: number;
  /** The value axis's title in words, above the plot ("Median finish, each edition"). */
  axisTitle?: string;
}) {
  const sorted = [...points].sort((a, b) => a.year - b.year);
  const first = sorted[0].year, last = sorted[sorted.length - 1].year;
  const pad = yearPad(first, last);
  // The gridlines' labels sit in a gutter at the plot's left (at the reference width), as the year strip's do, so every
  // line is labelled and no edition stands in a label (December 19, 2026: a label that met a mark was hidden, which left
  // the scale reading "4:00, a bare line, 3:30, 3:15"; the site-ten review, round 1).
  const gutter = GRID_GUTTER / REF_WIDTH;
  const padLeft = Math.max(pad, (gutter * (last - first + pad)) / (1 - gutter));
  const x = linear([first - padLeft, last + pad]);
  const [lo, hi] = extent(sorted.map((p) => p.seconds));
  // The gridlines: the first step whose round lines from at or below the quickest median to at or above the slowest
  // number four or fewer; at least two, so the slope has a scale to be read against.
  const step = (GRID_STEPS.find((m) => (Math.ceil(hi / (m * 60)) - Math.floor(lo / (m * 60))) + 1 <= MAX_LINES) ?? 60) * 60;
  const g0 = Math.floor(lo / step) * step;
  const g1 = Math.max(Math.ceil(hi / step) * step, g0 + step);
  const lines = Array.from({ length: Math.round((g1 - g0) / step) + 1 }, (_, k) => g0 + k * step);
  // At least 20 minutes, centred on the editions, and always the bracketing lines.
  const half = Math.max(MIN_SPAN_S, (hi - lo) * 1.35) / 2;
  const mid = (lo + hi) / 2;
  // The top line's label sits above it inside the plot: at least 17 px of room over the highest line.
  const y = yScale(Math.min(mid - half, g0), Math.max(mid + half, g1), { top: Math.max(0.1, (averages.length ? 28 : 17) / height), bottom: Math.max(0.1, averages.length ? 28 / height : 0) });
  const sel = Math.max(0, sorted.findIndex((p) => p.year === selected));
  const start = from !== undefined ? sorted.findIndex((p) => p.year === from) : -1;
  // Runs of consecutive years, joined; the years between runs are gaps.
  const runs: EditionPoint[][] = [];
  for (const p of sorted) {
    const run = runs[runs.length - 1];
    if (run && p.year === run[run.length - 1].year + 1) run.push(p); else runs.push([p]);
  }
  // The editions are the scrub points: the needle steps across a year with no edition (round 6: a stop there read out
  // an empty value in the middle of the chart).
  const years = sorted.map((p) => p.year);
  const byYear = new Map(sorted.map((p) => [p.year, p]));
  const scrubOf = (year: number) => years.indexOf(year);
  const dots = sorted.map((p) => ({ x: x(p.year), y: y(p.seconds), r: 5 }));
  // The joined runs as points sampled along each segment (plot fractions), for every label to keep clear of.
  const along = runs.flatMap((r) => r.slice(1).flatMap((p, i) => {
    const a = r[i];
    return Array.from({ length: 13 }, (_, k) => ({ x: x(a.year) + ((x(p.year) - x(a.year)) * k) / 12, y: y(a.seconds) + ((y(p.seconds) - y(a.seconds)) * k) / 12, r: 2 }));
  }));
  // The edition the sentence starts from is labelled first (the sentence names it): clear of the dots, of the line and
  // of the needle at the selected edition.
  const needle = { x0: x(sorted[sel].year), x1: x(sorted[sel].year), y0: 0, y1: 1, pad: 4 };
  // The label at its dot, or lifted above every dot and the line within its width on a leader down to its dot (among
  // many editions, where the space beside the dot is taken).
  const fromItem = (text: string, lift: boolean): LabelItem => {
    const px = x(sorted[start].year), own = y(sorted[start].seconds);
    const half = (textWidth(text, 13) + 8) / REF_WIDTH;
    const top = lift ? Math.min(own, ...[...dots, ...along].filter((d) => Math.abs(d.x - px) < half).map((d) => d.y - 6 / height)) : own;
    return { id: 'from', text, x: px, y: top, priority: 3, size: 13, gap: 10, ...(lift ? { prefer: 'above' as const } : {}) };
  };
  // The line is avoided along its length, not by its segments' boxes, so a label may sit in the open corner beside a
  // diagonal. The label beside its dot first, else lifted on a leader: one format, never cut to the year alone.
  let placed: PlacedLabel[] = [];
  let lifted = false;
  if (start >= 0 && start !== sel) {
    const full = `${sorted[start].year} · ${sorted[start].display}`;
    for (const lift of [false, true]) {
      placed = placeLabels([fromItem(full, lift)], { height, avoid: [...dots, ...along], boxes: [needle] }).map((l) => ({ ...l, at: scrubOf(sorted[start].year) }));
      lifted = lift;
      if (placed.every((l) => l.minWidth !== null)) break;
    }
  }
  // Each average's label on the outer side of its bar (over the higher one, under the lower), clear of every edition and of
  // the line within its width; the first starts at its bar's left end, the last ends short of the needle at its right.
  const AVG = 13;
  averages.forEach((a, k) => {
    let up = averages.every((o) => o.seconds <= a.seconds);
    const end = k > 0;
    const w = (textWidth(a.text, AVG) + 4) / REF_WIDTH, off = end ? -9 : 0;
    const x1 = end ? x(a.to) + off / REF_WIDTH : x(a.from) + w, x0 = x1 - w;
    const near = [...dots, ...along].filter((d) => d.x > x0 - 6 / REF_WIDTH && d.x < x1 + 6 / REF_WIDTH).map((d) => d.y + ((up ? -1 : 1) * d.r) / height);
    const over = Math.min(y(a.seconds), ...near), under = Math.max(y(a.seconds), ...near);
    // The inner side where it is 12 px nearer the bar and the scale has the room (Chicago's 2008 stood between them).
    if (!up && (under - y(a.seconds) - (y(a.seconds) - over)) * height > 12) up = true;
    else if (up && (y(a.seconds) - over - (under - y(a.seconds))) * height > 12 && (1 - under) * height > 24) up = false;
    const edge = up ? over : under;
    placed.push({ id: `avg${k}`, text: a.text, x: end ? x(a.to) : x(a.from), y: edge, dx: off, dy: up ? -8 : 8 + AVG * 0.78, anchor: end ? 'end' : 'start', priority: 3, size: AVG, tone: a.reading ? 'signal' : 'ink', minWidth: 0 });
  });
  // The edition's label as the gridline labels keep clear of it: its rows (plot fractions) and its left edge at any plot
  // width (its anchor moves with the plot, its offset and text keep their pixels). Wide margins either side, so a
  // gridline's label never reads as part of this one on the same baseline.
  const MARGIN = 16;
  const taken = placed.filter((l) => l.minWidth !== null).map((l) => {
    const w = textWidth(l.text, l.size ?? 14);
    const off = l.dx - (l.anchor === 'middle' ? w / 2 : l.anchor === 'end' ? w : 0);
    const base = l.y * height + l.dy;
    return { fx: l.x, off, w, y0: (base - 15) / height, y1: (base + 6) / height };
  });
  // Each bracketing line is labelled above itself, never below (a label under its line reads as the band below's), at
  // one fixed place: the plot's left edge, inside the plot, as the elevation and shape charts label theirs (round 6:
  // labels at the right end, mid-plot or beside the needle read as a ragged scale, and London's "4:30" beside the needle
  // read as its label). Since December 19, 2026 that edge is a gutter no edition stands in (above), so the labels never
  // take the right edge. A label that would meet a mark, the edition's label or the resting
  // needle is never moved: it hides below the plot width at which it clears them (a width class), and where it clears
  // them at no width its line is drawn unlabelled.
  const marks = [...dots, ...along];
  // A thing at plot fraction fx, r px either side, clears a label wpx wide at the edge from this plot width up.
  const clearFrom = (fx: number, r: number, wpx: number) => { const room = fx; return room > 0 ? (wpx + r) / room : Infinity; };
  const grid = lines.map((v) => {
    const text = hm(v);
    const wpx = textWidth(text, 12, 500) + 6;
    const fy = y(v);
    const top = fy - 14 / height, bottom = fy - 3 / height;
    let need = clearFrom(needle.x0, 8, wpx);
    for (const m of marks) if (m.y + m.r / height > top && m.y - m.r / height < bottom) need = Math.max(need, clearFrom(m.x, m.r, wpx));
    // The edition's label on the same rows, where it does not clear this label at the reference plot: the plot width
    // from which its box, with the margins, does. Near the edge it moves away slowly as the plot widens, so the width
    // just past the reference is not enough (merge of round 6: Valencia's "2021 · 3:39" over its "3:40" at 390 px);
    // where it is never clear, the line is drawn unlabelled. Below the reference the edition's label gives way instead
    // (keepClearOf, below).
    for (const t of taken) {
      if (!(t.y0 < bottom && top < t.y1)) continue;
      // off + fx·W − MARGIN ≥ wpx.
      const [gap, rate] = [wpx + MARGIN - t.off, t.fx];
      const from = gap <= 0 ? 0 : rate > 0 ? gap / rate : Infinity;
      if (from > REF_WIDTH) need = Math.max(need, from);
    }
    const cls = need <= NARROW ? '' : Number.isFinite(need) ? fitClass(Math.ceil(need)) : 'w-never';
    return { y: fy, label: text, cls, hidden: cls === 'w-never' };
  });
  // Below the reference width (200% zoom) a gridline's label keeps its pixels at the plot's edge while the edition's label
  // moves in with the plot: the edition's label hides where it would meet one (its leader with it), and the readout and
  // the Values table keep it (Frankfurt at 195 px, round 4 merge).
  for (const g of grid.filter((g) => !g.hidden)) {
    const w = textWidth(g.label, 12, 500) + 6;
    keepClearOf(placed, (width) => ({ x0: 0, x1: w, y0: g.y * height - 14, y1: g.y * height - 3 }), height);
  }
  // A label a gridline runs through breaks the line under it (a knockout halo), so the line never crosses the text.
  placed = placed.map((l) => {
    if (l.minWidth === null) return l;
    const size = l.size ?? 14, base = l.y * height + l.dy;
    return grid.some((g) => base - size * 0.78 - 2 <= g.y * height && g.y * height <= base + size * 0.22 + 2) ? { ...l, knockout: true } : l;
  });
  const plot = (
    <Plot paths={runs.filter((r) => r.length > 1).map((r) => <path key={r[0].year} className={averages.length ? 'l-quiet' : 'l-ink2'} d={linePath(r.map((p) => [x(p.year), y(p.seconds)]))} />)}>
      <g className="viz-grid">
        {grid.map((g) => (
          <g key={g.label}>
            <rect className="grid-line" x="0" y={pc(g.y)} width="100%" height="1" />
            {g.hidden ? null : <text className={`tick grid-label${g.cls ? ` ${g.cls}` : ''}`} x="0" y={pc(g.y)} dy={-5}>{g.label}</text>}
          </g>
        ))}
      </g>
      {sorted.map((p) => <circle key={p.year} className={p.year === reading ? 'm-signal is-reading' : averages.length ? 'm-context' : 'm-ink'} cx={pc(x(p.year))} cy={pc(y(p.seconds))} r={p.year === reading ? 5.5 : 4} />)}
      {averages.map((a) => <rect key={a.from} className={`average-bar ${a.reading ? 'm-signal' : 'm-ink'}`} data-years={`${a.from}-${a.to}`} x={pc(x(a.from))} width={pc(x(a.to) - x(a.from))} height={3} transform="translate(0 -1.5)" y={pc(y(a.seconds))} />)}
      {lifted ? placed.filter((l) => l.id === 'from' && l.minWidth !== null && l.dy < 0).map((l) => {
        const from = l.y + (l.dy + 3) / height, to = y(sorted[start].seconds) - 6 / height;
        return to - from > 4 / height ? <rect key="leader" className={['leader', widthClass(l.minWidth)].filter(Boolean).join(' ')} data-scrub-i={l.at} x={pc(l.x)} width={1} transform="translate(-0.5 0)" y={pc(from)} height={pc(to - from)} /> : null;
      }) : null}
      <Annotation labels={placed} />
      <Baseline />
    </Plot>
  );
  const axis = <Axis centred ticks={yearTicks(first, last).map((yr) => ({ x: x(yr), label: String(yr) }))} />;
  const scrub = {
    // The open ring on the edition read out: always where the sentence accents none, else once the needle leaves the accent.
    dot: sorted.map((p) => y(p.seconds)),
    x: years.map((yr) => x(yr)), keys: years.map((yr) => String(yr)), values: years.map((yr) => byYear.get(yr)?.display ?? '—'),
    // The number first, as every readout says it ("28,702 finishes with all splits").
    side: [{ label: sideLabel, values: years.map((yr) => byYear.get(yr)?.side ?? '—'), after: ` ${sideLabel}` }],
  };
  const detents = [...new Set([sel, ...(start >= 0 ? [start] : [])])].map((i) => scrubOf(sorted[i].year));
  return (
    <ChartFrame className={`edition-line${reading === undefined ? ' is-ringed' : ''}`} label={label} height={height} heightMd={heightMd}
      scrub={<Scrubber points={scrub} initial={scrubOf(sorted[sel].year)} detents={detents} label={label} axis={axis} stepName="edition" title={axisTitle ? <AxisTitle>{axisTitle}</AxisTitle> : undefined}>{plot}</Scrubber>}
    />
  );
}
