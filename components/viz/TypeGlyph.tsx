/**
 * A pacing type's glyph (the redesign spec, section 3.5): a 40 × 18 sparkline of its centroid, on one y scale shared by
 * every type (`domain`). A shape is told by its line and its name, never by a colour of its own (the site-ten spec,
 * section 0.2, one hue; the six type colours were retired on December 22, 2026): the quiet mark, or ink where `named`
 * says the text is about this type. `even` adds the hairline of the race's own average pace (0), for a glyph drawn large
 * enough to read against it (/methodology#pacing-types). It always sits next to the type's name, so it is decoration to a screen reader.
 */
export default function TypeGlyph({ profile, domain, named = false, even = false }: { profile: number[]; domain: [number, number]; named?: boolean; even?: boolean }) {
  const [lo, hi] = domain;
  const span = hi - lo || 1;
  const n = profile.length;
  const y = (v: number) => (2 + 14 * (1 - (v - lo) / span)).toFixed(2);
  const d = profile.map((v, i) => `${i ? 'L' : 'M'}${(2 + (36 * i) / Math.max(1, n - 1)).toFixed(2)} ${y(v)}`).join('');
  return (
    <svg className={`type-glyph${named ? ' is-named' : ''}`} viewBox="0 0 40 18" width="40" height="18" aria-hidden="true" focusable="false">
      {even ? <line x1="2" x2="38" y1={y(0)} y2={y(0)} /> : null}
      <path d={d} />
    </svg>
  );
}
