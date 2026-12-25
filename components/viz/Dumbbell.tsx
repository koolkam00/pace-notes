import type { ReactNode } from 'react';
import Axis from './Axis';
import { AxisTitle } from './FrameHead';
import { textWidth } from './labels';
import { extent, linear, pc } from './scale';

/**
 * A dumbbell list (the redesign spec, section 3.6): one 44 px row per group, the label on the left, a quiet dot for
 * the typical or other value and an ink one for the observed or subject value, joined by a line (both filled since
 * December 22, 2026: an open ring is only the reader's own mark; the site-ten spec, section 0.2); the gap is signal
 * only on the row the sentence is about. Each row shows its values, so nothing hides behind a tap.
 */
/** `aText` and `bText`: each mark's own value, printed beside it in a `direct` list. */
export type DumbbellRow = { id: string; label: string; a: number; b: number; display: string; highlight?: boolean; aText?: string; bText?: string };

export default function Dumbbell({ rows, domain, ticks, label, keyLabels, values, bare = false, keyFirst = false, direct = false, axisTitle }: {
  rows: DumbbellRow[]; domain?: [number, number]; ticks: { value: number; label: string }[]; label: string;
  /** The value axis's title in words, over the rows. */
  axisTitle?: ReactNode;
  /** What the quiet and the ink marks are ("Typical", "Observed"). */
  keyLabels: { a: string; b: string }; values?: ReactNode;
  /** No value column: the label takes its own width and the track the rest, for small gaps (Values holds the numbers). */
  bare?: boolean;
  /** The key above the rows, in the order each row prints its two values, for a list whose rows say "a · b" (the
   *  reader needs the order before the first row, not after the last). */
  keyFirst?: boolean;
  /**
   * Direct labels, no key and no value column (the site-ten spec, section 0.5): the first row's two marks carry their
   * names over them (keyLabels) and every mark its own value on its outer side (rows' aText and bText). For a short
   * list whose two marks stand well apart on every row. A figure under 300 px shows the key over the rows instead of
   * the names, which have no room there (chart-frame.css; December 25, 2026: at 320 px "Men of different ages" began
   * off the screen).
   */
  direct?: boolean;
}) {
  const x = linear(domain ?? extent(rows.flatMap((r) => [r.a, r.b])));
  const key = (
    <ul className={`viz-key${keyFirst || direct ? ' is-first' : ''}`} aria-hidden="true">
      <li><i className="viz-key-mark is-rest" />{keyLabels.a}</li>
      <li><i className="viz-key-mark" />{keyLabels.b}</li>
    </ul>
  );
  return (
    <figure className={`viz viz-frame dumbbell${bare || direct ? ' is-bare' : ''}${direct ? ' is-direct' : ''}`}>
      {axisTitle ? <AxisTitle>{axisTitle}</AxisTitle> : null}
      {keyFirst || direct ? key : null}
      <ul className="dumbbell-rows" role="img" aria-label={label}>
        {rows.map((r, i) => {
          const xa = x(r.a), xb = x(r.b);
          // In a direct list a mark's value sits on its outer side, and the first row's names over the marks.
          const aLeft = xa <= xb;
          // Over their marks where the two names clear each other on a phone, else each away from the other from its mark.
          const apart = Math.abs(xb - xa) * 200 > (textWidth(keyLabels.a, 12) + textWidth(keyLabels.b, 12)) / 2 + 10;
          const nameAt = (left: boolean) => (apart ? { textAnchor: 'middle' as const } : left ? { textAnchor: 'end' as const, dx: 2 } : { textAnchor: 'start' as const, dx: -2 });
          // The first row of a direct list is 6 px taller, so the names over its marks stand inside the drawing.
          const names = direct && i === 0;
          return (
            <li key={r.id} className={r.highlight ? 'is-highlight' : undefined}>
              <span className="dumbbell-label">{r.label}</span>
              <svg className="dumbbell-track" width="100%" height={names ? 50 : 44} aria-hidden="true">
                <g transform={names ? 'translate(0 6)' : undefined}>
                <rect className="grid-line" x="0" y="22" width="100%" height="1" transform="translate(0 -0.5)" />
                <rect className={r.highlight ? 'dumbbell-gap is-signal' : 'dumbbell-gap'} x={pc(Math.min(xa, xb))} y="21" width={pc(Math.abs(xb - xa))} height="2" />
                <circle className="m-context" cx={pc(xa)} cy="22" r="5.5" />
                <circle className={r.highlight ? 'm-signal' : 'm-ink'} cx={pc(xb)} cy="22" r="5.5" />
                {direct ? (
                  <>
                    <text className="tick dumbbell-n" x={pc(xa)} y="26" dx={aLeft ? -10 : 10} textAnchor={aLeft ? 'end' : 'start'}>{r.aText}</text>
                    <text className="tick dumbbell-n is-b" x={pc(xb)} y="26" dx={aLeft ? 11 : -11} textAnchor={aLeft ? 'start' : 'end'}>{r.bText}</text>
                    {names ? <text className="tick dumbbell-name" x={pc(xa)} y="9" {...nameAt(aLeft)}>{keyLabels.a}</text> : null}
                    {names ? <text className="tick dumbbell-name is-b" x={pc(xb)} y="9" {...nameAt(!aLeft)}>{keyLabels.b}</text> : null}
                  </>
                ) : null}
                </g>
              </svg>
              {bare || direct ? null : <span className="dumbbell-value">{r.display}</span>}
            </li>
          );
        })}
      </ul>
      <div className="dumbbell-axis"><span /><Axis ticks={ticks.map((t) => ({ x: x(t.value), label: t.label }))} refWidth={bare || direct ? 240 : 150} />{bare || direct ? null : <span />}</div>
      {keyFirst || direct ? null : key}
      {values}
    </figure>
  );
}
