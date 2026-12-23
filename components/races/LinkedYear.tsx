import Link from 'next/link';
import { LINKED_BY_NAME, linkedEditionReading } from '@/lib/linked-server';

/**
 * The year's verdict from the linked-records family, as one quiet column of an edition
 * table in a course page's "All numbers" (November 19, 2026; until December 23, 2026 on the results pages too, where "Fast
 * year" stood beside medians it seemed to deny). The guard is lib/linked-server.ts's
 * (`linkedEditionReading`, recounted in scripts/nuggets/linked.cjs); a year without a verdict prints a dash, and a table
 * where no year was fast or slow has no column at all (since December 22, 2026: until then a race whose every verdict was
 * "a usual year" gave the column to a run of the same words). An edition a written review released from the hold links
 * to that review. The page says once, under the table, what the verdict compares and that the records are linked by name.
 */

/** The verdict under a column that already says whose it is (until December 23, 2026 "A slow year for linked runners" there). */
const VERDICT = { slow: 'Slow year', fast: 'Fast year', usual: 'Usual year' } as const;

/** Whether any of these years of the race was fast or slow for its linked runners: the column shows only then. */
export const hasLinkedYears = (label: string, years: number[]) => years.some((year) => { const r = linkedEditionReading(label, year); return r !== null && r.verdict !== 'usual'; });

/** The column's header. */
export const LinkedYearHead = () => <th scope="col" className="is-text">Linked runners</th>;

/** One edition's cell: the verdict's words, or a dash. */
export function LinkedYearCell({ label, year }: { label: string; year: number }) {
  const reading = linkedEditionReading(label, year);
  if (!reading) return <td className="is-text linked-year" data-label="Linked runners" data-empty="">—</td>;
  return (
    <td className="is-text linked-year" data-linked={reading.verdict} data-label="Linked runners">
      {VERDICT[reading.verdict]}{reading.reviewed ? <>{' '}<Link href={reading.reviewHref} prefetch={false} className="linked-year-review">(reviewed)</Link></> : null}
    </td>
  );
}

/** The one line a page with a verdict says about it, under its table. */
export const LinkedYearNote = () => <p className="course-note linked-year-note">Linked runners: the same runners here against their other years, {LINKED_BY_NAME}.</p>;
