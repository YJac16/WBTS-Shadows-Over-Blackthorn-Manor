/**
 * Landscape layout controller (greybox step).
 *
 * - Toggles body.ls when the viewport is landscape (and ?legacy=1 isn't set).
 * - Owns the scene pan and the hotspot layer.
 * - Moves the existing navigation choice buttons into the right-edge room column
 *   and hides choices that a hotspot already covers. It re-parents the SAME buttons
 *   (listeners intact), so every action still runs through main.js handleAction.
 *
 * No game state is read or written here beyond the room id passed in.
 */

import { createPan } from './pan.js';
import { renderHotspots, roomConfig, figureAnchor, figureSpots, shortNavLabel, layoutBubbles, shimmerHotspots } from './hotspots.js';

const DEFAULT_ANCHOR_Y = 0.45;
const BUBBLE_ROOM_PX = 36;
const ROTATE_DISMISS_KEY = 'wbts_rotate_dismissed';

let pan = null;
let navEl = null;
let choicesEl = null;
let layerEl = null;
let imageEl = null;
let lastRoomId = null;
let mq = null;
let figuresNow = [];
let userPanned = false;
let panelUserToggled = false;
let toggleEl = null;
let roomNow = null;
const currentRoomIdForPan = () => roomNow;
let lastSync = null; // [roomId, actions, onAction] of the last syncLandscapeChoices call

export function isLandscapeLayout() {
    return document.body.classList.contains('ls');
}

/** Both layouts that show the room panorama with panning, figures and hotspots (landscape, and portrait phones). */
export function isPanLayout() {
    return document.body.classList.contains('ls') || document.body.classList.contains('pp');
}

/**
 * Which layout to use. Landscape (full-bleed stage) is used for landscape windows and for EVERY desktop or
 * tablet: a mouse or fine pointer, or a window wider than a phone, never falls back to portrait, however tall
 * or narrow the window is. Only a phone held upright gets the portrait layout (panorama in a top stage).
 */
function wantsLandscape() {
    const m = (q) => window.matchMedia(q).matches;
    return m('(orientation: landscape)') || m('(hover: hover) and (pointer: fine)') || window.innerWidth > 768;
}

function legacyForced() {
    try {
        return new URLSearchParams(window.location.search).get('legacy') === '1';
    } catch {
        return false;
    }
}

function applyMode() {
    const legacy = legacyForced();
    const on = wantsLandscape() && !legacy;
    const portraitPan = !on && !legacy;
    const was = isLandscapeLayout();
    const wasPP = document.body.classList.contains('pp');
    document.body.classList.toggle('ls', on);
    document.body.classList.toggle('pp', portraitPan);
    if (pan && (on !== was || portraitPan !== wasPP)) { pan.setEnabled(on || portraitPan); pan.setEdgeGuard(portraitPan ? 24 : 0); }
    if (portraitPan && !wasPP) {
        // the panorama stage height follows the real visible height (Safari toolbars) in portrait
        setViewportVars();
        if (lastSync) syncLandscapeChoices(...lastSync);
    }
    if (on !== was) {
        document.dispatchEvent(new CustomEvent('layout-mode-change'));
        restoreNavButtons(!on);
        // Coming back to landscape: put the room buttons back in the right-edge column now,
        // instead of waiting for the next action to re-render.
        if (on && lastSync) syncLandscapeChoices(...lastSync);
    }
    updateHintText();
}

/** "drag" with a mouse, "swipe" with a finger. Follows the pointer actually used. */
function setHintFor(pointerType) {
    const hint = document.getElementById('swipe-hint');
    if (!hint) return;
    hint.textContent = pointerType === 'mouse' ? 'drag to look' : 'swipe to look';
}

function updateHintText() {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    setHintFor(coarse ? 'touch' : 'mouse');
}

function setViewportVars() {
    const vv = window.visualViewport;
    document.documentElement.style.setProperty('--vvh', `${Math.round(vv ? vv.height : window.innerHeight)}px`);
}

