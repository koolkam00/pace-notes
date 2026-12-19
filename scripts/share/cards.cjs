'use strict';
// The share cards in the site-ten design (docs/design/site-ten/SPEC.md section 6) as card sets of
// scripts/build-chart-cards.cjs: night ground, the figure in the night signal, the serif sentence that completes it,
// the page's drawing and a foot with the mark and the page's address.
//
//   charts   one per Top 100 chart whose takeaway's guard holds: public/og/charts/<n>.png (1200 x 630, the page's
//            og:image) and public/charts/cards/<n>.png (1080 x 1350, "Save image")
//   stories  one per published story whose nugget's guard holds: public/og/stories/<slug>.png and
//            public/share/stories/<slug>.png
//   courses  one per course page: public/og/courses/<slug>.png (the route over its profile where the course has one)
//
// The models come from lib/share-card.ts, which reads every figure from the data; nothing is typed here. Each PNG is
// stamped with a hash of its model, its shape and the code, styles and fonts it was drawn with, so `--check` (no
// browser) fails on a missing, stale, oversized or leftover image. A card whose reading fails its guard is withdrawn
// (AGENTS rule 13): none is drawn, a run removes the images it had and `--check` reports one left behind. For a story
// or a course the wide path then belongs to scripts/build-og-images.cjs again, which draws its words-only card there.

const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { stampPng, readPng } = require('../lib/png-stamp.cjs');

const KEY = 'pace-notes-share';
const SHAPES = { wide: { w: 1200, h: 630, max: 150 * 1024 }, tall: { w: 1080, h: 1350, max: 300 * 1024 } };

/** Everything a share card's pixels depend on besides its model. */
const CODE = ['components/share/ShareCard.tsx', 'scripts/share/card.css', 'scripts/share/cards.cjs', 'lib/share-card.ts',
  'components/charts/ChartSvg.tsx', 'components/charts/kit.tsx', 'components/charts/rows.tsx', 'components/charts/xy.tsx', 'components/charts/grid.tsx',
  'lib/charts/fmt.ts', 'lib/charts/measure.ts', 'lib/charts/spec.ts', 'lib/charts/typo.ts', 'lib/nuggets/format.ts', 'lib/units.ts',
  'components/ui/IndexGlyph.tsx', 'app/styles/components/index-row.css', 'app/styles/tokens.css', 'app/styles/fonts.css', 'app/styles/pages/charts.css'];
const FONTS = ['inter-latin-wght-normal.woff2', 'fraunces-latin-opsz-normal.woff2', 'fraunces-latin-opsz-italic.woff2', 'bricolage-grotesque-latin-wght-normal.woff2'];

