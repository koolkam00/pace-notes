/**
 * Compare your finish as a 1080 × 1350 PNG ("Save image" on /tools/compare; the site-ten spec, sections 6 and 8): the
 * night ground, the kicker, the share, the sentence that completes it and the crowd with the time's needle and ring.
 * Drawn on a canvas that is never added to the page, in the site's own self-hosted fonts, so nothing is requested from
 * another host and nothing leaves the browser. CompareFinish loads this module with import() on the first press, so
 * the page does not carry it in its first JavaScript.
 *
 * Every word and number is handed in by the page or comes from the helpers the page uses (the same ones it shows); this
 * file types none.
 */
import { axisTitle, clock, columns, crowdedEnd, gridlines, type CompareDist, type Drawn } from './compare';

export const COMPARE_IMAGE_NAME = 'pace-notes-compare.png';

export interface CompareImage {
  title: string; kicker: string;
  /** The sentence that stands in place of the figure when no finish is faster, or null. */
  none: string | null;
  /** "over" or "under" before the figure, or null. */
  bound: string | null; value: number;
  sentence: string; faster: string; slower: string; note: string;
  dist: CompareDist; drawn: Drawn; minute: number;
}

const W = 1080, H = 1350, M = 84;
const HOST = 'splithappens.run';
const SERIF = '"Fraunces Variable", Georgia, serif';
const SANS = '"Inter Variable", Arial, sans-serif';
const FIGURE = '"Bricolage Grotesque Variable", Arial, sans-serif';
const FONTS = [`440 60px ${SERIF}`, `660 330px ${FIGURE}`, `600 28px ${SANS}`, `500 28px ${SANS}`, `400 28px ${SANS}`];

/** The night colours, read from the design tokens (app/styles/tokens.css) with the same values as fallbacks. */
function tokens() {
  const css = getComputedStyle(document.documentElement);
  const t = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    night: t('--night', '#0E1116'), rule: t('--night-3', '#252B36'), ink: t('--night-ink', '#F5F0E6'), ink2: t('--night-ink-2', '#B9B3A6'),
    ink3: t('--night-ink-3', '#8E897E'), quiet: t('--night-mark-quiet', '#6B7180'), fill: t('--night-fill-quiet', '#2A303B'), signal: t('--night-signal', '#FF6A3D'),
  };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

/** The fewest lines the text takes in `width`, broken where the longest of them is shortest, so no word is left alone (text-wrap: balance). */
function balanced(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines = wrap(ctx, text, width);
  if (lines.length < 2) return lines;
  let best = lines;
  for (let w = width; w > width / 2; w -= 8) {
    const next = wrap(ctx, text, w);
    if (next.length > lines.length) break;
    best = next;
  }
  return best;
}

