'use client';
import { useId, useState, type ReactNode } from 'react';

/**
 * The actions under a chart's plot (the site-ten spec, section 0.5, step 6): words only, no icons. "Table 30 rows" opens
 * the chart's table twin under the row and becomes "Hide table"; "Save image" downloads the chart's card where it has
 * one (a card withdrawn with its reading leaves the action out); "Share" at the right hands the page's address to the
 * system share sheet, or copies it where there is none and says "Link copied". Each is at least 48 × 44.
 * Without JavaScript the table shows and the two buttons go (app/layout.tsx NO_SCRIPT_STYLE).
 */
export default function FrameActions({ rows, table, image, imageName, shareTitle }: {
  rows: number;
  table: ReactNode;
  /** The address of the image to save, or null when there is none. */
  image?: string | null;
  imageName?: string;
  shareTitle: string;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const id = useId();
  const share = async () => {
    const url = window.location.href;
    try {
      if (typeof navigator.share === 'function') { await navigator.share({ title: shareTitle, url }); return; }
      await navigator.clipboard.writeText(url);
      setCopied(true); setTimeout(() => setCopied(false), 1800);
    } catch { /* dismissed, or no clipboard here */ }
  };
  return (
    <>
      <div className="frame-acts">
        <button type="button" className="frame-act js-only-act" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? 'Hide table' : 'Table'}<small>{rows.toLocaleString('en-US')} {rows === 1 ? 'row' : 'rows'}</small>
        </button>
        {image ? <a className="frame-act" href={image} download={imageName}>Save image</a> : null}
        <button type="button" className={`frame-act frame-share js-only-act${copied ? ' is-done' : ''}`} onClick={share}>{copied ? 'Link copied' : 'Share'}</button>
        <span className="sr-only" role="status">{copied ? 'Link copied' : ''}</span>
      </div>
      <div className="frame-table" id={id} hidden={!open}>{table}</div>
    </>
  );
}