module.exports = function shareSets(kit) {
  const { React, renderToStaticMarkup, root, sha } = kit;
  const ShareCard = require('../../components/share/ShareCard.tsx').default;
  const ChartSvg = require('../../components/charts/ChartSvg.tsx').default;
  const IndexGlyph = require('../../components/ui/IndexGlyph.tsx').default;
  const share = require('../../lib/share-card.ts');
  const PUBLIC = path.join(root, 'public');

  let codeMemo = null;
  const code = () => (codeMemo ??= sha(CODE.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n') + FONTS.map((f) => sha(fs.readFileSync(path.join(root, 'public/fonts', f)))).join('')));
  const css = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  let styleMemo = null;
  const style = () => (styleMemo ??= [css('app/styles/fonts.css').replace(/url\(\/fonts\//g, `url(file://${root}/public/fonts/`), css('app/styles/tokens.css'),
    css('app/styles/pages/charts.css'), css('app/styles/components/index-row.css'), css('scripts/share/card.css')].join('\n'));

  const faces = (card) => [{ shape: 'wide', file: card.wide }, ...(card.tall ? [{ shape: 'tall', file: card.tall }] : [])];
  const titleOf = (card) => `${card.figure.big}${card.figure.small ? ` ${card.figure.small}` : ''} ${card.sentence.replace(/\*/g, '')}`;
  const stamp = (card, shape) => ({ card: card.id, shape, title: titleOf(card), hash: sha([code(), shape, JSON.stringify(card)].join('\n')).slice(0, 20) });

  const html = (card, shape) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${style()}</style></head><body>${
    renderToStaticMarkup(React.createElement(ShareCard, { card, shape }))}</body></html>`;

  /** The route above its profile, drawn for a box of w x h image pixels. */
  function courseSvg(art, w, h, shape) {
    const fs_ = shape === 'wide' ? 22 : 30, sw = shape === 'wide' ? 4.5 : 6;
    const labels = fs_ * 1.9, profH = Math.round(h * 0.34), gap = Math.round(h * 0.07), routeH = h - labels - profH - gap, pad = sw * 2.5;
    // The route keeps its own proportions inside the room above the profile, centred.
    const rw = Math.min(w - pad * 2, (routeH - pad * 2) * art.ratio), rh = rw / art.ratio, rx = (w - rw) / 2, ry = (routeH - rh) / 2;
    const pt = ([x, y]) => `${(rx + x * rw).toFixed(1)} ${(ry + y * rh).toFixed(1)}`;
    const routeD = art.route.map((p, i) => `${i ? 'L' : 'M'}${pt(p)}`).join('');
    const [sx, sy] = pt(art.route[0]).split(' '), [fx, fy] = pt(art.route[art.route.length - 1]).split(' ');
    const base = routeH + gap + profH, top = routeH + gap + sw;
    const prof = art.profile.map(([x, y]) => `${(x * w).toFixed(1)} ${(base - y * (profH - sw)).toFixed(1)}`);
    void top;
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
<path class="sc-route" stroke-width="${sw}" d="${routeD}"/>
<circle class="sc-start" stroke-width="${sw * 0.7}" cx="${sx}" cy="${sy}" r="${sw * 1.5}"/>
<circle class="sc-finish" cx="${fx}" cy="${fy}" r="${sw * 2}"/>
${art.fill ? `<path class="sc-prof-fill" d="M${prof.join('L')}L${w} ${base}L0 ${base}Z"/>
` : ''}<path class="sc-prof-line" stroke-width="${sw * 0.7}" d="M${prof.join('L')}"/>
<line class="sc-prof-base" stroke-width="2" x1="0" x2="${w}" y1="${base}" y2="${base}"/>
<text class="sc-end" font-size="${fs_}" x="0" y="${h - fs_ * 0.3}">${art.ends[0]}</text>
<text class="sc-end" font-size="${fs_}" x="${w}" y="${h - fs_ * 0.3}" text-anchor="end">${art.ends[1]}</text>
</svg>`;
  }

  /** Counted squares, the first ones lit: against the right edge beside the words, from the left edge under them. */
  function unitsSvg(g, w, h, shape) {
    const rows = Math.ceil(g.total / g.cols), cell = Math.min(w / g.cols, h / rows), pad = cell * 0.09;
    const x0 = shape === 'wide' ? w - cell * g.cols : 0, y0 = (h - cell * rows) / 2;
    const lit = g.parts.reduce((a, part) => a + part.n, 0);
    const sq = (i) => `M${(x0 + (i % g.cols) * cell + pad).toFixed(1)} ${(y0 + Math.floor(i / g.cols) * cell + pad).toFixed(1)}h${(cell - pad * 2).toFixed(1)}v${(cell - pad * 2).toFixed(1)}h${(-(cell - pad * 2)).toFixed(1)}z`;
    const all = Array.from({ length: g.total }, (_, i) => i);
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" data-lit="${lit}" data-total="${g.total}">
<path class="sc-unit" d="${all.filter((i) => i >= lit).map(sq).join('')}"/><path class="sc-unit is-lit" d="${all.filter((i) => i < lit).map(sq).join('')}"/></svg>`;
  }

  /** The drawing's markup for the box the words leave it. */
  function artMarkup(card, box, shape) {
    const art = card.art;
    if (!art) return '';
    if (art.kind === 'chart') return renderToStaticMarkup(React.createElement(ChartSvg, { spec: art.spec, label: art.label, units: 'mi', fit: Math.floor(((box.h - 2) * 340) / box.w) }));
    if (art.kind === 'glyph') return art.glyph.kind === 'units' ? unitsSvg(art.glyph, Math.round(box.w), Math.round(box.h), shape) : renderToStaticMarkup(React.createElement(IndexGlyph, { glyph: art.glyph }));
    return courseSvg(art, Math.round(box.w), Math.round(box.h), shape);
  }

  const FRAMED = new Set(['strip', 'lines', 'scatter', 'columns', 'histogram']);
  /** The least height (image px) a chart's drawing takes at the card's full width: its rows and labels at their own size. */
  function leastHeight(card, shape) {
    if (!card.art || card.art.kind !== 'chart' || shape !== 'tall') return 0;
    const markup = renderToStaticMarkup(React.createElement(ChartSvg, { spec: card.art.spec, label: card.art.label, units: 'mi', fit: 1 }));
    const m = /viewBox="0 0 340 ([\d.]+)"/.exec(markup);
    // A plot over two axes squeezes into any frame, until its notes run into its ticks and names (a swarm shrinks its
    // dots the same way), so it keeps a frame near the one it has on the wide card.
    const least = Math.max(Number(m?.[1] ?? 0), FRAMED.has(card.art.spec.form) ? 190 : 0);
    return m ? Math.ceil((least * (SHAPES.tall.w - 144)) / 340) + 2 : 0;
  }

  const sets = {
    charts: {
      name: 'charts', label: 'chart share cards',
      dirs: [{ dir: 'og/charts', owns: () => true }, { dir: 'charts/cards', owns: (f) => !f.startsWith('half-') }],
      all: () => {
        const { CATALOG } = require('../../lib/charts-server.ts');
        return CATALOG.map((item) => ({ id: String(item.number), slug: item.slug, card: share.chartShareCard(item), files: [share.chartWide(item.number), share.chartTall(item.number)] }));
      },
    },
    stories: {
      name: 'stories', label: 'story share cards',
      // public/og/stories is shared with the words-only cards of scripts/build-og-images.cjs: only stamped files are ours.
      dirs: [{ dir: 'share/stories', owns: () => true }],
      all: () => {
        const { STORIES, storyPublished } = require('../../lib/stories.ts');
        return STORIES.filter(storyPublished).map((story) => ({ id: story.slug, slug: story.slug, card: share.storyShareCard(story), files: [share.storyWide(story.slug), share.storyTall(story.slug)] }));
      },
    },
    courses: {
      name: 'courses', label: 'course share cards', dirs: [],
      all: () => {
        const { coursePages } = require('../../lib/course-page.ts');
        return [...coursePages().values()].map((page) => ({ id: page.slug, slug: page.slug, card: share.courseShareCard(page), files: [share.courseWide(page.slug)] }));
      },
    },
  };

  const abs = (file) => path.join(PUBLIC, file);
  const ours = (file) => { try { return !!readPng(fs.readFileSync(abs(file)), KEY).stamp; } catch { return false; } };

  /** The public paths (with the leading slash) of every card a set draws now: scripts/build-og-images.cjs leaves them alone. */
  function planned(name) {
    return (name ? [sets[name]] : Object.values(sets)).flatMap((set) => set.all().filter((it) => it.card).flatMap((it) => faces(it.card).map((f) => f.file)));
  }

  function check(set) {
    const problems = [];
    const all = set.all();
    const wanted = new Set();
    let count = 0, withdrawn = 0;
    for (const it of all) {
      if (!it.card) {
        withdrawn += 1;
        // A withdrawn card leaves no image of ours behind (a words-only card of build-og-images.cjs at the wide path is not ours).
        for (const file of it.files) if (fs.existsSync(abs(file)) && ours(file)) problems.push(`withdrawn ${file} (${it.slug}: its reading's guard fails on the published values, so it has no card; run the generator, which removes it)`);
        continue;
      }
      count += 1;
      for (const face of faces(it.card)) {
        wanted.add(face.file);
        const size = SHAPES[face.shape];
        if (!fs.existsSync(abs(face.file))) { problems.push(`missing  ${face.file} (${it.slug})`); continue; }
        const bytes = fs.readFileSync(abs(face.file));
        let info;
        try { info = readPng(bytes, KEY); } catch (error) { problems.push(`invalid  ${face.file}: ${error.message}`); continue; }
        if (info.width !== size.w || info.height !== size.h) problems.push(`size     ${face.file} is ${info.width}x${info.height}, not ${size.w}x${size.h}`);
        if (bytes.length > size.max) problems.push(`too big  ${face.file} is ${(bytes.length / 1024).toFixed(1)} KB`);
        const expected = stamp(it.card, face.shape);
        if (!info.stamp || info.stamp.hash !== expected.hash) problems.push(`changed  ${face.file}: ${info.stamp ? `was "${info.stamp.title}"` : 'no stamp'}, now "${expected.title}"`);
      }
    }
    for (const { dir, owns } of set.dirs) {
      const folder = abs(dir);
      if (!fs.existsSync(folder)) continue;
      for (const f of fs.readdirSync(folder)) if (f.endsWith('.png') && owns(f) && !wanted.has(`/${dir}/${f}`)) problems.push(`orphan   /${dir}/${f} (no card has this name; delete it)`);
    }
    return { problems, count, withdrawn };
  }

  /** Runs in the page: set the figure and the sentence to the largest sizes that fit, and say what room the drawing has. */
  const FIT = ({ shape, need }) => {
    const q = (s) => document.querySelector(s);
    const txt = q('.sc-txt'), f = q('.sc-f'), big = q('.sc-f-big'), s = q('.sc-s'), foot = q('.sc-foot'), art = q('.sc-art');
    const wide = shape === 'wide', words = f.classList.contains('is-words');
    const footTop = foot.getBoundingClientRect().top;
    let size = parseFloat(getComputedStyle(f).fontSize);
    const floor = wide ? 56 : 84;
    const col = () => txt.getBoundingClientRect().width;
    const figureFits = () => (words ? f.getBoundingClientRect().height <= size * 0.98 * 2 + 2 && big.scrollWidth <= col() + 1 : big.getBoundingClientRect().width <= col() + 1);
    while (!figureFits() && size > floor) { size -= 2; f.style.fontSize = `${size}px`; }
    const steps = wide ? (art ? [40, 36, 33, 30, 27] : [50, 46, 42, 38, 34, 30]) : art ? [62, 56, 50, 46, 42] : [76, 70, 62, 56, 50];
    const gap = wide ? 30 : 56, least = Math.max(400, need);
    const room = () => footTop - gap - (txt.getBoundingClientRect().bottom + gap);
    const lines = () => Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight));
    const fits = (step) => {
      s.style.fontSize = `${step}px`;
      if (wide) return txt.getBoundingClientRect().bottom <= footTop - gap;
      // Tall with no drawing: the reading stands on the foot, so it fits while it stays clear of the kicker.
      return art ? room() >= least : f.getBoundingClientRect().top - q('.sc-k').getBoundingClientRect().bottom >= 80;
    };
    let sentence = steps.find(fits) ?? null;
    // A long sentence under a large figure: the figure gives way before the sentence goes under its smallest size.
    while (sentence === null && size > floor) { size = Math.max(floor, size - 10); f.style.fontSize = `${size}px`; sentence = steps.find(fits) ?? null; }
    if (art && !wide) { const top = txt.getBoundingClientRect().bottom + gap; art.style.top = `${top}px`; art.style.height = `${footTop - gap - top}px`; }
    const box = art ? art.getBoundingClientRect() : null;
    const faces = [...new Set([...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family.replace(/['"]/g, '')))];
    return { figure: size, figureFits: figureFits(), sentence, lines: lines(), box: box ? { w: box.width, h: box.height } : null, faces,
      kicker: q('.sc-k').scrollWidth <= q('.sc-k').clientWidth + 1, foot: foot.scrollWidth <= foot.clientWidth + 1 };
  };

  async function render(set, { force, only, chromium }) {
    const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pace-notes-share-card-'));
    const pages = {};
    const results = [];
    const picked = (it) => !only || only.split(',').some((o) => o === it.id || o === it.slug);
    try {
      for (const it of set.all()) {
        if (!picked(it)) continue;
        if (!it.card) {
          // Withdrawn: the images it had go (only ones this generator stamped; another generator's card stays).
          let removed = 0;
          for (const file of it.files) if (fs.existsSync(abs(file)) && ours(file)) { fs.rmSync(abs(file)); removed += 1; }
          results.push({ card: it.id, withdrawn: true, removed });
          continue;
        }
        for (const face of faces(it.card)) {
          const size = SHAPES[face.shape], target = abs(face.file), expected = stamp(it.card, face.shape);
          if (!force && fs.existsSync(target)) {
            try { if (readPng(fs.readFileSync(target), KEY).stamp?.hash === expected.hash) { results.push({ card: it.id, shape: face.shape, skipped: true }); continue; } } catch { /* re-render */ }
          }
          const page = (pages[face.shape] ??= await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 }));
          const htmlFile = path.join(temp, 'card.html');
          fs.writeFileSync(htmlFile, html(it.card, face.shape));
          await page.goto('file://' + htmlFile, { waitUntil: 'load' });
          await page.evaluate(() => document.fonts.ready);
          const m = await page.evaluate(FIT, { shape: face.shape, need: leastHeight(it.card, face.shape) });
          const where = `${it.card.id} (${face.shape})`;
          for (const font of ['Inter Variable', 'Fraunces Variable', 'Bricolage Grotesque Variable']) if (!m.faces.includes(font)) throw new Error(`${where}: the ${font} font did not load`);
          if (!m.figureFits) throw new Error(`${where}: the figure "${it.card.figure.big}" does not fit at ${m.figure}px.`);
          if (m.sentence === null) throw new Error(`${where}: the sentence does not fit at its smallest size; shorten the reading.`);
          if (!m.kicker) throw new Error(`${where}: the kicker "${it.card.kicker}" is too long for one line.`);
          if (!m.foot) throw new Error(`${where}: the foot does not fit on one line.`);
          // A chart with more rows than the room holds at full width is drawn narrower, centred, down to four fifths.
          let scale = 1;
          if (m.box) {
            scale = await page.evaluate((markup) => {
              const art = document.querySelector('.sc-art');
              art.innerHTML = markup;
              const svg = art.querySelector('svg');
              if (!svg) return 1;
              const room = art.getBoundingClientRect().height, tall = svg.getBoundingClientRect().height;
              if (tall <= room + 1) return 1;
              svg.style.width = `${(room / tall) * 100}%`;
              svg.style.margin = '0 auto';
              return room / tall;
            }, artMarkup(it.card, m.box, face.shape));
          }
          if (scale < 0.8) throw new Error(`${where}: the drawing needs ${Math.round(100 / scale)}% of the room the words leave it.`);
          const png = stampPng(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: size.w, height: size.h } }), KEY, expected);
          if (png.length > size.max) throw new Error(`${where}: ${(png.length / 1024).toFixed(1)} KB is over the ${size.max / 1024} KB limit.`);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, png);
          results.push({ card: it.id, shape: face.shape, bytes: png.length, figure: m.figure, sentence: m.sentence, lines: m.lines, ...(scale < 1 ? { scale: Math.round(scale * 100) / 100 } : {}) });
        }
      }
    } finally {
      await browser.close();
      fs.rmSync(temp, { recursive: true, force: true });
    }
    return results;
  }

  return { sets, check, render, planned, KEY };
};