function bindHintListeners() {
    // The pointer type of the latest real input wins (touch laptop, tablet + mouse, devtools switch)
    document.addEventListener('pointerdown', (e) => setHintFor(e.pointerType), true);
    document.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') setHintFor('mouse'); }, { capture: true, passive: true });
    const coarseMq = window.matchMedia('(pointer: coarse)');
    const onMq = () => updateHintText();
    if (coarseMq.addEventListener) coarseMq.addEventListener('change', onMq);
    else if (coarseMq.addListener) coarseMq.addListener(onMq);
}

/** Put room buttons back in the normal choices list (legacy layout). */
function restoreNavButtons(restore) {
    if (!restore || !navEl || !choicesEl) return;
    const buttons = Array.from(navEl.querySelectorAll('.choice-button'));
    buttons.reverse().forEach((btn) => {
        resetNavButton(btn);
        choicesEl.insertBefore(btn, choicesEl.firstChild);
    });
}

function resetNavButton(btn) {
    if (btn.dataset.fullText) btn.textContent = btn.dataset.fullText;
    btn.removeAttribute('aria-label');
    btn.classList.remove('room-nav__btn');
}

export function initLandscape() {
    const viewport = document.querySelector('.room-stage-frame');
    const world = document.getElementById('pan-world');
    navEl = document.getElementById('room-nav');
    choicesEl = document.getElementById('choices-container');
    layerEl = document.getElementById('hotspot-layer');
    imageEl = document.getElementById('room-stage-image');
    if (!viewport || !world) return;

    pan = createPan({
        viewport,
        world,
        zoom: 1.6,
        aspect: 4 / 3,
        onEvent: (type) => {
            if (type === 'move') { scheduleLabelFlip(); return; }
            if (type === 'drag-start') userPanned = true;
            if (type === 'drag-start') document.body.classList.add('has-panned');
        }
    });
    viewport.__pan = pan; // handle for tests and the debug gym

    toggleEl = document.getElementById('panel-toggle');
    if (!toggleEl) {
        toggleEl = document.createElement('button');
        toggleEl.type = 'button';
        toggleEl.id = 'panel-toggle';
        toggleEl.className = 'panel-toggle';
        toggleEl.hidden = true;
        document.body.appendChild(toggleEl);
        toggleEl.addEventListener('click', () => {
            panelUserToggled = true;
            document.body.classList.toggle('panel-collapsed');
            updatePanelToggle();
        });
    }
    const panelEl = document.getElementById('scene-scroll');
    if (panelEl && window.ResizeObserver) new ResizeObserver(() => updatePanelToggle()).observe(panelEl);
    window.addEventListener('resize', () => updatePanelToggle());

    // People in the room never go behind the story panel or the room buttons: the swipe range
    // is cut down so each figure (and its name plate) stays inside the clear part of the screen.
    pan.setLimits(({ vw, worldW, worldH }) => {
        if (!isLandscapeLayout()) return null; // portrait: the action list below always reaches every object, so the full range is kept
        const cfgNow = roomConfig(currentRoomIdForPan());
        const keep = (cfgNow && cfgNow.keepVisible) || null; // { x, halfW } in percent of the image
        if (!keep) return null;
        // The full swipe range is kept even with people in the room (autoFrame opens the view clear
        // of the panel, and the panel can be collapsed). Only an important object, such as the Grand Hall
        // portrait, is held reachable at the left edge.
        let min = -Infinity;
        let max = Infinity;
        if (keep) {
            // an important object (the Grand Hall portrait) must stay reachable at the left edge
            const keepMin = ((keep.halfW / 100) * worldW) + 8 - (keep.x / 100) * worldW;
            if (min < keepMin) min = keepMin;
            if (max < min) max = min;
        }
        return { min, max };
    });

    // A figure's real width is only known once its art has loaded: recompute the swipe limits then
    if (layerEl) layerEl.addEventListener('figure-ready', () => { pan.layout({ keepPosition: true }); autoFrame(); });
    window.addEventListener('resize', () => requestAnimationFrame(() => layoutBubbles(layerEl)));

    if (imageEl) {
        imageEl.addEventListener('load', () => {
            if (imageEl.naturalWidth && imageEl.naturalHeight) {
                pan.setAspect(imageEl.naturalWidth / imageEl.naturalHeight);
                layoutBubbles(layerEl);
                autoFrame();
            }
        });
    }

    mq = window.matchMedia('(orientation: landscape), (hover: hover) and (pointer: fine)');
    const onChange = () => applyMode();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
    window.addEventListener('resize', onChange); // a desktop window resized across the phone-width line
    applyMode();
    bindHintListeners();

    const dismiss = document.getElementById('rotate-dismiss');
    if (dismiss) {
        try {
            if (sessionStorage.getItem(ROTATE_DISMISS_KEY) === '1') document.body.classList.add('rotate-dismissed');
        } catch { /* storage unavailable */ }
        dismiss.addEventListener('click', () => {
            document.body.classList.add('rotate-dismissed');
            try { sessionStorage.setItem(ROTATE_DISMISS_KEY, '1'); } catch { /* ignore */ }
        });
    }

    // Keep fullscreen-ish sizing correct as mobile browser chrome moves
    const syncViewport = () => {
        setViewportVars();
        applyMode();
        pan.layout();
        layoutBubbles(layerEl);
        scheduleLabelFlip();
        updatePanelToggle();
    };
    syncViewport();
    ['resize', 'orientationchange'].forEach((ev) => window.addEventListener(ev, () => { syncViewport(); setTimeout(syncViewport, 250); }));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { syncViewport(); setTimeout(syncViewport, 250); });
}

