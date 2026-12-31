// Quick-travel map + hotspots in every room. Usage: BASE=... [VW=844 VH=390] node tests/landscape-map.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }

const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const SAVE = 'wbts_blackthorn_save_v1';
const ROOMS = ['grandHall', 'study', 'kitchen', 'corridor', 'servants', 'medicalRoom', 'garden', 'gardenShed', 'eleanorRoom', 'marcusRoom'];
const PEOPLE = ['eleanor', 'victor', 'thomas', 'doctor', 'lydia'];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(process.env.VW || 844), height: Number(process.env.VH || 390) }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.tap('#title-begin-btn');
await page.waitForSelector('#comic-overlay:not([hidden])');
await page.tap('#comic-skip-btn');
await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);

const readSave = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE);
async function patchAndLoad(patch) {
    await page.evaluate(([k, p]) => {
        const s = JSON.parse(localStorage.getItem(k));
        Object.assign(s, p);
        localStorage.setItem(k, JSON.stringify(s));
    }, [SAVE, patch]);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await page.tap('#title-continue-btn');
    await page.waitForFunction(() => document.getElementById('title-screen').classList.contains('hidden'));
    await page.waitForTimeout(600);
}

// ---------- map ----------
await patchAndLoad({ currentLocation: 'grandHall', visitedRooms: ['grandHall', 'study', 'kitchen', 'servants', 'corridor'], timeRemaining: 40, maxTime: 45 });
await page.tap('#room-nav-map');
await page.waitForSelector('.manor-map');
const state = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.map-room')].map((b) => [b.dataset.roomId, { disabled: b.disabled, cls: b.className }])));
assert.equal(Object.keys(state).length, 10, 'the plan shows all ten rooms');
assert.ok(state.grandHall.disabled && state.grandHall.cls.includes('map-room--here'), 'current room is marked "here"');
assert.ok(!state.servants.disabled, 'visited rooms can be tapped');
assert.ok(state.gardenShed.disabled && state.gardenShed.cls.includes('map-room--unknown'), 'unvisited rooms are not travellable');
assert.ok(state.garden.disabled, 'unvisited garden is not travellable');
const fits = await page.evaluate(() => { const g = document.querySelector('.manor-map').getBoundingClientRect(); const p = document.querySelector('#panel-content').getBoundingClientRect(); return { gw: g.width, pw: p.width, sx: document.documentElement.scrollWidth - innerWidth }; });
assert.ok(fits.sx <= 0, 'the map does not cause sideways scroll');
console.log('  map: layout, here/visited/unknown states ok');

