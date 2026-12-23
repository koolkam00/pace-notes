'use strict';
// A small runner lookup of one made-up name for the browser scenarios and captures, so no real runner is searched for or
// drawn: the adopted release's own manifest and editions with one index leaf and one profile shard of invented results in
// place of the rest, every size and digest worked out again (lib/runner-search.ts checks each file against its parent).
// `answer(pathname)` gives the bytes of a file under /data/runners/, or null for one that is not part of the fixture.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const NAME = 'Testa Examplerun';
const KM = [5, 10, 15, 20, 25, 30, 35, 40, 42.195];
const gz = value => zlib.gzipSync(Buffer.from(JSON.stringify(value)));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

/** `extra`: labels of races to add a row for, whatever their edition's status ("45h The Cowtown Marathon …"). */
function lookupFixture(out, { extra = [] } = {}) {
  const dir = path.join(out, 'data', 'runners');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const E = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, 'editions.json.gz'))));
  const label = at => E.races[E.sr[at]][1];
  const all = E.y.map((_, at) => at);
  // The counted marathon editions with 5 km times and a context file, a spread of races and years.
  const counted = all.filter(at => E.races[E.sr[at]][0] === 'm' && E.t[at] === '0' && E.sp[at] === '1' && E.rs[at] < 0 && E.cx[at] >= 0);
  const boston = counted.filter(at => label(at) === 'Boston').slice(-3), others = counted.filter(at => label(at) !== 'Boston');
  if (boston.length !== 3 || others.length < 28) throw new Error('lookup fixture: the release has too few counted editions');
  const step = Math.floor(others.length / 28), single = others.filter((_, i) => i % step === 0).slice(0, 28);
  const profiles = [[boston[0], boston[1]], [boston[2]], ...single.map(at => [at]), ...extra.map(text => {
    const at = all.filter(i => label(i).includes(text)).pop();
    if (at === undefined) throw new Error('lookup fixture: no such race');
    return [at];
  })];
  const shard = { v: 2, k: [], u: [], n: [], e: [], i: [], f: [], x: '', a: [], c: '', w: '', j: [], s: '', m: [], d: [] };
  const leaf = { v: 2, n: [], b: [], o: [], e: [], y: [], s: [], m: [], h: [], q: [], p: [], f: [], l: [] };
  let id = 0;
  profiles.forEach((editions, position) => {
    shard.k.push(editions.length); shard.u.push(1); shard.n.push(NAME);
    for (const at of editions) {
      const pace = 300 + position * 3 + (editions.indexOf(at)) * 5, splits = E.sp[at] === '1' && E.rs[at] < 0;
      const times = KM.map(km => Math.round(km * pace + Math.max(0, km - 30) * (position % 3) * 45));
      shard.e.push(at); shard.i.push(++id); shard.f.push(times[8]); shard.x += position % 2 ? 'F' : 'M'; shard.a.push(-1); shard.c += '0'; shard.w += '0'; shard.j.push(0);
      shard.s += splits ? '0' : '6'; shard.m.push(splits ? 255 : 0);
      if (splits) shard.d.push(...times.slice(0, 8).map((time, i) => time - (i ? times[i - 1] : 0)));
    }
    const first = editions[0], last = editions[editions.length - 1], one = editions.length === 1;
    for (const [column, value] of Object.entries({ n: NAME, b: 0, o: position, e: one ? first : -1, y: E.y[first], s: E.y[last] - E.y[first], m: editions.length, h: 0, q: 0, p: 0, f: one ? -1 : first, l: one ? -1 : last })) leaf[column].push(value);
  });
  const files = new Map();
  const put = (name, value) => { const bytes = gz(value); files.set(name, bytes); return [bytes.length, sha(bytes)]; };
  const [leafBytes, leafSha] = put('index/00000.json.gz', leaf);
  const indexPage = put('index/p/00.json.gz', { v: 2, first: 0, leaves: [['', '', 0, leaf.n.length, leafBytes, leafSha]] });
  const [shardBytes, shardSha] = put('profiles/000.json.gz', shard);
  // Every shard of the first directory page is the same file's entry: only the first is ever read.
  const profilePage = put('profiles/p/00.json.gz', { v: 2, first: 0, shards: Array.from({ length: 64 }, () => [profiles.length, shard.e.length, shardBytes, shardSha]) });
  manifest.index = { ...manifest.index, leaves: 1, pages: [['', '', 0, ...indexPage]], heavy: [] };
  manifest.profiles = { ...manifest.profiles, pages: manifest.profiles.pages.map((page, at) => at ? page : profilePage) };
  files.set('manifest.json', Buffer.from(JSON.stringify(manifest)));
  files.set('editions.json.gz', fs.readFileSync(path.join(dir, 'editions.json.gz')));
  return {
    name: NAME, rows: profiles.length, race: `${label(boston[2])} ${E.y[boston[2]]}`,
    answer: pathname => files.get(decodeURIComponent(pathname).replace(/^.*\/data\/runners\//, '')) ?? null,
  };
}

module.exports = { lookupFixture };
