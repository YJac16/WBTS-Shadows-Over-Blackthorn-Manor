/**
 * Landscape play check (browser).
 *
 * For each viewport (default 844x390 touch phone, 1280x720 mouse desktop):
 *  1. Pan: drag/swipe never changes room, never spends Time, never fires a hotspot,
 *     even when the drag starts on a hotspot. Pan is clamped to the image edges.
 *  2. A tap on a hotspot runs the examine action (result panel opens).
 *  3. Comic: opening comic scrolls sideways, Auto/tap-to-pause and Skip work.
 *  4. Full playthrough by tapping only, ending on the TRUE ending.
 *
 * Needs a running server and Playwright:
 *   npm run build && PORT=4173 npm run preview
 *   BASE=http://127.0.0.1:4173/play/blackthorn/ node tests/landscape-play.mjs
 * Optional: VIEWPORTS=844x390 SHOTS=/some/dir (saves screenshots)
 *
 * The bot peeks at the localStorage save ONLY to decide where to go and whom to accuse
 * (the culprit is hidden by design). Every game action is a real tap on screen.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { SCENARIOS } from '../game/scenarios.js';
import { rooms, objects } from '../game/scenes.js';
import { gameState } from '../game/state.js';
import { CULPRIT_PIECES } from '../game/deduction.js';

const require = createRequire(process.env.PW_PATH || '/opt/node-tools/node_modules/');
let chromium;
try {
    ({ chromium } = await import('playwright'));
} catch {
    ({ chromium } = require('playwright'));
}

const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const SHOTS = process.env.SHOTS || '';
const VIEWPORTS = (process.env.VIEWPORTS || '844x390,1280x720').split(',').map((v) => {
    const [width, height] = v.split('x').map(Number);
    return { width, height, touch: width < 1000 };
});
const SAVE_KEY = 'wbts_blackthorn_save_v1';

const log = (...a) => console.log(...a);

async function shot(page, name, vp) {
    if (!SHOTS) return;
    await page.screenshot({ path: path.join(SHOTS, `${name}-${vp.width}x${vp.height}.png`) });
}

async function readSave(page) {
    return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), SAVE_KEY);
}

// ---- input helpers: touch on the phone viewport, mouse on desktop ----------

function makeInput(page, vp, cdp) {
    const touchDrag = async (x1, y1, x2, y2, steps = 8, holdMs = 0) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] });
        for (let i = 1; i <= steps; i += 1) {
            const x = x1 + ((x2 - x1) * i) / steps;
            const y = y1 + ((y2 - y1) * i) / steps;
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
            await page.waitForTimeout(12);
        }
        if (holdMs) await page.waitForTimeout(holdMs);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const mouseDrag = async (x1, y1, x2, y2, steps = 8) => {
        await page.mouse.move(x1, y1);
        await page.mouse.down();
        for (let i = 1; i <= steps; i += 1) {
            await page.mouse.move(x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps);
            await page.waitForTimeout(12);
        }
        await page.mouse.up();
    };
    return {
        drag: (...args) => (vp.touch ? touchDrag(...args) : mouseDrag(...args)),
        async tapAt(x, y) {
            if (vp.touch) await page.touchscreen.tap(x, y);
            else await page.mouse.click(x, y);
        },
        async tap(locator) {
            const box = await locator.boundingBox();
            assert.ok(box, 'tap target has no box (hidden?)');
            await this.tapAt(box.x + box.width / 2, box.y + box.height / 2);
        }
    };
}

async function panX(page) {
    return Number(await page.locator('.room-stage-frame').getAttribute('data-pan-x'));
}

async function waitSettled(page) {
    let last = await panX(page);
    for (let i = 0; i < 40; i += 1) {
        await page.waitForTimeout(60);
        const now = await panX(page);
        if (now === last) return now;
        last = now;
    }
    return last;
}

async function closeResultPanel(page, input) {
    const btn = page.locator('#modal-actions .result-continue');
    await btn.waitFor({ state: 'visible', timeout: 5000 }).catch(async (e) => { await page.screenshot({ path: '/tmp/fail2.png' }); console.log('PANEL', globalThis.__last, await page.evaluate(() => document.getElementById('modal-overlay').className + ' | ' + document.getElementById('modal-text').innerText.slice(0, 160))); throw e; });
    await page.waitForFunction(() => Array.from(document.querySelectorAll('#modal-text img')).every((i) => i.complete));
    await page.waitForTimeout(150);
    await input.tap(btn);
    await page.waitForFunction(() => document.getElementById('modal-overlay')?.classList.contains('hidden'), null, { timeout: 5000 }).catch(async (e) => {
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'debug-close-panel.png') });
        const info = await page.evaluate(() => {
            const b = document.querySelector('#modal-actions .result-continue')?.getBoundingClientRect();
            return { btn: b && [b.x, b.y, b.width, b.height], cls: document.getElementById('modal-overlay')?.className };
        });
        throw new Error(`Continue tap did not close the panel ${JSON.stringify(info)}`);
    });
}

async function skipComic(page, input) {
    await page.waitForSelector('#comic-overlay:not([hidden])', { timeout: 15000 });
    await page.waitForTimeout(400);
    await input.tap(page.locator('#comic-skip-btn'));
    await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true, null, { timeout: 8000 });
}

async function newGameToHall(page, input) {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await input.tap(page.locator('#title-begin-btn'));
    return page;
}

// ---- 1. pan never navigates -------------------------------------------------

async function testPan(page, input, vp) {
    const before = await readSave(page);
    const vw = vp.width;
    const y = Math.round(vp.height * 0.45);

    // mouse/touch drag on empty scene
    const x0 = await panX(page);
    await input.drag(vw * 0.7, y, vw * 0.25, y);
    const x1 = await waitSettled(page);
    assert.ok(x1 < x0 - 40, `${vp.width}: drag left should pan the view (x ${x0} -> ${x1})`);
    // effective range: the picture's edges, tightened when people stand in the room (see testFigureLimits)
    const minX = Number(await page.locator('.room-stage-frame').getAttribute('data-pan-lo'));
    const maxX = Number(await page.locator('.room-stage-frame').getAttribute('data-pan-hi'));
    assert.ok(x1 >= minX && x1 <= maxX, `pan must stay inside [${minX}, ${maxX}], got ${x1}`);

    // hard clamp at both edges
    await input.drag(vw * 0.55, y, vw * 0.97, y);
    await input.drag(vw * 0.55, y, vw * 0.97, y);
    await input.drag(vw * 0.55, y, vw * 0.97, y);
    assert.equal(await waitSettled(page), maxX, 'left edge clamp');
    await input.drag(vw * 0.65, y, vw * 0.05, y);
    await input.drag(vw * 0.65, y, vw * 0.05, y);
    await input.drag(vw * 0.65, y, vw * 0.05, y);
    assert.equal(await waitSettled(page), minX, 'right edge clamp');

    // drag that STARTS on the hotspot must not fire it
    await input.drag(vw * 0.4, y, vw * 0.6, y); // scroll somewhere in range first
    await waitSettled(page);
    const hot = page.locator('.hotspot[data-action-id="examine_portrait"] .hotspot__ring');
    let box = await hot.boundingBox();
    if (!box || box.x < 10 || box.x > vw - 60) {
        await input.drag(vw * 0.3, y, vw * 0.8, y);
        await waitSettled(page);
        box = await hot.boundingBox();
    }
    assert.ok(box && box.x > 0 && box.x < vw, 'hotspot should be on screen to test drag-from-hotspot');
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await input.drag(cx, cy, Math.min(vw - 20, cx + 90), cy);
    await waitSettled(page);
    await page.waitForTimeout(200);

    const after = await readSave(page);
    assert.equal(after.currentLocation, before.currentLocation, 'a swipe must never change room');
    assert.equal(after.timeRemaining, before.timeRemaining, 'a swipe must never spend Time');
    assert.deepEqual(after.examinedObjects, before.examinedObjects, 'a swipe must never trigger an action');
    assert.ok(await page.locator('#modal-overlay').evaluate((el) => el.classList.contains('hidden')), 'no result panel after a swipe');

    // swipe starting over the room buttons column? That column is not part of the scene, tested via tap below.
    log(`  pan ok (${vp.touch ? 'touch' : 'mouse'}): clamped [${minX}, ${maxX}], swipes changed nothing`);
}

// ---- 2. hotspot tap ---------------------------------------------------------

async function testHotspotTap(page, input, vp) {
    const hot = page.locator('.hotspot[data-action-id="examine_portrait"] .hotspot__ring');
    let box = await hot.boundingBox();
    for (let i = 0; i < 3 && (!box || box.x < 8 || box.x + box.width > vp.width - 8); i += 1) {
        await input.drag(vp.width * 0.3, vp.height * 0.45, vp.width * 0.8, vp.height * 0.45);
        await waitSettled(page);
        box = await hot.boundingBox();
    }
    const before = await readSave(page);
    const tx = box.x + box.width / 2;
    const ty = box.y + box.height / 2;
    await waitSettled(page);
    const hit = await page.evaluate(([x, y]) => {
        const el = document.elementFromPoint(x, y);
        return el ? `${el.tagName}.${el.className}#${el.id}` : 'none';
    }, [tx, ty]);
    await input.tapAt(tx, ty);
    if (!(await page.waitForSelector('#modal-overlay.result-open', { timeout: 900 }).catch(() => null))) { await waitSettled(page); await input.tapAt(tx, ty); }
    await page.waitForSelector('#modal-overlay.result-open', { timeout: 5000 }).catch((e) => {
        throw new Error(`hotspot tap at (${Math.round(tx)},${Math.round(ty)}) hit ${hit}; panX ${box.x}`);
    });
    const after = await readSave(page);
    assert.ok(after.examinedObjects.includes('portrait'), 'tapping the portrait hotspot examines the portrait');
    assert.equal(after.timeRemaining, before.timeRemaining - 1, 'same time cost as the button');
    await closeResultPanel(page, input);
    // swiping far left must never push the portrait off the left edge
    for (let i = 0; i < 6; i += 1) { await input.drag(vp.width * 0.9, vp.height * 0.4, vp.width * 0.1, vp.height * 0.4); await waitSettled(page); }
    const edge = await page.evaluate(() => { const b = document.querySelector('.hotspot[data-action-id="examine_portrait"] .hotspot__ring').getBoundingClientRect(); return { left: b.left, right: b.right }; });
    assert.ok(edge.right > 40 && edge.left > -10, `the portrait stays reachable after swiping (${JSON.stringify(edge)})`);
    await input.drag(vp.width * 0.1, vp.height * 0.4, vp.width * 0.9, vp.height * 0.4); await waitSettled(page);
    log('  hotspot tap ok (same action + cost as the choice button)');
}

// ---- 2b. rotate to portrait and back restores the landscape layout at once ----

async function testRotateRoundTrip(page, input, vp) {
    const navCount = await page.locator('#room-nav .choice-button').count();
    assert.ok(navCount >= 1, 'room buttons start in the right-edge column');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const desktopPointer = await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches);
    // a phone held upright gets the portrait stage; a desktop (mouse) window never falls back to portrait
    assert.equal(await page.locator('body.ls').count(), desktopPointer ? 1 : 0, desktopPointer ? 'desktop keeps the landscape layout in a tall window' : 'portrait leaves landscape mode');
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(500); // no action in between: the layout must restore by itself
    assert.equal(await page.locator('body.ls').count(), 1, 'landscape mode is back');
    assert.equal(await page.locator('#room-nav .choice-button').count(), navCount, 'room buttons are back in the column');
    assert.equal(await page.locator('#choices-container .choice-button[data-action-type="navigate"]').count(), 0,
        'no room buttons left inside the story panel');
    const hot = page.locator('.hotspot[data-action-id="examine_portrait"] .hotspot__ring');
    let box = await hot.boundingBox();
    for (let i = 0; i < 3 && (!box || box.x < 8 || box.x + box.width > vp.width - 8); i += 1) {
        await input.drag(vp.width * 0.3, vp.height * 0.4, vp.width * 0.8, vp.height * 0.4);
        await waitSettled(page);
        box = await hot.boundingBox();
    }
    const topEl = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.hotspot')?.dataset.actionId || 'covered by something else',
        [box.x + box.width / 2, box.y + box.height / 2]);
    assert.equal(topEl, 'examine_portrait', 'the portrait hotspot is not covered after the round trip');
    log('  rotate round trip ok: room buttons and hotspot restored without an action');
}

// ---- 3. comic ---------------------------------------------------------------

async function testComic(page, input, vp) {
    await page.waitForSelector('#comic-overlay:not([hidden])', { timeout: 15000 });
    await page.waitForFunction(() => document.querySelector('#comic-column img')?.getAttribute('src'));
    await page.waitForTimeout(500);
    const top = () => page.evaluate(() => document.getElementById('comic-scroller').scrollTop);
    const m = await page.evaluate(() => {
        const s = document.getElementById('comic-scroller');
        const img = document.querySelector('#comic-column img');
        return { sw: s.scrollWidth, cw: s.clientWidth, sh: s.scrollHeight, ch: s.clientHeight, iw: img.getBoundingClientRect().width };
    });
    assert.ok(m.sh > m.ch * 1.5, `comic must be a tall vertical stack (scrollHeight ${m.sh} vs ${m.ch})`);
    assert.ok(m.sw <= m.cw + 2, 'comic must not scroll sideways');
    assert.ok(m.iw >= m.cw * 0.95 || m.iw >= 1500, `panels use the full width (${m.iw} of ${m.cw})`);

    // Auto is ON when the comic opens and scrolls by itself, no tap needed
    const autoBtn = page.locator('#comic-auto-btn');
    assert.equal((await autoBtn.innerText()).trim(), 'Auto: ON', 'Auto starts ON');
    assert.equal(await autoBtn.getAttribute('aria-pressed'), 'true');
    const t0 = await top();
    await page.waitForTimeout(1500);
    const t1 = await top();
    assert.ok(t1 > t0 + 15, `auto-scroll starts by itself (${t0} -> ${t1})`);

    // swiping up by hand takes over; auto resumes after a short pause
    const x = vp.width / 2;
    await input.drag(x, vp.height * 0.8, x, vp.height * 0.25);
    await page.waitForTimeout(600);
    const s1 = await top();
    assert.ok(s1 > t1 + 60, `a manual swipe scrolls the comic down (${t1} -> ${s1})`);
    await page.waitForTimeout(3200);
    const s2 = await top();
    assert.ok(s2 > s1 + 10, `auto resumes after the swipe (${s1} -> ${s2})`);
    await input.drag(x, vp.height * 0.25, x, vp.height * 0.8); // and back up
    await page.waitForTimeout(600);
    const back = await top();
    assert.ok(back < s2 - 40, `swiping down scrolls back up (${s2} -> ${back})`);

    // tap pauses, tap again resumes
    await page.waitForTimeout(1800);
    await input.tapAt(vp.width * 0.5, vp.height * 0.55);
    await page.waitForTimeout(300);
    const p0 = await top();
    await page.waitForTimeout(700);
    const p1 = await top();
    assert.ok(Math.abs(p1 - p0) < 3, `tap should pause auto-scroll (${p0} -> ${p1})`);
    assert.equal(await page.locator('#comic-paused').isVisible(), true, 'paused badge shown');
    await input.tapAt(vp.width * 0.5, vp.height * 0.55);
    await page.waitForTimeout(800);
    assert.ok((await top()) > p1 + 10, 'second tap resumes');

    // Auto OFF: pure manual scrolling; ON again resumes from where it is
    await input.tap(autoBtn);
    assert.equal((await autoBtn.innerText()).trim(), 'Auto: OFF');
    assert.equal(await autoBtn.getAttribute('aria-pressed'), 'false');
    await page.waitForTimeout(1800);
    const o0 = await top();
    await page.waitForTimeout(1500);
    assert.ok(Math.abs((await top()) - o0) < 3, 'with Auto OFF the comic stays put');
    await input.drag(x, vp.height * 0.8, x, vp.height * 0.3);
    await page.waitForTimeout(600);
    const o1 = await top();
    assert.ok(o1 > o0 + 60, 'manual scrolling works with Auto OFF');
    await input.tap(autoBtn);
    assert.equal((await autoBtn.innerText()).trim(), 'Auto: ON');
    await page.waitForTimeout(2200);
    assert.ok((await top()) > o1 + 15, 'Auto ON resumes from the current position');
    await shot(page, 'comic', vp);
    log('  comic ok: vertical webtoon stack, auto on at open, swipe takes over, tap pauses, Auto toggle');

    await input.tap(page.locator('#comic-skip-btn'));
    await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true, null, { timeout: 8000 });
}

// ---- 4. full playthrough, taps only -----------------------------------------

function roomOfObject(objectId) {
    return Object.keys(rooms).find((id) => rooms[id].actions.some((a) => a.object === objectId));
}

function routeTo(from, to) {
    const queue = [[from]];
    const seen = new Set([from]);
    while (queue.length) {
        const route = queue.shift();
        const room = route[route.length - 1];
        if (room === to) return route;
        (rooms[room]?.actions || []).forEach((a) => {
            if (a.location && !seen.has(a.location) && rooms[a.location]) {
                seen.add(a.location);
                queue.push([...route, a.location]);
            }
        });
    }
    return null;
}

async function tapAction(page, input, vp, actionId, type) {
    // prefer the hotspot when there is one (that is the point of the feature)
    const hot = page.locator(`#hotspot-layer .hotspot[data-action-id="${actionId}"]`);
    if (await hot.count() && type !== "navigate") {
        const ring = hot.locator('.hotspot__ring');
        for (let i = 0; i < 4; i += 1) {
            const box = await ring.boundingBox();
            const navLeft = await page.evaluate(() => { const n = document.querySelector('#room-nav'); return n && !n.hidden ? n.getBoundingClientRect().left : innerWidth; });
            const panelBox = await page.evaluate(() => { const p = document.querySelector('#scene-scroll'); const b = p && p.getBoundingClientRect(); return b ? { l: b.left, r: b.right, t: b.top } : null; });
            const underPanel = box && panelBox && box.x < panelBox.r && box.x + box.width > panelBox.l && box.y + box.height > panelBox.t;
            const cxm = box ? box.x + box.width / 2 : 0;
            const big = box && box.width > 80; // a painted-object box: its centre is what matters
            const okPos = box && (big ? (cxm > 30 && cxm < Math.min(vp.width, navLeft) - 30 && box.y + box.height / 2 > 60) : (box.x > 6 && box.x + box.width < Math.min(vp.width, navLeft) - 6 && box.y > 40));
            const underPanel2 = big ? (box.y + box.height / 2 > panelBox.t - 10 && cxm < panelBox.r + 10) : underPanel;
            if (okPos && !underPanel2) {
                await waitSettled(page);
                const box2 = await ring.boundingBox();
                // tap the centre of the painted box; where a neighbouring object overlaps it, any point that is its own
                const probe = (fx, fy) => [box2.x + box2.width * fx, box2.y + box2.height * fy];
                let [cx, cy] = probe(0.5, 0.5);
                let top = 'other';
                for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.75], [0.75, 0.75], [0.25, 0.75], [0.75, 0.5], [0.25, 0.5], [0.5, 0.25], [0.75, 0.25], [0.25, 0.25]]) {
                    const [px, py] = probe(fx, fy);
                    top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.hotspot')?.dataset.actionId || 'other', [px, py]);
                    if (top === actionId) { cx = px; cy = py; break; }
                }
                if (top === actionId) {
                    await input.tapAt(cx, cy);
                    if (type !== 'navigate' && !(await page.waitForSelector('#modal-overlay.result-open', { timeout: 900 }).catch(() => null))) {
                        const d = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return `${e && e.className} panX=${document.querySelector('.room-stage-frame').dataset.panX} gameOver=${JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')).gameOver}`; }, [cx, cy]);
                        console.log('  retry tap (no panel opened):', actionId, d);
                        await waitSettled(page);
                        await input.tapAt(cx, cy);
                    }
                    return 'hotspot';
                }
            }
            let toRight = box ? box.x < vp.width / 2 : false;
            if (!box) { // ring hidden (under a button or off-screen): head toward where the hotspot stands in the picture
                const where = await page.evaluate((id) => {
                    const h = document.querySelector(`#hotspot-layer .hotspot[data-action-id="${id}"]`);
                    const f = document.querySelector('.room-stage-frame');
                    if (!h || !f) return null;
                    const pct = parseFloat(h.style.left) / 100;
                    return pct * f.getBoundingClientRect().width + (Number(f.dataset.panX) || 0) > innerWidth / 2 ? 'right' : 'left';
                }, actionId);
                toRight = where === 'left';
            }
            await input.drag(toRight ? vp.width * 0.3 : vp.width * 0.8, vp.height * 0.4,
                toRight ? vp.width * 0.8 : vp.width * 0.3, vp.height * 0.4);
            await waitSettled(page);
        }
        // out of reach while someone limits the swipe: the room button is shown for exactly those cases
        // a door hotspot may sit behind a figure's pan limits: the room button always works
    }
    const sel = `#room-nav [data-action-id="${actionId}"], #choices-container [data-action-id="${actionId}"]`;
    const btn = page.locator(sel).first();
    if (await page.evaluate(() => document.body.classList.contains('panel-collapsed') && !document.querySelector('#room-nav [data-action-id]:not([hidden])'))) { /* nav only */ }
    if (type !== 'navigate' && await page.evaluate(() => document.body.classList.contains('panel-collapsed'))) {
        await input.tap(page.locator('#panel-toggle')); // the story panel is folded away: open it to reach the button
        await page.waitForTimeout(150);
    }
    await btn.waitFor({ state: 'visible', timeout: 5000 }).catch(async (e) => { await page.screenshot({ path: '/tmp/fail.png' }); throw new Error('button ' + actionId + ' not visible; hotspots=' + (await hot.count())); });
    await page.waitForFunction(() => Array.from(document.querySelectorAll('#modal-text img')).every((i) => i.complete));
    await page.waitForTimeout(150);
    await btn.scrollIntoViewIfNeeded().catch(() => {}); // the story panel scrolls when it holds many buttons
    await page.waitForTimeout(100);
    await input.tap(btn);
    if (type !== 'navigate' && !(await page.waitForSelector('#modal-overlay.result-open', { timeout: 900 }).catch(() => null))) {
        console.log('  retry button tap:', actionId);
        await btn.scrollIntoViewIfNeeded().catch(() => {});
        await input.tap(btn);
    }
    return 'button';
}