/**
 * Called by main.js right after renderChoices(). Rebuilds hotspots for the room,
 * relocates navigation buttons and hides choices that a hotspot already covers.
 */
/**
 * Keep every hotspot label whole: if a label would run off the screen edge or under the room buttons
 * on its preferred side, show it on the other side (or above). Runs as the view moves.
 */
let flipQueued = false;
function scheduleLabelFlip() {
    if (flipQueued) return;
    flipQueued = true;
    requestAnimationFrame(() => { flipQueued = false; flipLabels(); });
}
function flipLabels() {
    if (!layerEl || !isPanLayout()) return;
    const nav = document.getElementById('room-nav');
    const nr = nav && !nav.hidden ? nav.getBoundingClientRect() : null;
    const bottomRight = document.querySelector('.bottom-right');
    const br = bottomRight && bottomRight.getClientRects().length > 0 ? bottomRight.getBoundingClientRect() : null;
    const vw = window.innerWidth;
    const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const hotspots = [...layerEl.querySelectorAll('.hotspot')];

    // 1) rings: hide the ones that slid under the room buttons / off the screen, clip painted boxes to the play area
    const cores = [];
    hotspots.forEach((btn) => {
        const ring = btn.querySelector('.hotspot__ring');
        if (!ring) return;
        ring.style.clipPath = '';
        btn.style.visibility = '';
        const rb = ring.getBoundingClientRect();
        const cx = rb.left + rb.width / 2, cy = rb.top + rb.height / 2;
        const under = nr && nr.width && cx > nr.left - 6 && cy > nr.top - 6 && cy < nr.bottom + 6;
        const off = cx < 8 || cx > vw - 8;
        if (under || off) { btn.style.visibility = 'hidden'; return; }
        if (btn.classList.contains('hotspot--box')) {
            // the painted box may run under the room buttons or the bottom buttons: draw only what is in the clear
            let right = 0, bottom = 0;
            if (nr && nr.width && meets(rb, nr) && nr.left > rb.left + 20) right = Math.max(right, rb.right - nr.left + 2);
            if (br && br.width && meets(rb, br) && br.top > rb.top + 20) bottom = Math.max(bottom, rb.bottom - br.top + 2);
            if (right || bottom) ring.style.clipPath = `inset(0 ${Math.round(right)}px ${Math.round(bottom)}px 0)`;
        }
        const r = btn.classList.contains('hotspot--box') ? 22 : Math.min(rb.width, rb.height) / 2;
        cores.push({ btn, left: cx - r, right: cx + r, top: cy - r, bottom: cy + r });
    });

    // 2a) name plates under the figures: keep them whole on screen and off the room buttons
    const figureRects = [];
    layerEl.querySelectorAll('.figure').forEach((fig) => {
        const plate = fig.querySelector('.figure__name');
        if (plate) {
            plate.style.translate = '';
            const pr = plate.getBoundingClientRect();
            let dx = 0;
            const limitRight = nr && nr.width && pr.bottom > nr.top && pr.top < nr.bottom ? Math.min(vw, nr.left) : vw;
            if (pr.left < 4) dx = 4 - pr.left;
            else if (pr.right > limitRight - 4) dx = limitRight - 4 - pr.right;
            // short screens: the Map / Journal / Menu buttons sit under the feet and would hide the name, so lift the plate above them
            let dy = 0;
            const cur = plate.getBoundingClientRect();
            document.querySelectorAll('.bottom-right button, .bottom-right a').forEach((btn) => {
                const br2 = btn.getBoundingClientRect();
                if (!br2.width || br2.right < cur.left + dx || br2.left > cur.right + dx || br2.bottom < cur.top || br2.top > cur.bottom) return;
                dy = Math.min(dy, br2.top - 4 - cur.bottom);
            });
            if (dx || dy) plate.style.translate = `${Math.round(dx)}px ${Math.round(dy)}px`;
            figureRects.push(plate.getBoundingClientRect());
        }
        figureRects.push(fig.getBoundingClientRect());
    });
    const rect = (sel) => { const el = document.querySelector(sel); return el && el.getClientRects().length > 0 ? el.getBoundingClientRect() : null; };
    const fixed = [rect('#objective-strip'), rect('#panel-toggle'), rect('#scene-scroll'), rect('.athariq-bar'), rect('.mobile-bottom-bar')].filter(Boolean);
    const topBar = rect('.athariq-bar');
    const topLimit = Math.max(topBar ? topBar.bottom : 0, 36) + 2;

    // 2b) labels: each stays beside its own ring, whole on screen, off the room buttons, figures, banners,
    // other rings and other labels (rings first, then relaxed to just the ring cores), else it is left out
    const placed = [];
    const ringRects = hotspots.filter((h) => h.style.visibility !== 'hidden' && !h.classList.contains('hotspot--talk'))
        .map((h) => ({ btn: h, rect: h.querySelector('.hotspot__ring')?.getBoundingClientRect() })).filter((r) => r.rect);
    hotspots.forEach((btn) => {
        const label = btn.querySelector('.hotspot__label');
        if (!label) return;
        label.style.visibility = '';
        if (btn.style.visibility === 'hidden' || btn.classList.contains('hotspot--talk')) return;
        if (btn.dataset.sideWanted === undefined) {
            btn.dataset.sideWanted = btn.classList.contains('hotspot--label-top') ? 'top' : btn.classList.contains('hotspot--label-left') ? 'left' : 'right';
        }
        const wanted = btn.dataset.sideWanted;
        const isBox = btn.classList.contains('hotspot--box');
        const apply = (side) => {
            btn.classList.toggle('hotspot--label-left', side === 'left');
            btn.classList.toggle('hotspot--label-top', side === 'top');
            btn.classList.toggle('hotspot--label-bottom', side === 'bottom');
            btn.classList.toggle('hotspot--label-center', side === 'center');
        };
        const others = cores.filter((c) => c.btn !== btn);
        const otherRings = ringRects.filter((r) => r.btn !== btn).map((r) => r.rect);
        const ok = (r, strict) => r.left >= 4 && r.right <= vw - 4 && r.top >= topLimit && r.bottom <= window.innerHeight - 4
            && !(nr && nr.width && meets(r, nr)) && !(br && br.width && meets(r, br))
            && !fixed.some((f) => meets(r, f)) && !figureRects.some((f) => meets(r, f))
            && !(strict ? otherRings.some((o) => meets(r, o)) : others.some((c) => meets(r, c)))
            && !placed.some((p) => meets(r, p));
        const base = wanted === 'left' ? ['left', 'right', 'top', 'bottom'] : wanted === 'top' ? ['top', 'right', 'left', 'bottom'] : ['right', 'left', 'top', 'bottom'];
        const order = isBox ? ['center', ...base] : base;
        for (const strict of [true, false]) {
            for (const side of order) {
                apply(side);
                const r = label.getBoundingClientRect();
                if (ok(r, strict)) { placed.push(r); return; }
            }
        }
        // nothing fits without covering something: leave the label out rather than mislead
        apply(wanted);
        label.style.visibility = 'hidden';
    });
}

