'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EvidenceTag, ScopeTag, SlowdownTerm } from '@/components/tools/EvidenceTag';
import { DistanceTag } from '@/components/tools/DistanceTag';
import { UnitLink as Link } from '@/components/UnitsProvider';
import ArrowTail from '@/components/ui/ArrowTail';
import { withEm } from '@/components/ui/withEm';
import { Choice, DataState } from '@/components/tools/ui';
import { loadHalf } from '@/lib/half';
import type { HalfGroup, HalfTool } from '@/lib/half-types';
import { HALF_TOOL_FILE, LINKED_LINE, NOT_A_PREDICTION, floorHM, linkedSentence, nearestMark, slowdownSentence, tooFewSentence, windowFor } from '@/lib/tools/half-to-full';
import { FinishStrip } from './FinishStrip';
import { loadErrorText } from '@/lib/error-text';

/** The term the sentence links at its first use on the page (/methodology#half-linking says what it is). */
const LINKED = 'records linked by name';
const SLOWDOWN = 'sustained slowdown';

/** A tool line with its one *…* accent, and its "records linked by name" linked to its definition. */
function linkedText(text: string): ReactNode {
  const i = text.indexOf(LINKED);
  if (i < 0) return withEm(text);
  return <>{withEm(text.slice(0, i))}<Link href="/methodology#half-linking" className="term-link">{LINKED}</Link>{withEm(text.slice(i + LINKED.length))}</>;
}

/** "33% of these marathons had a sustained slowdown." (or "of these recorded women’s marathons"), the term linked. */
function slowdownText(text: string): ReactNode {
  const i = text.indexOf(SLOWDOWN);
  if (i < 0) return text;
  return <>{text.slice(0, i)}<SlowdownTerm>{SLOWDOWN}</SlowdownTerm>{text.slice(i + SLOWDOWN.length)}</>;
}

const OPTIONS: { value: HalfGroup; label: string }[] = [{ value: 'all', label: 'All' }, { value: 'F', label: 'Recorded women' }, { value: 'M', label: 'Recorded men' }];
const GROUPS: HalfGroup[] = ['all', 'F', 'M'];

/**
 * The predictor's "After a half" panel (Pace Notes data, records linked by name): for a recent half and a marathon to
 * predict, the marathons 3 to 16 weeks after a half within 2:30 of the typed half's whole minute (the window of
 * lib/tools/half-to-full.ts), their typical time and the 8 in 10 between, the strip of their finishes with the round
 * times the data publishes (one axis for the three groups at the typed half, the signal at all marathons' round time),
 * their share with a sustained slowdown, and a choice of recorded women's or men's marathons. It replaces the 20K-pace
 * panel for half inputs inside the published range; the research card above is untouched and no
 * figure combines the two badges. Loaded (next/dynamic) only once a half input exists; the file is checked against the
 * sha the build recorded (lib/half.ts). Every sentence is built by lib/tools/half-to-full.ts, which verify-tools checks.
 */
