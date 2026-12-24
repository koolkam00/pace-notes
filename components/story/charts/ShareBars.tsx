import ChartFrame from '@/components/viz/ChartFrame';

/**
 * Two or three shares as thin bars from one zero, each named over its bar with its value at the bar's end, as the chart
 * pages draw a comparison this small (December 23, 2026: two columns 260 px wide filled a desktop screen to say 29% and
 * 32%). `max` is the share the track's full width stands for.
 */
export default function ShareBars({ items, max, label, axisTitle }: {
  items: { id: string; label: string; value: number; display: string; tone: 'signal' | 'ink' | 'quiet' }[]; max: number; label: string; axisTitle: string;
}) {
  return (
    <ChartFrame className="share-bars" label={label} axisTitle={axisTitle}
      plot={(
        <div className="share-bars-rows">
          {items.map((it) => (
            <div key={it.id} className={`share-bars-row is-${it.tone}`}>
              <span className="share-bars-name">{it.label}</span>
              <span className="share-bars-track"><i style={{ width: `calc((100% - 3.5rem) * ${(it.value / max).toFixed(4)})` }} /><b>{it.display}</b></span>
            </div>
          ))}
        </div>
      )} />
  );
}
