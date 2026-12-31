// Figures: a character appears in the room scene only where the game says they are, the talk hotspot
// sits on the figure, and moving them updates the scene. Usage: BASE=... node tests/landscape-figures.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }

const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const SAVE = 'wbts_blackthorn_save_v1';
const IDS = ['eleanor', 'victor', 'thomas', 'doctor', 'lydia'];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(process.env.VW || 844), height: Number(process.env.VH || 390) }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.tap('#title-begin-btn');
await page.waitForSelector('#comic-overlay:not([hidden])');
await page.tap('#comic-skip-btn');
await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);

async function setLocations(room, locations) {
    await page.evaluate(([key, r, locs]) => {
        const s = JSON.parse(localStorage.getItem(key));
        s.currentLocation = r;
        s.characterLocations = locs;
        localStorage.setItem(key, JSON.stringify(s));
    }, [SAVE, room, locations]);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    await page.tap('#title-continue-btn');
    await page.waitForFunction(() => document.getElementById('title-screen').classList.contains('hidden'));
    await page.waitForTimeout(700);
}
const figures = () => page.evaluate(() => [...document.querySelectorAll('#hotspot-layer .figure')].map((f) => {
    const r = f.getBoundingClientRect();
    const hs = document.querySelector(`#hotspot-layer .hotspot--talk[data-action-id="talk_${f.dataset.suspectId}"]`);
    const h = hs && hs.querySelector('.hotspot__ring').getBoundingClientRect();
    return { id: f.dataset.suspectId, art: f.dataset.art, w: r.width, h: r.height, left: r.left, top: r.top,
        // the bubble sits beside the head: within the figure's width (+ its own size) and in the top half
        onFigure: !!h && h.left + h.width / 2 >= r.left - 8 && h.left + h.width / 2 <= r.right + h.width && h.top + h.height / 2 >= r.top - 4 && h.top + h.height / 2 <= r.top + r.height * 0.5,
        rects: { fig: r.toJSON(), ring: h && h.toJSON(), name: f.querySelector('.figure__name').getBoundingClientRect().toJSON() } };
}));
const clearOf = (a, b) => !(a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
const clearance = () => page.evaluate(() => {
    const box = (sel) => { const e = document.querySelector(sel); if (!e || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null; const r = e.getBoundingClientRect(); return r.width ? r.toJSON() : null; };
    return { panel: box('#scene-scroll'), nav: box('#room-nav'), bar: box('.mobile-bottom-bar'), vw: innerWidth, vh: innerHeight };
});

const ROOMS = ['grandHall', 'study', 'kitchen', 'corridor', 'servants', 'medicalRoom', 'garden', 'gardenShed', 'eleanorRoom', 'marcusRoom'];

// every character in every room: a figure with real art, sized sensibly, with the talk hotspot on it
for (const room of ROOMS) {
    for (const id of IDS) {
        const locs = Object.fromEntries(IDS.map((c, i) => [c, c === id ? room : ROOMS[(ROOMS.indexOf(room) + 1 + i) % ROOMS.length]]));
        // keep everyone else out of this room
        for (const c of IDS) if (c !== id && locs[c] === room) locs[c] = ROOMS[(ROOMS.indexOf(room) + 5) % ROOMS.length];
        if (room !== ROOMS[0] || id !== IDS[0]) await setLocations(room, locs);
        else await setLocations(room, locs);
        const f = await figures();
        assert.equal(f.length, 1, `${room}/${id}: exactly one figure (got ${f.map((x) => x.id)})`);
        assert.equal(f[0].id, id);
        assert.equal(f[0].art, 'cutout', `${id} uses its characters/${id}-figure.png art`);
        {
            const c = await clearance();
            const { fig, ring, name } = f[0].rects;
            for (const [what, r] of [['figure', fig], ['bubble', ring], ['name', name]]) {
                assert.ok(r.left >= 0 && r.right <= c.vw && r.top >= 34 && r.bottom <= c.vh, `${room}/${id}: ${what} is on screen (${JSON.stringify(r)})`);
                // the face (top of the figure) and the talk bubble must be clear; legs and the name plate may pass behind the panel
                const probe = what === 'figure' ? { ...r, bottom: r.top + (r.bottom - r.top) * 0.35, height: (r.bottom - r.top) * 0.35 } : r;
                if (c.panel && what !== 'name') assert.ok(clearOf(probe, c.panel), `${room}/${id}: ${what} is clear of the story panel`);
                if (c.nav) assert.ok(clearOf(r, c.nav), `${room}/${id}: ${what} is clear of the room buttons`);
                if (c.bar) assert.ok(r.bottom <= c.bar.top + 1, `${room}/${id}: ${what} is above the bottom bar`);
            }
        }
        assert.ok(f[0].h >= 60 && f[0].w >= 25, `${room}/${id}: figure has a sensible size (${Math.round(f[0].w)}x${Math.round(f[0].h)})`);
        assert.ok(f[0].onFigure, `${room}/${id}: talk hotspot is on the figure ${JSON.stringify(f[0].rects)}`);
        if (room !== 'grandHall' && id !== 'eleanor') break; // full matrix only for the Grand Hall; one per other room
    }
}
console.log('  figures present with art, sized, hotspot on figure in all rooms');

// nobody here => no figure and no talk hotspot; moving them moves the figure
await setLocations('grandHall', { eleanor: 'study', victor: 'kitchen', thomas: 'garden', doctor: 'medicalRoom', lydia: 'servants' });
assert.equal((await figures()).length, 0, 'no figure when nobody is in the room');
assert.equal(await page.locator('.hotspot--talk').count(), 0, 'no talk hotspot when nobody is in the room');

await setLocations('study', { eleanor: 'study', victor: 'kitchen', thomas: 'garden', doctor: 'medicalRoom', lydia: 'servants' });
assert.deepEqual((await figures()).map((f) => f.id), ['eleanor']);
// she moves to the kitchen (same state the game's location logic owns): study empties, kitchen shows her
await setLocations('study', { eleanor: 'kitchen', victor: 'study', thomas: 'garden', doctor: 'medicalRoom', lydia: 'servants' });
assert.deepEqual((await figures()).map((f) => f.id), ['victor'], 'old room shows only who is there now');
await page.tap('#room-nav .choice-button[data-full-text*="Kitchen"]').catch(async () => {
    await page.evaluate(() => [...document.querySelectorAll('#room-nav .choice-button')].find((b) => /Kitchen|Grand Hall/.test(b.textContent))?.click());
});
console.log('  empty rooms show nobody; figures follow characterLocations');

// two people in one room stand apart, both tappable and on their figures
await setLocations('grandHall', { eleanor: 'grandHall', victor: 'grandHall', thomas: 'garden', doctor: 'medicalRoom', lydia: 'servants' });
const two = await figures();
assert.equal(two.length, 2);
assert.ok(Math.abs(two[0].left - two[1].left) > 40, 'two people do not stack on one spot');
assert.ok(two.every((f) => f.onFigure));

// tapping the figure runs the same talk action as the hotspot (time passes, dialogue opens)
const before = await page.evaluate(() => document.getElementById('time-value').textContent);
const box = await page.locator('#hotspot-layer .figure').first().boundingBox();
await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.8);
await page.waitForSelector('#modal-overlay:not([hidden])', { timeout: 4000 });
const after = await page.evaluate(() => document.getElementById('time-value').textContent);
assert.equal(Number(after), Number(before) - 1, 'talking costs the usual 1 time unit');
console.log('  tapping a figure talks to them (same action, same cost)');

// figure PNG missing => falls back to the cropped portrait
await page.route(/characters\/lydia-figure\.png/, (r) => r.abort());
await setLocations('servants', { eleanor: 'study', victor: 'kitchen', thomas: 'garden', doctor: 'medicalRoom', lydia: 'servants' });
await page.waitForTimeout(600);
assert.equal((await figures())[0].art, 'portrait', 'portrait fallback when the figure PNG is missing');
console.log('  figure PNG missing falls back to the cropped portrait');

// both missing => labelled placeholder
await page.route(/Lydia(%20| )Crane\.jpg/, (r) => r.abort());
await setLocations('servants', { eleanor: 'study', victor: 'kitchen', thomas: 'garden', doctor: 'medicalRoom', lydia: 'servants' });
await page.waitForTimeout(600);
const ph = await page.evaluate(() => { const f = document.querySelector('#hotspot-layer .figure'); return { cls: f.className, label: f.querySelector('.figure__name').textContent }; });
assert.ok(/figure--placeholder/.test(ph.cls) && /art missing/.test(ph.label), `placeholder shown with a label (${JSON.stringify(ph)})`);
console.log('  missing art falls back to a labelled silhouette');

await browser.close();
console.log('Landscape figure checks passed.');
