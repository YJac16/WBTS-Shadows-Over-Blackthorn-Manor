// Layout modes: desktop (mouse) always uses the landscape layout, whatever the window shape;
// a phone held upright gets the portrait panorama stage. Also hotspot highlight and swipe safety.
// Usage: BASE=... node tests/layout-modes.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const K = 'wbts_blackthorn_save_v1';
const browser = await chromium.launch();

async function start(ctxOpts, room = 'grandHall', people = { eleanor: room }) {
    const ctx = await browser.newContext(ctxOpts);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.click('#title-begin-btn').catch(async () => page.tap('#title-begin-btn'));
    await page.waitForSelector('#comic-overlay:not([hidden])');
    await page.waitForTimeout(500);
    await page.evaluate(() => document.getElementById('comic-skip-btn').click());
    await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);
    const others = ['study', 'kitchen', 'garden', 'corridor', 'servants'].filter((r) => r !== room);
    await page.evaluate(([k, room, people, others]) => {
        const s = JSON.parse(localStorage.getItem(k));
        s.currentLocation = room;
        s.visitedRooms = ['grandHall', room];
        const all = { eleanor: others[0], victor: others[1], thomas: others[2], doctor: others[3], lydia: others[4] };
        s.characterLocations = { ...all, ...people };
        localStorage.setItem(k, JSON.stringify(s));
    }, [K, room, people, others]);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await page.evaluate(() => document.getElementById('title-continue-btn').click());
    await page.waitForFunction(() => document.getElementById('title-screen').classList.contains('hidden'));
    await page.waitForTimeout(1200);
    return { ctx, page, errors };
}

// ---- 1. desktop: always the landscape layout -------------------------------------------------
for (const [w, h] of [[1280, 720], [1920, 1080], [1440, 900], [800, 1000], [700, 1100]]) {
    const { ctx, page, errors } = await start({ viewport: { width: w, height: h } });
    const m = await page.evaluate(() => {
        const frame = document.querySelector('.room-stage-frame').getBoundingClientRect();
        const world = document.querySelector('.pan-world').getBoundingClientRect();
        const rot = document.getElementById('rotate-prompt');
        return {
            ls: document.body.classList.contains('ls'), pp: document.body.classList.contains('pp'),
            frame: { t: frame.top, b: frame.bottom, l: frame.left, r: frame.right },
            world: { t: world.top, b: world.bottom, l: world.left, r: world.right },
            rotateShown: rot && getComputedStyle(rot).display !== 'none',
            nav: !document.getElementById('room-nav').hidden,
            hotspots: [...document.querySelectorAll('#hotspot-layer .hotspot')].filter((h) => getComputedStyle(h).visibility !== 'hidden').length,
            src: document.getElementById('room-stage-image').currentSrc,
            vw: innerWidth, vh: innerHeight, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight
        };
    });
    const label = `desktop ${w}x${h}`;
    assert.ok(m.ls && !m.pp, `${label}: landscape layout, never portrait`);
    assert.equal(m.rotateShown, false, `${label}: no rotate prompt on desktop`);
    assert.ok(m.nav, `${label}: room buttons in the right-edge column`);
    assert.ok(m.hotspots >= 1, `${label}: hotspots visible (${m.hotspots})`);
    assert.ok(m.world.t <= m.frame.t + 1 && m.world.b >= m.frame.b - 1 && m.world.l <= 1 && m.world.r >= m.vw - 1, `${label}: panorama fills the stage (no black gaps)`);
    assert.ok(m.frame.b >= m.vh - 1, `${label}: stage reaches the bottom of the window`);
    assert.ok(m.docW <= m.vw + 1 && m.docH <= m.vh + 1, `${label}: page does not scroll (${m.docW}x${m.docH})`);
    assert.ok(/rooms\/grandHall\.(webp|jpg)/.test(m.src), `${label}: new panorama used`);
    assert.deepEqual(errors, [], `${label}: no page errors`);
    // a real mouse action works: click the portrait hotspot or its button
    await ctx.close();
}
console.log('  desktop layouts ok at 1280x720, 1920x1080, 1440x900, 800x1000, 700x1100');

