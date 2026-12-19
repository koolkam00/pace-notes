import { UnitLink as Link } from '@/components/UnitsProvider';
import PlanFormUnits from './PlanFormUnits';
import KeypadHint from '@/components/KeypadHint';
import MyRace from '@/components/tools/MyRace';
import Arrow from '@/components/ui/Arrow';

export type HomeCourse = { slug: string; city: string };

/**
 * The home hero's ways to start, in one section (styles in app/styles/pages/home.css; the site-ten spec, section 1).
 * The first, planning a race, is a plain GET form to /tools/plan with the planner's own parameters
 * (course=<slug>|all, goal=H:MM), so it works before the page's JavaScript runs; the planner reads and checks the goal (a
 * keypad's "3.30" too). It is one field of two cells, Course and Goal time, over the page's one orange button, which
 * carries the even pace of the goal in the field (PlanFormUnits draws the button and keeps its pace in step with the
 * field). The goal opens on the planner's example, as a value: the button says its pace, so pressing it plans that
 * race. Once the script has run, the goal's dot key types a colon. The other two are ordinary links in one quieter
 * style, so the next page view names the home page as the one before it; the form's GET is a full page load, whose page
 * view does not (docs/ANALYTICS.md says how each door is counted). The form is masked in recordings (`.home-plan`,
 * lib/replay-policy.ts); the course and goal go only into the planner's address, which analytics never keeps.
 * Over the form, a visitor who planned a race on this device before sees it offered back as one line ("Your race",
 * components/tools/MyRace.tsx; masked in recordings too), and the replay gives up the line's height on a short screen.
 */
export default function HomeDoors({ courses, goal, goalSeconds }: { courses: HomeCourse[]; goal: string; goalSeconds: number }) {
  return (
    <section className="home-doors" aria-labelledby="home-doors-title" data-track-section="paths">
      <h2 id="home-doors-title" className="sr-only">Three ways to start</h2>
      {/* A race planned before on this device, offered back (lib/tools/my-race.ts): no room is taken without one. */}
      <MyRace tone="night" className="home-my-race" />
      <form className="home-door home-plan" action={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/tools/plan`} method="get" aria-labelledby="home-plan-title">
        <h3 id="home-plan-title" className="sr-only">Plan a race</h3>
        <div className="home-plan-fields">
          <div className="home-plan-field is-course">
            <label htmlFor="home-plan-course">Course</label>
            <select id="home-plan-course" name="course" defaultValue="all">
              <option value="all">All courses</option>
              {courses.map((c) => <option key={c.slug} value={c.slug}>{c.city}</option>)}
            </select>
          </div>
          <div className="home-plan-field is-goal">
            <span className="home-plan-field-head"><label htmlFor="home-plan-goal">Goal time</label><KeypadHint /></span>
            <input id="home-plan-goal" name="goal" inputMode="decimal" autoComplete="off" spellCheck={false} enterKeyHint="go" defaultValue={goal} placeholder={goal} />
          </div>
        </div>
        <PlanFormUnits goalSeconds={goalSeconds} />
      </form>
      <ul className="home-door-others">
        <li><Link href="/runners" className="home-door home-door-link">Find my result<Arrow /></Link></li>
        <li><Link href="/research" className="home-door home-door-link">Explore the research<Arrow /></Link></li>
      </ul>
    </section>
  );
}
