'use client';

import { useEffect } from 'react';

/**
 * Keeps the topic chosen on /charts in the page's address (`/charts?theme=pacing`), so Back, a reload and a shared link
 * return to it (December 22, 2026). The chips are radios the style sheet filters by, with or without this: it only sets
 * the one the address names when the page opens, and writes the address when one is chosen (replaceState: a filter is
 * not a step in the history). The value is one of the fixed topic slugs, never typed text; the canonical address stays
 * /charts. Renders nothing.
 */
export default function TopicInUrl({ name, topics }: { name: string; topics: string[] }) {
  useEffect(() => {
    const radios = [...document.querySelectorAll<HTMLInputElement>(`input[type="radio"][name="${name}"]`)];
    const wanted = new URLSearchParams(window.location.search).get('theme');
    const start = wanted && topics.includes(wanted) ? radios.find((r) => r.value === wanted) : undefined;
    if (start) { start.checked = true; start.closest('label')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    const onChange = (event: Event) => {
      const { value } = event.target as HTMLInputElement;
      const url = new URL(window.location.href);
      if (topics.includes(value)) url.searchParams.set('theme', value); else url.searchParams.delete('theme');
      window.history.replaceState(window.history.state, '', url);
      // Chosen from far down the list, the new one starts at its first row, under the chips.
      const list = document.querySelector('.chart-topics'), chips = radios[0]?.closest('fieldset');
      if (list && chips && list.getBoundingClientRect().top < chips.getBoundingClientRect().bottom) list.scrollIntoView({ block: 'start' });
    };
    radios.forEach((r) => r.addEventListener('change', onChange));
    return () => radios.forEach((r) => r.removeEventListener('change', onChange));
  }, [name, topics]);
  return null;
}
