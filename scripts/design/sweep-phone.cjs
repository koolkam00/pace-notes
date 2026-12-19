#!/usr/bin/env node
'use strict';
// The phone sweep (the site-ten programme, December 19, 2026): what lint-layout.cjs does not look at. For every route at
// 390 px (and 360 px for sideways scroll), with every <details> closed and then open, it lists:
//   text   any visible text, HTML or SVG, drawn under 12 px (lint-layout check 3 covers SVG and chart text only);
//   target any visible link, button, field, summary or slider whose box is under 44 px in either direction, INCLUDING
//          links in running text (lint-layout check 2 exempts those and probes padding; here each is listed with whether
//          it sits in a sentence, so a row of navigation links 17 px tall cannot pass as prose);
//   scroll a page that can move sideways.
// A link in a sentence is reported as "inline" and does not fail the run: WCAG 2.5.8 exempts a target in a sentence, and
// a taller box would open the line. Everything else fails it.
//
//   node scripts/design/sweep-phone.cjs --routes=<comma list | @file> [--dir=out] [--json=<file>] [--inline]
//
// --inline prints the inline links too. Pages are served from the export as shoot.cjs serves them (no port, no other host).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { readRoutes, serve, open } = require('./shoot.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';

function args(argv) {
  const out = {};
  for (const a of argv) { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) out[m[1]] = m[2] === undefined ? true : m[2]; }
  return out;
}

/** Runs in the page. */
function inspect() {
  const de = document.documentElement;
  const describe = (el) => {
    const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
    const text = (el.getAttribute('aria-label') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 36);
    return `${el.tagName.toLowerCase()}${cls ? '.' + cls.trim().split(/\s+/).slice(0, 2).join('.') : ''}${text ? ` "${text}"` : ''}`;
  };
  const hidden = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return true;
      if (n.hasAttribute('inert') || n.hidden) return true;
      if (n.classList && (n.classList.contains('sr-only') || n.classList.contains('visually-hidden') || n.classList.contains('skip-link'))) return true;
      if (n.tagName === 'DETAILS' && !n.open && el !== n && !(el.closest('summary') && el.closest('summary').parentElement === n)) return true;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return true;
    // Clipped to nothing (a status line kept out of the layout).
    const cs = getComputedStyle(el);
    return cs.clipPath && cs.clipPath !== 'none' && r.width <= 2;
  };
  const out = { text: [], target: [], inline: [], scroll: [] };

  if (de.scrollWidth > de.clientWidth) out.scroll.push(`scrollWidth ${de.scrollWidth} > ${de.clientWidth}`);

  // Text under 12 px, as drawn (an SVG's text scales with its box).
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const el = node.parentElement;
    if (!el || seen.has(el) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TITLE', 'DESC', 'OPTION'].includes(el.tagName)) continue;
    seen.add(el);
    if (hidden(el)) continue;
    // The one exemption: the wristband sheet is a picture of the printed strips, scaled to the column and printed at
    // full size (app/styles/pages/tools/pace-band-strip.css); its numbers are read on paper, not on the screen.
    if (el.closest('.pace-band-sheet')) continue;
    let size = parseFloat(getComputedStyle(el).fontSize);
    const svg = el.closest('svg');
    if (svg && el !== svg) {
      const ctm = el.getScreenCTM && el.getScreenCTM();
      if (ctm) size *= Math.hypot(ctm.b, ctm.d);
    }
    if (size < 11.95) out.text.push(`${size.toFixed(1)}px ${describe(el)}`);
  }

  // Targets under 44 px.
  const nodes = document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=slider], [role=button], [role=tab], [role=option]');
  for (const el of nodes) {
    if (hidden(el) || el.disabled) continue;
    let r = el.getBoundingClientRect();
    // A checkbox or radio is pressed through its label.
    if (el.tagName === 'INPUT' && /^(checkbox|radio)$/.test(el.type)) { const label = el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)); if (label) r = label.getBoundingClientRect(); }
    // The hit area the browser gives: probe 22 px out from the centre in each direction.
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (r.width >= 43.5 && r.height >= 43.5) continue;
    const hit = (x, y) => { const at = document.elementFromPoint(x, y); return !!at && (at === el || el.contains(at) || at.contains(el) && at.closest('a, button, label, summary') === at); };
    const inView = cy > 30 && cy < window.innerHeight - 30;
    if (inView && hit(cx - 21, cy) && hit(cx + 21, cy) && hit(cx, cy - 21) && hit(cx, cy + 21)) continue;
    if (!inView) {
      // Off screen: measure with pseudo-element and padding growth by scrolling it to the middle.
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      r = el.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (hit(x - 21, y) && hit(x + 21, y) && hit(x, y - 21) && hit(x, y + 21)) continue;
    }
    const cs = getComputedStyle(el);
    // In a sentence: an inline link whose block (the paragraph, list item, cell or heading around it) holds at least
    // twelve more characters of text than the link itself.
    const block = el.parentElement && el.parentElement.closest('p, li, td, th, dd, dt, figcaption, caption, h1, h2, h3, h4, label, div');
    const own = (el.textContent || '').trim().length;
    const around = block ? (block.textContent || '').trim().length - own : 0;
    const inSentence = el.tagName === 'A' && cs.display.startsWith('inline') && around >= 12;
    (inSentence ? out.inline : out.target).push(`${Math.round(r.width)}x${Math.round(r.height)} ${describe(el)}`);
  }
  window.scrollTo(0, 0);
  return out;
}

