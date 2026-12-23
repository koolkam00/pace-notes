import { UnitLink as Link } from '@/components/UnitsProvider';
import PlanFormUnits from './PlanFormUnits';
import MyRace from '@/components/tools/MyRace';
import Arrow from '@/components/ui/Arrow';
import { HOME_GOAL_PROBLEMS } from '@/lib/home';

/** `hills`: the planner's paces follow this course's hills (its first group in the course list). */
export type HomeCourse = { slug: string; city: string; hills: boolean };

/** A course name longer than this many letters is set a size smaller in the field, so it shows whole at 360 px (home.css). */
const LONG_CITY = 13;

/**
 * The home hero's ways to start, in one section (styles in app/styles/pages/home.css; the site-ten spec, section 1).
 * The first, planning a race, is a plain GET form to /tools/plan with the planner's own parameters
 * (course=<slug>|all, goal=H:MM), so it works before the page's JavaScript runs; the planner reads and checks the goal (a
 * keypad's "3.30" too). It is one field of two cells, Course and Goal time, over the page's one orange button, which
 * carries the even pace of the goal in the field (PlanFormUnits draws the button and keeps its pace in step with the
 * field). The goal opens on the planner's example, as a value: the button says its pace, so pressing it plans that
 * race. Once the script has run, the goal's dot key types a colon; the form carries no hint for it (December 19, 2026,
 * review round 1: "Tap . for :" read as stray punctuation in the hero, and a typed 3.30 is read as 3:30 anyway), and a
 * goal that can be read is rewritten as a clock time when the field is left. The other two are ordinary links in one quieter
 * style, so the next page view names the home page as the one before it; the form's GET is a full page load, whose page
 * view does not (docs/ANALYTICS.md says how each door is counted). The form is masked in recordings (`.home-plan`,
 * lib/replay-policy.ts); the course and goal go only into the planner's address, which analytics never keeps.
 * Over the form, a visitor who planned a race on this device before sees it offered back as one line ("Your race",
 * components/tools/MyRace.tsx; masked in recordings too), and the replay gives up the line's height on a short screen.
 * The browser restores neither field on Back (`autoComplete` off on the form as on the goal): it had brought back the course
 * alone, "Boston" beside a 4:00 the visitor never typed, under "Your race: Boston, 3:45" (December 23, 2026).
 * The section has no heading of its own (review round 1: a hidden "Three ways to start" and "Plan a race" came before the
 * visible "What do you want to do?" and its own "Plan a race" row): the form is named by its label.
 */
export default function HomeDoors({ courses, goal, goalSeconds }: { courses: HomeCourse[]; goal: string; goalSeconds: number }) {
  return (
    <section className="home-doors" data-track-section="paths">
      {/* A race planned before on this device, offered back (lib/tools/my-race.ts): no room is taken without one. */}
      <MyRace tone="night" />
      <form className="home-door home-plan" action={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/tools/plan`} method="get" autoComplete="off" aria-label="Plan a race">
        <div className="home-plan-fields">
          <div className="home-plan-field is-course">
            <label htmlFor="home-plan-course">Course</label>
            <select id="home-plan-course" name="course" defaultValue="all">
              <option value="all">Any course</option>
              {/* The planner's two groups, in its order and its words (December 23, 2026; verify-seo `home-form`). */}
              {[true, false].map((hills) => (
                <optgroup key={String(hills)} label={hills ? 'Paces follow the hills' : 'Even pace'}>
                  {courses.filter((c) => c.hills === hills).map((c) => <option key={c.slug} value={c.slug} data-long={c.city.length > LONG_CITY || undefined}>{c.city}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="home-plan-field is-goal">
            <label htmlFor="home-plan-goal">Goal time</label>
            <input id="home-plan-goal" name="goal" inputMode="decimal" autoComplete="off" spellCheck={false} enterKeyHint="go" defaultValue={goal} placeholder={goal} />
          </div>
        </div>
        <PlanFormUnits goalSeconds={goalSeconds} problemWords={HOME_GOAL_PROBLEMS} />
      </form>
      <ul className="home-door-others">
        <li><Link href="/runners" className="home-door home-door-link">Find a runner<Arrow /></Link></li>
        <li><Link href="/research" className="home-door home-door-link">Explore the research<Arrow /></Link></li>
      </ul>
    </section>
  );
}
