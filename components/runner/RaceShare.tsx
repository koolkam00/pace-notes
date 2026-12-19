'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * A runner record's share row on /runners (the site-ten programme, December 19, 2026; the share row of the spec's
 * section 6, for a page with no stored card): three words in one ruled strip. "Share" hands the race report's link to
 * the system share sheet (left out where the browser has none), "Copy link" copies it, and "Save image" opens the
 * report on its picture, which is drawn in this browser from the record's times (lib/report-image.ts) and is never
 * uploaded. The link is the report's own (reportLink in lib/report-shared.ts): nine mat times, the course and the
 * marker that keeps the page it opens out of recordings; never a name, a record number or a year. The row sends no
 * analytics event of its own, and /runners is never recorded (rule 18).
 */
export default function RaceShare({ link, onImage }: {
  /** The report's site-relative address for this record, or null when the times cannot be written as one. */
  link: string | null;
  /** Opens the race report on its share sheet, where the image is drawn and saved. */
  onImage: () => void;
}) {
  const [sheet, setSheet] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const timer = useRef<number | null>(null);
  useEffect(() => {
    setSheet(typeof navigator.share === 'function');
    return () => { if (timer.current !== null) window.clearTimeout(timer.current); };
  }, []);
  const address = () => window.location.origin + link;
  const onShare = async () => { try { await navigator.share({ title: 'Race report | Pace Notes', url: address() }); } catch { /* the visitor closed the sheet */ } };
  const onCopy = async () => {
    try { await navigator.clipboard.writeText(address()); setCopy('done'); } catch { setCopy('failed'); }
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopy('idle'), 2000);
  };
  const copyWords = copy === 'done' ? 'Link copied' : copy === 'failed' ? 'Could not copy' : 'Copy link';
  return (
    <div className="rc-share">
      <div className="share-row" data-share-row>
        {link && sheet ? <button type="button" className="share-verb" onClick={onShare}>Share</button> : null}
        {link ? <button type="button" className={`share-verb${copy === 'done' ? ' is-done' : ''}`} onClick={onCopy}>{copyWords}</button> : null}
        <button type="button" className="share-verb" aria-haspopup="dialog" onClick={onImage}>Save image</button>
        <span className="sr-only" role="status">{copy !== 'idle' ? copyWords : ''}</span>
      </div>
      <p className="share-note">{link ? 'The link and the image carry this race’s times and course, never a name. The image is made on this device.' : 'The image carries this race’s times and course, never a name, and is made on this device.'}</p>
    </div>
  );
}
