/**
 * The stepper pair of a chart's readout (the site-ten spec, sections 0.5 and 4): two 48 px round buttons, previous and
 * next mark, for a reader who does not drag. The chevrons are drawn by CSS (app/styles/components/chart-frame.css), so
 * the buttons carry only their names: "Previous minute", "Next minute". A button at an end is disabled.
 */
export default function Steppers({ name, onStep, atStart, atEnd }: {
  /** What one step is, in the singular ("minute", "edition", "5K"). */
  name: string;
  onStep: (by: -1 | 1) => void;
  atStart: boolean;
  atEnd: boolean;
}) {
  return (
    <div className="readout-steps">
      <button type="button" className="step-prev" aria-label={`Previous ${name}`} disabled={atStart} onClick={() => onStep(-1)} />
      <button type="button" className="step-next" aria-label={`Next ${name}`} disabled={atEnd} onClick={() => onStep(1)} />
    </div>
  );
}
