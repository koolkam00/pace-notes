'use strict';
// The share cards scripts/build-chart-cards.cjs draws now (scripts/share/cards.cjs), as public paths ("/og/stories/
// round-numbers.png"), without a browser. scripts/build-og-images.cjs leaves these files alone (it draws its words-only
// card only for a page whose share card is withdrawn) and scripts/verify-seo.cjs counts them among the
// cards a page should use. The caller has installed the TypeScript require hooks.
const path = require('node:path');
const { createHash } = require('node:crypto');

let kit = null;
function shareKit() {
  if (!kit) {
    kit = require('./cards.cjs')({ React: require('react'), renderToStaticMarkup: require('react-dom/server').renderToStaticMarkup,
      root: path.resolve(__dirname, '../..'), sha: (text) => createHash('sha256').update(text).digest('hex') });
  }
  return kit;
}
/** Every share card's public path, or one set's ('charts', 'stories', 'courses', 'half', 'pages'). */
const plannedShareCards = (set) => shareKit().planned(set);
module.exports = { plannedShareCards, shareKit };
