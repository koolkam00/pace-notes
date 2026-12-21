'use client';
import { useId, useState, type ReactNode } from 'react';

/**
 * The action under a chart's plot (the site-ten spec, section 0.5, step 6): words only, no icon. "Table 30 rows" opens
 * the chart's table twin under the row and becomes "Hide table"; it is at least 48 × 44. Without JavaScript the table
 * shows and the button goes (app/layout.tsx NO_SCRIPT_STYLE).
 *
 * The spec also lists "Save image" and "Share" here. Every page that carries this row ends its frame on the share
 * panel (components/share/SharePanel.tsx: Share, Copy link, Save image, under the picture they send), a few lines
 * below, so the two verbs stood twice on one phone screen and did the same thing twice (a review, December 19, 2026).
 * Each verb now has one home: the table here, sharing and saving in the panel.
 */
export default function FrameActions({ rows, table }: { rows: number; table: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className="frame-acts">
        <button type="button" className="frame-act js-only-act" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? 'Hide table' : 'Table'}<small>{rows.toLocaleString('en-US')} {rows === 1 ? 'row' : 'rows'}</small>
        </button>
      </div>
      <div className="frame-table" id={id} hidden={!open}>{table}</div>
    </>
  );
}
