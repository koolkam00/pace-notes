import { UnitLink as Link } from '@/components/UnitsProvider';
import { HalfWay } from '@/components/half/HalfWays';
import DotStrip from '@/components/viz/DotStrip';
import Values from '@/components/ui/Values';
import PercentileDots from '@/components/story/charts/PercentileDots';
import Ruler from '@/components/viz/Ruler';
import EraShift from '@/components/story/charts/EraShift';
import { Beat, StoryHero, StoryPage } from '@/components/story/StoryPage';
import { FINISH_GROUPS, GROUP_LABEL, clockMinute, ordinal, percentileMinutes, type FinishTimeSummary as Summary, type GroupSummary } from '@/lib/finish-times-summary';
import type { Courses } from '@/lib/insights';
import { getNugget, sentenceOf } from '@/lib/nuggets';
import { count, hm } from '@/lib/nuggets/format';
import { courseSlug } from '@/lib/tools/links';
import { finishMinute } from '@/lib/course-page';

const PATH = '/finish-times';
const at = (g: GroupSummary, p: number) => g.percentiles.find((x) => x.p === p)?.minute ?? null;
const MINUS = '−';
const signedMin = (v: number) => `${v > 0 ? '+' : v < 0 ? MINUS : ''}${Math.abs(v).toFixed(1)} min`;

/**
 * Chapter 01's opener, /finish-times (the redesign spec, section 7.3, under section 00): the median finish alone under
 * the H1 (recorded women's and men's medians are in All numbers: women against men is chapter 07's story), then three
 * beats: every finish as 99 finishes, the front of the field against the back across the eras, and the median course by
 * course. Every number comes from the field.* nuggets and the verified story data; what the numbers cover and how they
 * are counted is on /methodology.
 */