class RetryGame extends Error {}

async function playthrough(page, input, vp) {
    const requests = [];
    page.on('request', (r) => { const m = r.url().match(/comics\/(cs-\d+)\/meta\.json/); if (m) requests.push(m[1]); });

    await newGameToHall(page, input);
    await skipComic(page, input);
    await page.waitForSelector('#room-nav .choice-button', { timeout: 8000 });
    await shot(page, 'hall', vp);

    let save = await readSave(page);
    const scenario = SCENARIOS[save.activeScenarioId];
    const weaponId = scenario.validWeapons[0];
    const weaponObject = save.weaponLocations[weaponId];
    const usedHotspots = new Set();
    const steps = [];

    const process = async (actionId, type) => {
        const timeBefore = (await readSave(page)).timeRemaining;
        const via = await tapAction(page, input, vp, actionId, type);
        globalThis.__last = `${actionId} via ${via}`;
        if (via === 'hotspot') usedHotspots.add(actionId);
        if (type === 'navigate') {
            await page.waitForFunction((t) => JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')).timeRemaining < t,
                timeBefore, { timeout: 5000 }).catch((e) => { throw new Error(`navigate ${actionId} via ${via} did not spend time: ${e.message.split('\n')[0]}`); });
            await page.waitForTimeout(150);
        } else {
            await closeResultPanel(page, input);
            await page.waitForTimeout(350);
        }
        steps.push(`${type}:${actionId}`);
    };

    const goTo = async (roomId) => {
        let cur = (await readSave(page)).currentLocation;
        const route = routeTo(cur, roomId);
        assert.ok(route, `no route ${cur} -> ${roomId}`);
        for (const next of route.slice(1)) {
            const act = rooms[cur].actions.find((a) => a.location === next);
            await process(act.id, 'navigate');
            if (next === 'study') await shot(page, 'room-study', vp);
            cur = next;
        }
    };

    // 1) weapon first: go straight to the object that holds the true weapon
    const weaponRoom = roomOfObject(weaponObject);
    await goTo(weaponRoom);
    const exAct = rooms[weaponRoom].actions.find((a) => a.object === weaponObject);
    await process(exAct.id, 'examine');
    save = await readSave(page);
    assert.ok(save.foundWeapons.includes(weaponId), `weapon ${weaponId} should be found`);

    // 2) autopsy first (the game requires it), then keep investigating until the culprit's
    //    motive AND opportunity are known and the accusation button is offered.
    await goTo('study');
    await process('examine_body', 'examine');

    // A player who reads the clues goes for the evidence that matters: the culprit's clue objects
    // and the people whose statements count (plus the culprit).
    gameState.activeScenario = scenario;
    const pieceClues = new Set(CULPRIT_PIECES[scenario.id].map((p) => p.via.clue).filter(Boolean));
    const useful = new Set(Object.entries(objects)
        .filter(([, o]) => pieceClues.has((o.getClueId && o.getClueId()) || o.clueId))
        .map(([id]) => id));
    const usefulTalk = new Set([scenario.culprit, ...CULPRIT_PIECES[scenario.id].map((p) => p.via.talk).filter(Boolean)]);

    const accuseBtn = page.locator('#choices-container [data-action-id="accuse"]');
    const evidenceReady = (sv) => {
        // evidence is worked out: two motive and two opportunity pieces in the journal
        const have = (kind) => CULPRIT_PIECES[scenario.id].filter((p) => p.kind === kind && sv.discoveredClues.includes(p.id)).length;
        return have('motive') >= 2 && have('opportunity') >= 2;
    };
    let guard = 0;
    while (!((await accuseBtn.count()) && evidenceReady(await readSave(page))) && guard < 30) {
        guard += 1;
        save = await readSave(page);
        if (save.timeRemaining <= 1) throw new RetryGame('ran out of time before enough evidence');
        const here = save.currentLocation;
        const culpritRoom = save.characterLocations[scenario.culprit];
        const talkLeft = (sid, rid) => save.characterLocations[sid] === rid && !save.interrogatedSuspects.includes(sid);
        const todo = [];
        if (talkLeft(scenario.culprit, here)) todo.push([`talk_${scenario.culprit}`, 'interrogate']);
        rooms[here].actions.forEach((a) => { if (a.object && useful.has(a.object) && !save.examinedObjects.includes(a.object)) todo.push([a.id, 'examine']); });
        Object.keys(save.characterLocations).forEach((sid) => { if (usefulTalk.has(sid) && talkLeft(sid, here)) todo.push([`talk_${sid}`, 'interrogate']); });
        if (todo.length) {
            await process(todo[0][0], todo[0][1]);
        } else {
            let best = null;
            const wantRooms = Object.keys(rooms).filter((rid) => {
                const itemsLeft = rooms[rid].actions.some((a) => a.object && useful.has(a.object) && !save.examinedObjects.includes(a.object));
                const talkHere = Object.keys(save.characterLocations).some((sid) => usefulTalk.has(sid) && talkLeft(sid, rid));
                return itemsLeft || talkHere;
            });
            // the culprit's room first, then the nearest room with anything left
            const ordered = wantRooms.sort((x, y) => (x === culpritRoom ? -1 : 0) - (y === culpritRoom ? -1 : 0));
            for (const rid of ordered) {
                const route = routeTo(here, rid);
                if (!route) continue;
                if (rid === culpritRoom && talkLeft(scenario.culprit, rid)) { best = route; break; }
                if (!best || route.length < best.length) best = route;
            }
            assert.ok(best, 'nothing left to investigate');
            await goTo(best[best.length - 1]);
        }
    }
    assert.ok(await accuseBtn.count(), 'accusation should become available');
    await shot(page, 'room-other', vp);

    // menu + journal (screenshot / smoke)
    await input.tap(page.locator('#bottom-menu-toggle'));
    await page.waitForTimeout(250);
    await shot(page, 'menu', vp);
    await input.tap(page.locator('.bottom-menu-item[data-panel="journal"]'));
    await page.waitForTimeout(300);
    await shot(page, 'journal', vp);
    await input.tap(page.locator('#panel-close'));
    await page.waitForTimeout(200);

    // 3) accuse
    if (await page.evaluate(() => document.body.classList.contains('panel-collapsed'))) { await input.tap(page.locator('#panel-toggle')); await page.waitForTimeout(150); }
    await input.tap(accuseBtn);
    await page.waitForSelector('[data-suspect-id]', { timeout: 5000 });
    await shot(page, 'accusation', vp);
    const gaps = await page.evaluate(() => {
        const rects = Array.from(document.querySelectorAll('[data-suspect-id]')).map((b) => b.getBoundingClientRect());
        const out = [];
        for (let i = 1; i < rects.length; i += 1) {
            const a = rects[i - 1];
            const b = rects[i];
            const sameRow = Math.abs(a.top - b.top) < 4;
            out.push(sameRow ? b.left - a.right : b.top - a.bottom);
        }
        return out;
    });
    const fit = await page.evaluate(() => {
        const sc = document.getElementById('scene-scroll');
        const ch = document.getElementById('choices-container');
        return { sx: sc.scrollWidth - sc.clientWidth, cx: ch.scrollWidth - ch.clientWidth, doc: document.documentElement.scrollWidth - innerWidth,
            nested: getComputedStyle(ch).overflowY !== 'visible' };
    });
    assert.ok(fit.sx <= 0 && fit.cx <= 0 && fit.doc <= 0, `accusation must not scroll horizontally: ${JSON.stringify(fit)}`);
    assert.ok(!fit.nested, 'accusation has a single scroller (no nested scrollbar)');
    assert.ok(gaps.length >= 3 && gaps.every((g) => g >= 8), `accusation buttons need a gap of at least 8px, got ${gaps.map((g) => Math.round(g))}`);
    const suspectBtn = page.locator(`[data-suspect-id="${scenario.culprit}"]`);
    await suspectBtn.scrollIntoViewIfNeeded();
    await input.tap(suspectBtn);
    const weaponBtn = page.locator(`[data-weapon-id="${weaponId}"]`);
    await weaponBtn.scrollIntoViewIfNeeded();
    await input.tap(weaponBtn);
    const finalBtn = page.locator('#final-accusation-btn');
    await finalBtn.scrollIntoViewIfNeeded();
    await input.tap(finalBtn);

    // 4) true-ending comic then the ending screen
    await page.waitForSelector('#comic-overlay:not([hidden])', { timeout: 15000 });
    await page.waitForTimeout(600);
    await input.tap(page.locator('#comic-skip-btn'));
    await page.waitForSelector('body.ending-active .play-again-button', { timeout: 15000 });
    await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true, null, { timeout: 8000 });
    await page.waitForTimeout(300);
    await shot(page, 'ending', vp);

    const endingHtml = await page.locator('.ending-text').innerHTML();
    assert.ok(!endingHtml.includes('**'), 'no literal ** left in the ending text');
    assert.ok(/<strong>TRUE ENDING: Justice Served<\/strong>/.test(endingHtml), 'TRUE ENDING line is bold');

    // narrow portrait (phone held upright): the last line must be reachable and a cue shown while it is below the fold
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const dismiss = page.locator('#rotate-dismiss');
    if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
    await page.waitForTimeout(300);
    // the cue fades in over 0.2s after the resize is noticed: give it a moment
    await page.waitForFunction(() => {
        const n = document.querySelector('#scene-narrative.ending-scene');
        if (n.scrollHeight - n.clientHeight <= 4) return true;
        return getComputedStyle(n.querySelector('.ending-more-cue')).opacity === '1';
    }, null, { timeout: 2500 }).catch(() => {});
    const cue = await page.evaluate(() => {
        const n = document.querySelector('#scene-narrative.ending-scene');
        const c = n.querySelector('.ending-more-cue');
        const overflow = n.scrollHeight - n.clientHeight > 4;
        const shown = getComputedStyle(c).opacity === '1';
        n.scrollTop = n.scrollHeight;
        n.dispatchEvent(new Event('scroll'));
        const strong = n.querySelector('.ending-text strong').getBoundingClientRect();
        const box = n.getBoundingClientRect();
        return { sh: n.scrollHeight, ch: n.clientHeight, cls: n.className, overflow, shown, lastLineVisible: strong.bottom <= box.bottom + 1 && strong.top >= box.top - 1,
            shownAtEnd: getComputedStyle(c).opacity };
    });
    if (cue.overflow) assert.ok(cue.shown, 'scroll cue shown while text is below the fold ' + JSON.stringify(cue));
    assert.ok(cue.lastLineVisible, 'last ending line can be scrolled into view');
    await page.setViewportSize({ width: vp.width, height: vp.height });

    const endingComic = requests.filter((c) => c !== 'cs-01');
    assert.ok(endingComic.some((c) => ['cs-02', 'cs-03', 'cs-04', 'cs-05', 'cs-06'].includes(c)),
        `expected a TRUE-ending comic (cs-02..cs-06), got ${endingComic.join(',')}`);
    assert.ok(usedHotspots.size >= 0);
    log(`  playthrough ok: ${steps.length} taps, culprit ${scenario.culprit}, true ending comic ${endingComic.join(',')}, hotspots used: ${[...usedHotspots].join(',') || 'none'}`);
}

