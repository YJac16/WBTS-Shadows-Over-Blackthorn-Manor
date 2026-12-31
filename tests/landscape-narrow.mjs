// Narrow landscape phones (<= 768px wide, e.g. Safari with toolbars): swipe-to-look, hotspot taps and figure taps must work.
// Usage: BASE=... node tests/landscape-narrow.mjs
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
    await page.evaluate(() => document.getElementById('comic-skip-btn').click());
    await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);
    await page.evaluate((k) => {
        const s = JSON.parse(localStorage.getItem(k));
        s.characterLocations = { eleanor: 'grandHall', victor: 'study', thomas: 'kitchen', doctor: 'garden', lydia: 'corridor' };
        localStorage.setItem(k, JSON.stringify(s));
    }, K);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await page.tap('#title-continue-btn');
    await page.waitForTimeout(1800);
    const label = `${w}x${h}`;
    assert.equal(await page.evaluate(() => document.body.classList.contains('ls')), true, `${label}: landscape layout`);

    // nothing from the portrait rules may block the stage
    const pe = await page.evaluate(() => ['.room-stage-frame', '#hotspot-layer', '.hotspot', '.figure'].map((s) => {
        const e = document.querySelector(s); return [s, e && getComputedStyle(e).pointerEvents];
    }));
    for (const [s, v] of pe) if (v !== null) assert.notEqual(v, 'none', `${label}: ${s} takes pointer events`);

    // swipe pans
    const cdp = await ctx.newCDPSession(page);
    const swipe = async (x1, x2, y) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y }] });
        for (let i = 1; i <= 8; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / 8, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(800);
    };
    const panX = () => page.evaluate(() => Number(document.querySelector('.room-stage-frame').dataset.panX));
    const room0 = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).currentLocation, K);
    const p0 = await panX();
    await swipe(w * 0.7, w * 0.3, Math.round(h * 0.5));
    const p1 = await panX();
    assert.ok(p1 !== p0, `${label}: swipe pans the picture (${p0} -> ${p1})`);
    await swipe(w * 0.3, w * 0.7, Math.round(h * 0.5));
    assert.equal(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).currentLocation, K), room0, `${label}: swiping never changes room`);

    // tap a figure (talk) and a hotspot: bring each into view first by panning
    const reach = async (selector) => {
        for (let i = 0; i < 6; i += 1) {
            const box = await page.locator(selector).first().boundingBox();
            if (box && box.x > 70 && box.x + box.width < w - 80 && box.y > 30 && box.y + box.height < h - 40) return box;
            await swipe(box && box.x > w / 2 ? w * 0.6 : w * 0.4, box && box.x > w / 2 ? w * 0.3 : w * 0.7, Math.round(h * 0.5));
        }
        return page.locator(selector).first().boundingBox();
    };
    const spotBox = await reach('.hotspot--examine .hotspot__ring');
    const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.hotspot')?.dataset.actionId || null, [spotBox.x + spotBox.width / 2, spotBox.y + spotBox.height / 2]);
    assert.ok(top, `${label}: the hotspot is the top element at its centre`);
    await page.touchscreen.tap(spotBox.x + spotBox.width / 2, spotBox.y + spotBox.height / 2);
    await page.waitForSelector('#modal-overlay:not(.hidden)', { timeout: 3000 });
    await page.evaluate(() => document.querySelector('#modal-actions .result-continue')?.click());
    await page.waitForFunction(() => document.getElementById('modal-overlay').classList.contains('hidden'));

    const talkBox = await reach('.hotspot--talk .hotspot__ring');
    await page.touchscreen.tap(talkBox.x + talkBox.width / 2, talkBox.y + talkBox.height / 2);
    await page.waitForFunction(() => !document.getElementById('modal-overlay').classList.contains('hidden') || document.querySelector('.dialogue, #dialogue-overlay:not(.hidden), #modal-overlay:not(.hidden)'), null, { timeout: 3000 });
    assert.deepEqual(errors, [], `${label}: no page errors`);
    console.log(`  ${label} ok`);
    await ctx.close();
}
console.log('Narrow landscape checks passed.');
await browser.close();
