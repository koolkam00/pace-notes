import type { ReactNode } from 'react';
import ChartFrame from './ChartFrame';
import Axis from './Axis';
import Plot, { Baseline } from './Plot';
import Scrubber from './Scrubber.client';
import { AxisTitle } from './FrameHead';
import Annotation from './Annotation';
import { placeLabels, widthClass, REF_WIDTH, textWidth, type LabelItem, type PlacedLabel } from './labels';
import { extent, linear, pc } from './scale';

/**
 * A dot strip (the redesign spec, section 3.6): one 10 px dot per item along a value axis, ranked by value, never A to
 * Z. Dots that would touch stack upward. The subject is signal and named by the readout; the extremes are labelled;
 * items with too few editions are hollow; the rest quiet. Tap a dot (the nearest wins) to read it out: the chosen dot
 * becomes an open ink ring (paper fill, 2.5 px ink line; the site-ten spec, section 0.2: an open ring is you, or what
 * you selected), the subject at home staying the signal. Until December 19, 2026 the chosen dot filled with ink. The strip opens on the
 * subject, or, with `prompt` (where the heading already says the subject's value), on nothing: the readout holds the
 * prompt until a dot is picked, and the key names the subject's dot (unless `labelSubject` names it on the dot).
 *
 * Extremes come only from filled items (spec section 3.10: a cross-course extreme needs three or more editions), so an
 * under-sampled hollow dot is never named as the fastest or slowest. Headlines take them from `stripExtremes`.
 */
export type StripItem = { id: string; label: string; value: number; display: string; detail?: string; hollow?: boolean; subject?: boolean };

/** The lowest and highest filled (well-sampled) items: the only ones a headline or a label may call extremes. */
export function stripExtremes<T extends Pick<StripItem, 'value' | 'hollow'>>(items: T[]): [T, T] | null {
  const solid = items.filter((s) => !s.hollow);
  if (!solid.length) return null;
  return [solid.reduce((a, b) => (b.value < a.value ? b : a)), solid.reduce((a, b) => (b.value > a.value ? b : a))];
}

const R = 5;
const STEP = 11;
/** The pick ring's reach round the dot it opens on (20 px across, plus its 2 px line). */
const RING = 12;

/** Where `named` labels are placed: a plot this wide (they hide on narrower ones, and below a 900 px screen). */
const WIDE = 720;

