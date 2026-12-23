'use strict';
// The share cards in the site-ten design (docs/design/site-ten/SPEC.md section 6) as card sets of
// scripts/build-chart-cards.cjs: night ground, the figure in the night signal, the serif sentence that completes it,
// the page's drawing and a foot with the mark and the page's address.
//
//   charts   one per Top 100 chart whose takeaway's guard holds: public/og/charts/<n>.png (1200 x 630, the page's
//            og:image) and public/charts/cards/<n>.png (1080 x 1350, "Save image")
//   stories  one per published story whose nugget's guard holds: public/og/stories/<slug>.png and
//            public/share/stories/<slug>.png
//   courses  one per course page: public/og/courses/<slug>.png and public/share/courses/<slug>.png (the route with its
//            profile where the course has one, else its slowdown share by year)
//   half     the unnumbered "From the half" cards: public/charts/cards/half-<...>.png, and /half's link image
//            public/og/pages/half.png (December 22, 2026: they kept the earlier card, components/charts/ChartCard.tsx)
//   pages    the link images of /finish-times, /research, the tools with a reading and the races with finish times
//            alone: public/og/pages/, public/og/tools/ and public/og/courses/ (wide only)
//
// The models come from lib/share-card.ts and lib/share-pages.ts, which read every figure from the data; nothing is typed here. Each PNG is
// stamped with a hash of its model, its shape and the code, styles and fonts it was drawn with, so `--check` (no
// browser) fails on a missing, stale, oversized or leftover image. A card whose reading fails its guard is withdrawn
// (AGENTS rule 13): none is drawn, a run removes the images it had and `--check` reports one left behind. For a story
// or a course the wide path then belongs to scripts/build-og-images.cjs again, which draws its words-only card there.

const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { stampPng, readPng } = require('../lib/png-stamp.cjs');

const KEY = 'pace-notes-share';
const SHAPES = { wide: { w: 1200, h: 630, max: 150 * 1024 }, tall: { w: 1080, h: 1350, max: 300 * 1024 } };

/** Everything a share card's pixels depend on besides its model. */
const CODE = ['components/share/ShareCard.tsx', 'scripts/share/card.css', 'scripts/share/cards.cjs', 'lib/share-card.ts', 'lib/share-pages.ts', 'lib/share-stories.ts', 'lib/charts/text/half.ts', 'lib/charts/text/cards.ts',
  'components/charts/ChartSvg.tsx', 'components/charts/kit.tsx', 'components/charts/rows.tsx', 'components/charts/xy.tsx', 'components/charts/grid.tsx',
  'lib/charts/fmt.ts', 'lib/charts/measure.ts', 'lib/charts/spec.ts', 'lib/charts/typo.ts', 'lib/nuggets/format.ts', 'lib/units.ts',
  'app/styles/tokens.css', 'app/styles/fonts.css', 'app/styles/pages/charts.css'];
const FONTS = ['inter-latin-wght-normal.woff2', 'fraunces-latin-opsz-normal.woff2', 'fraunces-latin-opsz-italic.woff2', 'bricolage-grotesque-latin-wght-normal.woff2'];

