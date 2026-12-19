'use client';

import { useEffect, useState } from 'react';
import { UnitLink as Link } from '@/components/UnitsProvider';
import Arrow from '@/components/ui/Arrow';
import { clearMyRace, myRaceHref, readMyRace, type MyRace } from '@/lib/tools/my-race';

/**
 * The remembered race as one row: "Your race  Boston, 4:00 →" and a Clear control. Empty in the page's HTML and until
 * the browser's storage has been read; the row's place is held by `html[data-my-race]` (components/tools/MyRace.tsx),
 * so filling it moves nothing. A course the planner no longer offers is never echoed: the row forgets it instead.
 * The link is the planner's own address; nothing is sent anywhere, and the row sits in a masked region of recordings.
 */
export default function MyRaceRow({ courses }: { courses: Record<string, string> }) {
  const [race, setRace] = useState<MyRace | null>(null);
  useEffect(() => {
    const stored = readMyRace();
    if (stored && (stored.course === 'all' || courses[stored.course])) setRace(stored);
    else clearMyRace();
    // Read once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const clear = () => { clearMyRace(); setRace(null); };
  if (!race) return null;
  const words = race.course === 'all' ? `${race.goal}, all courses` : `${courses[race.course]}, ${race.goal}`;
  return (
    <>
      <Link href={myRaceHref(race)} className="my-race-link">
        <span className="my-race-label">Your race</span>
        <span className="my-race-words">{words}</span>
        <Arrow />
      </Link>
      <button type="button" className="my-race-clear" onClick={clear} aria-label="Clear your race from this device">Clear</button>
    </>
  );
}