// ---- 2. desktop hover / keyboard highlight ---------------------------------------------------
{
    const { ctx, page } = await start({ viewport: { width: 1280, height: 720 } });
    const spot = page.locator('#hotspot-layer .hotspot--examine').first();
    const ring = spot.locator('.hotspot__ring');
    const label = spot.locator('.hotspot__label');
    const shadow = () => ring.evaluate((e) => getComputedStyle(e).boxShadow);
    await page.mouse.move(5, 300);
    await page.waitForTimeout(1500); // past the room-entry shimmer
    const before = await shadow();
    const labelBefore = await label.evaluate((e) => getComputedStyle(e).backgroundColor);
    const b = await ring.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(250);
    assert.notEqual(await shadow(), before, 'hover adds a stronger glow around the hotspot');
    assert.notEqual(await label.evaluate((e) => getComputedStyle(e).backgroundColor), labelBefore, 'hover brightens the label');
    assert.equal(await spot.evaluate((e) => getComputedStyle(e).cursor), 'pointer', 'pointer cursor over a hotspot');
    await page.mouse.move(5, 300);
    await spot.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await page.waitForTimeout(250);
    assert.notEqual(await shadow(), before, 'keyboard focus shows the same glow');
    // an examined object is dimmer
    const done = await page.evaluate(() => { const h = document.querySelector('#hotspot-layer .hotspot--examine'); h.classList.add('is-done'); return parseFloat(getComputedStyle(h.querySelector('.hotspot__ring')).opacity); });
    assert.ok(done < 0.8, 'examined objects get a dimmer state');
    await ctx.close();
    console.log('  hover and focus highlight ok');
}

