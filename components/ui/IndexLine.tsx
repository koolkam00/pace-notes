import ByUnits from './ByUnits.client';
import { joinRanges } from './keepTogether';
import type { BigNumberSize } from './BigNumber';
import type { ChapterReading } from '@/lib/chapters';
import type { IndexLine, UnitLine } from '@/lib/index/rows';

const Parts = ({ line }: { line: IndexLine }) => <>{line.map((part, i) => (typeof part === 'string' ? joinRanges(part) : <b key={i}>{joinRanges(part.b)}</b>))}</>;

/** An index row's line from its data parts (lib/index/rows.ts): the figure in ink; a ByUnits pair when it has a km twin. */
export default function IndexLineText({ line }: { line: UnitLine }) {
  return line.km ? <ByUnits mi={<Parts line={line.mi} />} km={<Parts line={line.km} />} /> : <Parts line={line.mi} />;
}

const Figure = ({ value, unit, sr }: { value: string; unit?: string; sr: string }) => (
  <b className="irow-figure"><span aria-hidden="true">{value}{unit}</span><span className="sr-only">{sr}</span></b>
);

/**
 * A reading's figure inside an index row's line (the chapters on /research): the number in ink at the line's own size,
 * with its spoken twin, and its kilometre twin where the reading has one. Passed to ChapterList as its `Figure`.
 */
export function IndexFigure({ reading }: { reading: ChapterReading; size?: BigNumberSize }) {
  const mi = <Figure value={reading.value} unit={reading.unit} sr={reading.sr} />;
  return reading.km ? <ByUnits mi={mi} km={<Figure value={reading.km.value} unit={reading.km.unit} sr={reading.km.sr} />} /> : mi;
}
