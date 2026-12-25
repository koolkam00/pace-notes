import { trackAnalytics } from './analytics';
import type { AnalyticsEvents } from './analytics-policy';

// Copying a link, sharing one, saving a picture and printing, in one place, so every page does them the same way and
// says what really happened. Each is counted once it worked (`page_shared`) and as `button_failed` when the browser
// refused it or did nothing; a share sheet the visitor closed is neither. Until December 25, 2026 most of these presses
// were not counted at all, and a browser inside another app (Instagram's, nearly half of the visits that month) could
// ignore a download or a print while the page said "Saved".

type Item = AnalyticsEvents['page_shared']['item'];
const refused = (action: AnalyticsEvents['button_failed']['action']) => trackAnalytics('button_failed', { action });
const kept = (item: Item | undefined, method: AnalyticsEvents['page_shared']['method']) => { if (item) trackAnalytics('page_shared', { item, method }); };
/** The visitor closed the sheet, or pressed again while it was open: not a failure. */
export const closed = (error: unknown) => ['AbortError', 'InvalidStateError'].includes(String((error as { name?: unknown } | null)?.name));

/**
 * A browser inside another app, by the name it gives itself: Instagram's and Facebook's, Android's own web view, and any on
 * an iPhone or iPad that leaves Safari out of its name, as the browsers inside apps do (TikTok's, Threads') and no browser
 * of its own does. Such a browser may ignore a download without a word, so a page never says there that one was saved.
 */
export const insideApp = (): boolean => /Instagram|FBAN|FBAV|FB_IAB|; wv\)|^(?=.*iP(?:hone|ad|od))(?!.*Safari\/)/.test(navigator.userAgent);

/** Puts text on the clipboard: the way browsers offer now, else the older one, which a browser inside an app may still allow. */
async function toClipboard(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* not offered, or not allowed here */ }
  const back = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  // Never in a recording; and 16 px, under which an iPhone zooms in on a field that takes focus.
  field.className = 'ph-no-capture';
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  // Inside an open sheet, which keeps the focus to itself.
  (back?.closest('[role="dialog"]') ?? document.body).appendChild(field);
  let done = false;
  try { field.select(); done = document.execCommand('copy'); } catch { /* nothing left to try */ }
  field.remove();
  back?.focus({ preventScroll: true });
  return done;
}

/** Copies a link; true once it is on the clipboard. `item` names what the link opens, except in a tool, which counts its own. */
export async function copyLink(text: string, item?: Item): Promise<boolean> {
  const done = await toClipboard(text);
  if (done) kept(item, 'copy_link'); else refused('copy_link');
  return done;
}

/** Hands a link to the device's share sheet; false where the browser refused, and the page copies the link instead. */
export async function shareLink(item: Item, data: { title: string; url: string }): Promise<boolean> {
  try { await navigator.share(data); kept(item, 'share'); } catch (error) { if (!closed(error)) { refused('share'); return false; } }
  return true;
}

/** Downloads a picture; false where the browser would ignore it, and the page shows how to keep the picture instead. */
export function downloadImage(blob: Blob, name: string): boolean {
  if (insideApp()) { refused('save_image'); return false; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/** Whether the browser's share sheet takes this file. A browser that has only half of it, or throws at the question, does not. */
export function sharesFile(file: File): boolean {
  try { return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] }); } catch { return false; }
}

/** What became of a picture the visitor asked to save: kept, not kept because they closed the sheet, or theirs to press and hold. */
export type Saved = 'saved' | 'closed' | 'hold';

/**
 * Saves a picture: the system share sheet where it takes files (a phone: "Save Image" puts it in Photos), else a
 * download, else 'hold', where neither works and the page asks the visitor to press and hold the picture.
 */
export async function saveImage(item: Item, blob: Blob, name: string): Promise<Saved> {
  const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
  // Only a touch device's share sheet saves to Photos; a desktop browser downloads.
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (file && touch && sharesFile(file)) {
    try {
      await navigator.share({ files: [file] });
      kept(item, 'save_image');
      return 'saved';
    } catch (error) {
      if (closed(error)) return 'closed';
      // Any other refusal (no permission, a press that drawing the picture outlasted) falls through to the download.
    }
  }
  if (!downloadImage(blob, name)) return 'hold';
  kept(item, 'save_image');
  return 'saved';
}

/**
 * What a page says where a picture can only be kept by hand. Some apps' browsers have no menu for that either, so the
 * words end on the way out.
 */
export const holdWords = (picture = 'the picture'): string => `Press and hold ${picture} to save it. If nothing happens, open this page in Safari or Chrome.`;

/** What a page says where no print view opened: a browser inside another app has none, any other may only have been told no. */
export const noPrintWords = (): string => insideApp() ? 'This browser cannot print. Open this page in Safari or Chrome to print it.' : 'No print view opened. Try Print in your browser’s own menu.';
/**
 * Prints; false when no print view opened. A browser that prints says so first (`beforeprint`, which is also what counts
 * a print, components/SiteAnalytics.tsx); one inside another app ignores the call and says nothing.
 */
export function printPage(): Promise<boolean> {
  return new Promise((resolve) => {
    let opened = false;
    const opens = () => { opened = true; };
    window.addEventListener('beforeprint', opens);
    const answer = () => { window.removeEventListener('beforeprint', opens); if (!opened) refused('print'); resolve(opened); };
    try { window.print(); } catch { /* the wait below gives the answer */ }
    // Where printing holds the page until its dialog closes, this runs after it, and the browser has already said so.
    // Inside an app nothing is coming, so the page says so soon.
    window.setTimeout(answer, opened ? 0 : insideApp() ? 600 : 2500);
  });
}