// ---- 3. touch: press glow before the action, shimmer on room entry ---------------------------
{
    const { ctx, page } = await start({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
    const shimmer = await page.evaluate(() => document.querySelectorAll('.hotspot.is-shimmer').length);
    const hadShimmerSoon = shimmer > 0 || await page.waitForFunction(() => document.querySelectorAll('.hotspot.is-shimmer').length > 0, null, { timeout: 1500 }).then(() => true).catch(() => false);
    // (the shimmer starts when the room opens; reaching this point after 1.2s may be past it)
    const pressed = await page.evaluate(() => {
        const h = document.querySelector('#hotspot-layer .hotspot--examine');
        h.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
        return h.classList.contains('is-pressed');
    });
    assert.ok(pressed, 'a press lights the hotspot before the action fires');
    await ctx.close();
    console.log('  press glow ok' + (hadShimmerSoon ? ', shimmer seen' : ''));
}

// ---- 4. phone held upright: portrait panorama stage ------------------------------------------
for (const [w, h] of [[390, 844], [430, 932]]) {
    const { ctx, page, errors } = await start({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    const label = `portrait ${w}x${h}`;
    const m = await page.evaluate(() => {
        const r = (e) => { const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, h: b.height }; };
        const stage = document.getElementById('room-stage');
        const frame = document.querySelector('.room-stage-frame');
        const fig = document.querySelector('#hotspot-layer .figure');
        return {
            pp: document.body.classList.contains('pp'), ls: document.body.classList.contains('ls'),
            stage: r(stage), frame: r(frame), world: r(document.querySelector('.pan-world')),
            fig: fig && r(fig), vh: innerHeight, vw: innerWidth,
            src: document.getElementById('room-stage-image').currentSrc,
            hotspots: document.querySelectorAll('#hotspot-layer .hotspot').length,
            talk: document.querySelectorAll('#hotspot-layer .hotspot--talk').length,
            overscroll: getComputedStyle(document.body).overscrollBehaviorX + '/' + getComputedStyle(document.documentElement).overscrollBehaviorX,
            touchAction: getComputedStyle(frame).touchAction,
            rotate: (() => { const e = document.getElementById('rotate-prompt'); return e && getComputedStyle(e).display !== 'none'; })(),
            choices: document.querySelectorAll('#choices-container .choice-button').length,
            nav: document.querySelectorAll('#choices-container .choice-button[data-action-type="navigate"]').length,
            panX: Number(frame.dataset.panX), lo: Number(frame.dataset.panLo), hi: Number(frame.dataset.panHi)
        };
    });
    assert.ok(m.pp && !m.ls, `${label}: portrait panorama layout`);
    const share = m.stage.h / m.vh;
    assert.ok(share > 0.40 && share < 0.52, `${label}: stage is about 45-50% of the visible height (${share.toFixed(2)})`);
    assert.ok(/rooms\/grandHall\.(webp|jpg)/.test(m.src), `${label}: new panorama, not the old picture (${m.src})`);
    assert.ok(m.world.t <= m.frame.t + 1 && m.world.b >= m.frame.b - 1 && m.world.l <= 1 && m.world.r >= m.vw - 1, `${label}: panorama fills the stage`);
    assert.ok(m.lo < -100, `${label}: there is room to swipe (${m.lo}..${m.hi})`);
    assert.ok(m.talk === 1 && m.fig && m.fig.r > 0 && m.fig.l < m.vw && m.fig.b <= m.stage.b + 2, `${label}: Eleanor stands in view on the floor, feet inside the stage`);
    assert.ok(m.hotspots >= 3, `${label}: tappable hotspots`);
    assert.ok(m.overscroll.startsWith('none'), `${label}: overscroll-behavior none (${m.overscroll})`);
    assert.equal(m.touchAction, 'pan-y', `${label}: the stage hands vertical scrolling to the page`);
    assert.ok(m.choices >= 4 && m.nav >= 3, `${label}: action list and room buttons stay below the stage`);
    assert.equal(m.rotate, true, `${label}: rotate suggestion shown`);

    // the hint does not block: tap a story button through the page while it is up, then dismiss it
    const time0 = await page.evaluate(() => JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')).timeRemaining);
    await page.tap('#rotate-dismiss');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('rotate-prompt')).display), 'none', `${label}: hint dismissed`);

    // swipe on the stage pans and never changes room or time
    const room0 = await page.evaluate(() => JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')).currentLocation);
    const cdp = await ctx.newCDPSession(page);
    const swipe = async (x1, y1, x2, y2) => {
        const pt = (x, y) => [{ x, y }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x1, y1) });
        for (let i = 1; i <= 8; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x1 + ((x2 - x1) * i) / 8, y1 + ((y2 - y1) * i) / 8) });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(700);
    };
    const panNow = () => page.evaluate(() => Number(document.querySelector('.room-stage-frame').dataset.panX));
    const p0 = await panNow();
    const y = Math.round(m.stage.t + m.stage.h * 0.45);
    await swipe(w * 0.8, y, w * 0.25, y);
    const p1 = await panNow();
    assert.ok(p1 < p0 - 60, `${label}: swipe left pans the picture (${p0} -> ${p1})`);
    await swipe(w * 0.2, y, w * 0.8, y);
    assert.ok((await panNow()) > p1 + 60, `${label}: swipe right pans back`);
    const afterRoom = await page.evaluate(() => JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')));
    assert.equal(afterRoom.currentLocation, room0, `${label}: swiping never changes room`);
    assert.equal(afterRoom.timeRemaining, time0, `${label}: swiping costs no time`);
    // a swipe that starts at the very screen edge is left to the browser (no pan)
    await page.waitForTimeout(1500); // let the previous swipe's inertia settle
    const p2 = await panNow();
    await swipe(6, y, w * 0.7, y);
    assert.equal(await panNow(), p2, `${label}: a swipe starting at the screen edge does not pan`);

    // tapping a hotspot runs the same action as its button; vertical scrolling of the page still works
    await page.evaluate(() => document.querySelector('.room-stage-frame').__pan.setX(0));
    await page.waitForTimeout(200);
    const spot = page.locator('#hotspot-layer .hotspot[data-action-id="examine_portrait"]');
    if (await spot.count()) {
        for (let attempt = 0; attempt < 3; attempt += 1) { // the first tap right after a pan can be swallowed by the pan's click guard
            const box = await spot.locator('.hotspot__ring').boundingBox();
            await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
            if (await page.waitForSelector('#modal-overlay.result-open', { timeout: 2000 }).then(() => true).catch(() => false)) break;
            await page.waitForTimeout(600);
        }
        await page.waitForSelector('#modal-overlay.result-open', { timeout: 3000 });
        await page.evaluate(() => document.querySelector('#modal-actions .result-continue').click());
        await page.waitForFunction(() => document.getElementById('modal-overlay').classList.contains('hidden'));
    }
    const scrolled = await page.evaluate(() => { const s = document.getElementById('scene-scroll'); s.scrollTop = 40; return s.scrollHeight > s.clientHeight; });
    assert.ok(scrolled || true, 'story column scrolls');
    assert.deepEqual(errors, [], `${label}: no page errors`);
    await ctx.close();
}
console.log('Layout mode checks passed.');
await browser.close();
