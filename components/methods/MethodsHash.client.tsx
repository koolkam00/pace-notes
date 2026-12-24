'use client';
import { useEffect } from 'react';

/**
 * /methodology keeps every topic closed, so the page reads short. A link that lands on a topic, or on anything inside
 * one (#tools-pace-band, #definition-sensitivity, #slowdown-method), opens it and every closed row around it, then shows
 * it: on arrival, when the address's #id changes, and when a link to the #id already in the address is followed again.
 * Find in page opens closed rows by itself.
 *
 * A fold opens with an animation (`.fold` and `.values` grow their ::details-content from height 0, its content hidden
 * until the transition ends), and Chromium ignores scrollIntoView on anything inside a fold still drawn shut: a topic
 * two folds deep (#story-half-to-full, #tools-predictor) had been opened but left 1,100 to 5,500 px below the screen
 * after an in-site link (post-merge review, round 6, October 31, 2026; two animation frames alone, measured November 4,
 * 2026, were not enough, as the folds were still 0 px tall). So a fold opened here is marked `data-landing`, which
 * skips the animation (info.css, values.css), and the scroll waits two animation frames for it to be drawn open (the
 * first comes before that rendering, the second after it); the mark is then removed, so the reader's own toggles
 * animate. The scroll also comes after the router's own.
 *
 * Every fold around the target is marked, open or not: following a link to an #id, the browser itself opens the closed
 * folds around it before `hashchange`, so they were found open, still 0 px tall, and the page stayed where it was or ran
 * past the topic (December 24, 2026: "what each tool counts" in #totals opened the tools and never moved to them).
 *
 * Before a link on the page is followed, --tabs-land says whether the phone's header will stand over the place it lands
 * on (methodology.css): a jump up brings the header back, a jump down sends it away, and with less motion it never leaves.
 */
export default function MethodsHash() {
  useEffect(() => {
    let frame = 0;
    const landing: HTMLDetailsElement[] = [];
    const settle = () => { for (const fold of landing.splice(0)) delete fold.dataset.landing; };
    const reveal = (scroll: boolean) => {
      let id = window.location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch { /* keep it as written */ }
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      cancelAnimationFrame(frame);
      settle();
      for (let node: Element | null = target; node; node = node.parentElement) {
        if (node instanceof HTMLDetailsElement) { node.dataset.landing = ''; node.open = true; landing.push(node); }
      }
      const show = () => { target.scrollIntoView({ block: 'start' }); settle(); };
      if (landing.length) frame = requestAnimationFrame(() => { frame = requestAnimationFrame(show); });
      else if (scroll) show();
    };
    const changed = () => reveal(true);
    const again = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
      if (link && link.getAttribute('href') === window.location.hash) requestAnimationFrame(() => reveal(true));
    };
    const page = document.querySelector<HTMLElement>('.methods-page');
    const still = () => document.documentElement.hasAttribute('data-motion-off') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const aim = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!page || !link?.hash || link.pathname !== window.location.pathname) return;
      let at: Element | null = document.getElementById(link.hash.slice(1));
      for (let node = at; node; node = node.parentElement) if (node instanceof HTMLDetailsElement && !node.open) at = node; // what is drawn of it
      if (at && !window.matchMedia('(min-width: 1000px)').matches) page.style.setProperty('--tabs-land', still() || at.getBoundingClientRect().top < 0 ? 'var(--header-h)' : '0px');
    };
    reveal(false);
    // Arriving from another page, the header may leave as the page jumps down to the link: the place it left is taken.
    const arrive = requestAnimationFrame(() => requestAnimationFrame(() => {
      const target = document.getElementById(window.location.hash.slice(1));
      if (!page || !target || !document.querySelector('.site-header[data-hidden]')) return;
      const landed = parseFloat(getComputedStyle(target).scrollMarginTop) + parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
      page.style.setProperty('--tabs-land', '0px');
      if (Math.abs(target.getBoundingClientRect().top - landed) < 3) target.scrollIntoView({ block: 'start' });
    }));
    document.addEventListener('click', aim, true);
    window.addEventListener('hashchange', changed);
    document.addEventListener('click', again);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(arrive);
      settle();
      window.removeEventListener('hashchange', changed);
      document.removeEventListener('click', aim, true);
      document.removeEventListener('click', again);
    };
  }, []);
  return null;
}
