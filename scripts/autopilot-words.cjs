#!/usr/bin/env node
'use strict';
// Every word that changed on the site between two builds. `npm run autopilot:quick` runs it by itself when the build of the
// version before is in /tmp/autopilot/before (the playbook, §4).
//
//   node scripts/autopilot-words.cjs --before <build> [--after out]
//   node scripts/autopilot-words.cjs --self-test
//
// By page, what went (-) and what came (+): titles, descriptions, text, and the labels a screen reader reads. Pages that
// changed in the same way stand together. In what came it points at a number the page did not show before (take it back to
// its data field) and at a word that claims a cause (the data show what happened, not why). It fails when a page of the
// sitemap says something new under an old date, or under the one it had, which tells search engines that nothing changed.
//
// It reads the HTML, so what a page writes only after it has loaded is not here: the pictures show that.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { BANNED } = require('./lib/words.cjs');

const DAYS = 3; // a date this old still counts as today's, as in the guard: a run may end after midnight
const MOST = 8; // lines shown of one change, each way
const CAUSE = BANNED.find(([, what]) => what === 'a causal verb')[0];
// Tags that stand inside a sentence. Every other one ends it.
const INLINE = /<\/?(?:a|abbr|b|bdi|cite|code|del|em|i|ins|mark|q|s|small|span|strong|sub|sup|time|tspan|u|var)\b[^>]*>/gi;
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const plain = (text) => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex, number, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : number ? String.fromCodePoint(Number(number)) : NAMED[name] ?? whole)).replace(/\s+/g, ' ').trim();
const key = (text) => text.replace(/\s+/g, ''); // a word set in bold is the same word
const sentences = (text) => plain(text).split(/(?<=[.!?])\s+(?=[\p{Lu}\d“"])/u).filter((one) => /[\p{L}\p{N}]/u.test(one));

/** The sentences and labels of a piece of HTML, in reading order. */
function read(html) {
  const labels = [...html.matchAll(/\s(?:alt|aria-label|placeholder)="([^"]+)"/g)].map((match) => match[1]);
  return [...html.replace(INLINE, ' ').split(/<[^>]*>/), ...labels].flatMap(sentences);
}

/** A page as { page, frame }: what is its own (title, description, <main>), and the menu and footer around it. */
function parts(file) {
  const html = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  const head = [/<title>([^<]*)<\/title>/, /<meta name="description" content="([^"]*)"/].flatMap((what) => sentences((what.exec(html) || ['', ''])[1]));
  const body = html.slice(Math.max(0, html.search(/<body\b/)));
  const from = body.search(/<main\b/), to = body.indexOf('</main>', from);
  return from < 0 || to < 0 ? { page: [...head, ...read(body)], frame: [] } : { page: [...head, ...read(body.slice(from, to))], frame: read(`${body.slice(0, from)} ${body.slice(to)}`) };
}

/** What is in `now` and not in `then`, each as often as it is there more. */
function more(now, then) {
  const left = new Map();
  for (const one of then) left.set(key(one), (left.get(key(one)) || 0) + 1);
  return now.filter((one) => { const count = left.get(key(one)) || 0; left.set(key(one), count - 1); return count <= 0; });
}

/** The date of each page in a build's sitemap. */
const datesOf = (build) => new Map([...fs.readFileSync(path.join(build, 'sitemap.xml'), 'utf8').matchAll(/<loc>https?:\/\/[^/<]+([^<]*)<\/loc>\s*(?:<lastmod>([^<]*)<\/lastmod>)?/g)].map((match) => [match[1] || '/', match[2] || '']));

function pagesOf(build) {
  const found = new Map();
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith('.html')) found.set(`/${path.relative(build, file).split(path.sep).join('/').replace(/(?:^|\/)index\.html$|\.html$/, '')}`, file);
    }
  })(build);
  return found;
}

