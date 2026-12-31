/**
 * Test gym: try the scene pan and hotspot feel in isolation.
 * Uses the real pan module and hotspot styles. No game state, no story.
 * Open /play/blackthorn/gym.html (dev: /play/blackthorn/gym.html).
 *
 * Counters prove the rules: a drag never counts as a tap, never fires a hotspot.
 */
import { createPan, DRAG_THRESHOLD_PX } from './game/pan.js';
import { assetUrl } from './game/media.js';

const view = document.getElementById('gym-view');
const world = document.getElementById('gym-world');
const layer = document.getElementById('gym-layer');
const bg = document.getElementById('gym-bg');
const hud = document.getElementById('gym-hud');
const flash = document.getElementById('gym-flash');

const counts = { drags: 0, taps: 0, hotspotFires: 0, suppressedClicks: 0 };
let lastEvent = '-';
let flashTimer = 0;

function render() {
    hud.textContent = [
        `pan x      ${Math.round(pan.x)} / ${Math.round(pan.min)}`,
        `drag-start ${counts.drags}   (threshold ${DRAG_THRESHOLD_PX}px)`,
        `taps       ${counts.taps}`,
        `hotspots   ${counts.hotspotFires}`,
        `clicks swallowed after drag: ${counts.suppressedClicks}`,
        `last: ${lastEvent}`
    ].join('\n');
    window.__gym = { ...counts, x: pan.x, min: pan.min, last: lastEvent };
}

function say(text) {
    flash.textContent = text;
    flash.classList.add('on');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => flash.classList.remove('on'), 1200);
}

const pan = createPan({
    viewport: view,
    world,
    zoom: 1.6,
    aspect: 4 / 3,
    onEvent: (type) => {
        lastEvent = type;
        if (type === 'drag-start') counts.drags += 1;
        if (type === 'tap') counts.taps += 1;
        if (type === 'click-suppressed') counts.suppressedClicks += 1;
        render();
    }
});

// Pan/hotspot positions are percentages of the picture, same as the game config
const SPOTS = [
    { kind: 'examine', x: 22, y: 50, label: 'Examine spot' },
    { kind: 'talk', x: 50, y: 52, label: 'Talk spot' },
    { kind: 'examine', x: 80, y: 46, label: 'Far-right spot' }
];

SPOTS.forEach((spot) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `hotspot hotspot--${spot.kind}`;
    button.style.left = `${spot.x}%`;
    button.style.top = `${spot.y}%`;
    button.dataset.spot = spot.label;
    button.setAttribute('aria-label', spot.label);
    button.innerHTML = `<span class="hotspot__ring" aria-hidden="true">${spot.kind === 'talk' ? '\u2026' : ''}</span><span class="hotspot__label"></span>`;
    button.querySelector('.hotspot__label').textContent = spot.label;
    button.addEventListener('click', () => {
        counts.hotspotFires += 1;
        lastEvent = `hotspot: ${spot.label}`;
        say(`Fired: ${spot.label}`);
        render();
    });
    layer.appendChild(button);
});

let useImage = true;
function setBackdrop(image) {
    useImage = image;
    world.classList.toggle('grey', !image);
    if (image) {
        bg.src = assetUrl('/Grand Hall (Opening Scene).jpg');
        bg.hidden = false;
    } else {
        bg.removeAttribute('src');
        bg.hidden = true;
    }
    document.getElementById('gym-bg-toggle').textContent = `Backdrop: ${image ? 'image' : 'flat grey'}`;
}

bg.addEventListener('load', () => {
    if (bg.naturalWidth) pan.setAspect(bg.naturalWidth / bg.naturalHeight);
});

document.getElementById('gym-bg-toggle').addEventListener('click', () => setBackdrop(!useImage));
document.getElementById('gym-reset').addEventListener('click', () => {
    Object.keys(counts).forEach((k) => { counts[k] = 0; });
    lastEvent = 'reset';
    render();
});

setBackdrop(true);
pan.setEnabled(true);
pan.setAnchorY(0.62);
pan.reset();
view.focus();
render();
(function loop() { render(); requestAnimationFrame(loop); })();
