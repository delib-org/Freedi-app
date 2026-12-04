// Paste into Playwright's browser_run_code_unsafe after setting the three values.
// Good: swap.from === swap.to with maxStep 0, pass.maxStep 0, left 0, errors empty.
// An open or close that jumps shows as one step near the whole change in height.
// Run it twice: the first run on a cold page gives odd starting heights.
async (page) => {
  const URL = 'http://localhost:3096/doc/DOC_ID';
  const ITEM = 'main [data-sentence]:has(article)';
  const OPENER = 'button[class*="opener"]';
  const result = {};
  for (const isPhone of [false, true]) {
    const context = await page.context().browser().newContext({
      viewport: { width: isPhone ? 390 : 1100, height: 1000 },
      isMobile: isPhone,
      hasTouch: isPhone,
      reducedMotion: 'no-preference',
    });
    const p = await context.newPage();
    const errors = [];
    p.on('pageerror', (error) => errors.push(error.message));
    await p.goto(URL);
    await p.waitForSelector('[data-menu]', { state: 'attached', timeout: 90000 });
    await p.waitForTimeout(4000);

    const record = () =>
      p.evaluate(() => {
        window.__heights = [];
        const start = performance.now();
        const main = document.querySelector('main');
        (function frame() {
          window.__heights.push(Math.round(main.getBoundingClientRect().height));
          if (performance.now() - start < 1100) requestAnimationFrame(frame);
        })();
      });
    const read = async () => {
      await p.waitForTimeout(1200);

      return p.evaluate(() => {
        const heights = window.__heights;
        const steps = heights.slice(1).map((height, i) => Math.abs(height - heights[i]));

        return { from: heights[0], to: heights[heights.length - 1], maxStep: Math.max(...steps) };
      });
    };
    const item = (index) => p.locator(ITEM).nth(index);
    const point = (index) => (isPhone ? item(index).locator('article').tap() : item(index).locator('article').hover());
    const press = (target) => (isPhone ? target.tap() : target.click());

    const out = (result[isPhone ? 'phone' : 'desktop'] = { errors });
    await record();
    await point(1);
    out.open = await read();
    await record();
    await point(2);
    out.swap = await read();
    if (!isPhone) {
      await p.mouse.move(5, 5);
      await p.waitForTimeout(800);
      const box = await item(1).locator('article').boundingBox();
      await record();
      await p.mouse.move(box.x + 100, box.y + 10);
      await p.waitForTimeout(60);
      await p.mouse.move(5, 5);
      out.pass = await read();
    }
    await point(1);
    await p.waitForTimeout(800);
    const opener = item(1).locator(OPENER).first();
    await opener.scrollIntoViewIfNeeded();
    await p.waitForTimeout(300);
    await record();
    await press(opener);
    out.panelOpen = await read();
    await record();
    await press(opener);
    out.panelClose = await read();
    out.left = await p.evaluate(() => document.querySelectorAll('main [class*="_slide"]').length);
    out.overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await context.close();
  }

  return result;
};
