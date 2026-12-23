import type { ReactNode } from 'react';
import { UnitLink as Link } from '@/components/UnitsProvider';
import Arrow from '@/components/ui/Arrow';

/**
 * Next steps from a result: one row per page it opens, with the result filled in (the redesign spec, section 3.5:
 * "Turn this into a pace band →", rows, not cards). The value travels in the link's query only (analytics keeps a page's
 * path alone), and the page it opens shows it in its own masked workspace, as if typed. Following a link is not a tool
 * edit: components/SiteAnalytics.tsx counts typing, choices and buttons.
 */
export function ToolHandoffs({ label, links }: { label: string; links: { href: string; title: string; text: ReactNode }[] }) {
  if (!links.length) return null;
  return (
    <nav className="tool-handoffs no-print" aria-label={label}>
      <p className="tool-handoffs-label">{label}</p>
      <ul>
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href}><span className="tool-handoff-text"><b>{l.title}</b><span>{l.text}</span></span><Arrow /></Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
