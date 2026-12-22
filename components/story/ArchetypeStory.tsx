'use client';

import { useMemo, useState, type CSSProperties } from 'react';
import KeypadHint from '@/components/KeypadHint';
import TypeGlyph from '@/components/viz/TypeGlyph';
import { keypadInput } from '@/lib/keypad';
import { MARATHON_KM, sectionLabel } from '@/lib/units';
import { classifyTimes, parseClock } from '@/lib/pacing-type';

const MATS = ['5K', '10K', '15K', '20K', '25K', '30K', '35K', '40K', 'Finish'];
/** The nine sections the blocks stand for: 0–5K … 35–40K, 40K–finish. */
const SECTIONS = MATS.map((_, i) => sectionLabel(i * 5, i === 8 ? MARATHON_KM : (i + 1) * 5));
/** The shortest scale the bars are drawn on, in percent from the fastest section to the slowest, so an even race looks even. */
const MIN_SPAN = 10;

/** What the island needs of archetypes.json: the six types and the published classifier. */
export type WhichData = {
  types: { name: string; share: number; profile: number[] }[];
  classifier: { clip_lo: number[]; clip_hi: number[]; weights: number[]; centroids: number[][] };
  domain: [number, number];
};

/**
 * The nine sections as bars either side of the race's own average pace: up is slower, as the type glyphs draw it, and the
 * slowest section is the one signal bar. Each bar carries its own figure. Until December 22, 2026 the sections were
 * blocks on a blue-to-crimson ramp with a key; a bar's side and length say the same in the page's own colours.
 */
function SectionBars({ rel, whose }: { rel: number[]; whose: 'your' | 'its' }) {
  const hi = Math.max(0, ...rel), lo = Math.min(0, ...rel);
  const span = Math.max(MIN_SPAN, hi - lo);
  const top = hi + (span - (hi - lo)) / 2;
  const slowest = rel.indexOf(Math.max(...rel));
  const pc = (v: number) => `${(v * 100).toFixed(2)}%`;
  const said = (v: number) => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`);
  return (
    <figure className="which-bars-figure">
      <figcaption className="which-bars-title">Pace in each section against {whose} own average, %. Up is slower.</figcaption>
      <ol className="which-bars" style={{ '--zero': pc(top / span) } as CSSProperties}>
        {rel.map((v, i) => (
          <li key={i} className={`${v < 0 ? 'is-faster' : 'is-slower'}${i === slowest && v > 0 ? ' is-reading' : ''}`}>
            <span className="which-bar-plot" aria-hidden="true">
              <i style={{ top: pc((top - Math.max(v, 0)) / span), height: pc(Math.abs(v) / span) }} />
              <b style={v < 0 ? { top: pc((top - v) / span) } : { bottom: pc(1 - (top - v) / span) }}>{said(v)}</b>
            </span>
            <span className="which-bar-mat" aria-hidden="true">{MATS[i]}</span>
            <span className="sr-only">{SECTIONS[i]}: {said(v)}%</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/**
 * "Which runner were you?" (the redesign spec, section 7.5, #you): the reader's nine mat times, classified in the
 * browser with the published classifier, answer as the type's glyph, its name and its share of finishes, with the nine
 * sections as bars either side of the race's own average pace. The answer comes first, for a pre-filled example, so the beat never opens on a form or
 * empty; the nine fields sit behind "Try your own splits". The root is .which-card, masked in session replays; the
 * times live in component state only. The beat's heading gives the example's reading (lib/pacing-type at build), so the
 * card says its sentence only once the reader changes a time ("You ran like …").
 */
export function WhichArchetype({ data, initial }: { data: WhichData; initial: string[] }) {
  const [values, setValues] = useState<string[]>(initial);
  const [edited, setEdited] = useState(false);
  const times = values.map(parseClock);
  const key = times.join(',');
  const result = useMemo(() => classifyTimes(times, data.classifier), [key, data]);
  const type = result ? data.types[result.best] : null;
  const grid = (
    <>
      <div className="which-grid">
        {MATS.map((label, i) => (
          <label key={label} className="field which-field">
            <span className="field-label">{label}</span>
            <input className="input" value={values[i]} inputMode="decimal" autoComplete="off" aria-invalid={times[i] === null || undefined}
              aria-describedby="which-help" onChange={(e) => { const typed = keypadInput(e.target, e.nativeEvent); setEdited(true); setValues(values.map((v, k) => (k === i ? typed : v))); }} />
          </label>
        ))}
      </div>
      <p className="field-hint which-help" id="which-help">Your time at each mat, h:mm:ss.<KeypadHint /></p>
    </>
  );
  return (
    <div className="which-card">
      {/* The answer first (the example's, until a time is changed), then the nine fields behind one row: a form never
          opens a beat. */}
      {result && type ? (
        <div className="which-result">
          {/* The example's reading is the beat's heading, so its name is not said again here; the reader's own reading
              appears once they change a time. */}
          {edited ? (
            <p className="which-name t-sentence">
              <TypeGlyph profile={type.profile} domain={data.domain} named />
              <span>You ran like {/^[AEIOU]/i.test(type.name) ? 'an' : 'a'} <strong>{type.name}</strong>, the shape of {Math.round(type.share * 100)}% of finishes.</span>
            </p>
          ) : null}
          <SectionBars rel={result.rel} whose={edited ? 'your' : 'its'} />
        </div>
      ) : <p className="field-error which-error" role="alert">Each time needs h:mm:ss, later than the one before, with a finish between 1:30:00 and 12:00:00.</p>}
      <details className="values which-try" open={edited || undefined}>
        <summary>
          <span>{edited ? 'Your splits' : 'Try your own splits'}</span>
          <span className="values-glyph" aria-hidden="true" />
        </summary>
        <div className="which-try-body">{grid}</div>
      </details>
      <p className="sr-only" aria-live="polite">{type ? `${edited ? 'You' : 'This example'} ran like ${/^[AEIOU]/i.test(type.name) ? 'an' : 'a'} ${type.name}.` : 'Times not yet valid.'}</p>
    </div>
  );
}
