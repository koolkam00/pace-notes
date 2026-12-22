import type { ReactNode } from 'react';
import { UnitLink as Link } from '@/components/UnitsProvider';
import { EvidenceTag } from '@/components/tools/EvidenceTag';
import ChapterEnd from '@/components/ChapterEnd';
import EndStrip from '@/components/EndStrip';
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
 * The opener of every /tools page (the site-ten spec, sections 0.3 and 5): the H1 in the words the menu uses and one line of purpose. A tool does
 * not dress as a chapter: no marker plate and no chapter number over its name, though a tool in the race still ends on
 * its chapter's next page (ToolEnd). No "Tools" line over the H1 (December 22, 2026: the header already marks Tools, and
 * the line pushed some tools' titles 52 px under the others'), so every tool's title starts where an index page's does
 * (layout.css --head-top); a page under another page of the section (a race's standards, one goal's pace) keeps one
 * line with its parent, set in the space over the title. The breadcrumb is also JSON-LD. No hue, no rule, no icon, and no row of badges:
 * each badge sits on the panel its evidence feeds.
 */
export function ToolPageHeader({ path, title, dek, trail, children }: {
  path: string; title: ReactNode; dek?: ReactNode;
  /** The breadcrumb below "Tools" (JSON-LD): [label, href?] pairs, the page's own name last. */
  trail: [string, string?][]; children?: ReactNode;
}) {
  const parent = trail.slice(0, -1);
  const line = parent.filter(([, href]) => href);
  return (
    <header className={`tool-header${line.length ? ' has-crumbs' : ''}`} data-tool-path={path}>
      {line.length ? (
        <div className="reading-crumbs t-kicker tool-crumbs">
          {line.map(([label, href]) => <Link key={label} href={href!} className="crumb-chapter">{label}</Link>)}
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
export function ToolHeader({ slug, title, dek, children }: { slug: string; title?: ReactNode; dek?: ReactNode | null; children?: ReactNode }) {
  const tool = toolBySlug(slug)!;
  return (
    <ToolPageHeader path={`/tools/${slug}`} title={title ?? tool.title} dek={dek === undefined ? tool.dek : dek}
      trail={[[tool.title]]}>
      {children}
    </ToolPageHeader>
  );
}

/**
 * How a tools page ends (the redesign spec, section 2.6): a tool in the race ends on the chapter's closing stack (the next
 * page as a ruled row, then the strip); a reference tool on the strip alone (EndStrip): back to every tool, how we know,
 * and "Was this useful?". One way forward, one way back. `numbers`: the page's "All numbers" of measured figures ends on its
 * methods link (the goal pages, the planner's mats, the pace band's observed mats, weather match's mornings), so the row
 * is the way back alone, as on a story; a tool whose tables are its own calculations, official standards or none keeps
 * "How we know" in the row (release, October 20; verify-chapters rule 11).
 */
export function ToolEnd({ path, how, numbers = false }: { path: string; how: `/methodology#${string}`; numbers?: boolean }) {
  if (placeOf(path)) return <ChapterEnd path={path} readingOf={settledReadingOf} how={!numbers} />;
  return (
    <div className="chapter-end tool-end">
      <EndStrip back={{ href: '/tools', label: 'All tools' }} how={numbers ? null : how} />
    </div>
  );
}
