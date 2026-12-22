'use client';
import { setSiteMotionOff, useSiteMotionOff } from './art/useTicker';

/** The site-wide animations switch (the footer; labelled "Motion" until December 22, 2026, a word a newcomer could read as movement tracking): off pauses every animated figure and the replay, and stays off in this browser. */
export default function MotionToggle() {
  const off = useSiteMotionOff();
  return (
    <button type="button" role="switch" aria-checked={!off} className="motion-toggle" onClick={() => setSiteMotionOff(!off)}>
      <span className="motion-toggle-track" aria-hidden="true" />Animations
    </button>
  );
}