/** The handle that folds the story panel away and brings it back. */
function updatePanelToggle() {
    if (!toggleEl) return;
    const active = isLandscapeLayout() && !document.body.classList.contains('ending-active') && navShown();
    toggleEl.hidden = !active;
    if (!active) return;
    const collapsed = document.body.classList.contains('panel-collapsed');
    toggleEl.textContent = collapsed ? '▴ Story' : '▾ Hide story';
    toggleEl.setAttribute('aria-expanded', String(!collapsed));
    const panel = document.getElementById('scene-scroll');
    const pr = panel && panel.getClientRects().length > 0 ? panel.getBoundingClientRect() : null;
    const hud = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ls-hud-h')) || 44;
    if (collapsed && pr && !document.body.classList.contains('chips-bottom')) { // the chip strip hangs at the top: put the handle under it
        toggleEl.style.top = `${Math.round(pr.bottom + 4)}px`;
        toggleEl.style.bottom = 'auto';
    } else {
        toggleEl.style.top = 'auto';
        toggleEl.style.bottom = pr ? `${Math.round(window.innerHeight - pr.top + 4)}px` : `${Math.round(hud + 8)}px`;
    }
}
const navShown = () => { const n = document.getElementById('room-nav'); return Boolean(n && !n.hidden); };

/**
 * Choose the opening view that leaves the most hotspots and faces clear of the story panel and the
 * room buttons. Runs when a room opens and again as its art and figures load, until the player pans.
 */
