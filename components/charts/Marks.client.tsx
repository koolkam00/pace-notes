'use client';
import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from 'react';

/**
 * The mark picker of chart 1 (lib/charts/marks.ts): the mark in the headline is the control, a native select under the
 * word it shows, and the sentence, the bars, the readout and the table follow it. Everything a mark shows is drawn by
 * the server; this island shows one mark's version. The server's page (and a reader without JavaScript) has the first
 * mark, 3:00, as a plain word: the select is added once the page runs.
 */
const Mark = createContext<{ index: number; set: (i: number) => void; marks: string[] }>({ index: 0, set: () => {}, marks: [] });

export function MarkProvider({ marks, children }: { marks: string[]; children: ReactNode }) {
  const [index, set] = useState(0);
  return <Mark.Provider value={{ index, set, marks }}>{children}</Mark.Provider>;
}

/** The picked mark's version of a thing: `nodes` in the order of the marks. */
export function ByMark({ nodes }: { nodes: ReactNode[] }) {
  const { index } = useContext(Mark);
  return <Fragment key={index}>{nodes[index]}</Fragment>;
}

/** The picked mark's place among the marks; 0 on every chart without a picker. */
export const useMark = () => useContext(Mark).index;

/** The mark inside the sentence. */
export function MarkPick({ name }: { name: string }) {
  const { index, set, marks } = useContext(Mark);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <span className={`mark-pick${ready ? ' is-ready' : ''}`}>
      <span aria-hidden={ready || undefined}>{marks[index]}</span>
      {ready ? (
        <select aria-label={name} value={index} onChange={(e) => set(Number(e.target.value))}>
          {marks.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
      ) : null}
    </span>
  );
}
