import MyRaceRow from './MyRaceRow.client';
import { MY_RACE_HEAD } from '@/lib/tools/my-race';
import { plannerCourses } from '@/lib/tools/plan-courses';
import { shortRace } from '@/lib/race-names';

/**
 * "Your race" on the home page and /tools (the site-ten programme, December 19, 2026): the last course and goal planned
 * on this device, offered back as one quiet row with a Clear control (lib/tools/my-race.ts says what is kept and where).
 * The small script before the row is parser-blocking, so <html> is marked before the row is painted: a visitor with a
 * remembered race gets the row's line from the first paint, and a visitor without one gets no room at all
 * (app/styles/components/my-race.css). `tone="night"` sets it on a night band.
 */
export default function MyRace({ tone = 'paper' }: { tone?: 'paper' | 'night' }) {
  const courses = Object.fromEntries(plannerCourses().map(({ slug, city }) => [slug, shortRace(city)]));
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: MY_RACE_HEAD }} />
      <div className="my-race" data-tone={tone}><MyRaceRow courses={courses} /></div>
    </>
  );
}
