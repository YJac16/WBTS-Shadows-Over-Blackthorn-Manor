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
import { renderHotspots, roomConfig, figureAnchor, shortNavLabel } from './hotspots.js';

const DEFAULT_ANCHOR_Y = 0.45;
const ROTATE_DISMISS_KEY = 'wbts_rotate_dismissed';

let pan = null;
let navEl = null;
let choicesEl = null;
let layerEl = null;
let imageEl = null;
let lastRoomId = null;
let mq = null;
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
            if (type === 'drag-start') document.body.classList.add('has-panned');
        }
    });

    if (imageEl) {
        imageEl.addEventListener('load', () => {
            if (imageEl.naturalWidth && imageEl.naturalHeight) {
                pan.setAspect(imageEl.naturalWidth / imageEl.naturalHeight);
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
export function syncLandscapeChoices(roomId, actions, onAction) {
    lastSync = [roomId, actions, onAction];
    const covered = renderHotspots(layerEl, roomId, actions, onAction);

    if (pan) {
        const framing = figureAnchor(roomId, actions);
        const key = `${roomId}|${framing ? 'people' : 'empty'}`;
        if (key !== lastRoomId) {
            const cfg = roomConfig(roomId);
            pan.setAnchorY(framing || (cfg && typeof cfg.anchorY === 'number' ? cfg.anchorY : DEFAULT_ANCHOR_Y));
            pan.reset();
            lastRoomId = key;
        }
    }

    if (!choicesEl) return;
    choicesEl.querySelectorAll('.choice-button').forEach((btn) => {
        btn.classList.toggle('is-hotspot-covered', covered.has(btn.dataset.actionId));
    });

    if (!isLandscapeLayout() || !navEl) return;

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
    navEl.hidden = navEl.children.length === 0;
}

/** Hide hotspots + room column (ending / accusation screens). */
export function clearLandscapeScene() {
    lastSync = null;
    if (layerEl) layerEl.innerHTML = '';
    if (navEl) {
        navEl.innerHTML = '';
        navEl.hidden = true;
    }
}

export function getPan() {
    return pan;
}