/** { lines, old }: what to print, and the pages that say something new under an old date. */
function compare(before, after, today) {
  const was = pagesOf(before), is = pagesOf(after), groups = new Map(), old = [];
  const dates = datesOf(after), had = datesOf(before), oldest = new Date(Date.parse(today) - DAYS * 86_400_000).toISOString().slice(0, 10);
  const fresh = (page) => dates.get(page) === today || (dates.get(page) >= oldest && dates.get(page) > (had.get(page) || ''));
  const note = (where, went, came, seen) => {
    if (!went.length && !came.length) return;
    const same = JSON.stringify([where, went, came]);
    if (!groups.has(same)) groups.set(same, { where, went, came, pages: [], numbers: new Set() });
    const group = groups.get(same);
    for (const number of came.join(' ').match(/\d(?:[\d,.:]*\d)?/g) || []) if (seen && !seen.has(number)) group.numbers.add(number);
    return group.pages;
  };
  for (const [page, file] of is) {
    const now = parts(file), then = was.has(page) ? parts(was.get(page)) : { page: [], frame: now.frame };
    const seen = was.has(page) ? new Set([...then.page, ...then.frame].join(' ').match(/\d(?:[\d,.:]*\d)?/g)) : null;
    const went = more(then.page, now.page), came = more(now.page, then.page);
    note(was.has(page) ? '' : 'new page: ', went, came, seen)?.push(page);
    note('the menu or the footer of ', more(then.frame, now.frame), more(now.frame, then.frame), seen)?.push(page);
    if ((went.length || came.length) && dates.has(page) && !fresh(page)) old.push([page, dates.get(page)]);
  }
  const lines = [];
  for (const page of was.keys()) if (!is.has(page)) lines.push(`gone: ${page}`);
  for (const { where, went, came, pages, numbers } of groups.values()) {
    lines.push(`${where}${pages.slice(0, 4).join(', ')}${pages.length > 4 ? ` and ${pages.length - 4} more pages` : ''}`);
    const show = (sign, list) => { for (const one of list.slice(0, MOST)) lines.push(`  ${sign} ${one.length > 300 ? `${one.slice(0, 300)}…` : one}`); if (list.length > MOST) lines.push(`  ${sign} … and ${list.length - MOST} more`); };
    show('-', went); show('+', came);
    if (numbers.size) lines.push(`  look: new on the page: ${[...numbers].slice(0, 12).join(', ')}. Which data field is it?`);
    const causes = [...new Set(came.map((one) => (CAUSE.exec(one) || [''])[0]).filter(Boolean))];
    if (causes.length) lines.push(`  look: "${causes.join('", "')}" can claim a cause. Do the data show one?`);
  }
  const changed = new Set([...groups.values()].flatMap((group) => group.pages)).size;
  lines.push(changed ? `Words changed on ${changed} of ${is.size} pages.` : `No word changed on ${is.size} pages.`);
  if (old.length) lines.push('', 'These pages say something new under an old date. Put them in CONTENT_DATES (lib/seo-routes.ts):', ...old.map(([page, date]) => `  '${page}': '${today}',${date ? ` // now ${date}` : ''}`));
  return { lines, old };
}

function selfTest() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'autopilot-words-'));
  let tests = 0;
  const wrong = [], ok = (what, truth) => { tests += 1; if (!truth) wrong.push(what); };
  const html = (main, { title = 'About', description = 'What it is.', menu = 'Tools' } = {}) => `<!DOCTYPE html><html><head><title>${title}</title><meta name="description" content="${description}"/></head><body><header><a href="/tools">${menu}</a></header><main>${main}</main><script>self.x="unseen"</script></body></html>`;
  const build = (name, pages, dates = {}) => {
    const dir = path.join(folder, name);
    fs.rmSync(dir, { recursive: true, force: true });
    for (const [page, text] of Object.entries(pages)) { const file = path.join(dir, `${page === '/' ? '/index' : page}.html`); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
    fs.writeFileSync(path.join(dir, 'sitemap.xml'), Object.entries(dates).map(([page, date]) => `<url>\n<loc>https://example.org${page === '/' ? '' : page}</loc>\n${date ? `<lastmod>${date}</lastmod>\n` : ''}</url>`).join('\n'));
    return dir;
  };
  const run = (before, after, dates, had) => { const { lines, old } = compare(build('before', before, had), build('after', after, dates), '2026-12-28'); return { text: lines.join('\n'), old: old.map(([page]) => page) }; };
  try {
    const page = '<h1>Free</h1><p>It reads splits. It is free, and 40% of runners slow.</p><img alt="A line"/>';
    let got = run({ '/about': html(page) }, { '/about': html(page) }, { '/about': '2026-10-30' });
    ok('the same page has no change', got.text === 'No word changed on 1 pages.' && !got.old.length);
    got = run({ '/about': html(page) }, { '/about': html('<h1>Free</h1><p>It reads <b>splits</b>.</p><!-- new --><p>It is free, and <a href="/x">40<!-- -->%</a> of runners&#x20;slow.</p><img alt="A line"/><script>new words</script>') }, { '/about': '2026-10-30' });
    ok('other markup, comments and scripts are no change', got.text === 'No word changed on 1 pages.' && !got.old.length);
    got = run({ '/about': html('<p>One.</p><p>Two.</p>') }, { '/about': html('<p>Two.</p><p>One.</p>') }, { '/about': '2026-10-30' });
    ok('another order is no change', !got.old.length && got.text.startsWith('No word'));
    got = run({ '/about': html('<p>One.</p>') }, { '/about': html('<p>One.</p><p>One.</p><p>Tips &amp; tricks</p><p>One.</p>') }, {});
    ok('a sentence that stands there more often is listed as often as it came', got.text.startsWith('/about\n  + One.\n  + Tips & tricks\n  + One.\nWords'));
    got = run({ '/about': html(page) }, { '/about': html(page.replace('40% of runners slow', '55% of runners slow because of heat')) }, { '/about': '2026-10-30' });
    ok('only the sentence that changed is listed', /\n {2}- It is free, and 40% of runners slow\.\n {2}\+ It is free, and 55% of runners slow because of heat\.\n/.test(got.text) && !got.text.includes('It reads'));
    ok('a new number is pointed at', got.text.includes('new on the page: 55.'));
    ok('a claimed cause is pointed at', got.text.includes('"because" can claim a cause'));
    ok('an old date fails, with the line to write', got.old.join() === '/about' && got.text.includes("'/about': '2026-12-28', // now 2026-10-30"));
    got = run({ '/about': html(page) }, { '/about': html(`${page}<p>40% again.</p>`) }, { '/about': '2026-12-25' });
    ok('a number the page had is not new, and a date of three days ago will do', !got.old.length && got.text.includes('+ 40% again.') && !got.text.includes('look:'));
    ok('a date of four days ago will not', run({ '/about': html(page) }, { '/about': html(`${page}<p>More.</p>`) }, { '/about': '2026-12-24' }).old.length === 1);
    for (const [had, now, good] of [['2026-12-25', '2026-12-25', false], ['2026-12-24', '2026-12-25', true], ['2026-12-28', '2026-12-28', true], ['2026-12-27', '2026-12-26', false]]) ok(`${now} after ${had} is ${good ? 'a new' : 'no new'} date`, run({ '/about': html(page) }, { '/about': html(`${page}<p>More.</p>`) }, { '/about': now }, { '/about': had }).old.length === (good ? 0 : 1));
    ok('a page without a date needs one', run({ '/about': html(page) }, { '/about': html(`${page}<p>More.</p>`) }, { '/about': '' }).old.length === 1);
    ok('a page outside the sitemap needs none', !run({ '/about': html(page) }, { '/about': html(`${page}<p>More.</p>`) }, { '/': '2026-10-30' }).old.length);
    for (const [what, other] of [['title', html(page, { title: 'Other' })], ['description', html(page, { description: 'Other.' })], ['label', html(page.replace('A line', 'Other'))]]) ok(`a changed ${what} is seen`, run({ '/': html(page) }, { '/': other }, { '/': '2026-10-30' }).old.join() === '/');
    got = run({ '/a': html(page), '/b': html(page), '/c': html('<p>C.</p>') }, { '/a': html(`${page}<p>More.</p>`), '/b': html(`${page}<p>More.</p>`), '/c': html('<p>C.</p>') }, {});
    ok('pages that changed in the same way stand together', got.text.includes('/a, /b\n  + More.\nWords changed on 2 of 3 pages.'));
    got = run({ '/a': html(page), '/b': html('<p>B.</p>') }, { '/a': html(page, { menu: 'Runner tools' }), '/b': html('<p>B.</p>', { menu: 'Runner tools' }) }, { '/a': '2026-10-30', '/b': '2026-10-30' });
    ok('a new word in the menu is listed once and asks for no date', got.text.startsWith('the menu or the footer of /a, /b\n  - Tools\n  + Runner tools\n') && !got.old.length);
    got = run({ '/gone': html(page) }, { '/new': html(page) }, { '/new': '2026-12-28' });
    ok('new and gone pages are named', got.text.includes('gone: /gone') && got.text.includes('new page: /new') && !got.text.includes('new on the page') && !got.text.includes('the menu'));
    got = run({ '/about': html('<p>One.</p>') }, { '/about': html(Array.from({ length: 11 }, (_, at) => `<p>Line ${at}.</p>`).join('')) }, {});
    ok('a long change is cut short, and says so', got.text.includes('  + … and 3 more'));
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
  if (wrong.length) { console.error(`autopilot-words self-test: ${wrong.length} of ${tests} checks FAILED\n- ${wrong.join('\n- ')}`); return 1; }
  console.log(`autopilot-words self-test: ${tests} checks passed (what counts as a changed word, what is pointed at, and the dates)`);
  return 0;
}

if (require.main === module) {
  const args = process.argv.slice(2), at = (name) => { const found = args.indexOf(name); return found < 0 ? undefined : args[found + 1]; };
  if (args.join() === '--self-test') process.exit(selfTest());
  const before = at('--before'), after = at('--after') || path.join(__dirname, '..', 'out');
  if (!before || args.length !== (args.includes('--after') ? 4 : 2)) { console.error('Usage: node scripts/autopilot-words.cjs --before <build> [--after out] | --self-test'); process.exit(2); }
  for (const build of [before, after]) if (!fs.existsSync(path.join(build, 'sitemap.xml'))) { console.error(`${build} is no build of the site: it has no sitemap.xml`); process.exit(2); }
  const { lines, old } = compare(path.resolve(before), path.resolve(after), new Date().toISOString().slice(0, 10));
  console.log(lines.join('\n'));
  process.exit(old.length ? 1 : 0);
}

module.exports = { compare, selfTest };
