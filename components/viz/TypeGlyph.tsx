import { typeStyle } from '@/lib/viz/palette';

/**
 * A pacing type's glyph (the redesign spec, section 3.5): a 40 × 18 sparkline of its centroid, on one y scale shared by
 * every type (`domain`), stroked in the type's colour (the night set inside .night and in dark mode). It always sits
 * next to the type's name, so it is decoration to a screen reader. `ink`: the shape alone, in ink, where nothing beside
 * it is drawn in the types' colours (the list of types on /methodology, the one type on /report; December 22, 2026).
 */
export default function TypeGlyph({ profile, index, domain, ink }: { profile: number[]; index: number; domain: [number, number]; ink?: boolean }) {
  const [lo, hi] = domain;
  const span = hi - lo || 1;
  const n = profile.length;
  const d = profile.map((v, i) => `${i ? 'L' : 'M'}${(2 + (36 * i) / Math.max(1, n - 1)).toFixed(2)} ${(2 + 14 * (1 - (v - lo) / span)).toFixed(2)}`).join('');
  return (
    <svg className={ink ? 'type-glyph is-ink' : 'type-glyph'} viewBox="0 0 40 18" width="40" height="18" aria-hidden="true" focusable="false" style={ink ? undefined : typeStyle(index)}>
      <path d={d} />
    </svg>
  );
}
