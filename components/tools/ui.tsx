'use client';

import { EvidenceTag } from '@/components/tools/EvidenceTag';
import BigNumber from '@/components/ui/BigNumber';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useUnits } from '@/components/UnitsProvider';
import { withUnits } from '@/lib/unit-preference';
import { trackAnalytics } from '@/lib/analytics';

/**
 * A segmented choice of 2 to 5 options: buttons in role="group" with aria-pressed (the pattern the verifiers read),
 * drawn as the site's segmented control (app/styles/components/segmented.css) with the pressed option raised. No thumb
 * script: the pressed button carries the raised surface itself, so nothing moves on load.
 */
export function Choice<T extends string | number>({ label, options, value, onChange, small = false, className }: {
  label: string; value: T; onChange: (v: T) => void; small?: boolean;
  /** A class of the control's own beside `seg tool-choice`, also given to its buttons and labels as `<class>-btn` and
      `<class>-label` (the band's Splits choice names itself, so the recording check can tell it from any other choice). */
  className?: string;
  /** `disabled` keeps an option in view, focusable and named by its `title`, but not choosable (aria-disabled). */
  options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[];
}) {
  return (
    <div className={`seg tool-choice${small ? ' is-small' : ''}${className ? ` ${className}` : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={`seg-btn${className ? ` ${className}-btn` : ''}`} aria-pressed={o.value === value} aria-disabled={o.disabled || undefined}
          title={o.disabled ? o.title : undefined} onClick={() => { if (!o.disabled) onChange(o.value); }}><span className={`seg-label${className ? ` ${className}-label` : ''}`}>{o.label}</span></button>
      ))}
    </div>
  );
}

/**
 * The goal bar (phones, goal-driven tools; the redesign spec, section 3.5): once the inputs have scrolled out of view, a
 * slim night stepper sticks to the bottom of the results, "− 4:00 · 9:09/mi +", so the goal can be nudged while reading
 * what it does (the goal tools pass the field's own 5-minute step, lib/tools/plan.ts GOAL_STEP_S). It is the results' last child, inside the left-out results region, and hidden from 900 px, where the
 * inputs stay in view beside the results.
 */
export function GoalBar({ label, onStep, step = 60, labels, disabled, children }: {
  label: string; onStep: (delta: number) => void; step?: number; labels?: [string, string]; disabled?: [boolean, boolean]; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const workspace = ref.current?.closest('.tool-workspace');
    const inputs = workspace?.querySelector('.tool-inputs');
    if (!workspace || !inputs || typeof IntersectionObserver !== 'function') return undefined;
    // Shown once the inputs have scrolled up out of view and until the page's closing stack comes up, and stepped away
    // while an actions row (Copy link, Print) is on screen, so the bar (fixed, taking no room) never sits over a button
    // it would hide, the next card or the footer.
    let above = false, ended = false;
    const actions = new Set<Element>();
    const end = document.querySelector('.chapter-end');
    const update = () => setShown(above && !ended && actions.size === 0);
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === inputs) above = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        else if (entry.isIntersecting) actions.add(entry.target);
        else actions.delete(entry.target);
      }
      update();
    });
    // The closing stack counts as reached once its top comes up into the bar's own strip at the foot of the screen.
    const foot = new IntersectionObserver(([entry]) => { ended = entry.isIntersecting || entry.boundingClientRect.top < 0; update(); }, { rootMargin: '0px 0px -88px 0px' });
    io.observe(inputs);
    if (end) foot.observe(end);
    workspace.querySelectorAll('.tool-share').forEach((row) => io.observe(row));
    return () => { io.disconnect(); foot.disconnect(); };
  }, []);
  const amount = step >= 60 ? `${step / 60} minute${step === 60 ? '' : 's'}` : `${step} seconds`;
  const [faster, slower] = labels ?? ['faster', 'slower'];
  return (
    <div ref={ref} className="tool-goalbar night no-print" data-shown={shown ? '' : undefined} aria-hidden={shown ? undefined : true}>
      <button type="button" tabIndex={shown ? undefined : -1} aria-disabled={disabled?.[0] || undefined} aria-label={`${label}: ${amount} ${faster}`} onClick={() => { if (!disabled?.[0]) onStep(-step); }}>−</button>
      <span className="tool-goalbar-value">{children}</span>
      <button type="button" tabIndex={shown ? undefined : -1} aria-disabled={disabled?.[1] || undefined} aria-label={`${label}: ${amount} ${slower}`} onClick={() => { if (!disabled?.[1]) onStep(step); }}>+</button>
    </div>
  );
}

/**
 * A tool's secondary fields (December 22, 2026: every tool opens on its main field, then the result, and what refines it
 * comes after). On a phone they are a form of their own under the result card (`under`); from 900 px they belong to the
 * input column (`inside`), so the whole column stays in view beside a long result. The server draws the phone's order,
 * which the grid already sets at the left on a wide screen (tools.css .tool-inputs.is-more), so moving them on the first
 * paint of a wide screen shifts nothing and the focus order is always the order on screen.
 */
export function useSecondary(fields: ReactNode, label: string, className?: string): { inside: ReactNode; under: ReactNode } {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 900px)');
    const read = () => setWide(query.matches);
    read();
    query.addEventListener('change', read);
    return () => query.removeEventListener('change', read);
  }, []);
  return wide ? { inside: fields, under: null }
    : { inside: null, under: <form className={`tool-inputs is-more${className ? ` ${className}` : ''}`} onSubmit={(e) => e.preventDefault()} aria-label={label}>{fields}</form> };
}

/** A big number with a label, for headline results. */
export function Stat({ label, value, sub, tone }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'warn' | 'bad' | 'muted' }) {
  return (
    <div className={`tool-stat${tone ? ` is-${tone}` : ''}`}>
      <span className="tool-stat-label">{label}</span>
      <strong className="tool-stat-value">{value}</strong>
      {sub ? <span className="tool-stat-sub">{sub}</span> : null}
    </div>
  );
}

/**
 * A panel whose header says what kind of evidence is inside: Pace Notes data, published research or official standards.
 * Panels of plain calculations from the visitor's own inputs (splits, pace charts) leave out `kind` and carry no badge.
 */
export function EvidencePanel({ kind, title, meta, children, id }: { kind?: 'data' | 'research' | 'official'; title: ReactNode; meta?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className={`tool-panel panel-${kind ?? 'plain'}`} id={id}>
      <header className="tool-panel-head">
        {kind ? <EvidenceTag kind={kind} /> : null}
        <h2 className="tool-panel-title">{title}</h2>
        {meta ? <p className="tool-panel-meta">{meta}</p> : null}
      </header>
      {children}
    </section>
  );
}

/** Marks results computed from a tool's example inputs, the same way in every tool: one quiet line. Hide it once the visitor changes anything. */
export function ExampleNote({ children }: { children?: ReactNode }) {
  return (
    <p className="tool-example">
      <span className="tool-example-tag">Example</span>
      <span>{children ?? 'Type yours; everything updates as you type.'}</span>
    </p>
  );
}

/** Copy the page's address (with the units on screen, so it opens the same way for someone else); `copied` for 1.8 s. */
export function useCopyLink() {
  const [copied, setCopied] = useState(false);
  const { units } = useUnits();
  const copy = async () => {
    const { origin, pathname, search, hash } = window.location;
    try {
      await navigator.clipboard.writeText(origin + withUnits(pathname + search + hash, units));
      trackAnalytics('tool_used', { action: 'copy_link' });
      setCopied(true); setTimeout(() => setCopied(false), 1800);
    } catch { /* clipboard unavailable */ }
  };
  return { copied, copy };
}

/**
 * Copy link, and Print only where a page's result is made to print (`print`: the pace calculator's splits, the qualifying
 * list; the planner and the pace band pass their own print buttons as `extra`). `.share-bar` keeps these out of the count
 * of tool edits (components/SiteAnalytics.tsx): a copied link is counted on its own, and so is printing. A tool with no
 * print action carries `CopyLink` on its result card instead (round 6: a lone outlined button on its own row).
 */
export function ShareBar({ print = false, extra }: { print?: boolean; extra?: ReactNode }) {
  const { copied, copy } = useCopyLink();
  return (
    <div className="tool-share share-bar no-print">
      {/* The page's own action first (the pace band's print), then Print, then Copy link, the same underlined text
          action it is on the planner and on every result card (December 19, 2026: it was a pill here, ahead of the
          primary button). */}
      {extra}
      {print ? <button type="button" className="btn btn-secondary" data-not-edit onClick={() => window.print()}>Print</button> : null}
      <button type="button" className="tool-copy-button" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
      <span className="sr-only" aria-live="polite">{copied ? 'Link copied to the clipboard' : ''}</span>
    </div>
  );
}

/**
 * Copy link on the result it shares (round 6): a quiet text button, 44 px tall, in the share bar's classes so a copied
 * link is never counted as an edit. It sits in the card's foot row (ReadingFoot), never beside the kicker, so a kicker
 * keeps its one line at every phone width.
 */
export function CopyLink() {
  const { copied, copy } = useCopyLink();
  return (
    <span className="tool-share share-bar no-print tool-copy">
      <button type="button" className="tool-copy-button" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
      <span className="sr-only" aria-live="polite">{copied ? 'Link copied to the clipboard' : ''}</span>
    </span>
  );
}

/**
 * A night card's foot row: its evidence badge (if it has one) at the left and Copy link at the right, so every tool
 * shares its result from the same place.
 */
export function ReadingFoot({ badge, copy = true, className }: { badge?: ReactNode; copy?: boolean; className?: string }) {
  if (!badge && !copy) return null;
  return <div className={`tool-reading-foot${badge ? '' : ' is-copy-only'}${className ? ` ${className}` : ''}`}>{badge ?? null}{copy ? <CopyLink /> : null}</div>;
}

/**
 * A tool's lead (round 6): the Pace Notes data reading that the card into the page promises, first on the page and on
 * paper: the badge, the figure, the line that says what it counts, then the instrument that draws it (`children`). The
 * visitor's own calculation follows it on the night card.
 */
export function DataLead({ id, titleId, figure, line, children, className }: {
  id?: string; titleId: string;
  figure: { value: string; unit?: string; sr: string };
  line: ReactNode; children?: ReactNode; className?: string;
}) {
  return (
    <section className={`tool-lead${className ? ` ${className}` : ''}`} id={id} aria-labelledby={titleId}>
      <EvidenceTag kind="data" />
      <h2 className="tool-lead-title" id={titleId}>
        <BigNumber value={figure.value} unit={figure.unit} sr={figure.sr} size="l" />
        <span className="tool-lead-line">{line}</span>
      </h2>
      {children}
    </section>
  );
}

/**
 * Loading and error states for data panels. The status sits in one region that stays mounted while the panel is,
 * so screen readers hear each change once instead of a region appearing and disappearing.
 */
export function DataState({ error, loading, children }: { error?: string | null; loading?: boolean; children?: ReactNode }) {
  return (
    <>
      {/* Visually hidden and absolutely positioned, so it adds no gap inside grid layouts. */}
      <p className="sr-only" aria-live="polite">{error ?? (loading ? 'Loading the data…' : '')}</p>
      {/* The live region above carries the text for assistive tech; the visible copy is not read twice. */}
      {error ? <p className="tool-state is-error" aria-hidden="true">{error}</p> : loading ? <p className="tool-state" aria-hidden="true">Loading the data…</p> : children}
    </>
  );
}