export default function FinishTimeSummary({ summary, courses, pages }: { summary: Summary; courses: Courses; pages: readonly string[] }) {
  const { groups } = summary;
  const title = getNugget('field.title'), median = getNugget('field.median'), middle = getNugget('field.middle'), front = getNugget('field.front'), byRace = getNugget('field.byrace');

  /* The opener's ruler draws the H1's claim on the scale the dots below use: everything past the hour it names (the
     median's own) is the reading, an orange run named for that hour, and the median an ink dot inside it (round 5: an
     orange median on its own scale was a second orange, and a second scale, beside the H1's). */
  const medianAll = groups.all.median ?? NaN;
  const hourMark = Math.floor(medianAll / 60) * 60;

  // Every finish as 99 finishes: the 1st to the 99th percentile of all finishes. Recorded women and men are the reading's
  // ruler and the Values table, so the beat has no control that would move it away from its H2.
  const centiles = (g: typeof FINISH_GROUPS[number]) => percentileMinutes(summary.bins.map((b) => ({ minute: b.minute, n: b[g] })), groups[g].total);
  const minutes = centiles('all');
  // The middle half is the H2's run (its ends are the H2's times), the one emphasis; the median is named in ink.
  // Each of the 99 dots is a hundredth of the field, said as a count (to the nearest hundred) in the key; the median's
  // tick stands at the median itself, the median the ruler above names, not at its column's centre.
  const each = Math.round(groups.all.total / 100 / 100) * 100;
  const layer = { minutes, band: [24, 74] as [number, number], bandLabel: 'middle half', mark: { index: 49, text: 'Median', at: medianAll },
    each: `Each dot ≈ ${count(each)} finishes` };
  const dLo = Math.floor(minutes[0] / 30) * 30;
  const dHi = Math.ceil(minutes[98] / 30) * 30;
  const dotTicks = [];
  // Ticks on the round hours this chapter is about, never the half hours.
  for (let m = Math.ceil(dLo / 60) * 60; m <= dHi; m += 60) dotTicks.push({ value: m, label: hm(m) });

  // The eras: each fully covered course's change at the 10th and 90th percentile, in minutes.
  const eras = courses.years.eras;
  const covered = eras.courses.filter((c) => c.high_coverage);
  const change = (pair: [number, number]) => (pair[1] - pair[0]) / 60;
  const rows = [
    { id: 'p10', label: 'Front of the field', values: covered.map((c) => ({ id: c.city, v: change(c.p10) })), mean: eras.summary.p10.change, display: signedMin(eras.summary.p10.change), tone: 'signal' as const },
    { id: 'p90', label: 'Back of the field', values: covered.map((c) => ({ id: c.city, v: change(c.p90) })), mean: eras.summary.p90.change, display: signedMin(eras.summary.p90.change), tone: 'ink' as const },
  ];
  const span = Math.ceil(Math.max(...rows.flatMap((r) => r.values.map((v) => Math.abs(v.v)))) / 5) * 5;

  // Course by course: each course's median finish across its editions. The strip draws the courses the H2's range spans
  // (100 or more finishes and three or more editions), so no dot sits past the range it names; All numbers lists every
  // course with 100 or more finishes, with its editions.
  const list = courses.courses.filter((c) => c.finishes >= 100);
  const drawn = list.filter((c) => c.editions >= 3);
  const t0 = Math.floor(Math.min(...drawn.map((c) => c.median_s)) / 1800) * 1800, t1 = Math.ceil(Math.max(...drawn.map((c) => c.median_s)) / 1800) * 1800;
  const stripTicks = [];
  for (let t = t0; t <= t1; t += 1800) stripTicks.push({ value: t, label: hm(t / 60) });

  return (
    <StoryPage path={PATH} numbers={[
      <Values key="ft-percentiles" bare id="ft-percentiles" caption="Finish time at each percentile"
        columns={[{ key: 'p', label: 'Percentile' }, ...FINISH_GROUPS.map((g) => ({ key: g, label: GROUP_LABEL[g] }))]}
        rows={[0.1, 0.25, 0.5, 0.75, 0.9].map((p) => [ordinal(p), ...FINISH_GROUPS.map((g) => { const m = at(groups[g], p); return m === null ? '—' : clockMinute(m); })])}
        reading={2} />,
      <Values key="ft-eras" bare id="ft-eras" caption={`Change from ${eras.pre[0]}–${eras.pre[1]} to ${eras.post[0]}–${eras.post[1]}, by course`}
        columns={[{ key: 'c', label: 'Course', text: true }, { key: 'f', label: 'Front, 10th percentile' }, { key: 'b', label: 'Back, 90th percentile' }]}
        rows={[...covered].sort((a, b) => change(a.p10) - change(b.p10)).map((c) => [c.city, signedMin(change(c.p10)), signedMin(change(c.p90))])} />,
      <Values key="ft-races" bare id="ft-races" caption="Median finish by course" count={list.length}>
        <table className="table">
          <thead><tr><th scope="col" className="is-text">Course</th><th scope="col">Median finish</th><th scope="col">Editions</th><th scope="col">Finishes</th></tr></thead>
          <tbody>
            {[...list].sort((a, b) => a.median_s - b.median_s).map((c) => (
              <tr key={c.city}>
                {/* A course links to its page where it has one (`pages`: three or more counted editions, or a kept course). */}
                <th scope="row" className="is-text">{pages.includes(c.city) ? <Link href={`/courses/${courseSlug(c.city)}`}>{c.city}</Link> : c.city}</th>
                <td>{finishMinute(c.median_s)}</td><td>{c.editions}</td><td>{count(c.finishes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Values>,
    ]}>
      {/* The H1 is the finding in words and the figure its time; the ruler draws the H1's claim: the time past the hour
          it names as the orange run, and the median (the figure's time) an ink dot inside it. */}
      <StoryHero path={PATH} title={title.guard ? sentenceOf(title) : 'Marathon finish times'} stacked
        figure={median.figure ? { ...median.figure } : undefined} unitLine={median.key} fallback={!median.guard}
        instrument={title.guard && median.guard ? (
          <Ruler min={dLo} max={dHi} ticks={dotTicks} band={{ lo: hourMark, hi: dHi, label: `Over ${hm(hourMark)}`, tone: 'signal' }}
            marks={[{ value: medianAll, kind: 'compare', label: 'Median' }]}
            label={`The median finish, ${hm(medianAll)}, sits past ${hm(hourMark)}: more than half of all finishes took longer than ${hm(hourMark)}.`} />
        ) : undefined} />

      <Beat id="field" track="chapter-1" label="Most finishes" title={middle}>
        <PercentileDots layer={layer} domain={[dLo, dHi]} ticks={dotTicks} axisTitle="99 finishes, one at each percentile, by finish time"
          label={`99 finishes, one at each percentile from the 1st to the 99th. All finishes: median ${hm(minutes[49])}, the middle half from ${hm(minutes[24])} to ${hm(minutes[74])}.`} />
      </Beat>

      <Beat id="front" track="chapter-2" label="Then and now" title={front}
        dek={`${eras.pre[0]}–${String(eras.pre[1]).slice(2)} against ${eras.post[0]}–${String(eras.post[1]).slice(2)}. Each dot is a course; each bar, their average.`}>
        <EraShift rows={rows} domain={[-span, span]} axisTitle={{ start: 'Faster', end: 'Slower' }} title="Change in finish time between the two eras, in minutes"
          ticks={[-span, -span / 2, 0, span / 2, span].map((v) => ({ value: v, label: v === 0 ? '0' : `${v > 0 ? '+' : MINUS}${Math.abs(v)} min` }))}
          label={`Change in finish time from ${eras.pre[0]}–${eras.pre[1]} to ${eras.post[0]}–${eras.post[1]} across ${covered.length} courses: 10th percentile ${signedMin(eras.summary.p10.change)}, 90th percentile ${signedMin(eras.summary.p90.change)} on average.`} />
      </Beat>

      {/* The strip draws the courses the H2's range spans and opens on its low end (the readout names it; the high end is
          labelled), so the beat never opens on an empty readout. Times floor to the minute, as the course pages read a
          clock: a median at 3:59:56 is "3:59", never a rounded "4:00". */}
      <Beat id="by-race" track="chapter-3" label="Course by course" title={byRace} dek="Each course’s median across its editions, three or more.">
        <DotStrip items={drawn.map((c) => ({ id: c.city, label: c.city, value: c.median_s, display: finishMinute(c.median_s), detail: count(c.finishes) }))}
          domain={[t0, t1]} ticks={stripTicks} readoutKey="Finishes" readoutUnit="median finish" hint="Choose a dot to read its course." mdScale={1.4} headroom={28} keepEnds
          axisTitle="Median finish time, one dot for each course"
          label={`Median finish of ${drawn.length} courses with three or more editions, ranked; choose a dot to read it`} />
        <HalfWay className="story-way" lead="Ran a half?">The half marathon</HalfWay>
      </Beat>
    </StoryPage>
  );
}