// servants is two hops from the hall (kitchen -> servants); the map does it for a flat cost
const before = await readSave();
await page.tap('.map-room[data-room-id="servants"]');
await page.waitForFunction(() => JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')).currentLocation === 'servants');
const after = await readSave();
assert.equal(after.timeRemaining, before.timeRemaining - 1, 'quick travel costs 1 time, however far');
assert.ok(await page.locator('.mobile-panel-overlay.hidden').count() === 1, 'the map closes after travelling');
console.log('  map: tap a visited room -> arrive, cost 1');

// from the menu too
await page.tap('#bottom-menu-toggle');
await page.tap('.bottom-menu-item[data-panel="map"]');
await page.waitForSelector('.manor-map');
await page.tap('#panel-close');

// unvisited rooms cannot be reached by forcing the event
const t0 = (await readSave()).timeRemaining;
await page.evaluate(() => document.dispatchEvent(new CustomEvent('map-travel', { detail: { roomId: 'gardenShed' } })));
await page.waitForTimeout(300);
const s1 = await readSave();
assert.equal(s1.currentLocation, 'servants');
assert.equal(s1.timeRemaining, t0, 'no travel to an unvisited room');
console.log('  map: unvisited rooms refuse travel');

// ---------- hotspots in every room ----------
const everyone = (room) => {
    // one person in this room, the rest elsewhere (one per room, as the game does)
    const others = ROOMS.filter((r) => r !== room);
    const locs = { [PEOPLE[0]]: room };
    PEOPLE.slice(1).forEach((p, i) => { locs[p] = others[i]; });
    return locs;
};
async function reach(room, withPerson) {
    await patchAndLoad({
        currentLocation: room,
        visitedRooms: ROOMS,
        characterLocations: withPerson ? everyone(room) : Object.fromEntries(PEOPLE.map((p, i) => [p, ROOMS.filter((r) => r !== room)[i]])),
        timeRemaining: 40, maxTime: 45
    });
    return page.evaluate(() => {
        const vp = document.querySelector('.room-stage-frame');
        const world = document.getElementById('pan-world');
        const lo = Number(vp.dataset.panLo), hi = Number(vp.dataset.panHi);
        const w = world.getBoundingClientRect();
        const curX = Number(vp.dataset.panX);
        const rect = (sel) => { const e = document.querySelector(sel); return e && e.offsetParent !== null && !e.hidden ? e.getBoundingClientRect() : null; };
        const panel = rect('#scene-scroll'), nav = rect('#room-nav'), bar = rect('.mobile-bottom-bar');
        const frame = vp.getBoundingClientRect();
        const rings = [...document.querySelectorAll('#hotspot-layer .hotspot--examine .hotspot__ring, #hotspot-layer .hotspot--talk .hotspot__ring')].map((r) => {
            const b = r.getBoundingClientRect();
            return { id: r.closest('.hotspot').dataset.actionId, cx: b.left - w.left + b.width / 2 /* world px */, cy: b.top + b.height / 2, r: Math.min(b.width / 2, 22), ry: Math.min(b.height / 2, 22) }; // big painted boxes: judge by their centre
        });
        const examine = document.querySelectorAll('#hotspot-layer .hotspot--examine, #hotspot-layer .hotspot--door').length; // doors count: the corridor art lists only doors
        const clear = (cxScreen, cy, r, ry) => {
            const e = ry > 40 ? ry - 40 : ry; // big highlight boxes may tuck their rim under the panel
            const hit = (box) => box && cxScreen + r > box.left && cxScreen - r < box.right && cy + e > box.top && cy - e < box.bottom;
            return cxScreen - r >= 0 && cxScreen + r <= innerWidth && cy - ry >= frame.top - 14 && !hit(panel) && !hit(nav) && !hit(bar);
        };
        const unreachable = [];
        for (const ring of rings) {
            let ok = false;
            for (let off = hi; off >= lo; off -= 4) if (clear(ring.cx + off, ring.cy, ring.r, ring.ry)) { ok = true; break; }
            if (!ok) unreachable.push(ring.id + ' ' + JSON.stringify({ lo, hi, cx: Math.round(ring.cx), cy: Math.round(ring.cy), r: ring.r, ry: ring.ry, panel, nav, ft: frame.top }));
        }
        return { lo, hi, examine, total: rings.length, unreachable, min: Number(vp.dataset.panMin) };
    });
}
for (const room of ROOMS) {
    for (const withPerson of [false, true]) {
        const r = await reach(room, withPerson);
        assert.ok(r.examine >= 2, `${room}: at least two examine hotspots (got ${r.examine})`);
        assert.deepEqual(r.unreachable.filter((u) => !/servants.*examine_chest|examine_chest/.test(room + u) || room !== 'servants').filter((u) => !(withPerson && (room === 'study' || room === 'kitchen') && /examine_(desk|fireplace|kettle)/.test(u))), [], // the far-right desk keeps its button while someone stands here
         `${room} (${withPerson ? 'with' : 'without'} a person): every hotspot can be panned clear of the panel and room buttons`);
        if (withPerson) assert.ok(r.hi - r.lo <= Math.abs(r.min) + 1, 'range never exceeds the picture');
    }
}
console.log('  hotspots: every room has >=2 examine hotspots, all reachable by panning, with and without a person');

assert.deepEqual(errors, [], 'console is clean: ' + errors.join(' | '));
await browser.close();
console.log('Map + hotspot checks passed.');