/** Portrait: open the view on the person standing in the room (or the middle of the picture). */
function framePortrait() {
    if (!pan || userPanned) return;
    const fig = figuresNow[0];
    const world = document.getElementById('pan-world');
    const frame = document.querySelector('.room-stage-frame');
    if (!fig || !world || !frame) return;
    const target = -((fig.x / 100) * world.offsetWidth - frame.clientWidth / 2);
    pan.setX(Math.min(pan.hi, Math.max(pan.lo, target)));
    scheduleLabelFlip();
}

function autoFrame() {
    if (document.body.classList.contains('pp')) { framePortrait(); return; }
    if (!pan || !isLandscapeLayout() || userPanned) return;
    if (!panelUserToggled) document.body.classList.remove('panel-collapsed'); // measure with the panel open
    const panel = document.getElementById('scene-scroll');
    const nav = document.getElementById('room-nav');
    const pr = panel && panel.getClientRects().length > 0 ? panel.getBoundingClientRect() : null;
    const nr = nav && !nav.hidden ? nav.getBoundingClientRect() : null;
    const vw = window.innerWidth;
    const targets = [];
    document.querySelectorAll('#hotspot-layer .hotspot--examine .hotspot__ring, #hotspot-layer .hotspot--talk .hotspot__ring').forEach((el) => {
        const b = el.getBoundingClientRect();
        const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
        const r = Math.min(b.width / 2, 28), ry = Math.min(b.height / 2, 28); // big painted boxes: their centre matters
        targets.push({ cx, cy, r, ry });
    });
    document.querySelectorAll('#hotspot-layer .hotspot--door .hotspot__ring').forEach((el) => {
        const b = el.getBoundingClientRect(); // a door's label sits beside it, so keep that room too
        targets.push({ cx: b.left + b.width / 2 - 40, cy: b.top + b.height / 2, r: 70, ry: 20 });
    });
    document.querySelectorAll('#hotspot-layer .figure').forEach((el) => {
        const b = el.getBoundingClientRect(); // the face: the top of the figure
        targets.push({ cx: b.left + b.width / 2, cy: b.top + b.height * 0.2, r: Math.max(18, b.width * 0.25), ry: Math.max(18, b.height * 0.15) });
    });
    if (!targets.length) { updatePanelToggle(); return; }
    const hit = (box, cx, cy, r, ry) => box && cx + r > box.left && cx - r < box.right && cy + ry > box.top && cy - ry < box.bottom;
    const base = pan.x;
    // Best view for the current panel state; if the open panel forces something out of view, try with it
    // folded away, and fold it when that shows everything.
    const search = (panelBox) => {
        let best = null;
        for (let cand = Math.round(pan.hi); cand >= Math.round(pan.lo); cand -= 6) {
            const d = cand - base;
            let clear = 0;
            targets.forEach((t) => {
                const cx = t.cx + d;
                if (cx - t.r >= 0 && cx + t.r <= vw && !hit(panelBox, cx, t.cy, t.r, t.ry) && !hit(nr, cx, t.cy, t.r, t.ry)) clear += 1;
            });
            const dist = Math.abs(cand - base);
            if (!best || clear > best.clear || (clear === best.clear && dist < best.dist)) best = { cand, clear, dist };
        }
        return best;
    };
    let best = search(pr);
    let fold = false;
    if (!panelUserToggled && pr && best && best.clear < targets.length) {
        // folded: the chip strip (top-left, one row per leftover action) still takes a little room
        const chips = document.querySelectorAll('#choices-container .choice-button:not(.is-hotspot-covered)').length;
        const rootStyle = getComputedStyle(document.documentElement);
        const stripW = Math.max(150, window.innerWidth / 2 - 170) + 14;
        const stripH = Math.min(130, chips * 39);
        const topY = (parseFloat(rootStyle.getPropertyValue('--ls-top-h')) || 34) + 8;
        const hudH = parseFloat(rootStyle.getPropertyValue('--ls-hud-h')) || 44;
        let free = null;
        if (!chips) free = search(null);
        else {
            // the chip strip hangs top-left or, when that is worse, bottom-left: take whichever frees more
            const atTop = search({ left: 0, right: stripW, top: topY, bottom: topY + stripH });
            const atBottom = search({ left: 0, right: stripW, top: window.innerHeight - hudH - 2 - stripH, bottom: window.innerHeight - hudH - 2 });
            free = atBottom && (!atTop || atBottom.clear > atTop.clear) ? atBottom : atTop;
        }
        if (free && free.clear > best.clear) { best = free; fold = true; }
    }
    if (best && Math.abs(best.cand - base) > 1) pan.setX(best.cand);
    if (!panelUserToggled) document.body.classList.toggle('panel-collapsed', fold);
    // folded: the chip strip hangs top-left; if that would sit on an active object or a face, drop it to the bottom-left
    document.body.classList.remove('chips-bottom');
    const strip = document.body.classList.contains('panel-collapsed') ? document.getElementById('scene-scroll') : null;
    if (strip && strip.getClientRects().length > 0) {
        const sb = strip.getBoundingClientRect();
        const dx = pan.x - base; // targets were measured before the view moved
        const hud = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ls-hud-h')) || 44;
        const topBox = { left: sb.left, right: sb.right, top: sb.top, bottom: sb.bottom };
        const bottomBox = { left: sb.left, right: sb.right, bottom: window.innerHeight - hud - 2, top: window.innerHeight - hud - 2 - sb.height };
        const count = (box) => targets.filter((t) => hit(box, t.cx + dx, t.cy, t.r, t.ry)).length;
        if (count(bottomBox) < count(topBox)) document.body.classList.add('chips-bottom');
    }
    updatePanelToggle();
    flipLabels();
}