/** Draws the comparison and resolves with the PNG; rejects when the browser cannot draw or encode it. */
export async function renderCompareImage(m: CompareImage): Promise<Blob> {
  await Promise.all(FONTS.map((font) => document.fonts.load(font, `${m.kicker} ${m.sentence} 0123456789:%`).catch(() => [])));
  await document.fonts.ready;
  const c = tokens();
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the image.');
  ctx.fillStyle = c.night;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  // The title row, then the kicker, the figure and the sentence that completes it.
  ctx.font = `600 26px ${SANS}`;
  ctx.fillStyle = c.ink2;
  ctx.fillText(m.title.toUpperCase(), M, 118);
  ctx.textAlign = 'right';
  ctx.fillStyle = c.ink;
  ctx.fillText('PACE NOTES', W - M, 118);
  ctx.textAlign = 'left';
  ctx.font = `600 30px ${SANS}`;
  ctx.fillStyle = c.ink2;
  ctx.fillText(m.kicker.toUpperCase(), M, 236);
  let x = M - 8, y = 0;
  const base = 510;
  if (m.none) {
    ctx.font = `440 104px ${SERIF}`;
    ctx.fillStyle = c.ink;
    y = 370;
    for (const line of balanced(ctx, m.none, W - 2 * M).slice(0, 4)) { ctx.fillText(line, M, y); y += 118; }
  } else {
    if (m.bound) {
      ctx.font = `440 56px ${SERIF}`;
      ctx.fillStyle = c.ink;
      ctx.fillText(m.bound, M, base);
      x = M + ctx.measureText(m.bound).width + 28;
    }
    ctx.font = `660 330px ${FIGURE}`;
    ctx.fillStyle = c.signal;
    const digits = String(m.value);
    ctx.fillText(digits, x, base);
    x += ctx.measureText(digits).width + 6;
    ctx.font = `660 140px ${FIGURE}`;
    ctx.fillText('%', x, base);
    ctx.font = `440 56px ${SERIF}`;
    ctx.fillStyle = c.ink;
    y = base + 96;
    for (const line of balanced(ctx, m.sentence, W - 2 * M).slice(0, 3)) { ctx.fillText(line, M, y); y += 70; }
  }

  // The crowd: the faster side quiet, the slower side ink, a needle and an open ring at the time.
  const [from, to] = m.drawn, span = to - from;
  const cols = columns(m.dist, m.drawn);
  const left = M, right = W - M, bottom = H - M - 150, top = Math.max(y + 110, bottom - 380);
  const px = (minute: number) => left + ((minute - from) / span) * (right - left);
  const py = (v: number) => bottom - (v / (Math.max(1, cols.peak) * 1.02)) * (bottom - top);
  const at = Math.max(from, Math.min(to, m.minute));
  const area = (a: number, b: number) => {
    ctx.beginPath();
    ctx.moveTo(px(a), bottom);
    cols.values.forEach((v, i) => {
      const x0 = Math.max(a, from + i * cols.step), x1 = Math.min(b, from + (i + 1) * cols.step);
      if (x1 > x0) { ctx.lineTo(px(x0), py(v)); ctx.lineTo(px(x1), py(v)); }
    });
    ctx.lineTo(px(b), bottom);
    ctx.closePath();
  };
  // What the height counts, and the page's gridlines, their labels over the thin end of the crowd.
  const lines = gridlines(cols.peak), atLeft = (at - from) / span > 0.75 || crowdedEnd(cols.values, lines);
  ctx.strokeStyle = c.rule;
  ctx.lineWidth = 2;
  for (const v of lines) { ctx.beginPath(); ctx.moveTo(left, py(v)); ctx.lineTo(right, py(v)); ctx.stroke(); }
  ctx.fillStyle = c.ink3;
  ctx.font = `400 26px ${SANS}`;
  ctx.fillText(axisTitle(cols.step), left, top - 100);
  ctx.font = `500 24px ${SANS}`;
  ctx.textAlign = atLeft ? 'left' : 'right';
  for (const v of lines) ctx.fillText(v.toLocaleString('en-US'), atLeft ? left : right, py(v) - 10);
  if (at > from) { area(from, at); ctx.fillStyle = c.fill; ctx.fill(); ctx.strokeStyle = c.quiet; ctx.lineWidth = 2; ctx.stroke(); }
  if (to > at) { area(at, to); ctx.fillStyle = c.ink; ctx.fill(); }
  ctx.strokeStyle = c.ink2;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(left, bottom); ctx.lineTo(right, bottom); ctx.stroke();
  ctx.font = `500 24px ${SANS}`;
  ctx.fillStyle = c.ink3;
  for (let h = from; h <= to; h += 60) {
    ctx.textAlign = h === from ? 'left' : h === to ? 'right' : 'center';
    ctx.fillText(clock(h), px(h), bottom + 40);
  }
  const ring = 13, nx = px(at), ry = top - 44;
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(nx, ry + ring); ctx.lineTo(nx, bottom); ctx.stroke();
  ctx.beginPath(); ctx.arc(nx, ry, ring, 0, 2 * Math.PI); ctx.fillStyle = c.night; ctx.fill(); ctx.lineWidth = 5; ctx.stroke();
  // As on the page: a share each side of the ring, both on its open side where one has no room on its own, and one alone when it is pinned there.
  const quiet = `400 28px ${SANS}`, strong = `600 28px ${SANS}`;
  const parts = [
    ...(m.minute < from ? [] : [{ text: m.faster, font: m.minute > to ? strong : quiet, fill: m.minute > to ? c.ink : c.ink2 }]),
    ...(m.minute > to ? [] : [{ text: m.slower, font: strong, fill: c.ink }]),
  ];
  const width = (p: { text: string; font: string }) => { ctx.font = p.font; return ctx.measureText(p.text).width; };
  const say = (list: typeof parts, from0: number, ends: boolean) => {
    const run = list.flatMap((p, i) => (i ? [{ text: ' · ', font: quiet, fill: c.ink2 }, p] : [p]));
    let tx = ends ? from0 - run.reduce((sum, p) => sum + width(p), 0) : from0;
    ctx.textAlign = 'left';
    for (const p of run) { const w = width(p); ctx.fillStyle = p.fill; ctx.fillText(p.text, tx, ry + 10); tx += w; }
  };
  const off = ring + 14;
  if (m.minute < from || nx - left < width(parts[0]) + off) say(parts, nx + off, false);
  else if (m.minute > to || right - nx < width(parts[1]) + off) say(parts, nx - off, true);
  else { say(parts.slice(0, 1), nx - off, true); say(parts.slice(1), nx + off, false); }

  // The address and the reminder.
  ctx.strokeStyle = c.rule;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(M, H - M - 52); ctx.lineTo(W - M, H - M - 52); ctx.stroke();
  ctx.font = `500 28px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = c.ink;
  ctx.fillText(HOST, M, H - M);
  ctx.textAlign = 'right';
  ctx.fillStyle = c.ink3;
  ctx.fillText(m.note, W - M, H - M);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('This browser cannot save the image.'))), 'image/png');
  });
}

/** Hands the image to a phone's share sheet (which saves to Photos) or downloads it; false when the visitor closed the sheet. */
export async function saveCompareImage(blob: Blob): Promise<boolean> {
  const file = typeof File === 'function' ? new File([blob], COMPARE_IMAGE_NAME, { type: 'image/png' }) : null;
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (file && touch && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) {
      if ((e as { name?: unknown } | null)?.name === 'AbortError') return false;
      // Any other refusal (a press that drawing outlasted) falls through to the download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = COMPARE_IMAGE_NAME;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
