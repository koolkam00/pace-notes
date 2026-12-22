import { Fragment, type ReactNode } from 'react';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { EvidenceTag } from '@/components/tools/EvidenceTag';
import Arrow from '@/components/ui/Arrow';
import ChapterEnd from '@/components/ChapterEnd';
import PageFeedback from '@/components/PageFeedback';
import { placeOf } from '@/lib/chapters';
import { settledReadingOf } from '@/lib/nuggets';
import { toolBySlug, type ToolEvidence } from '@/lib/tools/registry';
import { JsonLd, breadcrumbs } from '@/lib/seo';

/** A tool's evidence badge, linked to /methodology#evidence. `compact` (inside a row that is itself a link) is a plain label. */
export function EvidenceBadge({ kind, compact = false }: { kind: ToolEvidence; compact?: boolean }) {
  return <EvidenceTag kind={kind} link={!compact} />;
}

/** A title whose hyphenated words never break at the hyphen ("Marathon race-day projector"). */
const unbroken = (title: string) => title.split(/(\S+-\S+)/).map((part, i) => (i % 2 ? <span key={i} className="nowrap">{part}</span> : part));

/**
 * The opener of every /tools page (the site-ten spec, sections 0.3 and 5): one plain crumb line ("Tools", the same
 * word on every tool since December 19, 2026, and a parent page for a page under one; none on the two pages the menu
 * names itself, Plan a race and Compare your finish), the H1 in the words the menu uses and one line of purpose. A tool does
 * not dress as a chapter: no marker plate and no chapter number over its name, though a tool in the race still ends on
 * its chapter's next card (ToolEnd). The breadcrumb is also JSON-LD. No hue, no rule, no icon, and no row of badges:
 * each badge sits on the panel its evidence feeds.
 */
export function ToolPageHeader({ path, title, dek, trail, crumbs = true, children }: {
  path: string; title: ReactNode; dek?: ReactNode;
  /** False on a page the menu names itself ("Plan a race", "Compare your finish"): no visible crumb line, so it opens on its H1, as the spec draws it; the JSON-LD stays. */
  crumbs?: boolean;
  /** The breadcrumb below "Tools": [label, href?] pairs, the page's own name last. */
  trail: [string, string?][]; children?: ReactNode;
}) {
  const parent = trail.slice(0, -1);
  return (
    <header className="tool-header" data-tool-path={path}>
      {crumbs ? (
        <div className="reading-crumbs t-kicker tool-crumbs is-plain">
          <Link href="/tools" className="crumb-chapter">Tools</Link>
          {parent.map(([label, href]) => (
            <Fragment key={label}><span aria-hidden="true">·</span>{href ? <Link href={href} className="crumb-chapter">{label}</Link> : <span>{label}</span>}</Fragment>
          ))}
        </div>
      ) : null}
      <h1 className="tool-title t-title">{typeof title === 'string' ? unbroken(title) : title}</h1>
      {dek ? <p className="tool-dek">{dek}</p> : null}
      {children}
      <JsonLd data={breadcrumbs([['Pace Notes', '/'], ['Runner tools', '/tools'], ...parent.filter(([, href]) => href), trail[trail.length - 1]])} />
    </header>
  );
}

/** The opener of a registered tool: its name and purpose from lib/tools/registry.ts (one name: the H1 is the title). */
/** `dek={null}` leaves the registry's line out (the planner, whose inputs are the first thing on the screen). */
export function ToolHeader({ slug, title, dek, crumbs, children }: { slug: string; title?: ReactNode; dek?: ReactNode | null; crumbs?: boolean; children?: ReactNode }) {
  const tool = toolBySlug(slug)!;
  return (
    <ToolPageHeader path={`/tools/${slug}`} title={title ?? tool.title} dek={dek === undefined ? tool.dek : dek} crumbs={crumbs}
      trail={[[tool.title]]}>
      {children}
    </ToolPageHeader>
  );
}

/**
 * How a tools page ends (the redesign spec, section 2.6; one order on every page since December 22, 2026): the next card
 * where the tool is in the race, the way back, always to every tool, then "Was this useful?". The page's methods are at
 * the foot of its measured figures (HowLink) and in the footer, not in this stack a second time.
 */
export function ToolEnd({ path }: { path: string }) {
  if (placeOf(path)) return <ChapterEnd path={path} readingOf={settledReadingOf} back={ALL_TOOLS} />;
  return (
    <div className="chapter-end tool-end">
      <p className="chapter-end-links">
        <Link href={ALL_TOOLS.href} className="chapter-prev"><Arrow dir="left" /><span>{ALL_TOOLS.label}</span></Link>
      </p>
      <PageFeedback />
    </div>
  );
}

const ALL_TOOLS = { href: '/tools', label: 'All tools' };
