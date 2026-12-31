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
import { renderHotspots, roomConfig, figureAnchor, figureSpots, shortNavLabel, layoutBubbles } from './hotspots.js';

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
let roomNow = null;
const currentRoomIdForPan = () => roomNow;
let lastSync = null; // [roomId, actions, onAction] of the last syncLandscapeChoices call

export function isLandscapeLayout() {
    return document.body.classList.contains('ls');
}

function legacyForced() {
    try {
        return new URLSearchParams(window.location.search).get('legacy') === '1';
    } catch {
        return false;
    }
}

function applyMode() {
    const on = Boolean(mq && mq.matches) && !legacyForced();
    const was = isLandscapeLayout();
    document.body.classList.toggle('ls', on);
    if (pan) pan.setEnabled(on);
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

    // People in the room never go behind the story panel or the room buttons: the swipe range
    // is cut down so each figure (and its name plate) stays inside the clear part of the screen.
    pan.setLimits(({ vw, worldW, worldH }) => {
        if (!isLandscapeLayout()) return null;
        const cfgNow = roomConfig(currentRoomIdForPan());
        const keep = (cfgNow && cfgNow.keepVisible) || null; // { x, halfW } in percent of the image
        if (figuresNow.length === 0 && !keep) return null;
        const panel = document.getElementById('scene-scroll');
        const nav = document.getElementById('room-nav');
        const pr = panel && panel.offsetParent !== null ? panel.getBoundingClientRect() : null;
        const nr = nav && !nav.hidden ? nav.getBoundingClientRect() : null;
        const pad = 10;
        const left = (pr && pr.width ? pr.right : 0) + pad;
        const right = (nr && nr.width ? nr.left : vw) - pad;
        let min = -Infinity;
        let max = Infinity;
        figuresNow.forEach((f) => {
            const el = layerEl && layerEl.querySelector(`.figure[data-suspect-id="${f.id}"]`);
            const measured = el ? el.getBoundingClientRect().width / 2 : 0;
            const half = Math.max(measured, (f.h / 100) * worldH * 0.3, 48);
            const X = (f.x / 100) * worldW;
            min = Math.max(min, left + half - X);
            max = Math.min(max, right - half - BUBBLE_ROOM_PX - X); // the talk bubble sits beside the head
        });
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

    mq = window.matchMedia('(orientation: landscape)');
    const onChange = () => applyMode();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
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
    window.addEventListener('orientationchange', () => setTimeout(() => pan.layout(), 250));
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
    if (!layerEl || !isLandscapeLayout()) return;
    const nav = document.getElementById('room-nav');
    const nr = nav && !nav.hidden ? nav.getBoundingClientRect() : null;
    layerEl.querySelectorAll('.hotspot:not(.hotspot--talk)').forEach((btn) => {
        const label = btn.querySelector('.hotspot__label');
        const ring = btn.querySelector('.hotspot__ring');
        if (ring && nr && nr.width) {
            // a ring that has slid under the room buttons cannot be tapped: hide it rather than leave a ghost
            const rb = ring.getBoundingClientRect();
            const cx = rb.left + rb.width / 2, cy = rb.top + rb.height / 2;
            const under = cx > nr.left - 6 && cy > nr.top - 6 && cy < nr.bottom + 6;
            const off = cx < 8 || cx > window.innerWidth - 8;
            btn.style.visibility = under || off ? 'hidden' : '';
            if (under || off) return;
        } else if (btn.style.visibility) {
            btn.style.visibility = '';
        }
        if (!label) return;
        if (btn.dataset.sideWanted === undefined) {
            btn.dataset.sideWanted = btn.classList.contains('hotspot--label-top') ? 'top' : btn.classList.contains('hotspot--label-left') ? 'left' : 'right';
        }
        const wanted = btn.dataset.sideWanted;
        label.style.visibility = '';
        const fits = (r) => r.left >= 4 && r.right <= window.innerWidth - 4
            && !(nr && nr.width && r.left < nr.right && r.right > nr.left && r.top < nr.bottom && r.bottom > nr.top);
        const apply = (side) => {
            btn.classList.toggle('hotspot--label-left', side === 'left');
            btn.classList.toggle('hotspot--label-top', side === 'top');
        };
        const order = wanted === 'left' ? ['left', 'right', 'top'] : wanted === 'top' ? ['top', 'right', 'left'] : ['right', 'left', 'top'];
        for (const side of order) {
            apply(side);
            if (fits(label.getBoundingClientRect())) return;
        }
        // no side fits: show the side that overflows least, never under the room buttons
        apply(wanted);
        label.style.visibility = 'hidden';
    });
}

/**
 * Choose the opening view that leaves the most hotspots and faces clear of the story panel and the
 * room buttons. Runs when a room opens and again as its art and figures load, until the player pans.
 */
function autoFrame() {
    if (!pan || !isLandscapeLayout() || userPanned) return;
    const panel = document.getElementById('scene-scroll');
    const nav = document.getElementById('room-nav');
    const pr = panel && panel.offsetParent !== null ? panel.getBoundingClientRect() : null;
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
    if (!targets.length) return;
    const hit = (box, cx, cy, r, ry) => box && cx + r > box.left && cx - r < box.right && cy + ry > box.top && cy - ry < box.bottom;
    const base = pan.x;
    let best = null;
    for (let cand = Math.round(pan.hi); cand >= Math.round(pan.lo); cand -= 6) {
        const d = cand - base;
        let clear = 0;
        targets.forEach((t) => {
            const cx = t.cx + d;
            if (cx - t.r >= 0 && cx + t.r <= vw && !hit(pr, cx, t.cy, t.r, t.ry) && !hit(nr, cx, t.cy, t.r, t.ry)) clear += 1;
        });
        const dist = Math.abs(cand - base);
        if (!best || clear > best.clear || (clear === best.clear && dist < best.dist)) best = { cand, clear, dist };
    }
    if (best && Math.abs(best.cand - base) > 1) pan.setX(best.cand);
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
            needReset = true; // done once the room buttons are in place (their width limits the pan)
            lastRoomId = key;
        }
    }

    if (!choicesEl) { if (needReset && pan) pan.reset(); return; }
    choicesEl.querySelectorAll('.choice-button').forEach((btn) => {
        btn.classList.toggle('is-hotspot-covered', covered.has(btn.dataset.actionId));
    });

    if (!isLandscapeLayout() || !navEl) { if (needReset && pan) pan.reset(); return; }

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
    if (needReset && pan) { pan.reset(); autoFrame(); }
    else if (pan) pan.layout({ keepPosition: true });
}

/** Hide hotspots + room column (ending / accusation screens). */
export function clearLandscapeScene() {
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
