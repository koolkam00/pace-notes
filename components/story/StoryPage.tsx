import { Children, cloneElement, isValidElement, type ComponentProps, type ReactNode } from 'react';
import { joinRanges } from '@/components/ui/keepTogether';
import { bindUnits, emClass } from '@/components/ui/bind';
import Reading, { type Figure } from '@/components/ui/Reading';
import { ChapterCrumbs } from '@/components/ui/ChapterHeader';
import ChapterRail from '@/components/ChapterRail';
import ChapterEnd from '@/components/ChapterEnd';
import PageActions from '@/components/share/PageActions';
import RelatedTool from './RelatedTool';
import { UnitLink as Link } from '@/components/UnitsProvider';
import ByUnits from '@/components/ui/ByUnits.client';
import { AllNumbers, tablesNote, type TablesNote } from '@/components/ui/Values';
import type { TRACKED_SECTIONS } from '@/lib/analytics-policy';
import { howWeKnowOf, readingAttrs } from '@/lib/chapters';
import { readingOf, type Nugget, type NuggetText } from '@/lib/nuggets';
import { STORIES } from '@/lib/stories';

type Track = (typeof TRACKED_SECTIONS)[number];

export const TERM_HREF = '/methodology#sustained-slowdown';
/**
 * The half pages' term: half and marathon records linked by name, explained on /methodology#half-linking. Opt-in
 * (`linked`), since the Top 100 charts use the same words for marathon records linked across races.
 */
export const LINKED_HREF = '/methodology#half-linking';
/** The terms a sentence can link to their definitions on /methodology, each at its first use on the page. */
const SLOWDOWN_TERM = { re: /\bsustained[ -]slowdowns?\b/i, href: TERM_HREF };
const LINKED_TERM = { re: /\brecords linked by name\b/i, href: LINKED_HREF };
type Term = typeof SLOWDOWN_TERM;

/** A range ("35–40K", "2022–26") never breaks at its dash: a word joiner holds the two ends together. */
export const keep = joinRanges;

/** The text with the first use of each pending term linked to its definition (and taken off `pending`). */
function linkTerms(body: string, pending: Term[]): ReactNode {
  const hits = pending.map((t) => ({ t, m: t.re.exec(body) })).filter((h): h is { t: Term; m: RegExpExecArray } => !!h.m);
  if (!hits.length) return body;
  const { t, m } = hits.reduce((a, b) => (b.m.index < a.m.index ? b : a));
  pending.splice(pending.indexOf(t), 1);
  return <>{body.slice(0, m.index)}<Link href={t.href} className="term-link">{m[0]}</Link>{linkTerms(body.slice(m.index + m[0].length), pending)}</>;
}

/**
 * A sentence with its one *…* accent as <em>. With `term`, the first "sustained slowdown" in it links to its definition
 * on /methodology (.term-link); with `linked` (the half pages' linked figures), so does the first "records linked by
 * name" (/methodology#half-linking). Pages pass them once, at the terms' first use (the redesign spec, section 3.10).
 */
export function rich(text: string, { term = false, linked = false, plain = false }: { term?: boolean; linked?: boolean; plain?: boolean } = {}): ReactNode {
  const parts = bindUnits(keep(text)).split(/(\*[^*]+\*)/).filter(Boolean);
  const pending: Term[] = [...(term ? [SLOWDOWN_TERM] : []), ...(linked ? [LINKED_TERM] : [])];
  return parts.map((part, i) => {
    const accent = part.startsWith('*') && part.endsWith('*') && part.length > 2;
    const body = accent ? part.slice(1, -1) : part;
    const node = linkTerms(body, pending);
    return accent && !plain ? <em key={i} className={emClass(body)}>{node}</em> : <span key={i}>{node}</span>;
  });
}

/** A nugget text (or both unit versions of it), rendered with its accent; a fallback is shown without one. */
export function SayText({ text, term = false, plain = false }: { text: NuggetText; term?: boolean; plain?: boolean }) {
  if (typeof text === 'string' || text.mi === text.km) return <>{rich(typeof text === 'string' ? text : text.mi, { term, plain })}</>;
  return <ByUnits mi={rich(text.mi, { term, plain })} km={rich(text.km, { term, plain })} />;
}

/** The sentence a page shows for a nugget: the headline when its guard holds, the plain fallback when it does not. */
export function Say({ nugget, term = false }: { nugget: Nugget; term?: boolean }) {
  return <SayText text={nugget.guard ? nugget.headline : nugget.fallback} term={term} plain={!nugget.guard} />;
}

/**
 * A story page (the redesign spec, section 4.1, under section 00): the reading, at most six beats, one "Tables"
 * disclosure holding every chart's table (`numbers`, each a `<Values bare …/>`), and the closing stack, with the chapter
 * rail beside them from 1180 px. Every section is a tracked beat: hero, chapter-1 … chapter-n, related.
 */
