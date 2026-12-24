'use strict';
// The captions of the unnumbered "From the half" cards, for docs/CHARTS_INSTAGRAM.md (node scripts/build-chart-cards.cjs
// --captions). The cards are the `half` set of scripts/share/cards.cjs (lib/share-pages.ts halfShareCards); their words
// come from lib/charts/text/half.ts (halfCardWords), read through the verified half manifest (lib/half-server.ts), and a
// card whose takeaway's guard fails for this build is withdrawn and has no caption. A card of records linked by name
// carries both chips, whose words are the site's.
const fs = require('node:fs'), path = require('node:path');

function halfCaptions(root) {
  const { readHalf, halfPublished } = require('../../lib/half-server.ts');
  const { halfCardWords, HALF_CARD_CHIP, HALF_CARD_DISTANCE } = require('../../lib/charts/text/half.ts');
  // The chips' words are the components' own; a card never words them differently.
  const said = (file, text) => { if (!fs.readFileSync(path.join(root, file), 'utf8').includes(text)) throw new Error(`The half cards’ chips differ from ${file}.`); };
  said('components/tools/EvidenceTag.tsx', `SCOPE_CHIP = '${HALF_CARD_CHIP}'`);
  said('components/tools/DistanceTag.tsx', `DISTANCE_LABEL = '${HALF_CARD_DISTANCE}'`);
  if (!halfPublished('cards.json')) return [];
  const docs = { field: readHalf('field.json'), women: readHalf('women.json'), linked: readHalf('linked.json') };
  const list = readHalf('cards.json').cards.map((card) => ({ card, words: halfCardWords(card, docs) })).filter((it) => it.words.guard);
  if (!list.length) return [];
  const words = ['', 'One', 'Two', 'Three', 'Four'][list.length] || String(list.length);
  const lines = ['## From the half (not numbered)', '', `${words} card${list.length === 1 ? '' : 's'} outside the hundred, from the half-marathon pages (a card whose takeaway no longer holds is withdrawn, not reworded to fit). Each is \`public/charts/cards/<slug>.png\` (1080 × 1350), drawn by \`node scripts/build-chart-cards.cjs --set half\`.`, ''];
  for (const { card, words } of list) {
    lines.push(`### ${words.title}`, '', `\`${card.slug}.png\``, '', words.plain, '');
    const where = words.page === '/half' ? 'The half marathon on Pace Notes' : 'From the half to the marathon, on Pace Notes';
    lines.push(`${words.distance ? `${words.distance}. ` : ''}${words.chip ? `${words.chip}. ` : ''}${where}: splithappens.run${words.page}`, '');
  }
  return lines;
}
module.exports = { halfCaptions };
