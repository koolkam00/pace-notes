'use client';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { dataFetch } from '@/lib/data-fetch';

type Copy = 'idle' | 'done' | 'failed';
type Save = 'idle' | 'busy' | 'done' | 'failed';

/**
 * What the share verbs do, wherever they stand: the share row and a chart's action row (components/viz/FrameActions).
 * `share` is the one verb of the action row: the system sheet on a touch screen that has one (`direct`, "Share"), else
 * the address copied, and then the verb says so ("Copy link", the words every other row on the site has).
 */
export function useShare({ title, image, imageName }: { title: string; image?: string | null; imageName?: string }) {
  // Until the page runs, the row keeps a place for Share (most visitors are on phones, where it exists).
  const [sheet, setSheet] = useState(true);
  const [direct, setDirect] = useState(true);
  const [copy, setCopy] = useState<Copy>('idle');
  const [save, setSave] = useState<Save>('idle');
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const can = typeof navigator.share === 'function';
    setSheet(can);
    setDirect(can && !!window.matchMedia?.('(pointer: coarse)').matches);
    const pending = timers.current;
    return () => pending.forEach((t) => window.clearTimeout(t));
  }, []);
  const later = (run: () => void) => { timers.current.push(window.setTimeout(run, 2000)); };
  const address = () => window.location.href.split('#')[0];

  const onShare = async () => {
    try { await navigator.share({ title, url: address() }); } catch { /* the visitor closed the sheet */ }
  };
  const onCopy = async () => {
    try { await navigator.clipboard.writeText(address()); setCopy('done'); } catch { setCopy('failed'); }
    later(() => setCopy('idle'));
  };
  const onSave = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (!image || save === 'busy') { event.preventDefault(); return; }
    event.preventDefault();
    setSave('busy');
    const name = imageName ?? 'pace-notes.png';
    try {
      // The site's own file, through the one fetch every data request uses, so a failure is reported as its kind
      // (verify-analytics; December 19, 2026).
      const response = await dataFetch(image);
      if (!response.ok) throw new Error('No image');
      const blob = await response.blob();
      const file = typeof File === 'function' ? new File([blob], name, { type: 'image/png' }) : null;
      // Only a touch device's share sheet saves to Photos; a desktop browser downloads.
      const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      let handed = false;
      if (file && touch && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); handed = true; } catch (e) {
          // Closing the sheet is not a failure and not a save; any other refusal falls through to the download.
          if (e instanceof DOMException && e.name === 'AbortError') { setSave('idle'); return; }
        }
      }
      if (!handed) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      setSave('done');
    } catch { setSave('failed'); }
    later(() => setSave('idle'));
  };

  const share = () => (direct ? onShare() : onCopy());

  const copyWords = copy === 'done' ? 'Link copied' : copy === 'failed' ? 'Could not copy' : 'Copy link';
  const saveWords = save === 'busy' ? 'Saving' : save === 'done' ? 'Saved' : save === 'failed' ? 'Could not save' : 'Save image';
  const said = [copy !== 'idle' ? copyWords : '', save !== 'idle' ? saveWords : ''].filter(Boolean).join('. ');
  return { sheet, direct, copy, save, copyWords, saveWords, said, share, onShare, onCopy, onSave };
}

/**
 * The share row (the site-ten spec, section 6): three words in one ruled strip, no icons. "Share" hands the page's
 * address to the system share sheet and is left out where the browser has none; "Copy link" copies it and says "Link
 * copied" for two seconds; "Save image" saves the page's card (a phone's share sheet puts it in Photos, a desktop
 * downloads it) and says "Saving", then "Saved". A page whose card is withdrawn passes no image and the row offers the
 * first two. What is shared is the address the page already has, without its #fragment: nothing is added to it.
 * Without JavaScript the row is the image link alone (app/layout.tsx NO_SCRIPT_STYLE hides .js-only-act).
 */
export default function ShareRow({ title, image, imageName }: {
  /** The page's title, for the share sheet. */
  title: string;
  /** The address of the image to save, or null when the page has none. */
  image?: string | null;
  imageName?: string;
}) {
  const { sheet, copy, save, copyWords, saveWords, said, onShare, onCopy, onSave } = useShare({ title, image, imageName });
  return (
    <div className={`share-row${!sheet && !image ? ' is-single' : ''}`} data-share-row>
      {sheet ? <button type="button" className="share-verb js-only-act" onClick={onShare}>Share</button> : null}
      <button type="button" className={`share-verb js-only-act${copy === 'done' ? ' is-done' : ''}`} onClick={onCopy}>{copyWords}</button>
      {image ? <a className={`share-verb${save === 'done' ? ' is-done' : ''}`} href={image} download={imageName} aria-disabled={save === 'busy' || undefined} onClick={onSave}>{saveWords}</a> : null}
      <span className="sr-only" role="status">{said}</span>
    </div>
  );
}
