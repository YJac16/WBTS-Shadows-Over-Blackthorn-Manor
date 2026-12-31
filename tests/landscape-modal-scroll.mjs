// Long examination / conversation dialogs scroll by swipe in narrow landscape, and the accusation screen's
// Go Back button clears the bottom bar. Usage: BASE=... node tests/landscape-modal-scroll.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const K = 'wbts_blackthorn_save_v1';
const browser = await chromium.launch();

for (const [w, h] of [[667, 300], [720, 330], [740, 340], [768, 360], [844, 390]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.tap('#title-begin-btn');
    await page.waitForSelector('#comic-overlay:not([hidden])');
    await page.waitForTimeout(500);
    await page.evaluate(() => document.getElementById('comic-skip-btn').click());
    await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);
    await page.evaluate((k) => {
        const s = JSON.parse(localStorage.getItem(k));
        s.characterLocations = { eleanor: 'grandHall', victor: 'study', thomas: 'kitchen', doctor: 'garden', lydia: 'corridor' };
        s.timeRemaining = 8; s.autopsyUnlocked = true; s.foundWeapons = Object.keys(s.weaponLocations);
        localStorage.setItem(k, JSON.stringify(s));
    }, K);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await page.tap('#title-continue-btn');
    await page.waitForTimeout(1800);
    const label = `${w}x${h}`;
    const cdp = await ctx.newCDPSession(page);
    const swipe = async (x, y1, y2) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y1 }] });
        for (let i = 1; i <= 8; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y1 + ((y2 - y1) * i) / 8 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(600);
    };

    // open any examination, then make its text long (confrontation clue lists and long replies are taller than the card)
    const spot = page.locator('#hotspot-layer .hotspot--examine .hotspot__ring').first();
    await spot.scrollIntoViewIfNeeded().catch(() => {});
    let box = await spot.boundingBox();
    for (let i = 0; i < 6 && !(box && box.x > 70 && box.x + box.width < w - 80); i += 1) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: w * 0.6, y: h * 0.5 }] });
        for (let j = 1; j <= 8; j += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: w * 0.6 + (box && box.x > w / 2 ? -1 : 1) * 25 * j, y: h * 0.5 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(800);
        box = await spot.boundingBox();
    }
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector('#modal-overlay.result-open:not(.hidden)', { timeout: 4000 });
    await page.waitForTimeout(300);
    await page.evaluate(() => {
        const t = document.getElementById('modal-text');
        const p = document.createElement('p');
        p.id = 'test-tail';
        p.textContent = 'LAST LINE';
        for (let i = 0; i < 14; i += 1) { const q = document.createElement('p'); q.textContent = `Filler line ${i} of a long confrontation result.`; t.appendChild(q); }
        t.appendChild(p);
    });
    const before = await page.evaluate(() => { const v = document.getElementById('modal-view'); return { sh: v.scrollHeight, ch: v.clientHeight, top: v.scrollTop }; });
    assert.ok(before.sh > before.ch + 40, `${label}: the dialog text is taller than the card (${JSON.stringify(before)})`);
    const cb = await page.evaluate(() => { const b = document.getElementById('modal-view').getBoundingClientRect(); return { x: b.left + b.width / 2, t: b.top, b: b.bottom }; });
    for (let i = 0; i < 6; i += 1) await swipe(cb.x, cb.b - 12, cb.t + 12);
    const after = await page.evaluate(() => {
        const v = document.getElementById('modal-view');
        const tail = document.getElementById('test-tail').getBoundingClientRect();
        const vb = v.getBoundingClientRect();
        return { top: v.scrollTop, tailVisible: tail.top >= vb.top - 1 && tail.bottom <= vb.bottom + 1, pageScrolled: window.scrollY };
    });
    assert.ok(after.top > 20, `${label}: swiping scrolls the dialog (scrollTop ${after.top})`);
    assert.ok(after.tailVisible, `${label}: the last line can be reached by swiping`);
    assert.equal(after.pageScrolled, 0, `${label}: the page behind did not scroll`);
    const btn = await page.evaluate(() => { const b = document.querySelector('#modal-actions .result-continue').getBoundingClientRect(); return b.bottom <= innerHeight + 1 && b.top >= 0; });
    assert.ok(btn, `${label}: Continue stays on screen while scrolled`);
    await page.tap('#modal-actions .result-continue');
    await page.waitForFunction(() => document.getElementById('modal-overlay').classList.contains('hidden'), null, { timeout: 4000 });

    // accusation: Go Back clears the bottom bar
    await page.waitForSelector('#choices-container [data-action-id="accuse"], .hotspot[data-action-id="accuse"]', { state: 'attached' });
    await page.evaluate(() => (document.querySelector('#choices-container [data-action-id="accuse"]') || document.querySelector('.hotspot[data-action-id="accuse"]')).click());
    await page.waitForSelector('[data-weapon-id]');
    const gb = await page.evaluate(() => {
        const sc = document.getElementById('scene-scroll');
        const back = [...document.querySelectorAll('#scene-scroll button')].find((b) => /Go Back/i.test(b.textContent));
        sc.scrollTop = sc.scrollHeight;
        const bar = document.querySelector('.mobile-bottom-bar').getBoundingClientRect();
        const r = back.getBoundingClientRect();
        return { bottom: r.bottom, barTop: bar.top };
    });
    assert.ok(gb.bottom <= gb.barTop - 4, `${label}: Go Back sits above the bottom bar (${gb.bottom} vs ${gb.barTop})`);
    assert.deepEqual(errors, [], `${label}: no page errors`);
    console.log(`  ${label} ok`);
    await ctx.close();
}
console.log('Landscape modal scroll checks passed.');
await browser.close();
