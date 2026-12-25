'use client';
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { dataFetch } from '@/lib/data-fetch';
import { copyLink, saveImage, shareLink } from '@/lib/share';

// The picture itself, for a browser that can neither share nor download one: loaded only there.
const HoldPicture = lazy(() => import('./HoldPicture.client'));

type Copy = 'idle' | 'done' | 'failed';
type Save = 'idle' | 'busy' | 'done' | 'failed';

/** What the share row's verbs do and say. */
function useShare({ title, image, imageName }: { title: string; image?: string | null; imageName?: string }) {
  // Until the page runs, the row keeps a place for Share (most visitors are on phones, where it exists).
  const [sheet, setSheet] = useState(true);
  const [copy, setCopy] = useState<Copy>('idle');
  const [save, setSave] = useState<Save>('idle');
  const [held, setHeld] = useState(false);
  const release = useCallback(() => setHeld(false), []);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    setSheet(typeof navigator.share === 'function');
    const pending = timers.current;
    return () => pending.forEach((t) => window.clearTimeout(t));
  }, []);
  const later = (run: () => void) => { timers.current.push(window.setTimeout(run, 2000)); };
  const address = () => window.location.href.split('#')[0];

  const onCopy = async () => {
    setCopy((await copyLink(address(), 'page')) ? 'done' : 'failed');
    later(() => setCopy('idle'));
  };
  // A share sheet the browser refuses to open says nothing, so the link is copied instead and Copy link says so.
  const onShare = async () => { if (!(await shareLink('page', { title, url: address() }))) await onCopy(); };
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
      const done = await saveImage('page', await response.blob(), name);
      if (done !== 'saved') { setSave('idle'); if (done === 'hold') setHeld(true); return; }
      setSave('done');
    } catch { setSave('failed'); }
    later(() => setSave('idle'));
  };

  const copyWords = copy === 'done' ? 'Link copied' : copy === 'failed' ? 'Could not copy' : 'Copy link';
  const saveWords = save === 'busy' ? 'Saving' : save === 'done' ? 'Saved' : save === 'failed' ? 'Could not save' : 'Save image';
  const said = [copy !== 'idle' ? copyWords : '', save !== 'idle' ? saveWords : ''].filter(Boolean).join('. ');
  return { sheet, copy, save, copyWords, saveWords, said, onShare, onCopy, onSave, held, release };
}

/**
 * The share row (the site-ten spec, section 6; share.css; docs/DESIGN_SYSTEM.md, "Share"), the one form every page
 * shares from. "Share" is left out where the browser has no share sheet; "Save image" where the page has no card. What
 * is shared is the page's address without its #fragment. Without JavaScript the row is the image link alone.
 */
export default function ShareRow({ title, image, imageName }: {
  /** The page's title, for the share sheet. */
  title: string;
  /** The address of the image to save, or null when the page has none. */
  image?: string | null;
  imageName?: string;
}) {
  const { sheet, copy, save, copyWords, saveWords, said, onShare, onCopy, onSave, held, release } = useShare({ title, image, imageName });
  return (
    <div className="share-row" data-share-row>
      {sheet ? <button type="button" className="share-verb js-only-act" onClick={onShare}>Share</button> : null}
      <button type="button" className={`share-verb js-only-act${copy === 'done' ? ' is-done' : ''}`} onClick={onCopy}>{copyWords}</button>
      {image ? <a className={`share-verb${save === 'done' ? ' is-done' : ''}`} href={image} download={imageName} aria-disabled={save === 'busy' || undefined} onClick={onSave}>{saveWords}</a> : null}
      <span className="sr-only" role="status">{said}</span>
      {held && image ? <Suspense fallback={null}><HoldPicture src={image} alt={title} onClose={release} /></Suspense> : null}
    </div>
  );
}
