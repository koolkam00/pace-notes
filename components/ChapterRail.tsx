import MarkerBadge from './ui/MarkerBadge';
import ChapterLink from './ChapterLink';
import RailBeats from './RailBeats.client';
import { chapterNumber, cleanPath, livePages, placeOf } from '@/lib/chapters';
import { PLACES } from '@/lib/menu-places';

/**
 * The chapter rail (the redesign spec, section 2.5): from 1180 px, a sticky left column of 200 px on a page in the race.
 * The marker and the chapter's title, its pages with the current one marked, and under it the page's beats as anchors,
 * the one in view marked (RailBeats). Pages place it as the first child of a .with-rail grid (layout.css); under 1180 px
 * it is not shown. Course pages have none: their nav.course-toc does the job. One of the menu's five places (/runners)
 * keeps the rail without the chapter's number: a visitor from the header was never told of a chapter 11 (December 21,
 * 2026; scripts/verify-menu.cjs).
 */
const RAIL_CHILDREN: readonly { href: string; label: string }[] = [{ href: '/report', label: 'Race report' }];

export default function ChapterRail({ path }: { path: string }) {
  const place = placeOf(path);
  if (!place) return null;
  const { chapter } = place;
  const here = cleanPath(path);
  const menuPlace = PLACES.some((p) => p.href === here);
  // An also-in-this-chapter tool (the pace band, the chooser, the predictor) is no row of the chain: it shows as an
  // indented current row after it, so the rail still says where the reader is (round 6).
  // The race report is a child of its chapter with no row of its own: it shows the same way, so the rail says where the
  // reader is (review round 1, December 19, 2026: nothing was marked current on /report).
  const also = 'child' in place ? chapter.also?.find((a) => a.href === here) ?? RAIL_CHILDREN.find((a) => a.href === here) : undefined;
  return (
    <aside className="rail chapter-rail">
      <nav aria-label={menuPlace ? chapter.title : `Chapter ${chapterNumber(chapter)}`}>
        {/* The chapter's number shows once: a chapter after the finish has it on its badge (as in ChapterCrumbs). */}
        {menuPlace ? null : <p className="rail-chapter"><MarkerBadge marker={chapter.marker} />{chapter.marker === chapterNumber(chapter)
          ? <span className="sr-only">Chapter {chapterNumber(chapter)}</span>
          : <span className="t-kicker">Chapter {chapterNumber(chapter)}</span>}</p>}
        <p className="rail-title">{chapter.title}</p>
        <ol className="rail-pages">
          {/* The chapter's hub (Every course) after its chain: the course pages' parent, reached from the rail. */}
          {[...livePages(chapter), ...(chapter.hub ? [chapter.hub] : [])].map((page) => (
            <li key={page.href}>
              <ChapterLink href={page.href} className="rail-link" {...(page.href === here ? { 'aria-current': 'page' as const } : {})}>{page.short}</ChapterLink>
              {page.href === here ? <RailBeats /> : null}
            </li>
          ))}
          {also ? (
            <li className="rail-also">
              <ChapterLink href={also.href} className="rail-link" aria-current="page">{also.label}</ChapterLink>
              <RailBeats />
            </li>
          ) : null}
        </ol>
      </nav>
    </aside>
  );
}