async function main() {
  const a = args(process.argv.slice(2));
  if (!a.routes) throw new Error('Usage: sweep-phone.cjs --routes=<comma list | @file> [--dir=out] [--json=<file>] [--inline]');
  const routes = readRoutes(a.routes);
  const dir = path.resolve(ROOT, a.dir || 'out');
  if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`No export at ${dir}: run npm run build first.`);
  const json = a.json ? path.resolve(a.json) : path.join(os.tmpdir(), 'pace-notes-phone-sweep.json');
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: ['--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>'] });
  const results = [];
  let failing = 0;
  try {
    for (const route of routes) {
      const found = { text: new Set(), target: new Set(), inline: new Set(), scroll: new Set() };
      for (const width of [390, 360]) {
        const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA });
        await serve(context, dir, []);
        const page = await context.newPage();
        await open(page, route, {});
        for (const state of ['closed', 'open']) {
          if (state === 'open') {
            const n = await page.evaluate(() => { const all = [...document.querySelectorAll('details:not([open])')]; all.forEach((d) => { d.open = true; }); return all.length; });
            if (!n) break;
            await page.waitForTimeout(150);
          }
          const got = await page.evaluate(inspect);
          for (const item of got.scroll) found.scroll.add(`${width}px${state === 'open' ? ' (folds open)' : ''}: ${item}`);
          if (width === 390) for (const k of ['text', 'target', 'inline']) for (const item of got[k]) found[k].add(item);
        }
        await context.close();
      }
      const r = { route, text: [...found.text], target: [...found.target], inline: [...found.inline], scroll: [...found.scroll] };
      results.push(r);
      const bad = r.text.length + r.target.length + r.scroll.length;
      if (bad) failing += 1;
      console.log(`${bad ? 'FAIL' : 'ok  '} ${route}${r.inline.length ? `  (${r.inline.length} inline links under 44 px, in sentences)` : ''}`);
      for (const k of ['scroll', 'text', 'target', ...(a.inline ? ['inline'] : [])]) for (const item of r[k].slice(0, 14)) console.log(`       ${k}: ${item}`);
    }
  } finally { await browser.close(); }
  fs.writeFileSync(json, JSON.stringify(results, null, 1) + '\n');
  console.log(`${routes.length} routes, ${failing} with findings → ${json}`);
  process.exit(failing ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