export default function LinkedPanel({ sha, seconds, group, onGroup, speakFirst = false }: {
  sha: string;
  /** The typed half, seconds. */
  seconds: number;
  group: HalfGroup;
  onGroup: (group: HalfGroup) => void;
  /** The panel opened after the page did (a distance chip, a typed half moving into range): its first sentence is
   *  spoken too. Opened with the page, it arrives with the page and stays quiet. Read once, when the panel mounts. */
  speakFirst?: boolean;
}) {
  const [tool, setTool] = useState<HalfTool | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    let live = true;
    setError(null);
    loadHalf<HalfTool>(HALF_TOOL_FILE, sha).then(
      (data) => { if (live) setTool(data); },
      (e: unknown) => {
        if (!live) return;
        const reason = loadErrorText(e, 'This data could not be loaded.');
        setError(`${/[.!?]$/.test(reason) ? reason : `${reason}.`} The published estimates above are unaffected.`);
      },
    );
    return () => { live = false; };
  }, [sha, attempt]);

  const win = tool ? windowFor(tool, seconds, group) : null;
  // One axis for the three groups at this half (every published window's 5th to 95th percentile and marks), and the
  // signal at the round time nearest all marathons' median, so the chips move and narrow the bars in place and the
  // orange share always answers the same question ("under 4:00").
  const groupWins = tool ? GROUPS.map((g) => windowFor(tool, seconds, g)).filter((w): w is NonNullable<typeof w> => !!w) : [];
  const domain: [number, number] | undefined = groupWins.length
    ? [Math.min(...groupWins.map((w) => Math.min(w.q[0], ...w.marks.map(([t]) => t)))), Math.max(...groupWins.map((w) => Math.max(w.q[w.q.length - 1], ...w.marks.map(([t]) => t))))]
    : undefined;
  const allWin = tool ? windowFor(tool, seconds, 'all') : null;
  const signalAt = allWin ? nearestMark(allWin)?.[0] : undefined;
  // The panel's own sentence, spoken politely once it settles after the chips or the half change; the predictor's status
  // line speaks only the research estimate, so the new answer here was silent (post-merge review, round 3, October 31,
  // 2026). Its first sentence is spoken only when the panel opened after the page (`speakFirst`): a panel opened by a
  // distance chip or a typed half had said nothing but "Loading the data…" (round 4 review). Four seconds after it is
  // spoken the live line empties, so reading the panel in browse mode meets the sentence once.
  const tooFew = group === 'all' ? `Too few marathons after a half near ${floorHM(Math.round(seconds / 60) * 60)} to show.` : tool ? tooFewSentence(tool, group, seconds) : '';
  const said = tool ? (win ? linkedSentence(win, tool.Q, group).replace(/\*/g, '') : tooFew) : '';
  const [announce, setAnnounce] = useState('');
  const firstSaid = useRef<string | null>(null);
  const spoken = useRef(false);
  const speakOpening = useRef(speakFirst);
  useEffect(() => {
    if (!said) return undefined;
    if (firstSaid.current === null) {
      firstSaid.current = said;
      if (!speakOpening.current) return undefined;
    } else if (said === firstSaid.current && !spoken.current && !speakOpening.current) return undefined;
    let clear = 0;
    const id = window.setTimeout(() => {
      spoken.current = true;
      // Led by the words of the badge and chip above it, read from the panel ("Pace Notes data, includes unverified half
      // results: After a half near 1:40, …"): the predictor's status line speaks the research card's estimate about
      // 0.2 s earlier, and both name a "typical" marathon (post-merge review, round 6, October 31, 2026).
      const tags = Array.from(panel.current?.querySelector('.predictor-linked-tags')?.children ?? [], (t, i) => (i ? t.textContent!.replace(/^./, (c) => c.toLowerCase()) : t.textContent));
      setAnnounce(tags.length ? `${tags.join(', ')}: ${said}` : said);
      clear = window.setTimeout(() => setAnnounce(''), 4000);
    }, 1100);
    return () => { window.clearTimeout(id); window.clearTimeout(clear); };
  }, [said]);
  // A chip that changes what sits above it (the strip and its lines come back after "Too few…", or go) can leave the
  // pressed chip under the header or below the screen at 200% zoom and at 320 px: the reader sees the new chart but not
  // where focus is (post-merge review, round 6). After the change has drawn, a focused chip out of view is brought back,
  // the least distance that shows it (the page's scroll padding keeps it clear of the header).
  const groupRow = useRef<HTMLDivElement>(null);
  const shownGroup = useRef(group);
  useEffect(() => {
    if (shownGroup.current === group) return undefined;
    shownGroup.current = group;
    const frame = requestAnimationFrame(() => {
      const chip = document.activeElement;
      if (!(chip instanceof HTMLElement) || !groupRow.current?.contains(chip)) return;
      const r = chip.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      if (r.top < top || r.bottom > window.innerHeight) chip.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [group]);
  return (
    <section className="tool-panel predictor-linked" id="predictor-linked" data-half-scope="linked" aria-labelledby="predictor-linked-title" ref={panel} tabIndex={-1}>
      <p className="predictor-linked-tags"><EvidenceTag kind="data" /><ScopeTag /><DistanceTag /></p>
      <p className="sr-only" aria-live="polite">{announce}</p>
      <DataState error={error} loading={!error && !tool}>
        {tool && win ? (
          <>
            <p className="tool-panel-kicker">What runners actually ran</p>
            <p className="tool-nugget-text" id="predictor-linked-title">{withEm(linkedSentence(win, tool.Q, group))}</p>
            <p className="tool-panel-meta">{linkedText(LINKED_LINE)}</p>
            <FinishStrip q={win.q} Q={tool.Q} marks={win.marks.map(([s, share]) => ({ s, share }))} format={floorHM} domain={domain} signalAt={signalAt} bracketName="8 in 10" />
            <p className="predictor-linked-sus">{slowdownText(slowdownSentence(win, group))}</p>
          </>
        ) : tool ? (
          <>
            <p className="tool-state" id="predictor-linked-title">{tooFew}</p>
            <p className="tool-panel-meta">{linkedText(LINKED_LINE)}</p>
          </>
        ) : null}
      </DataState>
      {error ? (
        <button type="button" className="btn btn-secondary is-compact predictor-retry" onClick={() => {
          // The button goes away while the data reloads, so focus moves to the panel first.
          panel.current?.focus();
          setAttempt((n) => n + 1);
        }}>Try again</button>
      ) : (
        <div className="tool-field predictor-linked-group" ref={groupRow}>
          <span className="tool-label" aria-hidden="true">Marathons of</span>
          <Choice label="Marathons of" value={group} onChange={onGroup} options={OPTIONS} />
        </div>
      )}
      <p className="predictor-linked-not">{NOT_A_PREDICTION}</p>
      {/* The story's name in the chain (lib/chapters.ts), as the chapter's back link under this panel names it: one page,
          one name on the predictor (review, October 30, 2026). */}
      <p className="predictor-linked-more arrow-line"><Link href="/stories/half-to-full#after"><ArrowTail text="Half marathon to full" /></Link></p>
    </section>
  );
}
