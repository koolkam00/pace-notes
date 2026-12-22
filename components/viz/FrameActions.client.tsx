'use client';
import { useId, useState, type ReactNode } from 'react';
import { useShare } from '@/components/share/ShareRow.client';

/**
 * The one row of actions under a chart (the site-ten spec, section 0.5, step 6): words only. "Table 30 rows" opens the
 * chart's table twin under the row, its plus sign turning to a minus; "Save image" saves the chart's card; "Share", at
 * the right end, opens the system share sheet on a phone; on a computer the same verb is "Copy link" and then says
 * "Link copied", as every share row on the site does. Each is at least 44 × 48. Without JavaScript the table shows and the buttons go (app/layout.tsx
 * NO_SCRIPT_STYLE); the image stays a link.
 *
 * From December 19 to 22, 2026 the page carried a share section with the card's picture under this row, so the chart
 * stood on the page twice; the row alone took its place.
 */
export default function FrameActions({ rows, table, tables, share }: {
  /** The table twin and its row count; left out for a frame whose numbers sit elsewhere on the page. */
  rows?: number;
  table?: ReactNode;
  /** A page whose tables stand in one fold at its foot: where the row's "Tables" goes (the fold opens for a link into it). */
  tables?: string;
  /** The page's title for the share sheet, and the card to save (null while it is withdrawn). `main: false` on a page
   *  whose own share row (counted by verify-seo) stands elsewhere; `send: false` leaves the page's link to that row. */
  share?: { title: string; image: string | null; imageName?: string; main?: boolean; send?: boolean };
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { direct, copy, save, saveWords, copyWords, said, share: onShare, onSave } = useShare({ title: share?.title ?? '', image: share?.image, imageName: share?.imageName });
  return (
    <>
      <div className="frame-acts" data-share-row={share && share.main !== false ? '' : undefined}>
        {table ? (
          <button type="button" className="frame-act js-only-act" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            Table<small>{(rows ?? 0).toLocaleString('en-US')} {rows === 1 ? 'row' : 'rows'}</small><span className="frame-glyph" aria-hidden="true" />
          </button>
        ) : null}
        {tables ? <a className="frame-act" href={tables}>Tables</a> : null}
        {share?.image ? <a className={`frame-act${save === 'done' ? ' is-done' : ''}`} href={share.image} download={share.imageName} aria-disabled={save === 'busy' || undefined} onClick={onSave}>{saveWords}</a> : null}
        {share && share.send !== false ? <button type="button" className={`frame-act is-share js-only-act${copy === 'done' ? ' is-done' : ''}`} onClick={onShare}>{direct && copy === 'idle' ? 'Share' : copyWords}</button> : null}
        {share ? <span className="sr-only" role="status">{said}</span> : null}
      </div>
      {table ? <div className="frame-table" id={id} hidden={!open}>{table}</div> : null}
    </>
  );
}
