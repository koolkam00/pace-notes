'use client';

import { useEffect, useState } from 'react';
import { noPrintWords, printPage } from '@/lib/share';

/**
 * `print`, true once a print view opened, and `blocked`, the line to show where none did: a browser inside another app
 * ignores the call and says nothing (lib/share.ts printPage). A view that opens after all takes the line away.
 */
export function usePrint(run: () => Promise<boolean> = printPage) {
  const [words, setWords] = useState('');
  useEffect(() => {
    const opens = () => setWords('');
    window.addEventListener('beforeprint', opens);
    return () => window.removeEventListener('beforeprint', opens);
  }, []);
  const print = async () => {
    setWords('');
    const opened = await run();
    if (!opened) setWords(noPrintWords());
    return opened;
  };
  return { print, blocked: words ? <p className="print-blocked no-print" role="alert">{words}</p> : null };
}
