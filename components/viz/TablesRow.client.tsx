'use client';

/**
 * "Tables 4 ↓" (a lone table: "Table 9 rows ↓"): the row under a research page's lead figure that goes to the page's tables, which stand in one closed
 * fold at its foot (AllNumbers in components/ui/Values.tsx). It opens the fold first, waits two frames for it to be laid
 * out, then brings it to the top and moves focus to its summary. Until December 23, 2026 it was a bare link: the browser
 * looked for its target before the fold had opened, so the first click opened a table far below and moved nothing.
 */
export default function TablesRow({ word, note }: { word: string; note: string }) {
  const go = () => {
    const fold = document.getElementById('all-numbers') as HTMLDetailsElement | null;
    if (!fold) return false;
    // Opened without its animation (values.css): the page has its full height before the scroll.
    fold.dataset.landing = '';
    fold.open = true;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      fold.scrollIntoView({ block: 'start' });
      fold.querySelector('summary')?.focus({ preventScroll: true });
      delete fold.dataset.landing;
    }));
    return true;
  };
  return (
    <a className="frame-act" href="#tables" onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey && go()) e.preventDefault(); }}>
      <span className="frame-word">{word}</span>{note ? <small>{note}</small> : null}
      <svg className="frame-down" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 2v11.5M3.5 9 8 13.5 12.5 9" /></svg>
    </a>
  );
}