export function syncLandscapeChoices(roomId, actions, onAction) {
    lastSync = [roomId, actions, onAction];
    roomNow = roomId;
    const covered = renderHotspots(layerEl, roomId, actions, onAction);
    let needReset = false;

    if (pan) {
        figuresNow = figureSpots(roomId, actions);
        const framing = figureAnchor(roomId, actions);
        const key = `${roomId}|${framing ? 'people' : 'empty'}`;
        if (key !== lastRoomId) {
            const cfg = roomConfig(roomId);
            pan.setAnchorY(framing || (cfg && typeof cfg.anchorY === 'number' ? cfg.anchorY : DEFAULT_ANCHOR_Y));
            pan.setStartBias(cfg && typeof cfg.startBias === 'number' ? cfg.startBias : 0.41);
            userPanned = false;
            panelUserToggled = false;
            needReset = true; // done once the room buttons are in place (their width limits the pan)
            lastRoomId = key;
        }
    }

    if (!choicesEl) { if (needReset && pan) pan.reset(); return; }
    choicesEl.querySelectorAll('.choice-button').forEach((btn) => {
        btn.classList.toggle('is-hotspot-covered', covered.has(btn.dataset.actionId));
    });

    if (!isLandscapeLayout() || !navEl) {
        // portrait: the action list stays below the stage; only the panorama, figures and hotspots live above
        if (needReset && pan) { pan.reset(); framePortrait(); shimmerHotspots(layerEl); }
        return;
    }

    navEl.innerHTML = '';
    const actionById = new Map((actions || []).map((a) => [a.id, a]));
    Array.from(choicesEl.querySelectorAll('.choice-button[data-action-type="navigate"]')).forEach((btn) => {
        const action = actionById.get(btn.dataset.actionId);
        if (!action) return;
        btn.dataset.fullText = action.text;
        btn.textContent = shortNavLabel(action);
        btn.setAttribute('aria-label', action.text);
        btn.classList.add('room-nav__btn');
        navEl.appendChild(btn);
    });
    // The Map button lives in the bottom bar next to Journal and Menu, away from the room buttons and hotspot labels
    let mapBtn = document.getElementById('room-nav-map');
    if (!mapBtn) {
        mapBtn = document.createElement('button');
        mapBtn.type = 'button';
        mapBtn.className = 'hud-journal hud-map';
        mapBtn.id = 'room-nav-map';
        mapBtn.textContent = 'Map';
        mapBtn.setAttribute('aria-label', 'Open the manor map to travel to a visited room');
        mapBtn.addEventListener('click', () => document.dispatchEvent(new CustomEvent('open-map')));
        const right = document.querySelector('.bottom-right');
        const journal = document.getElementById('hud-journal-btn');
        if (right) right.insertBefore(mapBtn, journal || right.firstChild);
    }
    mapBtn.hidden = navEl.children.length === 0;
    navEl.hidden = navEl.children.length === 0;
    if (needReset && pan) { pan.reset(); autoFrame(); shimmerHotspots(layerEl); }
    else if (pan) pan.layout({ keepPosition: true });
}

/** Hide hotspots + room column (ending / accusation screens). */
export function clearLandscapeScene() {
    document.body.classList.remove('panel-collapsed', 'chips-bottom');
    if (toggleEl) toggleEl.hidden = true;
    const mb = document.getElementById('room-nav-map');
    if (mb) mb.hidden = true;
    lastSync = null;
    figuresNow = [];
    if (layerEl) layerEl.innerHTML = '';
    if (navEl) {
        navEl.innerHTML = '';
        navEl.hidden = true;
    }
}

export function getPan() {
    return pan;
}
