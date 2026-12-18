// node shoot.cjs s1-home [s2-plan ...]   -> shots/<surface>-<m|d>-<light|dark>.png, plus an overflow and target audit.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const names = process.argv.slice(2);
  const browser = await chromium.launch();
  for (const name of names) {
    for (const [tag, vp] of [['m', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }], ['d', { width: 1440, height: 900, deviceScaleFactor: 1 }]]) {
      for (const scheme of ['light', 'dark']) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor, colorScheme: scheme });
        const page = await ctx.newPage();
        page.on('pageerror', e => console.log('PAGEERROR', name, e.message));
        await page.goto('file://' + path.join(__dirname, name + '.html'));
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(150);
        await page.screenshot({ path: path.join(__dirname, 'shots', `${name.split('-')[0]}-${tag}-${scheme}.png`), fullPage: true });
        if (scheme === 'light') {
          const a = await page.evaluate(() => {
            const small = [...document.querySelectorAll('a, button, input, select, [role=slider]')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5) && !e.closest('[data-art]'); }).map(e => `${e.tagName}:${(e.textContent || e.value || '').trim().slice(0, 18)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`);
            return { h: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, small };
          });
          console.log(name, tag, 'height', a.h, 'screens', (a.h / vp.height).toFixed(2), 'scrollW', a.sw, tag === 'm' ? 'small:' + JSON.stringify(a.small) : '');
        }
        await ctx.close();
      }
    }
    // 360 px overflow check
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    const page = await ctx.newPage(); await page.goto('file://' + path.join(__dirname, name + '.html')); await page.evaluate(() => document.fonts.ready);
    const o = await page.evaluate(() => { const w = document.documentElement.clientWidth; const bad = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > w + 1 && !e.closest('[data-art]') && getComputedStyle(e).position !== 'fixed'; }).slice(0, 5).map(e => e.tagName + '.' + e.className); return { sw: document.documentElement.scrollWidth, bad }; });
    console.log(name, '360px scrollW', o.sw, JSON.stringify(o.bad));
    await ctx.close();
  }
  await browser.close();
})();
