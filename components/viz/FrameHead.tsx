import type { ReactNode } from 'react';
import { EvidenceTag, type EvidenceKind } from '@/components/tools/EvidenceTag';

/**
 * The kicker row that opens a chart's frame (the site-ten spec, section 0.5, step 1): on the left where the chart sits
 * ("Chart 1 of 100 · Finish times"), on the right its one evidence badge, a link to /methodology#evidence. 44 px tall,
 * so the badge's hit area never reaches the headline under it. A frame inside another link passes `link={false}`.
 */
export default function FrameHead({ kicker, evidence = 'data', link = true }: { kicker: ReactNode; evidence?: EvidenceKind | null; link?: boolean }) {
  return (
    <div className="frame-head">
      <span className="t-kicker frame-kicker">{kicker}</span>
      {evidence ? <EvidenceTag kind={evidence} link={link} /> : null}
    </div>
  );
}

/** The value axis's title in words, with its unit, above the plot and left-aligned; never rotated (section 0.5, step 4). */
export function AxisTitle({ children }: { children: ReactNode }) {
  return <p className="frame-axis-title">{children}</p>;
}
