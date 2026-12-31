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


const SAVE_KEY = SAVE;
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.tap('#title-begin-btn');
await page.waitForSelector('#comic-overlay:not([hidden])');
await page.tap('#comic-skip-btn');
await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);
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

const everyone = (room) => { const others = ROOMS.filter((r) => r !== room); const l = { [PEOPLE[0]]: room }; PEOPLE.slice(1).forEach((p, i) => { l[p] = others[i]; }); return l; };

// In every room, at the opening view and at both ends of the swipe range: no visible hotspot label or ring
// sits under the room buttons / bottom buttons, and every visible label is whole on screen.
for (const room of ROOMS) {
    for (const withPerson of [false, true]) {
        await patchAndLoad({
            currentLocation: room, visitedRooms: ROOMS,
            characterLocations: withPerson ? everyone(room) : Object.fromEntries(PEOPLE.map((p, i) => [p, ROOMS.filter((r) => r !== room)[i]])),
            timeRemaining: 40, maxTime: 45
        });
        for (const stop of ['start', 'lo', 'hi']) {
            const problems = await page.evaluate(async (stop) => {
                const vp = document.querySelector('.room-stage-frame');
                const lo = Number(vp.dataset.panLo), hi = Number(vp.dataset.panHi);
                const target = stop === 'lo' ? lo : stop === 'hi' ? hi : null;
                if (target !== null) vp.__pan.setX(target);
                await new Promise((r) => setTimeout(r, 200));
                const vis = (e) => e && !e.hidden && e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden';
                const box = (e) => e.getBoundingClientRect();
                const blockers = [...document.querySelectorAll('#room-nav, #room-nav .room-nav__btn, .mobile-bottom-bar .hud-journal, .mobile-bottom-bar .bottom-menu-toggle, #room-nav-map, .bottom-stats')].filter(vis).map(box);
                const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
                const out = [];
                document.querySelectorAll('#hotspot-layer .hotspot').forEach((h) => {
                    if (getComputedStyle(h).visibility === 'hidden') return;
                    const id = h.dataset.actionId;
                    const ring = box(h.querySelector('.hotspot__ring'));
                    const cx = ring.left + ring.width / 2;
                    const label = h.querySelector('.hotspot__label');
                    const lv = label && getComputedStyle(label).visibility !== 'hidden' && getComputedStyle(label).display !== 'none';
                    if (!h.classList.contains('hotspot--talk') && cx > 0 && cx < innerWidth) {
                        if (blockers.some((b) => b.width && hit({ left: cx - 4, right: cx + 4, top: ring.top + ring.height / 2 - 4, bottom: ring.top + ring.height / 2 + 4 }, b))) out.push(`${id}: ring centre under a button`);
                    }
                    if (lv && !h.classList.contains('hotspot--talk') && cx > 0 && cx < innerWidth) {
                        const lb = box(label);
                        if (lb.left < 0 || lb.right > innerWidth) out.push(`${id}: label cut off (${Math.round(lb.left)}..${Math.round(lb.right)})`);
                        if (blockers.some((b) => b.width && b !== blockers[0] && hit(lb, b)) || (document.getElementById('room-nav') && !document.getElementById('room-nav').hidden && hit(lb, document.getElementById('room-nav').getBoundingClientRect()))) out.push(`${id}: label overlaps a button`);
                    }
                });
                return out;
            }, stop);
            assert.deepEqual(problems, [], `${room} (${withPerson ? 'with' : 'without'} a person) at ${stop}: ${problems.join('; ')}`);
        }
    }
}
console.log('Hotspot label checks passed in every room.');
await browser.close();
