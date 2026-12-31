/**
 * Browser check: after scrolling the (horizontal) comic strip to the end with keyboard
 * input, Continue must sit fully inside the viewport with space below it.
 * This check does not click Continue, so Playwright cannot auto-scroll it into view.
 *
 * Requires a built preview, for example:
 *   npm run build && PORT=4173 npm run preview
 *   COMIC_BASE_URL=http://127.0.0.1:4173/play/blackthorn/ node tests/comic-continue-visible.mjs
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PW_PATH || '/opt/node-tools/node_modules/');
let pw;
try {
  pw = await import('playwright');
} catch {
  pw = require('playwright');
}
const { chromium, webkit, devices } = pw.chromium ? pw : pw.default;

const BASE = process.env.COMIC_BASE_URL || 'http://127.0.0.1:4173/play/blackthorn/';
const MIN_SPACE_BELOW = 16;

async function assertContinueFullyVisible(page, label) {
  const metrics = await page.evaluate(() => {
    const btn = document.getElementById('comic-continue-btn');
    const scroller = document.getElementById('comic-scroller');
    const rect = btn.getBoundingClientRect();
    return {
      pending: btn.classList.contains('is-pending'),
      visibility: getComputedStyle(btn).visibility,
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      height: rect.height,
      width: rect.width,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      scrollLeft: scroller.scrollLeft,
      maxScroll: scroller.scrollWidth - scroller.clientWidth
    };
  });

  assert.equal(metrics.pending, false, `${label}: Continue should be revealed at the end`);
  assert.equal(metrics.visibility, 'visible', `${label}: Continue should be visible`);
  assert.ok(metrics.height >= 40, `${label}: Continue should keep its full height`);
  assert.ok(metrics.top >= 0, `${label}: Continue top ${metrics.top} is above the viewport`);
  assert.ok(
    metrics.bottom <= metrics.viewportHeight - MIN_SPACE_BELOW,
    `${label}: Continue bottom ${metrics.bottom} is clipped or too close to viewport bottom ${metrics.viewportHeight}`
  );
  assert.ok(metrics.left >= 0, `${label}: Continue left edge is clipped`);
  assert.ok(metrics.right <= metrics.viewportWidth, `${label}: Continue right edge is clipped`);
  assert.ok(
    metrics.scrollLeft >= metrics.maxScroll - 2,
    `${label}: scroller is not at the true end (${metrics.scrollLeft} / ${metrics.maxScroll})`
  );
}

async function openComic(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.click('#title-begin-btn');
  await page.waitForFunction(() => {
    const overlay = document.getElementById('comic-overlay');
    const first = document.querySelector('#comic-column img');
    return overlay && !overlay.hidden && first?.getAttribute('src');
  });
  await page.locator('#comic-scroller').focus();
}

async function runViewport(browserType, contextOptions, label) {
  const browser = await browserType.launch({ headless: true });
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  await openComic(page);
  await page.keyboard.press('End');
  await page.waitForFunction(() => {
    const scroller = document.getElementById('comic-scroller');
    const btn = document.getElementById('comic-continue-btn');
    if (!scroller || !btn || btn.classList.contains('is-pending')) return false;
    if (getComputedStyle(btn).visibility !== 'visible') return false;
    return scroller.scrollLeft >= scroller.scrollWidth - scroller.clientWidth - 2;
  }, null, { timeout: 5000 });
  await assertContinueFullyVisible(page, `${label} keyboard End`);
  await browser.close();
}

await runViewport(chromium, { viewport: { width: 1280, height: 720 } }, 'desktop');
try {
  await runViewport(webkit, { ...devices['iPhone 12 landscape'], viewport: { width: 844, height: 390 } }, 'phone landscape (webkit)');
} catch (err) {
  if (!/Executable doesn't exist|browserType\.launch/.test(String(err.message))) throw err;
  console.warn('WebKit not installed; running the phone-landscape check in Chromium.');
  const { defaultBrowserType, ...rest } = devices['iPhone 12 landscape'];
  await runViewport(chromium, { ...rest, viewport: { width: 844, height: 390 } }, 'phone landscape (chromium)');
}
console.log('Continue button is fully visible at the end of the comic on desktop and phone.');
