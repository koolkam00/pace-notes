/**
 * A chapter's number, 1 to 12: a plain grey numeral, as a chart's is on /charts (December 23, 2026: the first six chapters
 * had black plates, START to FINISH, and the last six numbers, so one list had two numbering systems). Hidden from screen
 * readers: the chapter is named in the text beside it.
 */
export default function MarkerBadge({ n }: { n: number }) {
  return <span className="marker-badge" aria-hidden="true">{n}</span>;
}
