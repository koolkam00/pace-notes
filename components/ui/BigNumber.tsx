/**
 * The reading figure (spec section 3.5): a value already formatted by lib/nuggets/format.ts, an optional unit suffix
 * (%, ×, min, ft), and a spoken twin. One rule for a unit everywhere (December 22, 2026; styles in reading.css): a sign
 * (%, ×, °F) is part of the figure, at half its size in its own face, weight and ink; a word (ft, min, "slower") is Inter
 * at 1 rem in --ink-2, 8 px on. No unit is under 16 px. A fraction's words ("1" and "in 25") and a magnitude ("million") are
 * part of the figure too: half size in the figure's face, so "1 in 25" never reads as "1". Bricolage with proportional
 * figures; it never wraps.
 * `size="auto"` picks xl for 5 glyphs or fewer ("1.73×", "4:10", "30%"), l for 6 to 8 ("+5:00", "20% · 45%") and m beyond.
 * The visible figure is hidden from screen readers and the sr-only twin says it in full ("1.73 times").
 */
export type BigNumberSize = 'xl' | 'l' | 'm' | 's' | 'auto';
export type BigNumberTone = 'ink' | 'signal' | 'night' | 'quiet';

export function autoSize(value: string, unit = ''): Exclude<BigNumberSize, 'auto'> {
  const glyphs = Array.from(`${value}${unit}`.replace(/\s+/g, '')).length;
  return glyphs <= 5 ? 'xl' : glyphs <= 8 ? 'l' : 'm';
}

const PART = /^\s*(?:in\s|million$)/, SIGN = /^\s*(?:%|×|°[FC]?)$/;
/** The class of a unit by its kind: a sign, words that are part of the figure, or a word beside it. */
export const unitClass = (unit: string) => (SIGN.test(unit) ? 'is-sign' : PART.test(unit) ? 'is-words' : `is-word${/^\s/.test(unit) ? ' is-spaced' : ''}`);

/** A readout's value as its number and its unit ("163 ft", "37%", "61°F"), or null where it is anything else ("3:38", "4% slower"). */
export function splitUnit(value: string): { number: string; space: string; unit: string } | null {
  const m = /^([+−-]?\d[\d,.]*)([\s\u00a0]?)(%|×|°[FC]|ft|m|min|mi|km)$/.exec(value);
  return m ? { number: m[1], space: m[2], unit: m[3] } : null;
}

/** A % inside the value ("20% · 44%") takes the unit's small size too, so a pair reads like a single figure. */
function suffixed(value: string) {
  if (!value.includes('%')) return value;
  return value.split(/(%)/).map((part, i) => (part === '%' ? <span key={i} className="big-number-unit is-sign">%</span> : part));
}

export default function BigNumber({ value, unit, size = 'auto', tone = 'ink', sr, className }: {
  value: string; unit?: string; size?: BigNumberSize; tone?: BigNumberTone; sr: string; className?: string;
}) {
  const s = size === 'auto' ? autoSize(value, unit) : size;
  const cls = `big-number is-${s}${tone === 'ink' ? '' : ` is-${tone}`}${className ? ` ${className}` : ''}`;
  return (
    <span className={cls}>
      <span aria-hidden="true">{suffixed(value)}{unit ? <span className={`big-number-unit ${unitClass(unit)}`}>{unit}</span> : null}</span>
      <span className="sr-only">{sr}</span>
    </span>
  );
}
