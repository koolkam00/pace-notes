/**
 * The pace card (the site-ten spec, section 3): a 1080 × 1920 image for a phone's lock screen, drawn in the browser on a
 * canvas from the planner's own rows (lib/tools/plan-splits.ts, paceCardModel), so the image and the table beside it
 * can never differ. Nothing is sent anywhere: the picture is made and saved on the device.
 *
 * Every measure below is in image pixels. The content sits between y 540 and y 1700, clear of a lock screen's clock
 * above and its two buttons below. Ten rows: 5K to 40K with halfway, then the finish; halfway has no pace, so it is set
 * as a lighter marker inside its stretch, as in the page's table (December 23, 2026).
 * At even pace (`model.even`) the average in the head is every row's pace, so the pace column is left out and the clocks
 * are larger (December 22, 2026, review round 2).
 * The two looks are fixed palettes, the site's night and paper tokens (app/styles/tokens.css; scripts/verify-tools.cjs
 * checks each value is one): the image looks the same whatever theme the page is in.
 */
import type { PaceCardModel } from '@/lib/tools/plan-splits';

export type CardLook = 'night' | 'paper';
export const CARD_W = 1080;
export const CARD_H = 1920;

interface Palette { bg: string; ink: string; ink2: string; ink3: string; rule: string; signal: string }
export const CARD_PALETTE: Record<CardLook, Palette> = {
  night: { bg: '#0E1116', ink: '#F5F0E6', ink2: '#B9B3A6', ink3: '#8E897E', rule: '#252B36', signal: '#FF6A3D' },
  paper: { bg: '#F5F0E6', ink: '#15171C', ink2: '#3C3F47', ink3: '#66625A', rule: '#DCD3C2', signal: '#B4380D' },
};
/** The brand mark: the accent disc and its three ink bars. */
export const CARD_MARK = { disc: '#FF5B2E', bars: '#15171C' };

const SERIF = '"Fraunces Variable", Georgia, serif';
const SANS = '"Inter Variable", -apple-system, "Segoe UI", Roboto, sans-serif';
const FIGURE = `"Bricolage Grotesque Variable", ${SANS}`;
/** The faces the card sets, for document.fonts.load before drawing: a canvas never waits for a web font. */
export const CARD_FONTS = [`440 76px ${SERIF}`, `660 82px ${FIGURE}`, `660 96px ${FIGURE}`, `560 72px ${FIGURE}`, `650 50px ${SANS}`, `600 28px ${SANS}`, `500 42px ${SANS}`];

const LEFT = 72, RIGHT = CARD_W - 72;
const HEAD_Y = 540, COLS_Y = 708, ROWS_Y = 756, ROW_H = 88, FOOT_Y = 1668;
const NAME_X = LEFT + 56, PACE_X = NAME_X + 250, LINE_X = LEFT + 15.5;

type Ctx = CanvasRenderingContext2D;

/**
 * Text with tracking, drawn glyph by glyph so every browser spaces it the same (canvas letter-spacing is not in every
 * Safari). `colon` is the room added on either side of a clock's colon. `fixed` gives every digit one advance, the widest digit's, and any other sign (the colon) its own, narrower
 * one: lining figures that hold their columns. Set from the left, the first digit's ink starts at `x`, under its heading.
 */
function tracked(ctx: Ctx, text: string, x: number, y: number, tracking: number, align: 'left' | 'right' = 'left', fixed = false, colon = 0): number {
  const digit = fixed ? Math.max(...'0123456789'.split('').map((d) => ctx.measureText(d).width)) : 0;
  const chars = Array.from(text);
  const widths = chars.map((c) => (fixed && /\d/.test(c) ? digit : ctx.measureText(c).width + (c === ':' ? 2 * colon : 0)));
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (chars.length - 1);
  let at = align === 'right' ? x - total : x - (chars.length ? (widths[0] - ctx.measureText(chars[0]).width) / 2 : 0);
  ctx.textAlign = 'left';
  chars.forEach((c, i) => {
    // A digit sits in the middle of its fixed advance.
    const own = ctx.measureText(c).width;
    ctx.fillText(c, at + (widths[i] - own) / 2, y);
    at += widths[i] + tracking;
  });
  return total;
}

