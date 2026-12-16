import { chromium } from '@playwright/test';
import { signInTeacher } from './e2e-auth.mjs';
const BASE='http://localhost:3047', OUT='/private/tmp/claude-501/s/437104787379/scratchpad/class-ux';
const browser = await chromium.launch({ channel: 'chrome' });
for (const [w, lang] of [[375,'he'],[320,'he'],[375,'en'],[1280,'he']]) {
  const ctx = await browser.newContext({ viewport:{width:w,height:800}, locale:'he-IL'});
  await ctx.addInitScript((l) => localStorage.setItem('freedi_joinclass_lang', l), lang);
  const page = await ctx.newPage();
  await signInTeacher(page, BASE, 'teacher-ux');
  for (const path of ['/t','/t/classes/teacher-ux-c92','/t/plans/teacher-ux-p1']) {
    await page.goto(BASE+path); await page.waitForTimeout(2500);
    await page.locator('[data-testid="archive"] summary').first().click().catch(()=>{});
    const r = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      small: [...document.querySelectorAll('.lesson-row__link, .archive-control__button, .archive-control__restore, .archive-control__delete, .teacher-home__class-link, .plan-overview__filter-choice, .teacher-home__archive-summary')]
        .filter(e => e.offsetParent && (e.getBoundingClientRect().height < 44 && !e.classList.contains('lesson-row__link'))).map(e=>e.className).slice(0,3),
      clipped: [...document.querySelectorAll('.lesson-row__class, .lesson-row__what, .teacher-home__class-name, .teacher-home__row-title')].filter(e => e.scrollWidth > e.clientWidth + 1).length,
    }));
    console.info(w, lang, path, JSON.stringify(r));
  }
  if (w === 1280) {
    await page.goto(BASE+'/t'); await page.waitForTimeout(2500);
    const order = [];
    for (let i = 0; i < 9; i++) { await page.keyboard.press('Tab'); order.push(await page.evaluate(() => { const a = document.activeElement; return (a.dataset.action || a.tagName) + ':' + (a.getAttribute('aria-label') || a.textContent).trim().slice(0, 30); })); }
    console.info('tab order:', order.join(' > '));
    await page.screenshot({ path: `${OUT}/after-keyboard-focus-1280.png` });
  }
  await ctx.close();
}
await browser.close();
