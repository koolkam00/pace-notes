'use client';
import { useId, useState, type ReactNode } from 'react';

/**
 * The action under a chart's plot (the site-ten spec, section 0.5, step 6): words only, no icon. "Table 30 rows" opens
 * the chart's table twin under the row and becomes "Hide table"; it is at least 48 × 44. Without JavaScript the table
 * shows and the button goes (app/layout.tsx NO_SCRIPT_STYLE).
 *
 * `share` is the page's share row (components/share/SharePanel.tsx: Share, Copy link, Save image), in the same strip on
 * the page of one chart (December 22, 2026): directly under the plot, beside "Table" or under it on a phone, so every
 * verb has one home and none waits under a second copy of the chart.
 */
export default function FrameActions({ rows, table, share }: { rows: number; table: ReactNode; share?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className={`frame-acts${share ? ' has-share' : ''}`}>
        <button type="button" className="frame-act js-only-act" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? 'Hide table' : 'Table'}<small>{rows.toLocaleString('en-US')} {rows === 1 ? 'row' : 'rows'}</small>
        </button>
        {share}
      </div>
      <div className="frame-table" id={id} hidden={!open}>{table}</div>
    </>
  );
}
