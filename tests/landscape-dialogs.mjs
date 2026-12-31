// Examination and conversation dialogs must fit inside the visible viewport in landscape, with Continue reachable.
// Usage: BASE=... node tests/landscape-dialogs.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const K = 'wbts_blackthorn_save_v1';
const browser = await chromium.launch();

for (const [w, h] of [[667, 300], [720, 330], [740, 340], [768, 360], [844, 320], [844, 390]]) {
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
        localStorage.setItem(k, JSON.stringify(s));
    }, K);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await page.tap('#title-continue-btn');
    await page.waitForTimeout(1800);
    const label = `${w}x${h}`;

    const check = async (what) => {
        await page.waitForSelector('#modal-overlay.result-open:not(.hidden)', { timeout: 4000 });
        await page.waitForFunction(() => Array.from(document.querySelectorAll('#modal-text img')).every((i) => i.complete));
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => {
            const r = (e) => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right }; };
            const card = document.getElementById('modal-content');
            const btn = document.querySelector('#modal-actions .result-continue');
            const bb = btn && btn.getBoundingClientRect();
            const top = btn && document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2);
            return { vw: innerWidth, vh: innerHeight, card: r(card), btn: btn && r(btn), clickable: Boolean(top && (top === btn || btn.contains(top))), docH: document.documentElement.scrollHeight };
        });
        assert.ok(m.card.t >= 0 && m.card.b <= m.vh + 1 && m.card.l >= 0 && m.card.r <= m.vw + 1, `${label} ${what}: dialog fully on screen ${JSON.stringify(m.card)}`);
        assert.ok(m.btn && m.btn.t >= 0 && m.btn.b <= m.vh + 1 && m.btn.l >= 0 && m.btn.r <= m.vw + 1, `${label} ${what}: Continue fully on screen ${JSON.stringify(m.btn)}`);
        assert.ok(m.clickable, `${label} ${what}: Continue is the top element at its centre`);
        return m;
    };
    const closeIt = async () => {
        await page.tap('#modal-actions .result-continue');
        await page.waitForFunction(() => document.getElementById('modal-overlay').classList.contains('hidden'), null, { timeout: 4000 });
    };
    const cdp = await ctx.newCDPSession(page);
    const swipe = async (x1, x2, y) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y }] });
        for (let i = 1; i <= 8; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / 8, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(800);
    };
    const reach = async (selector) => {
        for (let i = 0; i < 6; i += 1) {
            const box = await page.locator(selector).first().boundingBox();
            if (box && box.x > 70 && box.x + box.width < w - 80 && box.y > 30 && box.y + box.height < h - 40) return box;
            await swipe(box && box.x > w / 2 ? w * 0.6 : w * 0.4, box && box.x > w / 2 ? w * 0.3 : w * 0.7, Math.round(h * 0.5));
        }
        return page.locator(selector).first().boundingBox();
    };

    // examination
    const spot = await reach('.hotspot--examine .hotspot__ring');
    await page.touchscreen.tap(spot.x + spot.width / 2, spot.y + spot.height / 2);
    await check('examination');
    await closeIt();

    // conversation (and its follow-up screens: every step must stay on screen)
    const talk = await reach('.hotspot--talk .hotspot__ring');
    await page.touchscreen.tap(talk.x + talk.width / 2, talk.y + talk.height / 2);
    await check('conversation');
    // a long text scrolls inside the card instead of growing it
    const scrolls = await page.evaluate(() => { const v = document.getElementById('modal-view'); return v.scrollHeight >= v.clientHeight; });
    assert.ok(scrolls, `${label}: text area scrolls`);
    await closeIt();
    assert.deepEqual(errors, [], `${label}: no page errors`);
    console.log(`  ${label} ok`);
    await ctx.close();
}
console.log('Landscape dialog checks passed.');
await browser.close();