module.exports = function shareSets(kit) {
  const { React, renderToStaticMarkup, root, sha } = kit;
  const ShareCard = require('../../components/share/ShareCard.tsx').default;
  const ChartSvg = require('../../components/charts/ChartSvg.tsx').default;
  const share = require('../../lib/share-card.ts');
  const pages = require('../../lib/share-pages.ts');
  const PUBLIC = path.join(root, 'public');

  let codeMemo = null;
  const code = () => (codeMemo ??= sha(CODE.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n') + FONTS.map((f) => sha(fs.readFileSync(path.join(root, 'public/fonts', f)))).join('')));
  const css = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  let styleMemo = null;
  const style = () => (styleMemo ??= [css('app/styles/fonts.css').replace(/url\(\/fonts\//g, `url(file://${root}/public/fonts/`), css('app/styles/tokens.css'),
    css('app/styles/pages/charts.css'), css('scripts/share/card.css')].join('\n'));

  const faces = (card) => [...(card.wide ? [{ shape: 'wide', file: card.wide }] : []), ...(card.tall ? [{ shape: 'tall', file: card.tall }] : [])];
  const titleOf = share.cardWords;
  const stamp = (card, shape) => ({ card: card.id, shape, title: titleOf(card), hash: sha([code(), shape, JSON.stringify(card)].join('\n')).slice(0, 20) });

  const html = (card, shape) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${style()}</style></head><body>${
    renderToStaticMarkup(React.createElement(ShareCard, { card, shape }))}</body></html>`;

  /**
   * The route over its elevation profile, drawn for a box of w x h image pixels, the one layout every course card has
   * (December 22, 2026): the route north up, centred in the room above, as large as its own proportions allow, and the
   * profile across the full width under it. Where the start and the finish fall on one another the start is a ring
   * around the finish, so neither hides the other. Every profile says its climb in words, over its own line where the words
   * stand (a profile that reads the water under a bridge has none).
   */
  function courseSvg(art, w, h, shape) {
    const wide = shape === 'wide', side = !wide && routeColumn(art), fs_ = wide ? 26 : 32, sw = wide ? 5 : 7;
    // The profile keeps the course page's own height scale, so a flat course's is a low ripple: its climb is written on it.
    const labels = fs_ * 1.75, pad = sw * 3, profH = side ? PROFILE : Math.round(h * (wide ? 0.22 : 0.2));
    const most = Math.max(...art.profile.map((p) => p[1])), drawn = most * (profH - sw), gap = Math.round(wide ? h * 0.05 : 24);
    const base = h - labels;
    // The climb stands at the left, over the highest point of the profile under it, so it never touches the line.
    const long = art.climb ? art.climb.length * fs_ * 0.56 : 0, under = art.climb ? Math.max(...art.profile.filter(([x]) => x * w <= long + fs_).map((p) => p[1])) * (profH - sw) + fs_ * 0.6 : 0;
    // The route has the room over the profile; over the climb's words too, where it is wide enough to stand above them.
    const place = (over) => {
      const R = { x: side ? w - side : 0, w: side || w, h: base - Math.max(drawn, over) - gap };
      const rw = Math.min(R.w - pad * 2, (R.h - pad * 2) * art.ratio), rh = rw / art.ratio;
      return { rw, rh, rx: R.x + (R.w - rw) / 2, ry: (R.h - rh) / 2 };
    };
    const beside = place(0), { rw, rh, rx, ry } = !art.climb || beside.rx > long + fs_ ? beside : place(under + fs_);
    const pt = ([x, y]) => [rx + x * rw, ry + y * rh];
    const s2 = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    const routeD = art.route.map((p, i) => `${i ? 'L' : 'M'}${s2(pt(p))}`).join('');
    const S = pt(art.route[0]), F = pt(art.route[art.route.length - 1]), near = Math.hypot(S[0] - F[0], S[1] - F[1]) < 40;
    const dot = sw * 2, ring = near ? dot + sw * 1.5 : sw * 1.6, C = near ? F : S;
    const prof = art.profile.map(([x, y]) => `${(x * w).toFixed(1)} ${(base - y * (profH - sw)).toFixed(1)}`);
    const start = `<circle class="sc-start" stroke-width="${sw * 0.8}" cx="${C[0].toFixed(1)}" cy="${C[1].toFixed(1)}" r="${ring}"/>`;
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" data-route="${Math.round(rw)}x${Math.round(rh)}">
<path class="sc-route" stroke-width="${sw}" d="${routeD}"/>
${start}
<circle class="sc-finish" cx="${F[0].toFixed(1)}" cy="${F[1].toFixed(1)}" r="${dot}"/>
${art.climb ? `<text class="sc-climb" font-size="${fs_}" x="0" y="${(base - under).toFixed(1)}">${art.climb}</text>` : ''}
<path class="sc-prof-fill" d="M${prof.join('L')}L${w} ${base}L0 ${base}Z"/>
<path class="sc-prof-line" stroke-width="${sw * 0.7}" d="M${prof.join('L')}"/>
<line class="sc-prof-base" stroke-width="2" x1="0" x2="${w}" y1="${base}" y2="${base}"/>
<text class="sc-end" font-size="${fs_}" x="0" y="${h - fs_ * 0.3}">${art.ends[0]}</text>
<text class="sc-end" font-size="${fs_}" x="${w}" y="${h - fs_ * 0.3}" text-anchor="end">${art.ends[1]}</text>
</svg>`;
  }

  const PROFILE = 170;
  /**
   * On a portrait card a tall thin route (under 0.6 of its height wide: Chicago, Gold Coast, New York, Sydney) stands in a
   * column of its own at the right, from the race's name down to the profile, beside the words; under them it had been a
   * thumbnail (Chicago's 28 miles in 130 px; the site-ten review, round 4). Every other route stands under the words at
   * their full width: in the column a squarish one was small and forced the sentence onto five short lines, so half the
   * set read as another design (round 5, December 23, 2026). The column's width, or 0.
   */
  function routeColumn(art) {
    return art?.kind === 'course' && art.ratio < 0.6 ? Math.round(Math.max(260, Math.min(436, 760 * art.ratio + 42))) : 0;
  }

  /** Words on lines of at most `n` letters. */
  const wrapWords = (text, n) => text.split(' ').reduce((ls, word) => { const last = ls[ls.length - 1]; if (last && `${last} ${word}`.length <= n) ls[ls.length - 1] = `${last} ${word}`; else ls.push(word); return ls; }, []);

  /** Counted things, one square cell each in both formats, in named parts whose counts stand beside the grid. */
  function unitsSvg(art, w, h, shape) {
    const total = art.parts.reduce((a, part) => a + part.n, 0), cols = art.cols, rows = Math.ceil(total / cols);
    // The parts are named beside the grid, each level with its own first row and in its colour, not in a legend under it.
    const size = shape === 'wide' ? 26 : 34, line = size * 1.25, names = art.parts.map((p) => wrapWords(`${p.n} ${p.label}`, 13));
    const c = Math.min((w - size * 8) / cols, h / rows), pad = c * 0.08, side = c - pad * 2, y0 = (h - c * rows) / 2;
    let at = 0;
    const cells = art.parts.map((part) => {
      const d = Array.from({ length: part.n }, (_, k) => { const i = at + k; return `M${((i % cols) * c + pad).toFixed(1)} ${(y0 + Math.floor(i / cols) * c + pad).toFixed(1)}h${side.toFixed(1)}v${side.toFixed(1)}h${(-side).toFixed(1)}z`; }).join('');
      at += part.n;
      return `<path class="sc-unit is-${part.tone}" data-n="${part.n}" d="${d}"/>`;
    }).join('');
    let from = 0, free = 0;
    const words = art.parts.map((part, k) => {
      const y = Math.max(free, y0 + Math.floor(from / cols) * c + size * 0.95);
      from += part.n;
      free = y + line * names[k].length + size * 0.4;
      return names[k].map((l, i) => `<text class="sc-part is-${part.tone}" font-size="${size}" x="${(c * cols + size * 0.7).toFixed(1)}" y="${(y + i * line).toFixed(1)}">${l}</text>`).join('');
    }).join('');
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" data-total="${total}">${cells}${words}</svg>`;
  }

  /** A chart as a small shape without its words, for the charts and stories cards of scripts/build-og-images.cjs. */
  const thumbSvg = (spec, [w, h]) => renderToStaticMarkup(React.createElement(ChartSvg, { spec, label: '', units: 'mi', w, fit: h }));

  /** The canvas widths (units) a portrait drawing tries, from the largest text to the smallest. */
  const TALL_UNITS = [340, 360, 380, 400];
  const heightOf = (markup) => Number(/viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(markup)?.[1] ?? 0);

  /** The drawing's markup for the box the words leave it. */
  function artMarkup(card, box, shape) {
    const art = card.art;
    if (!art) return '';
    if (art.kind === 'chart') {
      // The wide card is drawn on a narrower canvas from the cut spec, so its text is near 30 px of 1200 (December 22, 2026).
      // A portrait card always draws across its full width, from margin to margin: where the rows need more height than the
      // words leave, the canvas takes more units (its text 4 to 15% smaller, never under 32 px), and past that the card is
      // refused rather than drawn small in the middle (December 23, 2026; the site-ten review, round 4).
      const draw = (spec, w) => renderToStaticMarkup(React.createElement(ChartSvg, { spec, label: art.label, units: 'mi', w, fit: Math.floor(((box.h - 2) * w) / box.w) }));
      const wide = shape === 'wide', units = wide ? [1, 1.05, 1.1, 1.15].map((k) => Math.round((art.wideUnits ?? 260) * k)) : TALL_UNITS;
      let markup = '';
      for (const w of units) { markup = draw(wide ? art.wide ?? art.spec : art.spec, w); if (heightOf(markup) * (box.w / w) <= box.h + 1) break; }
      return markup;
    }
    if (art.kind === 'units') return unitsSvg(art, Math.round(box.w), Math.round(box.h), shape);
    return courseSvg(art, Math.round(box.w), Math.round(box.h), shape);
  }

  const FRAMED = new Set(['strip', 'lines', 'scatter', 'columns', 'histogram']);
  /** The least height (image px) a chart's drawing takes at the card's full width: its rows and labels at their own size. */
  function leastHeight(card, shape) {
    if (!card.art || card.art.kind !== 'chart' || shape !== 'tall') return 0;
    const inner = SHAPES.tall.w - 144, at = (w) => heightOf(renderToStaticMarkup(React.createElement(ChartSvg, { spec: card.art.spec, label: card.art.label, units: 'mi', w, fit: 1 })));
    // A plot over two axes squeezes into any frame, until its notes run into its ticks and names (a swarm shrinks its
    // dots the same way), so it keeps a frame near the one it has on the wide card.
    const most = TALL_UNITS[TALL_UNITS.length - 1];
    return Math.ceil(Math.max((at(most) * inner) / most, FRAMED.has(card.art.spec.form) ? (186 * inner) / 340 : 0)) + 2;
  }

  const sets = {
    charts: {
      name: 'charts', label: 'chart share cards',
      // public/og/charts also holds the title-only cards of the charts whose share card is withdrawn (scripts/
      // build-og-images.cjs, which reports any file there that neither script draws): only stamped files are ours.
      dirs: [{ dir: 'og/charts', owns: (f) => ours(`/og/charts/${f}`) }, { dir: 'charts/cards', owns: (f) => !f.startsWith('half-') }],
      all: () => {
        const { CATALOG } = require('../../lib/charts-server.ts');
        // Chart 1's page saves the picked mark's own card (lib/share-card.ts markShareCards): each is drawn beside 3:00's.
        return CATALOG.flatMap((item) => [{ id: String(item.number), slug: item.slug, card: share.chartShareCard(item), files: [share.chartWide(item.number), share.chartTall(item.number)] },
          ...share.markShareCards(item).map(({ mark, card }) => ({ id: `${item.number}@${mark}`, slug: `${item.slug} at ${mark}`, card, files: [share.markTall(item.number, mark)] }))]);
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
      name: 'courses', label: 'course share cards', dirs: [{ dir: 'share/courses', owns: () => true }],
      all: () => {
        const { coursePages } = require('../../lib/course-page.ts');
        return [...coursePages().values()].map((page) => ({ id: page.slug, slug: page.slug, card: share.courseShareCard(page), files: [share.courseWide(page.slug), share.courseTall(page.slug)] }));
      },
    },
    half: {
      name: 'half', label: 'half cards', dirs: [{ dir: 'charts/cards', owns: (f) => f.startsWith('half-') }],
      all: () => pages.halfShareCards().map((it) => ({ id: it.slug, slug: it.slug, card: it.card, files: it.files })),
    },
    pages: {
      // Every folder it writes to also holds title cards of scripts/build-og-images.cjs, whose --check reports a file neither draws.
      name: 'pages', label: 'page share cards', dirs: [],
      all: () => [...pages.pageShareCards().map((it) => ({ id: it.page.split('/').pop(), slug: it.page, card: it.card, files: [it.file] })),
        ...pages.resultsShareCards().map((it) => ({ id: it.slug, slug: it.slug, card: it.card, files: [it.file] }))],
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
  const FIT = ({ shape, need, side }) => {
    const q = (s) => document.querySelector(s);
    const txt = q('.sc-txt'), k = q('.sc-k') ?? q('.sc-n'), f = q('.sc-f'), big = q('.sc-f-big'), s = q('.sc-s'), foot = q('.sc-foot'), art = q('.sc-art');
    const wide = shape === 'wide', words = f.classList.contains('is-words');
    const footTop = foot.getBoundingClientRect().top;
    // The words of a portrait course card whose route has a column of its own (routeColumn).
    if (side) txt.style.width = `${txt.getBoundingClientRect().width - side.column - 36}px`;
    let size = parseFloat(getComputedStyle(f).fontSize);
    if (side) for (let n = 80; k.scrollWidth > k.clientWidth + 1 && n > 60; n -= 2) k.style.fontSize = `${n - 2}px`;
    // Two figures side by side in meaning keep one size.
    const resize = () => { for (const el of document.querySelectorAll('.sc-f')) el.style.fontSize = `${size}px`; };
    const floor = wide ? 56 : 84, bareTall = !wide && !art;
    const col = () => txt.getBoundingClientRect().width;
    const figureFits = () => (words ? f.getBoundingClientRect().height <= size * 0.98 * 2 + 2 && big.scrollWidth <= col() + 1 : big.getBoundingClientRect().width <= col() + 1);
    while (!figureFits() && size > floor) { size -= 2; resize(); }
    // The smallest sentence is one a link preview still shows readably: 30 px of 1200 (27 until December 19, 2026).
    // A portrait card has one figure size (a wide one is set to the measure), one sentence size, 60 px on up to three
    // lines, and one step down, 52 on up to four; a sentence that needs more is shortened, never the figure or the drawing
    // made smaller (December 23, 2026: 48% stood a third smaller than 47%, and six plots were inset from both margins).
    const steps = wide ? (art ? [40, 36, 33, 30] : [56, 50, 46, 42, 38, 34, 30]) : [60, 52];
    const gap = wide ? 30 : 46, least = Math.max(320, need);
    const room = () => footTop - gap - (txt.getBoundingClientRect().bottom + gap);
    const lines = () => Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight));
    const fits = (step) => {
      s.style.fontSize = `${step}px`;
      if (side) return lines() <= 6 && txt.getBoundingClientRect().bottom + gap <= footTop - gap - side.under;
      if (!wide && art && lines() > (step > 52 ? 3 : 4)) return false;
      if (wide) return txt.getBoundingClientRect().bottom <= footTop - gap;
      // Tall with no drawing: the figure and its sentence stand as one block in the middle of the card, so they fit
      // while the block stays clear of the kicker above it and the foot under it.
      return art ? room() >= least : f.getBoundingClientRect().top - k.getBoundingClientRect().bottom >= 80 && txt.querySelector(':scope > :last-child').getBoundingClientRect().bottom <= footTop - 80;
    };
    let sentence = steps.find(fits) ?? null;
    // A long sentence beside a drawing: the words take more of the card's width and the drawing less, when that sets
    // the sentence larger.
    if (wide && art && (sentence === null || sentence < 36)) {
      q('.sc').classList.add('is-long');
      const longer = steps.find(fits) ?? null;
      if (longer === null || (sentence !== null && longer <= sentence)) { q('.sc').classList.remove('is-long'); if (sentence !== null) s.style.fontSize = `${sentence}px`; }
      else sentence = longer;
    }
    // A long sentence under a large figure (a card with no drawing under it, or a wide one): the figure gives way before the
    // sentence goes under its smallest size.
    while (sentence === null && size > floor && (wide || bareTall)) { size = Math.max(floor, size - 10); resize(); sentence = steps.find(fits) ?? null; }
    if (art && !wide) { const top = side ? txt.getBoundingClientRect().top : txt.getBoundingClientRect().bottom + gap; art.style.top = `${top}px`; art.style.height = `${footTop - gap - top}px`; }
    const box = art ? art.getBoundingClientRect() : null;
    // The sentence's lines as they are set: a last line under 35% of the longest is a word left alone.
    const range = document.createRange(), rows = [];
    range.selectNodeContents(s);
    for (const r of range.getClientRects()) { const row = rows.find((q) => Math.abs(q.y - r.top) < r.height / 2); if (row) { row.x0 = Math.min(row.x0, r.left); row.x1 = Math.max(row.x1, r.right); } else rows.push({ y: r.top, x0: r.left, x1: r.right }); }
    const widths = rows.sort((a, b) => a.y - b.y).map((q) => q.x1 - q.x0), last = widths.length > 1 ? widths[widths.length - 1] / Math.max(...widths) : 1;
    const faces = [...new Set([...document.fonts].filter((x) => x.status === 'loaded').map((x) => x.family.replace(/['"]/g, '')))];
    return { figure: size, figureFits: figureFits(), sentence, last, room: art && !wide ? room() : null, lines: lines(), box: box ? { w: box.width, h: box.height } : null, faces,
      kicker: k.scrollWidth <= k.clientWidth + 1, foot: foot.scrollWidth <= foot.clientWidth + 1 };
  };

  /**
   * Runs in the page: the pairs of texts in the drawing whose ink boxes overlap, the texts that run past the card's margins, and the
   * texts that stand on a mark. A text's box is its glyph run (getBBox), shrunk by a pixel so neighbours that only touch
   * pass. A mark is a dot or a line of data (not a gridline or an axis, which a label's halo parts): its
   * outline is sampled every 3 px, and a label may touch it by a sliver, never sit on it (December 22, 2026: "3:10" on its
   * dots, "same start" on its lines, "52%" across another line).
   */
  const OVERLAPS = () => {
    const art = document.querySelector('.sc-art');
    if (!art) return [];
    const card = document.querySelector('.sc').getBoundingClientRect();
    const inkOf = (el, of) => {
      const r = el.getBoundingClientRect();
      // The line box is taller than the letters: keep the middle 70% (cap height and descender room).
      const h = r.height * 0.7, y = r.top + (r.height - h) / 2;
      return { s: el.textContent.trim(), of, x0: r.left + 1, x1: r.right - 1, y0: y, y1: y + h };
    };
    // A label of two lines is two boxes: the union would claim the room beside its short line.
    const texts = [...art.querySelectorAll('svg text')].filter((t) => t.textContent.trim()).flatMap((t) => { const spans = [...t.querySelectorAll('tspan')]; return spans.length > 1 ? spans.map((sp) => inkOf(sp, t)) : [inkOf(t, t)]; });
    const out = [];
    if (art.querySelector('.cx-key')) out.push('it has a legend: name the marks directly');
    // The card's own margins, not its edge: 64 px on a wide card, 72 on a portrait one, and the drawing's own left side.
    const box = art.getBoundingClientRect();
    for (const t of texts) if (t.x0 < box.left - 3 || t.x1 > box.right + 2 || t.y0 < card.top || t.y1 > card.bottom) out.push(`"${t.s}" runs past the margin`);
    for (let i = 0; i < texts.length; i += 1) for (let j = i + 1; j < texts.length; j += 1) {
      const a = texts[i], b = texts[j];
      if (a.of !== b.of && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) out.push(`"${a.s}" and "${b.s}"`);
    }
    const inside = (t, x, y) => x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1;
    for (const mark of art.querySelectorAll('svg path.cx-line, svg path.cx-slope, svg line.cx-stem, svg line.cx-slope, svg line.cx-fit, svg circle')) {
      const m = mark.getScreenCTM(), long = mark.getTotalLength(), k = m.a || 1, points = [];
      for (let at = 0; at <= long; at += 3 / k) { const p = mark.getPointAtLength(at).matrixTransform(m); points.push([p.x, p.y]); }
      if (mark.tagName === 'circle') { const r = mark.getBoundingClientRect(); points.push([(r.left + r.right) / 2, (r.top + r.bottom) / 2]); }
      for (const t of texts) {
        const n = points.filter(([x, y]) => inside(t, x, y)).length;
        if (n >= (mark.tagName === 'circle' ? 3 : 4)) out.push(`"${t.s}" stands on a ${mark.tagName === 'circle' ? 'dot' : 'line'}`);
      }
    }
    // A name set on the axis cuts the line out behind it: every note keeps its whole letters clear of a level axis (December
    // 23, 2026, review round 5: "25 to 45: +7 min" on chart 19, "10% quicker to 15K" on 65, "+0:45 at 40K" on 14).
    for (const axis of art.querySelectorAll('svg line.cx-axis')) {
      const a = axis.getBoundingClientRect();
      if (a.width < 40) continue;
      for (const n of art.querySelectorAll('svg text.cx-note, svg text.has-halo')) {
        const r = n.getBoundingClientRect(), y = (r.top + r.bottom) / 2;
        if (r.left < a.right && r.right > a.left && Math.abs(y - a.top) < r.height * 0.5) out.push(`"${n.textContent}" cuts the axis`);
      }
    }
    // A row label must end before the mark it names begins: a bar drawn over its label hides the end of it.
    for (const g of art.querySelectorAll('svg g')) {
      const label = g.querySelector(':scope > text.cx-label'), bar = g.querySelector(':scope > rect:not(.cx-ground)');
      if (!label || !bar) continue;
      const l = label.getBoundingClientRect(), b = bar.getBoundingClientRect();
      if (l.right > b.left + 1 && l.left < b.right - 1 && l.bottom - l.height * 0.15 > b.top && l.top + l.height * 0.15 < b.bottom) out.push(`"${label.textContent}" runs under its bar`);
    }
    return [...new Set(out)];
  };

  async function render(set, { force, only, chromium, scan = false }) {
    const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pace-notes-share-card-'));
    const pages = {};
    const results = [];
    const picked = (it) => !only || only.split(',').some((o) => o === it.id || o === it.slug);
    try {
      for (const it of set.all()) {
        if (!picked(it)) continue;
        if (!it.card && scan) continue;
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
          const m = await page.evaluate(FIT, { shape: face.shape, need: leastHeight(it.card, face.shape), side: face.shape === 'tall' && routeColumn(it.card.art) ? { column: routeColumn(it.card.art), under: PROFILE + 56 } : null });
          const where = `${it.card.id} (${face.shape})`;
          // A scan names every fault of a card and goes on; a run stops at the first.
          const fault = (text) => { if (!scan) throw new Error(`${where}: ${text}`); results.push({ card: it.id, shape: face.shape, clashes: [text] }); };
          for (const font of ['Inter Variable', 'Fraunces Variable', 'Bricolage Grotesque Variable']) if (!m.faces.includes(font)) throw new Error(`${where}: the ${font} font did not load`);
          if (!m.figureFits) fault(`the figure "${it.card.figure.big}" does not fit at ${m.figure}px.`);
          if (m.sentence === null) fault(`the sentence does not fit at its smallest size (${m.lines} lines, ${Math.round(m.room ?? 0)} px left of ${leastHeight(it.card, face.shape)}); shorten it.`);
          if (m.last < 0.35) fault(`the sentence's last line is ${Math.round(m.last * 100)}% of its longest; reword it.`);
          if (!m.kicker) fault(`the kicker "${it.card.kicker}" is too long for one line.`);
          if (!m.foot) fault(`the foot does not fit on one line.`);
          // The drawing takes its box's full width; one too tall for it is a fault, never drawn smaller.
          if (m.box) {
            const need = await page.evaluate((markup) => {
              const art = document.querySelector('.sc-art');
              art.innerHTML = markup;
              const svg = art.querySelector('svg');
              return svg ? svg.getBoundingClientRect().height / art.getBoundingClientRect().height : 0;
            }, artMarkup(it.card, m.box, face.shape));
            if (need > 1.004) fault(`the drawing needs ${Math.round(100 * need)}% of the room the words leave it.`);
          }
          // No two pieces of text in a drawing may touch, and none may leave the card (December 19, 2026: a review found
          // "lowestmedian", "30%27.6%" and a row label cut by its bar on drawn cards).
          const clashes = await page.evaluate(OVERLAPS);
          if (clashes.length) {
            if (!scan) throw new Error(`${where}: text in the drawing collides: ${clashes.join('; ')}`);
            results.push({ card: it.id, shape: face.shape, clashes });
          }
          if (scan) {
            // CARD_SCAN_DIR keeps a picture of each scanned card (stamped nowhere, never under public/), to look at.
            if (process.env.CARD_SCAN_DIR) {
              fs.mkdirSync(process.env.CARD_SCAN_DIR, { recursive: true });
              fs.writeFileSync(path.join(process.env.CARD_SCAN_DIR, `${it.card.id.replace(/\//g, '-')}-${face.shape}.png`), await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: size.w, height: size.h } }));
            }
            if (!clashes.length) results.push({ card: it.id, shape: face.shape });
            continue;
          }
          const png = stampPng(await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: size.w, height: size.h } }), KEY, expected);
          if (png.length > size.max) throw new Error(`${where}: ${(png.length / 1024).toFixed(1)} KB is over the ${size.max / 1024} KB limit.`);
          fs.mkdirSync(path.dirname(target), { recursive: true });
          fs.writeFileSync(target, png);
          results.push({ card: it.id, shape: face.shape, bytes: png.length, figure: m.figure, sentence: m.sentence, lines: m.lines });
        }
      }
    } finally {
      await browser.close();
      fs.rmSync(temp, { recursive: true, force: true });
    }
    return results;
  }

  // style, code and courseSvg also serve scripts/build-og-images.cjs, whose cards share this design.
  return { sets, check, render, planned, KEY, style, code, courseSvg, thumbSvg };
};
