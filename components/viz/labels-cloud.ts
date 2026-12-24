import { REF_WIDTH, boxAt, type Place, type Places } from './labels';

/** The widths a cloud's label may show from, where the reference has no clear place for it. */
const CLOUD_STEPS = [340, 480, 600, 720];
type Dot = { x: number; y: number };

/**
 * The places of a label in a cloud (`placeLabels` `places`; December 23, 2026): only where its own dot is the nearest one
 * to the text, at every plot size it is drawn at (Berlin's "2013" stood beside 2011's dot). It may also stand close:
 * beside its dot, or over or under it, a step nearer or (past the ring of the point a chart opens on) a step further. A
 * label with no such place keeps to the rule at the reference size alone; one that has none there either shows from the
 * next width that has one, or is dropped (the readout names its point). Kept apart from labels.ts, which the client
 * explorers load: only the server-drawn `Scatter` needs it.
 */
export function cloudPlaces(dots: Dot[], height: number, sizes: (readonly [number, number])[]): Places {
  return (l, usual) => {
    const size = l.size ?? 14;
    const all: Place[] = [
      ...usual,
      ...[1, -1].flatMap((dir) => [0, -6, 6].map((n): Place => ({ anchor: dir > 0 ? 'start' : 'end', dx: dir * 12, dy: size * 0.35 + n }))),
      ...[-8, 8 + size * 0.78, -18, 18 + size * 0.78].flatMap((dy) => [0, 8, -8, 16, -16, 24, -24].map((dx): Place => ({ anchor: 'middle', dx, dy }))),
    ];
    const owns = (c: Place, w: number, h: number) => {
      const b = boxAt(l, c.anchor, c.dx, c.dy, w, h);
      const from = (d: Dot) => Math.hypot(Math.max(b.x0 - d.x * w, 0, d.x * w - b.x1), Math.max(b.y0 - d.y * h, 0, d.y * h - b.y1));
      const own = from(l);
      return dots.every((d) => (d.x === l.x && d.y === l.y) || from(d) > own);
    };
    return [REF_WIDTH, ...CLOUD_STEPS].map((W) => {
      const here = all.filter((c) => owns(c, W, height));
      return [W, [...here.filter((c) => sizes.every(([w, h]) => w < W || owns(c, w, h))), ...(W === REF_WIDTH ? here : [])]] as const;
    });
  };
}
