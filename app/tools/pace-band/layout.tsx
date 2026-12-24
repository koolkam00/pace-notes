import '../../styles/pages/tools/pace-band-strip.css';
import '../../styles/pages/tools/pace-band.css';
import type { ReactNode } from 'react';

// The pace band's sheets: its own and the wristband strips it shares with the race planner.
// Since December 19, 2026 every tool page has one shell: the full container, no chapter rail (the tool keeps its place
// in the chain through its closing stack).
export default function PaceBandLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
