'use client';
import { useId, useState, type ReactNode } from 'react';
import ShareRow from '@/components/share/ShareRow.client';

/**
 * What stands under a chart (the site-ten spec, section 0.5, step 6), words only: "Table 30 rows" in a ruled row of its
 * own opens the chart's table twin under it, its plus sign turning to a minus; then the share row every page on the site
 * has (components/share/ShareRow.client.tsx): a row of its own on a phone, the right end of the table's row from 900 px,
 * with the opened table under the one row (share.css). Without JavaScript the table shows and the buttons go (app/layout.tsx
 * NO_SCRIPT_STYLE); the image stays a link.
 *
 * From December 19 to 22, 2026 the page carried a share section with the card's picture under this row, so the chart
 * stood on the page twice; then for a few hours of December 22 the verbs shared the table's row, in another order and
 * another form than the share row of every other page (the site-ten review, round 3).
 */
export default function FrameActions({ rows, table, share }: {
  /** The table twin and its row count. */
  rows?: number;
  table?: ReactNode;
  /** The page's title for the share sheet, and the card to save (null while it is withdrawn). */
  share: { title: string; image: string | null; imageName?: string };
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      {table ? (
        <>
          <button type="button" className="frame-act js-only-act" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            <span className="frame-word">Table</span><small>{(rows ?? 0).toLocaleString('en-US')} {rows === 1 ? 'row' : 'rows'}</small><span className="frame-glyph" aria-hidden="true" />
          </button>
          <div className="frame-table" id={id} hidden={!open}>{table}</div>
        </>
      ) : null}
      <ShareRow {...share} />
    </>
  );
}