export default function DotStrip({ items, domain, ticks, label, readoutKey, readoutUnit, values, labelExtremes = true, keyLabels, prompt, labelSubject = false, subjectOnTop = false, hint, named, mdScale = 1, axisTitle, headroom = 44, keepEnds = false, lesser = 'hollow', lesserLabel }: {
  items: StripItem[]; domain?: [number, number]; ticks: { value: number; label: string }[]; label: string;
  /** The value axis's title in words, above the plot. */
  axisTitle?: ReactNode;
  /** Px kept over the tallest stack for the labels (44 by default; a strip that names only its two ends needs 28). */
  headroom?: number;
  /** The two ends keep their names while the pick ring stands on them, so the strip never opens with one end named and
   *  the other, the ringed one, bare (/finish-times; the readout names the ringed dot as well). */
  keepEnds?: boolean;
  /** How an item with too few editions (`hollow`) is drawn: a hollow dot, or (`small`) a smaller quiet dot, where an
   *  open ring must stay the reader's own mark (the course pages; the site-ten spec, section 0.2). */
  lesser?: 'hollow' | 'small';
  /** What the lesser dots have in common ("fewer than three years"), said on the one of them with the most room, in place
   *  of a key; at the widths where none has room, one line under the strip says it ("Small dots: fewer than three years"). */
  lesserLabel?: string;
  /** Name the subject on its dot too, extreme or not (it then never hides under the pick ring). */
  labelSubject?: boolean;
  /**
   * Stack the subject last, on top of its neighbours, so its label's leader never runs through another dot (a strip that
   * opens on a prompt has no ring to keep room for under it; the course pages, WP9 round 4).
   */
  subjectOnTop?: boolean;
  /** A quiet line under the strip saying it can be tapped ("Tap a dot to read its course"). */
  hint?: ReactNode;
  /**
   * From a 900 px screen: the strip is `mdScale` times taller (the stacks keep their shape; page CSS may grow the dots
   * to 7 px), and the `named` items (ids) carry quiet labels on leaders where the plot is 720 px or wider, so a reader
   * finds the items they know before tapping. They are placed for that height and width and hide on anything smaller
   * (Values keeps every item).
   */
  named?: string[]; mdScale?: number;
  /** The key's words when some dots are hollow ("Three or more editions", "Fewer editions"); without `filled`, the
   * key names the hollow dots only. */
  keyLabels?: { filled?: string; hollow: string };
  /** The readout's words until a dot is picked ("Choose a dot to see its course"); the key then names the subject. */
  prompt?: string;
  /** What each item's detail counts ("Finishes": "41,200 finishes"), and what its value is ("median finish"). */
  readoutKey?: string; readoutUnit?: string; values?: ReactNode; labelExtremes?: boolean;
}) {
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const x = linear(domain ?? extent(sorted.map((s) => s.value)));
  // Stack at the reference width: each dot takes the lowest level with no neighbour within a dot's width. The subject
  // goes first, on the axis, and keeps the room of the ring it opens with (12 px round it), so no neighbour sits under
  // the ring; the rest stack above it.
  const levels: number[] = new Array(sorted.length).fill(0);
  const placed: { px: number; level: number; subject: boolean }[] = [];
  const order = sorted.map((s, i) => i).sort((a, b) => (subjectOnTop ? -1 : 1) * (Number(!!sorted[b].subject) - Number(!!sorted[a].subject)) || a - b);
  for (const i of order) {
    const s = sorted[i];
    const px = x(s.value) * REF_WIDTH;
    let level = 0;
    // Clear of every dot on its own level, and of the subject's ring at any level (by the distance between centres).
    const clash = (lv: number) => placed.some((p) => (p.level === lv && Math.abs(p.px - px) < R * 2 + 1)
      || (p.subject && !subjectOnTop && Math.hypot(p.px - px, (lv - p.level) * STEP) < RING + R + 1));
    while (clash(level)) level++;
    placed.push({ px, level, subject: !!s.subject });
    levels[i] = level;
  }
  const top = Math.max(0, ...levels);
  const height = headroom + (top + 1) * STEP + 8;
  const base = 1 - 10 / height;
  const yOf = (level: number) => base - (level * STEP) / height;
  const subject = sorted.findIndex((s) => s.subject);
  const ends = labelExtremes ? stripExtremes(sorted) : null;
  // The readout above the plot names the dot the strip opens on (the subject, else the lowest), and the ring sits on it,
  // so that dot carries no label of its own: the labels name the extremes it is not. With a prompt the strip opens on
  // nothing, so both extremes carry their labels, in one treatment. labelSubject names the subject too, extreme or not.
  const opened = prompt ? -1 : Math.max(0, subject);
  const labelled = new Set<number>([...(ends ? ends.map((e) => sorted.indexOf(e)) : []), ...(labelSubject && subject >= 0 ? [subject] : [])].filter((i) => keepEnds || i !== opened || (labelSubject && i === subject)));
  const pxOf = (i: number) => x(sorted[i].value) * REF_WIDTH;
  // The subject's own label wins: an extreme within one label's width of it is left to the readout, so neither label's
  // leader climbs through the other (critic round 5: Hamburg's leader ran through "Valencia" beside it).
  if (labelSubject && subject >= 0) {
    for (const i of [...labelled]) {
      if (i === subject) continue;
      const reach = Math.max(textWidth(sorted[i].label, 13), textWidth(sorted[subject].label, 14)) + 8;
      if (Math.abs(pxOf(i) - pxOf(subject)) < reach) labelled.delete(i);
    }
  }
  let lesserAt: { i: number; y: number; anchor: 'middle' | 'start' | 'end'; cls: string; level: number } | null = null;
  // A label rises above the tallest stack under its own width (at the narrowest phone), on a leader down to its dot
  // when it had to climb, so a stacked neighbour never hides it.
  const lift = (i: number) => {
    const reach = textWidth(sorted[i].label, 13) + 6;
    return Math.max(levels[i], ...placed.filter((p) => Math.abs(p.px - pxOf(i)) < reach).map((p) => p.level));
  };
  // A label hides while the pick ring is on its dot (Scrubber's is-under): the readout names it then.
  // The subject's own label (labelSubject) stands clear of the pick ring it opens with and never hides under it.
  // Every signal dot's label is in the signal (a strip may mark both ends a heading names); the opening one is first.
  const lab: LabelItem[] = [...labelled].map((i) => ({ id: String(i), text: sorted[i].label, x: x(sorted[i].value), y: yOf(lift(i)), priority: i === subject ? 3 : sorted[i].subject ? 2 : 1, tone: sorted[i].subject ? 'signal' : 'ink', size: i === subject ? 14 : 13, gap: i === subject ? RING + 2 : keepEnds ? 12 : 10, prefer: 'above' as const, ...((i === subject && labelSubject) || keepEnds ? {} : { at: i }) }));
  const avoid = sorted.map((s, i) => ({ x: x(s.value), y: yOf(levels[i]), r: R }));
  const labels = placeLabels(lab, { height, avoid });
  // The lesser dots' own words: each such dot is tried, at the narrowest width that has room for them over the stacks
  // under their span, clear of the names and of the names' leaders. They never displace a name.
  if (lesserLabel) {
    const w = textWidth(lesserLabel, 12, 500) + 6;
    search: for (const W of [288, 320, 600]) for (const [i, s] of sorted.entries()) {
      if (!s.hollow || s.subject || labelled.has(i)) continue;
      const at = x(s.value) * W;
      for (const anchor of ['middle', 'start', 'end'] as const) {
        const x0 = anchor === 'middle' ? at - w / 2 : anchor === 'start' ? at - 5 : at + 5 - w, x1 = x0 + w;
        if (x0 < 0 || x1 > W) continue;
        if ([...labelled].some((l) => { const c = x(sorted[l].value) * W, half = textWidth(sorted[l].label, l === subject ? 14 : 13) / 2 + 6; return c + half > x0 && c - half < x1; })) continue;
        const level = Math.max(...sorted.map((o, n) => (x(o.value) * W > x0 - R && x(o.value) * W < x1 + R ? levels[n] : 0)));
        const y = base * height - level * STEP - 10;
        if (y < 12) continue;
        lesserAt = { i, y: y / height, anchor, cls: W === 288 ? 'w240' : `w${W}`, level };
        break search;
      }
    }
  }
  // A leader goes with its label: none for a label the placement dropped, and hidden at the widths its label hides at
  // (a leader left under another dot's label read as pointing at that dot; WP9 round 4).
  const shownAt = (i: number) => labels.find((l) => l.id === String(i))?.minWidth ?? null;
  const leaders = [...labelled].filter((i) => lift(i) > levels[i] && shownAt(i) !== null).map((i) => ({ i, cls: widthClass(shownAt(i)), y0: yOf(lift(i)) - (R + 2) / height, y1: yOf(levels[i]) - (R + 2) / height }));
  const heightMd = Math.round(height * mdScale);
  // Greedy placement depends on the order: the labels are placed left to right and right to left, and the pass that
  // names more of them is kept.
  const wide = named?.length ? [placeNamed(named, 1), placeNamed(named, -1)].reduce((a, b) => (b.length > a.length ? b : a)) : [];
  /**
   * The named labels at the wide plot (WIDE px by heightMd): each above the dots under its own width, centred on its
   * leader or slid along it, one 15 px row up at a time until it is clear of the labels and leaders already there; one
   * that finds no room is left out. The dots are kept 8 px round, the largest page CSS draws them.
   */
  function placeNamed(ids: string[], dir: 1 | -1) {
    const W = WIDE, H = heightMd, size = 13, ROW = 15;
    const px = sorted.map((s, i) => ({ x: x(s.value) * W, y: yOf(levels[i]) * H }));
    const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const taken: Box[] = [
      ...labels.filter((l) => l.minWidth !== null).map((l) => labelBox(l, W, H, 2)),
      ...leaders.map((l) => ({ x0: px[l.i].x - 2, x1: px[l.i].x + 2, y0: l.y0 * H, y1: l.y1 * H })),
    ];
    const out: { i: number; label: PlacedLabel; y0: number; y1: number }[] = [];
    const want = sorted.map((_, j) => j).filter((j) => ids.includes(sorted[j].id) && !labelled.has(j) && j !== subject).sort((a, b) => dir * (a - b));
    for (const i of want) {
      const w = textWidth(sorted[i].label, size, 500);
      // Centred over its leader first, then slid a quarter or more of its width either way (the leader still under it);
      // first clear of the named dots still to come, whose leaders will rise there, then anywhere.
      const spots = [0, 0.25, -0.25, 0.4, -0.4].map((k) => Math.min(Math.max(px[i].x - w / 2 + k * w, 0), W - w));
      const later = want.slice(want.indexOf(i) + 1).map((j) => px[j].x);
      let done = false;
      for (const strict of [true, false]) {
        for (let row = 0; row < 8 && !done; row++) {
          for (const x0 of spots) {
            if (strict && later.some((lx) => lx > x0 - 6 && lx < x0 + w + 6)) continue;
            const under = px.filter((d) => d.x + 8 > x0 - 2 && d.x - 8 < x0 + w + 2);
            const base = Math.min(...under.map((d) => d.y)) - 8 - 6 - row * ROW;
            const box = { x0: x0 - 3, x1: x0 + w + 3, y0: base - size * 0.78 - 2, y1: base + size * 0.22 + 2 };
            const lead = { x0: px[i].x - 2, x1: px[i].x + 2, y0: base + 3, y1: px[i].y - 8 };
            if (box.y0 < 0 || taken.some((b) => hit(b, box) || hit(b, lead))) continue;
            taken.push(box, lead);
            out.push({ i, y0: (base + 3) / H, y1: (px[i].y - 8) / H, label: { id: `n${i}`, text: sorted[i].label, x: x(sorted[i].value), y: yOf(levels[i]), dx: x0 - px[i].x, dy: base - px[i].y, anchor: 'start', priority: 0, size, tone: 'quiet', at: i, minWidth: WIDE } });
            done = true;
            break;
          }
        }
        if (done) break;
      }
    }
    return out;
  }
  const plot = (
    <Plot>
      {/* The axis rule runs under the dots (the plot's foot), one unbroken line: through their centres, where it ran
          until December 19, 2026, each dot's halo of the page cut it into dashes. */}
      <Baseline />
      {/* The subject's own label never hides under the pick ring it opens with (labelSubject), nor does its leader. */}
      {leaders.map((l) => <rect key={`ld${l.i}`} className={`leader ${l.cls}`.trim()} data-scrub-i={labelSubject && l.i === subject ? undefined : l.i} x={pc(x(sorted[l.i].value))} width={1} transform="translate(-0.5 0)" y={pc(l.y0)} height={pc(Math.max(0, l.y1 - l.y0))} />)}
      {wide.map((n) => <rect key={`nl${n.i}`} className="leader w720 md-only" data-scrub-i={n.i} x={pc(x(sorted[n.i].value))} width={1} transform="translate(-0.5 0)" y={pc(n.y0)} height={pc(Math.max(0, n.y1 - n.y0))} />)}
      {sorted.map((s, i) => (
        <circle key={s.id} className={s.subject ? 'm-signal' : s.hollow ? (lesser === 'small' ? 'm-context is-lesser' : 'm-hollow') : 'm-context'} cx={pc(x(s.value))} cy={pc(yOf(levels[i]))} r={s.hollow && !s.subject && lesser === 'small' ? 3.5 : R} />
      ))}
      <Annotation labels={labels} />
      {lesserAt && lesserAt.level > levels[lesserAt.i] ? <rect className={`leader ${lesserAt.cls}`} x={pc(x(sorted[lesserAt.i].value))} width={1} transform="translate(-0.5 0)" y={pc(lesserAt.y + 4 / height)} height={pc(Math.max(0, yOf(levels[lesserAt.i]) - lesserAt.y - 10 / height))} /> : null}
      {lesserAt ? <text className={`viz-label is-quiet is-sm strip-lesser ${lesserAt.cls}`} x={pc(x(sorted[lesserAt.i].value))} y={pc(lesserAt.y)} dx={lesserAt.anchor === 'start' ? -5 : lesserAt.anchor === 'end' ? 5 : 0} textAnchor={lesserAt.anchor}>{lesserLabel}</text> : null}
      {wide.length ? <g className="md-only"><Annotation labels={wide.map((n) => n.label)} /></g> : null}
    </Plot>
  );
  const points = {
    x: sorted.map((s) => x(s.value)),
    y: sorted.map((_, i) => yOf(levels[i])),
    keys: sorted.map((s) => s.label),
    values: sorted.map((s) => s.display), unit: readoutUnit,
    side: readoutKey ? [{ label: readoutKey, values: sorted.map((s) => s.detail ?? ''), after: ` ${readoutKey.toLowerCase()}` }] : undefined,
  };
  // Where the lesser dots' own label has no room (or only from 600 px), a line under the strip says what they are.
  const lesserNote = lesserLabel && lesserAt?.cls !== 'w240' && lesserAt?.cls !== 'w320' && sorted.some((s) => s.hollow && !s.subject)
    ? <span className={`strip-note${lesserAt ? ' to-600' : ''}`}>Small dots: {lesserLabel}</span> : null;
  const axis = <Axis ticks={ticks.map((t) => ({ x: x(t.value), label: t.label }))} />;
  return (
    <ChartFrame className={`dot-strip${subject >= 0 ? ' has-subject' : ''}`} label={label} height={height} heightMd={heightMd}
      scrub={<Scrubber mode="pick" points={points} initial={Math.max(0, subject)} label={label} axis={axis} prompt={prompt} stepName="dot" title={axisTitle ? <AxisTitle>{axisTitle}</AxisTitle> : undefined}>{plot}</Scrubber>}
      keys={[
        ...(prompt && subject >= 0 && !labelSubject ? [{ label: sorted[subject].label, mark: 'dot' as const, tone: 'signal' as const }] : []),
        ...(keyLabels && sorted.some((s) => s.hollow) ? [...(keyLabels.filled ? [{ label: keyLabels.filled, mark: 'dot' as const, tone: 'quiet' as const }] : []), { label: keyLabels.hollow, mark: lesser === 'small' ? 'small' as const : 'hollow' as const }] : []),
      ]}
      caption={hint || lesserNote ? <>{hint}{lesserNote}</> : undefined}
      values={values}
    />
  );
}

type Box = { x0: number; x1: number; y0: number; y1: number };
/** A placed label's text box at a given plot size, px, padded. */
function labelBox(l: PlacedLabel, W: number, H: number, pad: number): Box {
  const size = l.size ?? 14;
  const w = textWidth(l.text, size);
  const ax = l.x * W + l.dx;
  const x0 = l.anchor === 'middle' ? ax - w / 2 : l.anchor === 'end' ? ax - w : ax;
  const base = l.y * H + l.dy;
  return { x0: x0 - pad, x1: x0 + w + pad, y0: base - size * 0.78 - pad, y1: base + size * 0.22 + pad };
}
