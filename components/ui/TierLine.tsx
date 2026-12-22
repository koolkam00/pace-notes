import { tierLine } from '@/lib/tiers';

// Apart from TierTag.tsx: only the half's race list prints it, and every page with a label would carry its script.

/**
 * A race's tier line for a list row, as plain words from its editions' counts by tier: "6 verified, weaker source ·
 * 10 held for review"; one tier for all reads "16 verified"; partial editions read "3 with partial results". It is the
 * row's text, not a badge, so it carries the counts and no link: the list's key line links the words to their
 * definition once (TierTerm).
 */
export default function TierLine({ counts, format, className }: { counts: Readonly<Record<string, number | undefined>>; format?: (n: number) => string; className?: string }) {
  return <span className={className ? `tier-line ${className}` : 'tier-line'}>{tierLine(counts, format)}</span>;
}