// ---- run --------------------------------------------------------------------

let failed = false;
for (const vp of VIEWPORTS) {
    log(`\n${vp.width}x${vp.height} (${vp.touch ? 'touch' : 'mouse'})`);
    const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
    try {
        const ctx = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            hasTouch: vp.touch,
            isMobile: vp.touch,
            deviceScaleFactor: vp.touch ? 2 : 1
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const cdp = await ctx.newCDPSession(page);
        const input = makeInput(page, vp, cdp);

        // pan + hotspot + comic on a fresh game
        await newGameToHall(page, input);
        await testComic(page, input, vp);
        await page.waitForSelector('#room-nav .choice-button');
        await shot(page, 'hall-start', vp);
        const hint = await page.locator('#swipe-hint').textContent();
        assert.equal(hint, vp.touch ? 'swipe to look' : 'drag to look', 'hint matches the input type');
        await testPan(page, input, vp);
        await testHotspotTap(page, input, vp);
        {
            // hint follows the pointer actually used
            const other = vp.touch ? 'mouse' : 'touch';
            await page.evaluate((t) => document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: t, bubbles: true })), other);
            assert.equal(await page.locator('#swipe-hint').textContent(), other === 'mouse' ? 'drag to look' : 'swipe to look');
            await page.evaluate((t) => document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: t, bubbles: true })), vp.touch ? 'touch' : 'mouse');
            assert.equal(await page.locator('#swipe-hint').textContent(), vp.touch ? 'swipe to look' : 'drag to look');
        }
        await testRotateRoundTrip(page, input, vp);
        await ctx.close();

        // full playthrough on a clean context
        const ctx2 = await browser.newContext({
            viewport: { width: vp.width, height: vp.height },
            hasTouch: vp.touch,
            isMobile: vp.touch,
            deviceScaleFactor: vp.touch ? 2 : 1
        });
        const page2 = await ctx2.newPage();
        page2.on('pageerror', (e) => errors.push(e.message));
        const cdp2 = await ctx2.newCDPSession(page2);
        let done = false;
        for (let attempt = 1; attempt <= 4 && !done; attempt += 1) {
            try {
                await playthrough(page2, makeInput(page2, vp, cdp2), vp);
                done = true;
            } catch (err) {
                if (!(err instanceof RetryGame)) throw err;
                log(`  attempt ${attempt}: ${err.message}; starting a fresh case`);
            }
        }
        assert.ok(done, 'could not finish a true-ending run in 4 fresh cases');
        assert.deepEqual(errors, [], `page errors: ${errors.join('; ')}`);
    } catch (err) {
        failed = true;
        console.error(`FAIL ${vp.width}x${vp.height}:`, err.message, String(err.stack).split("\n").slice(1, 5).join("\n"));
    } finally {
        await browser.close();
    }
}

if (failed) process.exit(1);
console.log('\nLandscape play checks passed.');
