import '../../styles/pages/tools/pace-band-strip.css';
import '../../styles/pages/tools/plan.css';
import type { ReactNode } from 'react';

// The race planner's sheets: its own and the wristband strips it shares with the pace band (printed). Since December 18,
// 2026 (the site-ten spec, section 2) the page takes the full container, two columns from 900 px, and so is no longer in
// the chain's frame with the chapter rail; its place in the chain is the chapter line over its title and the closing stack.
export default function PlanLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
