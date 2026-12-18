// node export.cjs -> shots/card-*.png at true image size
const { chromium } = require('playwright'); const path = require('path');
(async () => { const b = await chromium.launch();
  for (const [file, q, w, h, out] of [['s3-pacecard', 'raw=night', 1080, 1920, 'pacecard-1080x1920-night'], ['s3-pacecard', 'raw=paper', 1080, 1920, 'pacecard-1080x1920-paper'], ['s6-share', 'raw=wide', 1200, 630, 'sharecard-1200x630'], ['s6-share', 'raw=tall', 1080, 1350, 'sharecard-1080x1350'], ['s6-share', 'raw=wide&kind=course', 1200, 630, 'sharecard-course-1200x630']]) {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => console.log('PAGEERROR', out, e.message));
    await p.goto('file://' + path.join(__dirname, file + '.html') + '?' + q); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(__dirname, 'shots', out + '.png') }); await p.close(); console.log('wrote', out); }
  await b.close(); })();
