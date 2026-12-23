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
/** One row of names, px. */
const ROW = 15;

/** Where `named` labels are placed: a plot this wide (they hide on narrower ones, and below a 900 px screen). */
const WIDE = 720;

export default function DotStrip({ items, domain, ticks, label, readoutKey, readoutUnit, values, labelExtremes = true, keyLabels, prompt, labelSubject = false, subjectOnTop = false, hint, named, mdScale = 1, axisTitle, headroom = 44, namePicks = false, signalEnds = false }: {
  items: StripItem[]; domain?: [number, number]; ticks: { value: number; label: string }[]; label: string;
  /** The value axis's title in words, above the plot. */
  axisTitle?: ReactNode;
  /** Px kept over the tallest stack for the labels (44 by default; a strip that names only its two ends needs 28). */
  headroom?: number;
  /** The strip names what is picked: the picked dot's name stands over its ring on a leader, the opening one included,
   *  and an end's own name steps away while it would touch it (/finish-times; December 23, 2026: a picked course had no
   *  name on the plot, and the end the strip opened on had one with no leader). */
  namePicks?: boolean;
  /** The two ends are the reading (the range a heading names): their dots and names in the signal. */
  signalEnds?: boolean;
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
  // the ring; the rest stack above it. A named end goes last, on top of its neighbours, so its leader ends on its own dot
  // (December 23, 2026: Copenhagen's and Valencia's ran through the dots stacked over them).
  const levels: number[] = new Array(sorted.length).fill(0);
  const placed: { px: number; level: number; subject: boolean }[] = [];
  const ends = labelExtremes ? stripExtremes(sorted) : null;
  const isNamedEnd = (i: number) => Number(!!ends && !sorted[i].subject && ends.some((e) => e === sorted[i]));
  const order = sorted.map((s, i) => i).sort((a, b) => isNamedEnd(a) - isNamedEnd(b) || (subjectOnTop ? -1 : 1) * (Number(!!sorted[b].subject) - Number(!!sorted[a].subject)) || a - b);
  for (const i of order) {
    const s = sorted[i];
    const px = x(s.value) * REF_WIDTH;
    let level = isNamedEnd(i) ? 1 + Math.max(-1, ...placed.filter((p) => Math.abs(p.px - px) < R * 2 + 1).map((p) => p.level)) : 0;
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
  // The readout above the plot names the dot the strip opens on (the subject, else the lowest), and the ring sits on it,
  // so that dot carries no label of its own: the labels name the extremes it is not. With a prompt the strip opens on
  // nothing, so both extremes carry their labels, in one treatment. labelSubject names the subject too, extreme or not.
  const opened = prompt ? -1 : Math.max(0, subject);
  const labelled = new Set<number>([...(ends ? ends.map((e) => sorted.indexOf(e)) : []), ...(labelSubject && subject >= 0 ? [subject] : [])].filter((i) => namePicks || i !== opened || (labelSubject && i === subject)));
  const pxOf = (i: number) => x(sorted[i].value) * REF_WIDTH;
  // An end within one label's width of the subject is placed by the search below, around the subject's own name.
  const beside: number[] = [];
  if (labelSubject && subject >= 0) {
    for (const i of [...labelled]) {
      if (i === subject) continue;
      const reach = Math.max(textWidth(sorted[i].label, 13), textWidth(sorted[subject].label, 14)) + 8;
      if (Math.abs(pxOf(i) - pxOf(subject)) < reach) { labelled.delete(i); beside.push(i); }
    }
  }
  // A label rises above the tallest stack under its own width (at the narrowest phone), on a leader down to its dot
  // when it had to climb, so a stacked neighbour never hides it.
  const raised = new Map<number, number>();
  const lift = (i: number) => {
    if (raised.has(i)) return raised.get(i)!;
    const reach = textWidth(sorted[i].label, 13) + 6;
    return Math.max(levels[i], ...placed.filter((p) => Math.abs(p.px - pxOf(i)) < reach).map((p) => p.level));
  };
  const isEnd = (i: number) => signalEnds && !!ends && ends.some((e) => e === sorted[i]);
  // A label hides while the pick ring is on its dot (Scrubber's is-under): the readout names it then.
  // The subject's own label (labelSubject) stands clear of the pick ring it opens with and never hides under it.
  // Every signal dot's label is in the signal (a strip may mark both ends a heading names); the opening one is first.
  const lab: LabelItem[] = [...labelled].map((i) => ({ id: String(i), text: sorted[i].label, x: x(sorted[i].value), y: yOf(lift(i)), priority: i === subject ? 3 : sorted[i].subject ? 2 : 1, tone: sorted[i].subject || isEnd(i) ? 'signal' : 'ink', size: i === subject ? 14 : 13, gap: i === subject ? RING + 2 : namePicks ? 14 : 10, prefer: 'above' as const, ...((i === subject && labelSubject) ? {} : { at: i }) }));
  const avoid = sorted.map((s, i) => ({ x: x(s.value), y: yOf(levels[i]), r: R }));
  const labels = placeLabels(lab, { height, avoid });
  // An end near the subject, or one the placement above found no room for, is never dropped (December 23, 2026: it was left
  // to the readout, so a course page named one end of the strip). It takes the first clear place over its dot: centred,
  // on either side, then a row up and two; where the subject's name leaves none, that name moves aside or up
  // in turn. A name never covers a dot, another name or another name's leader. Clear at the narrowest phone, it is clear
  // wider: the gaps only grow.
  type Spot = { label: PlacedLabel; level: number; box: Box; lead: Box };
  const leadOf = (i: number, level: number, W: number): Box => ({ x0: x(sorted[i].value) * W - 1.5, x1: x(sorted[i].value) * W + 1.5, y0: yOf(level) * height - R - 2, y1: yOf(levels[i]) * height });
  const spotsOf = (i: number, W: number): Spot[] => {
    const own = i === subject, size = own ? 14 : 13, gap = own ? RING + 2 : 10, w = textWidth(sorted[i].label, size), at = x(sorted[i].value) * W;
    // Away from the other of the two first: over its dot, then beside its own leader.
    const left = own ? beside.some((j) => pxOf(j) > pxOf(i)) : subject >= 0 && pxOf(subject) > pxOf(i);
    const sides = [R, 0, -3].flatMap((k) => (left ? [at + k - w, at - k] : [at - k, at + k - w]));
    const starts = [Math.min(Math.max(at - w / 2, 0), W - w), ...sides].filter((x0) => x0 >= 0 && x0 + w <= W);
    return [0, ROW / STEP, (2 * ROW) / STEP].flatMap((up) => starts.map((x0) => {
      const over = Math.max(levels[i], ...sorted.map((o, j) => ({ px: x(o.value) * W, level: levels[j] })).filter((p) => p.px > x0 - R - 1 && p.px < x0 + w + R + 1).map((p) => p.level));
      const level = over + up, middle = Math.abs(x0 - (at - w / 2)) < 0.01;
      const label: PlacedLabel = { id: String(i), text: sorted[i].label, x: x(sorted[i].value), y: yOf(level), priority: own ? 3 : 1, tone: sorted[i].subject || isEnd(i) ? 'signal' : 'ink', size, ...(own ? {} : { at: i }), anchor: middle ? 'middle' : 'start', dx: middle ? 0 : x0 - at, dy: -gap, minWidth: W > REF_WIDTH ? W : 240 };
      return { label, level, box: labelBox(label, W, height, 2), lead: leadOf(i, level, W) };
    })).filter((o) => o.box.y0 >= 0);
  };
  const cross = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const clear = (a: Spot, b: Spot) => !cross(a.box, b.box) && !cross(a.box, b.lead) && !cross(a.lead, b.box);
  const homeless = [...labelled].filter((i) => i !== subject && labels.find((l) => l.id === String(i))?.minWidth === null);
  for (const i of [...beside, ...homeless]) {
    let found: { end: Spot; own?: Spot } | null = null;
    // Where two neighbours by the plot's edge leave no room at the narrowest phone, from the next width up (320 px).
    for (const W of [REF_WIDTH, 320]) {
      const shown = labels.filter((l) => l.minWidth !== null && l.id !== String(i)).map((l): Spot => ({ label: l, level: lift(Number(l.id)), box: labelBox(l, W, height, 2), lead: leadOf(Number(l.id), lift(Number(l.id)), W) }));
      const mine = shown.find((o) => o.label.id === String(subject)), rest = shown.filter((o) => o !== mine);
      for (const own of mine ? [mine, ...spotsOf(subject, W).filter((o) => rest.every((r) => clear(o, r)))] : [undefined]) {
        const end = spotsOf(i, W).find((o) => [...rest, ...(own ? [own] : [])].every((r) => clear(o, r)));
        if (end) { found = { end, own: own === mine ? undefined : own }; break; }
      }
      if (found) break;
    }
    if (!found) continue;
    const put = (j: number, o: Spot) => { const at = labels.findIndex((l) => l.id === String(j)); if (at >= 0) labels.splice(at, 1); labels.push(o.label); labelled.add(j); raised.set(j, o.level); };
    put(i, found.end);
    // The subject's own name shows at every width.
    if (found.own) put(subject, { ...found.own, label: { ...found.own.label, minWidth: 240 } });
  }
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
    const W = WIDE, H = heightMd, size = 13;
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
  // A name for every dot, shown while the ring is on it (its data-scrub-i, so no script of its own), at the height a
  // label over it takes, and which ends' names it would touch, at the phone's plot width and at a desktop's.
  const picks = namePicks ? sorted.map((s, i) => {
    const w = textWidth(s.label, 13), at = pxOf(i), edge = at < w / 2 ? 'start' as const : REF_WIDTH - at < w / 2 ? 'end' as const : 'middle' as const;
    const label: PlacedLabel = { id: `p${i}`, text: s.label, x: x(s.value), y: yOf(lift(i)), priority: 1, size: 13, tone: isEnd(i) ? 'signal' : 'ink', anchor: edge, dx: edge === 'start' ? -at : edge === 'end' ? REF_WIDTH - at : 0, dy: -14, minWidth: 0 };
    const touch = (W: number) => labels.filter((l) => l.minWidth !== null && l.id !== String(i)).filter((l) => {
      const a = labelBox(label, W, height, 3), b = labelBox(l, W, height, 3);
      return a.x0 < b.x1 && b.x0 < a.x1;
    }).map((l) => (ends && sorted[Number(l.id)] === ends[0] ? 'over-lo' : 'over-hi'));
    return { i, label, cls: [...touch(REF_WIDTH), ...touch(WIDE * 0.9).map((c) => `${c}-md`)].join(' ') };
  }) : [];
  const endCls = (i: number) => (ends && namePicks ? ` strip-end ${sorted[i] === ends[0] ? 'is-lo' : 'is-hi'}` : '');
  const plot = (
    <Plot>
      {/* The axis rule runs under the dots (the plot's foot), one unbroken line: through their centres, where it ran
          until December 19, 2026, each dot's halo of the page cut it into dashes. */}
      <Baseline />
      {/* The subject's own label never hides under the pick ring it opens with (labelSubject), nor does its leader. */}
      {leaders.map((l) => <rect key={`ld${l.i}`} className={`leader ${l.cls}${endCls(l.i)}`.trim()} data-scrub-i={labelSubject && l.i === subject ? undefined : l.i} x={pc(x(sorted[l.i].value))} width={1} transform="translate(-0.5 0)" y={pc(l.y0)} height={pc(Math.max(0, l.y1 - l.y0))} />)}
      {wide.map((n) => <rect key={`nl${n.i}`} className="leader w720 md-only" data-scrub-i={n.i} x={pc(x(sorted[n.i].value))} width={1} transform="translate(-0.5 0)" y={pc(n.y0)} height={pc(Math.max(0, n.y1 - n.y0))} />)}
      {sorted.map((s, i) => (
        <circle key={s.id} className={s.subject || isEnd(i) ? 'm-signal' : s.hollow ? 'm-hollow' : 'm-context'} cx={pc(x(s.value))} cy={pc(yOf(levels[i]))} r={R} />
      ))}
      {namePicks ? labels.map((l) => <g key={l.id} className={endCls(Number(l.id)).trim()}><Annotation labels={[l]} /></g>) : <Annotation labels={labels} />}
      {picks.map(({ i, label: l, cls }) => (
        <g key={l.id} className={`pick-label ${cls}${i === opened ? ' is-under' : ''}`} data-scrub-i={i}>
          <rect className="leader" x={pc(l.x)} width={1} transform="translate(-0.5 -11)" y={pc(l.y)} height={pc(Math.max(0, yOf(levels[i]) - l.y))} />
          <text className={`viz-label is-sm is-knockout${l.tone === 'signal' ? ' is-signal' : ''}`} x={pc(l.x)} y={pc(l.y)} dx={l.dx} dy={l.dy} textAnchor={l.anchor}>{l.text}</text>
        </g>
      ))}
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
  const axis = <Axis ticks={ticks.map((t) => ({ x: x(t.value), label: t.label }))} />;
  return (
    <ChartFrame className={`dot-strip${subject >= 0 ? ' has-subject' : ''}${namePicks ? ' names-picks' : ''}`} label={label} height={height} heightMd={heightMd}
      scrub={<Scrubber mode="pick" points={points} initial={Math.max(0, subject)} label={label} axis={axis} prompt={prompt} stepName="dot" title={axisTitle ? <AxisTitle>{axisTitle}</AxisTitle> : undefined}>{plot}</Scrubber>}
      keys={[
        ...(prompt && subject >= 0 && !labelSubject ? [{ label: sorted[subject].label, mark: 'dot' as const, tone: 'signal' as const }] : []),
        ...(keyLabels && sorted.some((s) => s.hollow) ? [...(keyLabels.filled ? [{ label: keyLabels.filled, mark: 'dot' as const, tone: 'quiet' as const }] : []), { label: keyLabels.hollow, mark: 'hollow' as const }] : []),
      ]}
      caption={hint}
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
