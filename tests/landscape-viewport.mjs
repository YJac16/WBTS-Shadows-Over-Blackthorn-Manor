// Real-viewport fit: the room fills the whole visible play area at short landscape heights
// (mobile Safari with its toolbars showing), including when the viewport changes without a reload.
// Usage: BASE=... node tests/landscape-viewport.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const SIZES = [[844, 390], [844, 320], [932, 340], [780, 300], [667, 300], [720, 330]];
const ROOMS = ['grandHall', 'study', 'servants', 'medicalRoom', 'corridor', 'gardenShed'];

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.tap('#title-begin-btn');
await page.waitForSelector('#comic-overlay:not([hidden])');
await page.tap('#comic-skip-btn');
await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);
await page.waitForTimeout(600);

async function check(label) {
    await page.waitForTimeout(700);
    const m = await page.evaluate(() => {
        const r = (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, w: b.width, h: b.height }; };
        const frame = document.querySelector('.room-stage-frame');
        const world = document.querySelector('.pan-world');
        const img = document.querySelector('.pan-world .room-image');
        const hud = document.querySelector('.mobile-bottom-bar');
        const nav = document.getElementById('room-nav');
        const bar = document.querySelector('.athariq-bar');
        return {
            vh: innerHeight, vw: innerWidth, vvh: window.visualViewport?.height,
            frame: r(frame), world: r(world), img: r(img), bar: r(bar),
            hud: hud && hud.getClientRects().length ? r(hud) : null,
            nav: nav && !nav.hidden ? r(nav) : null,
            docH: document.documentElement.scrollHeight, docW: document.documentElement.scrollWidth
        };
    });
    // the frame spans from under the top bar to the bottom of the visible viewport
    assert.ok(Math.abs(m.frame.bottom - m.vh) <= 1, `${label}: frame bottom ${m.frame.bottom} != viewport ${m.vh}`);
    assert.ok(Math.abs(m.frame.top - m.bar.bottom) <= 2, `${label}: frame top ${m.frame.top} not under the bar ${m.bar.bottom}`);
    // the panorama covers the whole frame: no black gap above or below it
    assert.ok(m.world.top <= m.frame.top + 1, `${label}: panorama starts below the frame top (${m.world.top} vs ${m.frame.top})`);
    assert.ok(m.world.bottom >= m.frame.bottom - 1, `${label}: panorama ends above the frame bottom (${m.world.bottom} vs ${m.frame.bottom}) -> black strip`);
    assert.ok(m.world.left <= 1 && m.world.right >= m.vw - 1, `${label}: panorama does not span the width`);
    assert.ok(Math.abs(m.img.left - m.world.left) <= 1 && Math.abs(m.img.right - m.world.right) <= 1, `${label}: room image is shifted inside its panorama (${m.img.left} vs ${m.world.left})`);
    assert.ok(m.img.h >= m.frame.h - 2, `${label}: room image is shorter than the play area (${m.img.h} < ${m.frame.h})`);
    // controls stay inside the visible area
    if (m.hud) assert.ok(m.hud.bottom <= m.vh + 1, `${label}: bottom bar below the viewport`);
    if (m.nav) assert.ok(m.nav.bottom <= (m.hud ? m.hud.top : m.vh) + 2 && m.nav.top >= m.bar.bottom - 1, `${label}: room buttons overflow (${m.nav.top}..${m.nav.bottom})`);
    assert.ok(m.docH <= m.vh + 1 && m.docW <= m.vw + 1, `${label}: page scrolls (${m.docW}x${m.docH} in ${m.vw}x${m.vh})`);
}

// fresh sizes
for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await check(`${w}x${h}`);
}
// the viewport changes without a reload (toolbars appearing/disappearing), and a room change at the short size
await page.setViewportSize({ width: 844, height: 390 });
await check('390 start');
await page.setViewportSize({ width: 844, height: 300 });
await check('390 -> 300');
await page.setViewportSize({ width: 844, height: 390 });
await check('300 -> 390');
// a short viewport reported only through the visual viewport / a late resize
await page.evaluate(() => { document.documentElement.style.setProperty('--vvh', '300px'); });
await page.setViewportSize({ width: 932, height: 340 });
await check('932x340 after resize');

// other rooms at a short height
await page.setViewportSize({ width: 780, height: 300 });
const SAVE = 'wbts_blackthorn_save_v1';
for (const room of ROOMS) {
    await page.evaluate(([k, room]) => { const s = JSON.parse(localStorage.getItem(k)); s.currentLocation = room; s.visitedRooms = [room]; localStorage.setItem(k, JSON.stringify(s)); }, [SAVE, room]);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await page.tap('#title-continue-btn');
    await page.waitForFunction(() => document.getElementById('title-screen').classList.contains('hidden'));
    await check(`780x300 ${room}`);
}
console.log('Viewport fit checks passed.');
await browser.close();
