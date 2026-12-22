import type { ReactNode } from 'react';
import { AllNumbers } from '@/components/ui/Values';
import type { HalfScope } from '@/lib/half-types';
import RailBeats from '@/components/RailBeats.client';
import HalfEnd from './HalfEnd';

/** The page's path and the name its crumbs, its breadcrumbs and its way back use. */
export const HALF_PATH = '/half';
export const HALF_NAME = 'Half marathon';

/**
 * The line over /half's H1: the page's name, "Half marathon", the menu's words (its H1 is the page's finding, so the name is said
 * here). /half sits off the chapter chain (like the Top 100 charts), so it has no chapter to name. One crumb style on
 * the site (December 19, 2026): kicker capitals, parents only, " · " between them; until then this read "Pace Notes ›
 * The half marathon", with a link home the header's name already is. The JSON-LD breadcrumbs (app/half/page.tsx) keep
 * the full trail.
 */
export function HalfCrumbs() {
  return <span className="half-crumb-here" aria-current="page">{HALF_NAME}</span>;
}

/**
 * The half-marathon page's frame: a story page's markup (the reading, its beats, one All numbers fold ending on the
 * page's methods, the closing stack) without the reading bar or the chapter end, since /half is off the chain. From
 * 1180 px it takes the stories' grid, so its column sits where a story's does (the half story it hands off to among
 * them): the rail names the page and lists its beats (RailBeats), the one in view marked; it names no chapter. The root
 * names the scope of every figure on it for verify-half: "verified" (half finishes in verified results, no chip) or
 * "linked" (records linked by name, one scope chip). `foot` is a surface of another scope set after the page's All
 * numbers and before its closing stack (how halves are paced: every usable result, its own root and its own chip); the
 * verifier reads it apart from the page's scope.
 */
export default function HalfPage({ scope, numbers = [], how, foot, children }: {
  scope: HalfScope; numbers?: ReactNode[]; how: `/methodology#${string}`; foot?: ReactNode; children: ReactNode;
}) {
  return (
    <div className="story-page half-page with-rail" data-half-scope={scope}>
      <aside className="rail chapter-rail half-rail">
        <nav aria-label="On this page">
          <p className="rail-title">{HALF_NAME}</p>
          <div className="rail-pages half-rail-beats"><RailBeats /></div>
        </nav>
      </aside>
      <article className="story-flow">
        {children}
        <AllNumbers tables={numbers} className="story-numbers" how={how} />
        {foot}
        <HalfEnd />
      </article>
    </div>
  );
}
