#!/usr/bin/env node
'use strict';
// The layout linter (the redesign spec, section 8.0). For every route at every width it fails on:
//   1. horizontal page overflow;
//   2. a visible a, button, input, select, summary or [role=slider] whose hit area is under 44×44 px, except inline
//      links inside running text (a hit area grown by padding or a pseudo-element counts: the box is probed);
//   3. SVG or chart text rendered under 12 px;
//   4. text-on-text overlap above 2 px² inside a figure.viz (and the course pages' glance rows);
//   5. SVG text outside its SVG;
//   6. console errors and page errors;
//   7. more than one rgb(255, 91, 46) control on the first screen (every route since round 4);
//   8. HTML text inside a figure.viz or a card (a next card, a receipt, the report's and the runner's night cards, an
//      answer card, a tool's night card) or a segmented button cut off at its edge or at an element that clips its
//      overflow (a pace block's "+3" past the frame, a tile's "+4%", a next card's "improvemen", a button label running
//      into the next button), by more than 1 px; a scroller's content and an ellipsis are exempt;
//   9. more than one coloured heading accent (an em drawn in a colour other than its heading's) in one h1, h2 or h3: a
//      sentence headline carries one italic signal-ink phrase (the site-ten spec 0.5). Until December 19, 2026 this
//      check failed two accented headings within one screen's height, when only an H1's italic was orange and an H2's
//      was ink (round 3, October 19); the site-ten review found the phrase drawn three ways, and the owner's spec
//      decided it once: signal-ink in every sentence headline, one phrase each;
//  10. a term link (.term-link) inside an h1: a dotted underline under display type outweighs the reading's accent; the
//      term is linked from the unit line or the figure's key instead;
//  11. a line crossing text inside a figure.viz: a label's leader (.leader) through another label, or the scrubber's
//      needle (.scrub-needle) through a label or a gridline's label in its plot, by more than 2 px (round 5, October 19:
//      Hamburg's leader through "Valencia", the hills needle through "164 ft above the low point"; check 4 compares
//      text with text only); an HTML leader ([data-leader]) through any text in its scope, its own label included;
//  12. the visible gridline labels (text.grid-label) of one figure.viz at different x: one left edge, or one right edge
//      (round 6: an edition line's labels at the left, the right and mid-plot);
//  13. text of two or more words crushed into a box narrower than 3 em, so it wraps a word or a letter to a line
//      (October 20, 2026: the planner's course-shape labels 7 px wide at 900 px and four lines at 1024 px, which check 8
//      passed because nothing was cut off). Tool routes are linted at 1024 px too (a tablet held sideways).
//  14. a chart's name on /charts (.irow.is-no .irow-title) over two lines, or whose last line is one word (from 360 px;
//      December 23, 2026: "Races peak just before round / times")
//
//   node scripts/design/lint-layout.cjs --routes=<comma list | @file> [--widths=195,320,390,1440] [--dir=out]
//        [--json=<file>] [--only=1,2,3] [--max=12] [--nojs] [--jobs=4]
//
// Several pages are linted at once, as many as shoot.cjs captures (--jobs).
//
// --nojs loads every page with JavaScript off, as the static export reads without it (the no-script style in
// app/layout.tsx; round 4 review, October 31, 2026: at 195 px the header's "Contents" stand-in ran 3 px past the screen).
//
// Pages are served from the export like shoot.cjs does (no port, no other host). Exits 1 when anything fails and
// writes the full findings as JSON (default: pace-notes-design-lint.json in the system temp folder).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { readRoutes, serve, open, jobsOf, atOnce, SITE } = require('./shoot.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const HEIGHTS = { 195: 332, 201: 357, 320: 640, 390: 844, 402: 714, 1024: 768 };

function args(argv) {
  const out = {};
  for (const a of argv) { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) out[m[1]] = m[2] === undefined ? true : m[2]; }
  return out;
}

