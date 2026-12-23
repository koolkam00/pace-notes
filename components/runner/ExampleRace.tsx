import { verdictWords, timesVerdict, toneOf } from '@/lib/report-verdict';
import { SPLIT_EXAMPLE } from '@/lib/tools/splits';
import { readSplits } from '@/lib/tools/split-reading';
import { readReportTimes } from '@/lib/report';
import { MARATHON_KM, sectionLabel } from '@/lib/units';
import { formatDuration } from '@/lib/tools/time';
import Arrow from '@/components/ui/Arrow';

/**
 * What a search opens, before a name is typed (December 22, 2026: the page asked for a full name without showing what it
 * gives back): the split check's made-up race read as a runner's race is, its finish, its verdict and a bar per section.
 * Drawn on the server and said to be an example, so it adds no script and is never taken for a runner's record.
 */
export default function ExampleRace() {
  const times = readReportTimes(SPLIT_EXAMPLE);
  if (!times) return null;
  const reading = readSplits(times), said = verdictWords(timesVerdict(reading));
  const lo = Math.min(-0.05, ...reading.vsBaseline), hi = Math.max(0.15, ...reading.vsBaseline), at = (v: number) => (100 * (v - lo)) / (hi - lo);
  return <figure className="viz runner-example" style={{ ['--zero' as string]: `${at(0).toFixed(1)}%` }}>
    <figcaption className="runner-example-kicker">What you will see <span>· a made-up race</span></figcaption>
    <p className="runner-example-finish">{formatDuration(times[8], true)}</p>
    <p className="runner-example-sentence"><em>{said.lead} sustained slowdown</em>{said.from} {said.rest}</p>
    <p className="runner-example-axis" aria-hidden="true"><span>Time</span><span>Slower than the 5K–20K pace<Arrow /></span></p>
    <ol className="runner-example-rows" aria-hidden="true">{reading.vsBaseline.map((v, i) => <li key={i} className={toneOf(reading, i) === 'qualify' ? 'is-lit' : undefined}>
      <span>{sectionLabel(i * 5, i === 8 ? MARATHON_KM : i * 5 + 5)}</span><span>{formatDuration(times[i] - (i ? times[i - 1] : 0))}</span>
      <i><b style={{ left: `${Math.min(at(0), at(v)).toFixed(1)}%`, width: `${Math.max(0.8, Math.abs(at(v) - at(0))).toFixed(1)}%` }} /></i>
    </li>)}</ol>
  </figure>;
}