/** Draw the card. Call after the fonts are ready (CARD_FONTS). */
export function drawPaceCard(ctx: Ctx, model: PaceCardModel, look: CardLook): void {
  const c = CARD_PALETTE[look];
  ctx.save();
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.textBaseline = 'alphabetic';

  // Head: the course and goal at the left, the average pace at the right.
  ctx.fillStyle = c.ink3;
  ctx.font = `600 30px ${SANS}`;
  tracked(ctx, 'PACE CARD', LEFT, HEAD_Y + 26, 3);
  tracked(ctx, 'AVERAGE', RIGHT, HEAD_Y + 26, 3, 'right');
  ctx.fillStyle = c.ink;
  ctx.font = `500 36px ${SANS}`;
  const unitW = ctx.measureText(`/${model.unit}`).width + 8;
  ctx.font = `660 76px ${FIGURE}`;
  const avgW = tracked(ctx, model.average, RIGHT - unitW, HEAD_Y + 110, -.8, 'right', false, 2);
  ctx.fillStyle = c.ink2;
  ctx.font = `500 36px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(`/${model.unit}`, RIGHT, HEAD_Y + 110);
  const room = RIGHT - unitW - avgW - 40 - LEFT;
  ctx.fillStyle = c.ink;
  ctx.textAlign = 'left';
  // A long course name is set smaller, so it never runs under the average.
  let size = 76;
  for (; size > 44; size -= 2) { ctx.font = `440 ${size}px ${SERIF}`; if (ctx.measureText(model.title).width <= room) break; }
  ctx.fillText(model.title, LEFT - 2, HEAD_Y + 110);

  // Column heads over an ink rule.
  ctx.fillStyle = c.ink3;
  ctx.font = `600 28px ${SANS}`;
  tracked(ctx, 'DISTANCE', NAME_X, COLS_Y + 24, 2.8);
  if (!model.even) tracked(ctx, `PACE /${model.unit.toUpperCase()}`, PACE_X, COLS_Y + 24, 2.8);
  tracked(ctx, 'CLOCK', RIGHT, COLS_Y + 24, 2.8, 'right');
  ctx.fillStyle = c.ink;
  ctx.fillRect(LEFT, ROWS_Y, RIGHT - LEFT, 3);

  // The course line down the left: dashed from the first row to the finish's dot.
  const top = ROWS_Y + 3;
  const mid = (i: number) => top + i * ROW_H + (ROW_H - 2) / 2;
  const last = model.rows.length - 1;
  ctx.strokeStyle = c.ink3;
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(LINE_X, top);
  ctx.lineTo(LINE_X, mid(last));
  ctx.stroke();
  ctx.setLineDash([]);

  model.rows.forEach((row, i) => {
    const y = mid(i);
    // Beside a pace column halfway is a lighter marker inside its stretch; with none it is a row like the others.
    const light = row.half && !model.even;
    if (i < last && !(model.rows[i + 1].half && !model.even)) { ctx.fillStyle = c.rule; ctx.fillRect(LEFT, top + (i + 1) * ROW_H - 2, RIGHT - LEFT, 2); }
    // The mat's mark on the line: a tick, an open ring at halfway, a filled dot at the finish.
    if (row.half || row.finish) {
      ctx.beginPath();
      ctx.arc(LINE_X, y, row.half ? 13 : 15.5, 0, Math.PI * 2);
      ctx.fillStyle = row.half ? c.bg : c.ink;
      ctx.fill();
      if (row.half) { ctx.strokeStyle = c.ink2; ctx.lineWidth = 5; ctx.stroke(); }
    } else {
      ctx.fillStyle = c.ink;
      ctx.fillRect(LEFT, y - 2.5, 31, 5);
    }
    ctx.fillStyle = light ? c.ink2 : c.ink;
    ctx.font = light ? `500 42px ${SANS}` : `650 50px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(row.name, NAME_X + (light ? 24 : 0), y + (light ? 15 : 18));
    if (row.pace) {
      ctx.fillStyle = c.ink2;
      ctx.font = `500 42px ${SANS}`;
      tracked(ctx, row.pace, PACE_X, y + 15, -1, 'left', true);
    }
    ctx.fillStyle = row.finish ? c.signal : light ? c.ink2 : c.ink;
    // One figure, each digit on its own advance, set to the right edge (December 22, 2026, review round 3: every digit on
    // the widest one's advance left "2:21:42" and "56:01" in loose pieces round each 1). Tracked as the page's table is,
    // with room at the colons, for a glance at arm's length (review round 5: -3% closed a clock into one block).
    const size = (model.even ? 96 : 82) * (light ? .78 : 1);
    ctx.font = `${light ? 560 : 660} ${size}px ${FIGURE}`;
    tracked(ctx, row.clock, RIGHT, y + size * .354, -size * .01, 'right', false, size * .03);
  });

  // Foot: the mark and the address, centred.
  ctx.font = `550 32px ${SANS}`;
  const site = 'splithappens.run';
  const w = 44 + 14 + ctx.measureText(site).width;
  const x = (CARD_W - w) / 2, cy = FOOT_Y + 22;
  ctx.fillStyle = CARD_MARK.disc;
  ctx.beginPath();
  ctx.arc(x + 22, cy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = CARD_MARK.bars;
  ctx.lineWidth = 4.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // The mark's three bars, from its 28 px drawing (8.5–19.5 at 9.5 and 14, 8.5–15.5 at 18.5), scaled to 44 px.
  const k = 44 / 28;
  for (const [x1, x2, by] of [[8.5, 19.5, 9.5], [8.5, 19.5, 14], [8.5, 15.5, 18.5]]) { ctx.moveTo(x + x1 * k, cy - 22 + by * k); ctx.lineTo(x + x2 * k, cy - 22 + by * k); }
  ctx.stroke();
  ctx.fillStyle = c.ink2;
  ctx.textAlign = 'left';
  ctx.fillText(site, x + 58, cy + 11);
  ctx.restore();
}

/** The card as a PNG: the fonts loaded first, then drawn on a canvas of its own. Rejects where a canvas cannot be read. */
export async function renderPaceCard(model: PaceCardModel, look: CardLook): Promise<Blob> {
  const sample = `${model.title}${model.rows.map((r) => r.name + r.pace + r.clock).join('')}PACECARDAVERAGEDISTLOKMsplithappens.run/`;
  if (document.fonts?.load) await Promise.all(CARD_FONTS.map((font) => document.fonts.load(font, sample).catch(() => [])));
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  drawPaceCard(ctx, model, look);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png'));
}

/** The saved file's name: "pace-card-boston-4-00.png". Only the course and goal the visitor chose, on their own device. */
export const paceCardFile = (model: PaceCardModel) => `pace-card-${model.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}.png`;

/**
 * Save the image: the system share sheet where it takes files (a phone: "Save Image" puts it in Photos), else a
 * download. 'shared' and 'downloaded' are both a save; 'cancelled' when the visitor closed the share sheet.
 */
export async function savePaceCard(blob: Blob, name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  // Only a touch device's share sheet saves to Photos; a desktop browser downloads.
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (file && touch && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // Any other refusal (no permission, a gesture that timed out): fall through to the download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}