export function StoryPage({ path, className, numbers = [], halfScope, children }: {
  path: string; className?: string; numbers?: ReactNode[];
  /** A half-marathon story names the scope of its figures on its root for verify-half ("linked": records linked by name). */
  halfScope?: 'verified' | 'linked';
  children: ReactNode;
}) {
  // A story ends on the tool that takes the reader's own race (RelatedTool), over the chapter's closing stack and its
  // next card; an analysis or an explainer drawn with this shell has no tool row. Its row of actions stands under its
  // lead figure (StoryHero).
  const story = path.startsWith('/stories/') ? STORIES.find((s) => `/stories/${s.slug}` === path) : undefined;
  // The row under the lead figure says what the fold at the foot holds: its count of tables, or a lone table's rows.
  const note = tablesNote(numbers);
  const beats = Children.map(children, (c) => (isValidElement<ComponentProps<typeof StoryHero>>(c) && c.type === StoryHero ? cloneElement(c, { tables: note }) : c));
  const body = <>{beats}<AllNumbers tables={numbers} className="story-numbers" how={howWeKnowOf(path) ?? undefined} />{story ? <RelatedTool slug={story.slug} /> : null}</>;
  return (
    <div className={`story-page with-rail${className ? ` ${className}` : ''}`} {...readingAttrs(path)}>
      <ChapterRail path={path} />
      <article className="story-flow">
        {/* A half story's scope covers its own figures and tables, not the chapter end, whose next card is another page's. */}
        {halfScope ? <div className="story-half-scope" data-half-scope={halfScope}>{body}</div> : body}
        <ChapterEnd path={path} readingOf={readingOf} />
      </article>
    </div>
  );
}

/**
 * The opener: crumbs, the H1, then the reading (figure, unit line, sentence, a small instrument). No question dek: the
 * finding comes first, and the question lives in the page's title and description. A `dek` is a line that earns its
 * place (the pacing types' continuation of the home page's guess). With no figure, sentence or instrument (the race
 * replay, whose replay is its reading), the hairline under the H1 goes too, so the H1 sits straight over the children.
 */
export function StoryHero({ path, title, dek, figure, figures, variant, unitLine, sentence, instrument, fallback, stacked = false, label = 'The reading', id, crumbs, tables, children }: {
  path: string; title: ReactNode; dek?: ReactNode; figure?: Figure; figures?: [Figure, Figure]; variant?: 'figure' | 'pair';
  unitLine?: ReactNode; sentence?: ReactNode; instrument?: ReactNode; fallback?: boolean;
  /** The instrument runs under the figure across the whole column at every width, as on a phone: a plot that carries its
   *  own readout (a line profile, a picker). Everything else, a ruler or a bar included, sits to the right of the figure
   *  from 900 px, as /slowdown's opener does (December 23, 2026: a full-width ruler under a figure left the opener's
   *  right half empty). */
  stacked?: boolean;
  label?: string;
  /** Names the opener as the rail's first row (/half, whose rail has no row for the page itself). */
  id?: string;
  /** The crumbs over the H1: the page's chapter (ChapterCrumbs) by default; a page off the chain (/half) passes its own. */
  crumbs?: ReactNode;
  /** What the page's fold holds (tablesNote): StoryPage hands it over. */
  tables?: TablesNote | null;
  children?: ReactNode;
}) {
  const bare = !figure && !figures && !sentence && !instrument;
  // Every story and /finish-times is shared from the row under its lead figure; the half pages place their own
  // (components/half/HalfActions.tsx).
  const shared = path.startsWith('/stories/') ? STORIES.find((s) => `/stories/${s.slug}` === path)?.title : path === '/finish-times' ? 'Marathon finish times' : undefined;
  return (
    <section className={`story-hero-beat${bare ? ' is-bare' : ''}`} id={id} data-track-section="hero" data-beat={label}>
      {/* Every page in the chain sets its H1 at one size (round 4: stories 84 px beside analyses' and tools' 68 px
          read as two sites in one chapter): the title size. */}
      <Reading crumbs={crumbs ?? <ChapterCrumbs path={path} />} title={typeof title === 'string' ? rich(title) : title} titleSize="title" dek={dek}
        variant={variant ?? (figures ? 'pair' : 'figure')} figure={figure} figures={figures} unitLine={unitLine}
        sentence={sentence} instrument={instrument} fallback={fallback} stacked={stacked} />
      {children}
      {shared ? <PageActions path={path} title={shared} tables={tables} /> : null}
    </section>
  );
}

/**
 * One beat: its finding as the H2, at most one short dek, one figure. `label` names it in the rail and the reading bar;
 * `aliases` keep the ids of beats folded into this one, so old links still land here.
 */
export function Beat({ id, track, label, title, dek, how, aliases = [], className, children }: {
  id: string; track: Track; label: string; title: Nugget | ReactNode; dek?: ReactNode;
  /** How to use the beat's control ("Step from 1:15 to 3:00, 5 minutes at a time."), after the dek: said only with
   *  JavaScript (.js-only, app/layout.tsx), since a static page's needle cannot move (round 5 review, October 31, 2026). */
  how?: string; aliases?: string[]; className?: string; children: ReactNode;
}) {
  const heading = title && typeof title === 'object' && 'guard' in (title as Nugget) ? <Say nugget={title as Nugget} /> : (title as ReactNode);
  const said = typeof dek === 'string' ? keep(dek) : dek;
  return (
    <section id={id} className={`beat story-beat${className ? ` ${className}` : ''}`} aria-labelledby={`${id}-title`} data-beat={label} {...{ 'data-track-section': track }}>
      {aliases.map((alias) => <span key={alias} id={alias} className="beat-alias" aria-hidden="true" />)}
      <div className="beat-head">
        <h2 id={`${id}-title`} className="t-h2 story-beat-title">{heading}</h2>
        {dek ? <p className="story-beat-dek">{said}{how ? <span className="js-only"> {keep(how)}</span> : null}</p>
          : how ? <p className="story-beat-dek js-only">{keep(how)}</p> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * A beat that moved to another page. Its old anchor stays, holding one line that shows only when a link lands on it
 * (:target), so deep links into the old page still arrive somewhere and nobody else sees a second way out.
 */
export function Moved({ id, href, children }: { id: string; href: string; children: ReactNode }) {
  return <p id={id} className="story-moved"><Link href={href}>{children}</Link></p>;
}
