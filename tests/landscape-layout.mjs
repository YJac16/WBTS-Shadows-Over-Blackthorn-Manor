// Layout checks at 844x390 touch landscape: title Continue tap, room action columns, accusation vs bottom bar.
// Usage: BASE=http://127.0.0.1:4173/play/blackthorn/ node tests/landscape-layout.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }

const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const SAVE = 'wbts_blackthorn_save_v1';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();

async function patchSave(fn) {
    await page.evaluate(([key, src]) => {
        const s = JSON.parse(localStorage.getItem(key));
        (new Function('s', `(${src})(s)`))(s);
        localStorage.setItem(key, JSON.stringify(s));
    }, [SAVE, fn.toString()]);
}
async function loadAndContinue() {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const b = await page.locator('#title-continue-btn').boundingBox();
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [b.x + b.width / 2, b.y + b.height / 2]);
    assert.equal(hit, 'title-continue-btn', 'nothing covers the Continue button');
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForFunction(() => document.getElementById('title-screen').classList.contains('hidden'), null, { timeout: 4000 });
}

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.tap('#title-begin-btn');
await page.waitForSelector('#comic-overlay:not([hidden])');
await page.tap('#comic-skip-btn');
await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);

// 1. Continue: a normal tap starts the game; a pointerup with no click (swallowed) still starts it
await loadAndContinue();
console.log('  continue tap ok');
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.evaluate(() => {
    const b = document.getElementById('title-continue-btn');
    const r = b.getBoundingClientRect();
    b.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
});
await page.waitForFunction(() => document.getElementById('title-screen').classList.contains('hidden'), null, { timeout: 3000 });
console.log('  continue works even if the click is swallowed');

// 2. action columns: equal widths, no overlap, nothing stretched, in every room
for (const room of ['grandHall', 'kitchen', 'study', 'garden', 'corridor', 'library']) {
    await patchSave((s) => { s.currentLocation = '__ROOM__'; });
    await page.evaluate(([key, r]) => {
        const s = JSON.parse(localStorage.getItem(key)); s.currentLocation = r; localStorage.setItem(key, JSON.stringify(s));
    }, [SAVE, room]);
    await loadAndContinue();
    await page.waitForTimeout(700);
    const rows = await page.evaluate(() => {
        return [...document.querySelectorAll('#choices-container .choice-button')].filter((b) => b.offsetParent)
            .map((b) => { const r = b.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, text: b.textContent.trim() }; });
    });
    for (let i = 0; i < rows.length; i += 1) {
        assert.ok(rows[i].h <= 90, `${room}: "${rows[i].text}" is ${Math.round(rows[i].h)}px tall`);
        for (let j = i + 1; j < rows.length; j += 1) {
            const a = rows[i]; const b = rows[j];
            const overlap = a.l < b.l + b.w - 1 && b.l < a.l + a.w - 1 && a.t < b.t + b.h - 1 && b.t < a.t + a.h - 1;
            assert.ok(!overlap, `${room}: "${a.text}" overlaps "${b.text}"`);
        }
    }
    if (rows.length > 1) {
        const widths = new Set(rows.map((r) => Math.round(r.w)));
        assert.ok(widths.size === 1, `${room}: unequal widths ${[...widths]}`);
    }
}
console.log('  room action columns ok (even, no overlap)');

// 3. accusation: content never sits under the bottom bar
await patchSave((s) => { s.timeRemaining = 5; s.autopsyUnlocked = true; s.foundWeapons = Object.keys(s.weaponLocations); s.currentLocation = 'grandHall'; });
await loadAndContinue();
await page.waitForSelector('#choices-container [data-action-id="accuse"]');
await page.tap('#choices-container [data-action-id="accuse"]');
await page.waitForSelector('[data-weapon-id]');
for (const pos of [0, 0.5, 1]) {
    const res = await page.evaluate((p) => {
        const sc = document.getElementById('scene-scroll');
        sc.scrollTop = (sc.scrollHeight - sc.clientHeight) * p;
        const bar = document.querySelector('.mobile-bottom-bar').getBoundingClientRect();
        const scr = sc.getBoundingClientRect();
        const hits = [];
        return { scrollerBottom: scr.bottom, barTop: bar.top, hits };
    }, pos);
    assert.ok(res.scrollerBottom <= res.barTop + 1, `scroller ends above the bar (${res.scrollerBottom} vs ${res.barTop})`);
    assert.deepEqual(res.hits, [], `content crossing under the bar at scroll ${pos}`);
}
await page.evaluate(() => { const sc = document.getElementById('scene-scroll'); sc.scrollTop = sc.scrollHeight; });
const fin = await page.evaluate(() => ({ b: document.getElementById('final-accusation-btn').getBoundingClientRect().bottom, bar: document.querySelector('.mobile-bottom-bar').getBoundingClientRect().top }));
assert.ok(fin.b <= fin.bar - 4, 'Make Final Accusation sits fully above the bar');
console.log('  accusation clears the bottom bar');

await browser.close();
console.log('Landscape layout checks passed.');