/** Runs in the page: checks 1, 3, 4, 5 and 7, and lists the hit-target candidates for check 2. */
function inspect({ isHome }) {
  const de = document.documentElement;
  const vw = de.clientWidth, vh = window.innerHeight;
  const describe = (el) => {
    const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
    const text = (el.getAttribute('aria-label') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls ? '.' + cls.trim().split(/\s+/).slice(0, 3).join('.') : ''}${text ? ` "${text}"` : ''}`;
  };
  const hidden = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return true;
      if (n.hasAttribute('inert') || n.hidden) return true;
      if (n.classList && (n.classList.contains('sr-only') || n.classList.contains('visually-hidden'))) return true;
    }
    return false;
  };
  const findings = { overflow: [], tinyText: [], overlap: [], outside: [], orange: [], clipped: [], accents: [], termH1: [], crossed: [], gridX: [], crushed: [], titles: [] };

  // 1. Horizontal overflow, with the elements that reach past the right edge.
  // Any overflow at all, even 1 px: a page that can move sideways under a thumb wobbles.
  if (de.scrollWidth > vw) {
    const wide = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > vw + 0.5 && getComputedStyle(el).position !== 'fixed' && !hidden(el)) {
        wide.push(`${describe(el)} right=${Math.round(r.right)}`);
        if (wide.length >= 6) break;
      }
    }
    findings.overflow.push({ by: de.scrollWidth - vw, elements: wide });
  }

  // 3 and 5. SVG text size and containment; HTML text inside chart frames is size-checked too.
  const svgTexts = [];
  for (const svg of document.querySelectorAll('svg')) {
    const sr = svg.getBoundingClientRect();
    // A closed disclosure's content is not rendered (Chromium hides it with content-visibility, so its boxes are stale):
    // it is checked with the disclosure open, as every other check here skips it.
    if (sr.width < 40 || sr.height < 20 || hidden(svg) || svg.closest('details:not([open])')) continue;
    for (const t of svg.querySelectorAll('text')) {
      if (!t.textContent.trim() || hidden(t)) continue;
      const m = t.getScreenCTM();
      const scale = m ? Math.sqrt(m.a * m.a + m.b * m.b) : 1;
      const px = parseFloat(getComputedStyle(t).fontSize) * scale;
      const r = t.getBoundingClientRect();
      if (px < 11.99) findings.tinyText.push(`${describe(t)} ${px.toFixed(1)}px in ${describe(svg)}`);
      if (r.left < sr.left - 1 || r.right > sr.right + 1 || r.top < sr.top - 1 || r.bottom > sr.bottom + 1) {
        findings.outside.push(`${describe(t)} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}] outside ${describe(svg)} [${Math.round(sr.left)},${Math.round(sr.top)},${Math.round(sr.right)},${Math.round(sr.bottom)}]`);
      }
      svgTexts.push(t);
    }
  }
  for (const fig of document.querySelectorAll('figure.viz')) {
    const walker = document.createTreeWalker(fig, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || !el || el.closest('svg') || el.closest('details:not([open])') || el.closest('table') || hidden(el)) continue;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < 11.99) findings.tinyText.push(`${describe(el)} ${px.toFixed(1)}px (HTML in figure.viz)`);
    }
  }

  // 4. Text-on-text overlap inside each figure.viz, and in the course pages' glance rows (a figure-m beside its words,
  // outside any figure.viz): line boxes of HTML text and the boxes of SVG text.
  for (const fig of document.querySelectorAll('figure.viz, .course-glance .glance-rows')) {
    if (hidden(fig)) continue;
    const boxes = [];
    const walker = document.createTreeWalker(fig, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || !el || hidden(el) || el.closest('details:not([open])')) continue;
      if (el.closest('svg')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0.5 && r.height > 0.5) boxes.push({ r, el, what: describe(el) });
    }
    for (const t of fig.querySelectorAll('svg text')) {
      if (!t.textContent.trim() || hidden(t)) continue;
      const r = t.getBoundingClientRect();
      if (r.width > 0.5) boxes.push({ r, el: t, what: describe(t) });
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 0 && h > 0 && w * h > 2) findings.overlap.push(`${a.what} × ${b.what} (${(w * h).toFixed(0)} px²)`);
      }
    }
  }

  // 8. HTML text in a figure or a card cut off: each line box against the figure (or card) and against every element
  // between them that clips its overflow sideways. A scroller (overflow auto or scroll) may hold content past its edge
  // by design, and an ellipsis is a deliberate cut, so neither counts; nor does a visually hidden name (a 1 px box).
  // Each text belongs to its nearest figure or card only.
  // The tools' night cards (.tool-reading) and each segmented button (.seg-btn: a label wider than its own button runs
  // into the next one) count too (October 20, 2026: the planner's "9:48 from 30K · co" and "Course shapeEven pace" at
  // 195 px).
  const CLIP_ROOTS = 'figure.viz, .next-card, .receipt, .race-report-screen, .answer-card, .runner-numbers, .tool-reading, .seg-btn';
  for (const fig of document.querySelectorAll(CLIP_ROOTS)) {
    if (hidden(fig)) continue;
    const walker = document.createTreeWalker(fig, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || !el || el.closest(CLIP_ROOTS) !== fig || el.closest('svg') || el.closest('details:not([open])') || hidden(el)) continue;
      const clippers = [];
      let unseen = false;
      for (let a = el; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (/auto|scroll/.test(cs.overflowX)) break;
        if (a === fig || /hidden|clip/.test(cs.overflowX)) {
          if (a !== fig && a.getBoundingClientRect().width <= 1.5) { unseen = true; break; }
          if (cs.textOverflow !== 'ellipsis') clippers.push(a);
        }
        if (a === fig) break;
      }
      if (unseen) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width < 0.5 || r.height < 0.5) continue;
        const cut = clippers.find((c) => { const b = c.getBoundingClientRect(); return r.left < b.left - 1 || r.right > b.right + 1; });
        if (cut) {
          const b = cut.getBoundingClientRect();
          findings.clipped.push(`${describe(el)} [${Math.round(r.left)}–${Math.round(r.right)}] cut by ${describe(cut).slice(0, 60)} [${Math.round(b.left)}–${Math.round(b.right)}]`);
          break;
        }
      }
    }
  }

  // 9. Coloured heading accents: each heading's ems whose colour differs from the heading's own; more than one in a
  // heading fails (December 19, 2026: one phrase per headline, where it was one accented heading per screen).
  for (const h of document.querySelectorAll('h1, h2, h3')) {
    if (hidden(h)) continue;
    const ems = [...h.querySelectorAll('em')].filter((e) => !hidden(e) && getComputedStyle(e).color !== getComputedStyle(h).color);
    if (ems.length > 1) findings.accents.push(`${describe(h)}: ${ems.length} coloured phrases`);
  }
  // 11. A leader or the needle through text in its figure: the line's box (a vertical hairline) against each visible text
  // box in the same SVG (a leader) or the same plot (the needle), its x inside the text's width and more than 2 px of
  // the text's height crossed. A leader's own label sits clear of its top end, so it never counts.
  for (const fig of document.querySelectorAll('figure.viz')) {
    if (hidden(fig) || fig.closest('details:not([open])')) continue;
    const textsIn = (root) => {
      const out = [];
      for (const t of root.querySelectorAll('svg text')) { if (t.textContent.trim() && !hidden(t)) out.push({ r: t.getBoundingClientRect(), what: describe(t) }); }
      return out;
    };
    const lines = [];
    for (const l of fig.querySelectorAll('.leader')) if (!hidden(l)) lines.push({ el: l, root: l.closest('svg.viz-svg') || l.ownerSVGElement || fig });
    for (const n of fig.querySelectorAll('.scrub-needle')) if (!hidden(n)) lines.push({ el: n, root: n.parentElement || fig });
    for (const { el, root } of lines) {
      const r = el.getBoundingClientRect();
      if (r.height < 2) continue;
      const cx = r.left + r.width / 2;
      for (const t of textsIn(root)) {
        if (cx <= t.r.left + 1 || cx >= t.r.right - 1) continue;
        const h = Math.min(r.bottom, t.r.bottom - 2) - Math.max(r.top, t.r.top + 2);
        if (h > 2) findings.crossed.push(`${describe(el)} through ${t.what} (${h.toFixed(0)} px)`);
      }
    }
  }
  // 11 (HTML). A drawn leader outside an SVG ([data-leader], e.g. the planner's course-spread ticks) through any text in
  // its scope ([data-leader-scope], else its parent), its own label included (round 6: the "All courses" tick split its
  // own label between "co" and "urses"), by the same measure.
  for (const el of document.querySelectorAll('[data-leader]')) {
    if (hidden(el) || el.closest('details:not([open])')) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 2) continue;
    const cx = r.left + r.width / 2;
    const scope = el.closest('[data-leader-scope]') || el.parentElement;
    for (const t of scope.querySelectorAll('*')) {
      if (t === el || t.children.length || !t.textContent.trim() || hidden(t)) continue;
      const tr = t.getBoundingClientRect();
      if (cx <= tr.left + 1 || cx >= tr.right - 1) continue;
      const h = Math.min(r.bottom, tr.bottom - 2) - Math.max(r.top, tr.top + 2);
      if (h > 2) findings.crossed.push(`${describe(el)} through ${describe(t)} (${h.toFixed(0)} px)`);
    }
  }
  // 12. The gridline labels of one figure share one x: every visible text.grid-label in a figure.viz starts at one left
  // edge, or (all end-anchored) ends at one right edge, within 1 px (round 6: an edition line put 3:30 at the left and
  // 3:15, 3:45 and 4:00 at the right, and London's 4:30 mid-plot beside the needle).
  for (const fig of document.querySelectorAll('figure.viz')) {
    if (hidden(fig) || fig.closest('details:not([open])')) continue;
    const labels = [...fig.querySelectorAll('text.grid-label')].filter((t) => t.textContent.trim() && !hidden(t)).map((t) => t.getBoundingClientRect());
    if (labels.length < 2) continue;
    const spread = (v) => Math.max(...v) - Math.min(...v);
    if (spread(labels.map((b) => b.left)) > 1 && spread(labels.map((b) => b.right)) > 1) findings.gridX.push(`${describe(fig)}: gridline labels at ${labels.map((b) => Math.round(b.left)).join(', ')} px`);
  }

  // 10. No term link inside an h1.
  for (const a of document.querySelectorAll('h1 .term-link')) if (!hidden(a)) findings.termH1.push(describe(a.closest('h1')));

  // 7. A first screen has one orange control at most, on every route (round 4: the header's plan pill beside a tool's
  // own primary was two). A control counts when its orange (its own fill, or an orange part of it such as a next card's
  // go button) shows on the first screen at all, even cut by the fold (round 5: a next card's go half under the fold
  // beside the header's pill was not counted). The header's brand mark is the site's name, not a control colour.
  {
    const orange = [];
    const ORANGE = 'rgb(255, 91, 46)';
    for (const el of document.querySelectorAll('a, button, input[type="submit"], input[type="button"]')) {
      if (hidden(el)) continue;
      const part = getComputedStyle(el).backgroundColor === ORANGE ? el
        : [...el.querySelectorAll('*')].find((c) => getComputedStyle(c).backgroundColor === ORANGE && !hidden(c) && !c.closest('.brand-mark'));
      if (!part) continue;
      const r = part.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= 0 || r.top >= vh) continue;
      orange.push(describe(el));
    }
    if (orange.length > 1) findings.orange.push(`${orange.length} orange controls on the first screen: ${orange.join(', ')}`);
  }

  // 2. Hit-target candidates: anything under 44 in either dimension, unless it is an inline link in running text.
  const candidates = [];
  const controls = document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, summary, [role="slider"]');
  let index = 0;
  for (const el of controls) {
    index++;
    if (hidden(el)) continue;
    let target = el;
    if (el.matches('input[type="checkbox"], input[type="radio"]')) target = el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || el;
    const r = target.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.width >= 44 && r.height >= 44) continue;
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') {
      let block = el.parentElement;
      while (block && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
      const own = (el.textContent || '').trim().length;
      const all = block ? (block.textContent || '').replace(/\s+/g, ' ').trim().length : 0;
      if (block && all > own + 12) continue; // a link inside running text
    }
    el.setAttribute('data-lint-target', String(index));
    candidates.push({ id: String(index), what: describe(el), w: Math.round(r.width), h: Math.round(r.height), probe: target === el });
  }

  // 13. Words crushed into a narrow box: an element (not an inline run) whose own text has two or more words, laid out
  // on more than one line in a box under 3 em wide. A visually hidden name (a 1 px box) and SVG text do not count.
  for (const el of document.querySelectorAll('body *')) {
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    if (!/\S\s\S/.test(own) || el.closest('svg') || el.closest('details:not([open])')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'inline' || cs.display === 'contents' || cs.display === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1.5 || r.height <= 1.5) continue;
    const size = parseFloat(cs.fontSize) || 16;
    if (r.width >= 3 * size || hidden(el)) continue;
    const line = parseFloat(cs.lineHeight) || size * 1.2;
    if (r.height < line * 1.8) continue;
    findings.crushed.push(`${describe(el)} ${Math.round(r.width)} px wide, ${Math.round(r.height / line)} lines`);
  }

  // 14. A chart's name in the index of charts: at most two lines, the second never one word alone.
  for (const el of document.querySelectorAll('.irow.is-no .irow-title')) {
    if (hidden(el)) continue;
    const range = document.createRange(), lines = new Map();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) for (const m of node.textContent.matchAll(/[^\s]+/g)) {
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const box = range.getClientRects()[0];
      if (box) { const top = Math.round(box.top / 4); lines.set(top, (lines.get(top) || 0) + 1); }
    }
    const counts = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, n]) => n);
    if (counts.length > 2) findings.titles.push(`"${el.textContent.trim()}" on ${counts.length} lines`);
    else if (counts.length > 1 && counts[counts.length - 1] === 1) findings.titles.push(`"${el.textContent.trim()}" leaves one word on its last line`);
  }
  return { findings, candidates };
}

/**
 * Check 2's second pass: a candidate passes when a 44×44 box around its centre hits it (padding or a pseudo-element);
 * where its centre cannot be hit-tested at all, when its own box or its absolutely placed pseudo-element is 44 px each way.
 */
async function probeTargets(page, candidates) {
  const small = [];
  for (const c of candidates) {
    const result = await page.evaluate(({ id, probe }) => {
      const el = document.querySelector(`[data-lint-target="${id}"]`);
      if (!el) return { ok: true };
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      if (!probe) return { ok: false };
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const hits = (x, y) => { const at = document.elementFromPoint(x, y); return !!at && (at === el || el.contains(at)); };
      if (hits(cx, cy)) return { ok: hits(cx - 21, cy) && hits(cx + 21, cy) && hits(cx, cy - 21) && hits(cx, cy + 21) };
      // The centre cannot be hit-tested (off screen inside a scroll region, or under a sticky bar): take the larger of the
      // element's box and its absolutely placed ::before/::after box, the way badge.css gives a badge its 44 px reach.
      const pseudo = ['::before', '::after'].map((p) => getComputedStyle(el, p)).filter((c) => c.content !== 'none' && c.content !== 'normal' && c.position === 'absolute');
      const w = Math.max(r.width, ...pseudo.map((c) => parseFloat(c.width) || 0)), h = Math.max(r.height, ...pseudo.map((c) => parseFloat(c.height) || 0));
      return { ok: w >= 44 && h >= 44 };
    }, c);
    if (!result.ok) small.push(`${c.what} ${c.w}×${c.h}`);
  }
  await page.evaluate(() => { for (const el of document.querySelectorAll('[data-lint-target]')) el.removeAttribute('data-lint-target'); window.scrollTo(0, 0); });
  return small;
}

async function lintOne(browser, route, width, opts) {
  const foreign = [];
  const mobile = width < 900;
  const context = await browser.newContext({
    viewport: { width, height: HEIGHTS[width] || (mobile ? 844 : 900) },
    deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', javaScriptEnabled: !opts.nojs,
  });
  await serve(context, opts.dir, foreign);
  const page = await context.newPage();
  // Without JavaScript nothing reveals on scroll, and the page's timers never fire, so it is not scrolled through.
  const { status, errors } = await open(page, route, { noScroll: !!opts.nojs });
  const isHome = route.split('?')[0] === '/';
  const { findings, candidates } = await page.evaluate(inspect, { isHome });
  const small = opts.only.has(2) ? await probeTargets(page, candidates) : [];
  await context.close();
  const checks = {
    1: findings.overflow.map((o) => `page overflows by ${o.by}px: ${o.elements.join('; ')}`),
    2: small,
    3: findings.tinyText,
    4: findings.overlap,
    5: findings.outside,
    6: errors.concat(status === 200 ? [] : [`status ${status}`]),
    7: findings.orange,
    8: findings.clipped,
    9: findings.accents,
    10: findings.termH1,
    11: findings.crossed,
    12: findings.gridX,
    13: findings.crushed,
    14: width >= 360 ? findings.titles : [],
  };
  for (const k of Object.keys(checks)) if (!opts.only.has(Number(k))) delete checks[k];
  return { route, width, checks, foreign };
}

const NAMES = { 1: 'horizontal overflow', 2: 'hit area under 44×44', 3: 'chart text under 12 px', 4: 'text overlaps text in a figure', 5: 'text outside its SVG', 6: 'console or page error', 7: 'more than one orange control on the first screen', 8: 'chart text clipped', 9: 'more than one coloured phrase in a heading', 10: 'a term link inside an h1', 11: 'a leader or the needle crosses text in a figure', 12: 'gridline labels of one figure at different x', 13: 'words crushed into a box under 3 em wide', 14: 'a chart title over two lines, or ending on one word' };

async function main() {
  const a = args(process.argv.slice(2));
  const routes = readRoutes(a.routes);
  const widths = String(a.widths || '195,320,390,1440').split(',').map(Number).filter(Boolean);
  const dir = path.resolve(ROOT, a.dir || 'out');
  const only = new Set(String(a.only || '1,2,3,4,5,6,7,8,9,10,11,12,13,14').split(',').map(Number));
  const max = Number(a.max || 12);
  if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`No export at ${dir}: run npm run build first.`);
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: ['--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>'] });
  let results, failures = 0;
  try {
    results = await atOnce(routes.flatMap((route) => widths.map((width) => ({ route, width }))), jobsOf(a.jobs), async ({ route, width }) => {
      const r = await lintOne(browser, route, width, { dir, only, nojs: !!a.nojs });
      const failed = Object.entries(r.checks).filter(([, list]) => list.length);
      failures += failed.length;
      console.log(`${failed.length ? 'FAIL' : 'ok  '} ${String(width).padStart(4)} ${route}${a.nojs ? ' (no JavaScript)' : ''}`);
      for (const [k, list] of failed) {
        console.log(`       ${k}. ${NAMES[k]} (${list.length})`);
        for (const item of list.slice(0, max)) console.log(`          - ${item}`);
        if (list.length > max) console.log(`          … ${list.length - max} more in the JSON report`);
      }
      return r;
    });
  } finally {
    await browser.close();
  }
  const json = path.resolve(a.json || path.join(os.tmpdir(), 'pace-notes-design-lint.json'));
  fs.writeFileSync(json, JSON.stringify({ widths, results }, null, 1) + '\n');
  console.log(`${results.length} page × width runs, ${failures} failing checks → ${json}`);
  process.exit(failures ? 1 : 0);
}

if (require.main === module) main().catch((e) => { console.error(e && e.stack || e); process.exit(2); });
