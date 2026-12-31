/**
 * Tap hotspots on the room scene (landscape greybox).
 *
 * Presentation only. Each hotspot points at an EXISTING action (by action id) and,
 * when tapped, runs the very same handler the choice button runs. Nothing here
 * decides what an action does, and no story text lives here: the label shown is
 * the action's own text.
 *
 * Positions are percentages of the room image (the pan "world"), so they stay
 * glued to the picture while it pans. Placeholder positions; art step will refine.
 *
 * Config shape, per room id:
 *   objects: [{ actionId, x, y }]            examine hotspots, matched by action id
 *   (talk hotspots)                          drawn ONLY for characters who are in the room
 *                                            right now (the existing talk actions), each on
 *                                            that character's figure (see ROOM_FIGURES).
 *   anchorY: 0..1                            optional vertical framing for the pan
 */
import { getImagePath, assetUrl, ROOM_ART } from './media.js';

/**
 * Standing spots for examine hotspots in every room. They sit in two clusters either side of the
 * place a character stands (x 60), inside the part of the picture the swipe pan can always bring
 * clear of the story panel and the room buttons, and low enough to be inside the default framing.
 * Placeholder positions for the greybox; the art step re-places them on the real objects.
 */
const OBJECT_SLOTS = [
    { x: 43, y: 70 },
    { x: 49, y: 83 },
    { x: 72, y: 71 },
    { x: 73, y: 84 }
];

function spotsFor(actionIds) {
    return actionIds.map((actionId, i) => ({ actionId, ...OBJECT_SLOTS[i] }));
}

const ROOM_FRAME_Y = 0.96;

/** Layouts for rooms still using the older 4:3 picture. A room with a panorama in ROOM_ART uses ROOM_HOTSPOTS instead. */
const LEGACY_HOTSPOTS = {
    study: { anchorY: ROOM_FRAME_Y, objects: spotsFor(['examine_body', 'examine_desk', 'examine_books', 'examine_fireplace']), talkSlots: [] },
    kitchen: { anchorY: ROOM_FRAME_Y, objects: spotsFor(['examine_kettle', 'examine_cabinet', 'examine_pantry']), talkSlots: [] }
};

/** Painted-panorama layouts, from the art team's hotspot JSON (boxes on 3072x1024, converted to percent). */
const PANORAMA_HOTSPOTS = {
    medicalRoom: {
        anchorY: 0.9,
        objects: [
            { actionId: 'go_corridor', x: 21.57, y: 44.43, w: 5.70, h: 61.52, label: "Return to Corridor", side: 'right' },
            { actionId: 'examine_medical_supplies', x: 58.51, y: 49.07, w: 10.90, h: 46.39, label: "Examine medical supplies", side: 'right' },
            { actionId: 'examine_medical_bag', x: 81.30, y: 65.43, w: 6.02, h: 12.70, label: "Examine the medical bag", side: 'left' }
        ],
        talkSlots: []
    },
    corridor: {
        anchorY: 0.9,
        objects: [
            { actionId: 'go_hall', x: 16.28, y: 53.42, w: 32.55, h: 93.16, label: "Return to Grand Hall", side: 'right' },
            { actionId: 'go_eleanor_room', x: 36.95, y: 43.21, w: 7.16, h: 50.29, label: "Go to Eleanor's Room", side: 'right' },
            { actionId: 'go_marcus_room', x: 58.51, y: 43.21, w: 5.70, h: 48.34, label: "Go to Victor's Room", side: 'right' },
            { actionId: 'go_medical_room', x: 73.57, y: 43.21, w: 8.14, h: 64.94, label: "Go to Medical Room", side: 'right' }
        ],
        talkSlots: []
    },
    eleanorRoom: {
        anchorY: 0.9,
        objects: [
            { actionId: 'go_corridor', x: 25.23, y: 43.95, w: 8.79, h: 62.50, label: "Return to Corridor", side: 'right' },
            { actionId: 'examine_vanity', x: 62.66, y: 57.62, w: 15.30, h: 56.64, label: "Examine the vanity", side: 'left' },
            { actionId: 'examine_letter', x: 49.74, y: 48.83, w: 9.77, h: 23.44, label: "Read the letter", side: 'right' }
        ],
        talkSlots: []
    },
    servants: {
        anchorY: 0.9,
        objects: [
            { actionId: 'go_kitchen', x: 28.61, y: 56.35, w: 6.05, h: 64.65, label: "Return to Kitchen", side: 'right' },
            { actionId: 'examine_chest', x: 17.42, y: 76.37, w: 14.13, h: 41.80, label: "Examine the chest of drawers", side: 'right' },
            { actionId: 'examine_window', x: 48.83, y: 30.76, w: 6.12, h: 25.20, label: "Look out the window", side: 'right' }
        ],
        talkSlots: []
    },
    garden: {
        anchorY: 0.9,
        objects: [
            { actionId: 'go_hall', x: 28.32, y: 45.17, w: 4.56, h: 21.97, label: "Return to Grand Hall", side: 'right' },
            { actionId: 'examine_flower_beds', x: 22.30, y: 65.43, w: 14.00, h: 29.30, label: "Search the flower beds", side: 'right' },
            { actionId: 'examine_bench', x: 39.88, y: 57.13, w: 6.84, h: 12.70, label: "Check the garden bench", side: 'right' },
            { actionId: 'examine_fountain', x: 52.73, y: 53.71, w: 10.09, h: 32.23, label: "Look at the fountain", side: 'top' },
            { actionId: 'go_gardenShed', x: 71.04, y: 49.07, w: 9.60, h: 28.81, label: "Go to Garden Shed", side: 'left' }
        ],
        talkSlots: []
    },
    study: {
        anchorY: 0.9,
        objects: [
            { actionId: 'go_hall', x: 39.18, y: 45.75, w: 7.32, h: 61.82, label: "Return to Grand Hall", side: 'left' },
            { actionId: 'examine_body', x: 70.31, y: 73.93, w: 16.60, h: 50.59, label: "Examine the body", side: 'left' },
            { actionId: 'examine_desk', x: 84.15, y: 78.61, w: 9.96, h: 40.04, label: "Search the desk", side: 'left' },
            { actionId: 'examine_books', x: 26.27, y: 40.62, w: 10.09, h: 77.34, label: "Examine the bookshelf", side: 'right' },
            { actionId: 'examine_fireplace', x: 10.55, y: 54.59, w: 21.09, h: 79.88, label: "Examine the fireplace", side: 'right' }
        ],
        talkSlots: []
    },
    kitchen: {
        anchorY: 0.9,
        objects: [
            { actionId: 'go_hall', x: 13.51, y: 46.58, w: 8.66, h: 75.20, label: "Return to Grand Hall", side: 'right' },
            { actionId: 'examine_cabinet', x: 28.74, y: 42.38, w: 7.88, h: 76.56, label: "Search the cabinets", side: 'right' },
            { actionId: 'go_servants', x: 71.16, y: 43.55, w: 8.46, h: 74.22, label: "Go to Servants' Quarters", side: 'right' },
            { actionId: 'examine_kettle', x: 83.17, y: 50.68, w: 5.01, h: 14.26, label: "Examine the kettle", side: 'left' }
        ],
        talkSlots: []
    }
};

export const ROOM_HOTSPOTS = {
    // Positions on the approved 3072x1024 Grand Hall panorama (percent of the image).
    // The portrait box is x 358-723, y 198-684 px: centre 17.59% across, 43.07% down.
    grandHall: {
        anchorY: 0.9,
        keepVisible: { x: 17.59, halfW: 5.94 }, // the portrait never leaves the left edge
        startBias: 0.9, // open the view toward the left so the whole portrait is in frame
        objects: [
            // the ring covers the painted frame: 11.88% x 47.46% of the image around its centre
            { actionId: 'examine_portrait', x: 17.59, y: 43.07, w: 11.88, h: 47.46, label: 'Family portrait', side: 'right' },
            { actionId: 'examine_candelabra', x: 39.2, y: 55, label: 'Candelabra', side: 'left' },
            { actionId: 'examine_staircase', x: 52, y: 68, label: 'Staircase', side: 'top' }
        ],
        talkSlots: []
    },
    servants: { anchorY: ROOM_FRAME_Y, objects: spotsFor(['examine_chest', 'examine_window', 'examine_servants_bed']), talkSlots: [] },
    corridor: { anchorY: ROOM_FRAME_Y, objects: spotsFor(['examine_gallery', 'examine_side_table', 'examine_linen']), talkSlots: [] },
    eleanorRoom: { anchorY: ROOM_FRAME_Y, objects: spotsFor(['examine_vanity', 'examine_letter', 'examine_wardrobe']), talkSlots: [] },
    marcusRoom: { anchorY: ROOM_FRAME_Y, objects: spotsFor(['examine_papers', 'examine_briefcase', 'examine_trunk']), talkSlots: [] },
    garden: { anchorY: ROOM_FRAME_Y, objects: spotsFor(['examine_flower_beds', 'examine_bench', 'examine_fountain']), talkSlots: [] },
    // Positions on the approved 3072x1024 Garden Shed panorama. Tools: x 750-1240 tap (990, 370);
    // door: x 2250-2620 tap (2400, 490). The door is also in the room buttons, so it stays reachable.
    gardenShed: {
        anchorY: 1,
        startBias: 0.6, // the door sits just beyond the right edge: swipe, or use the Garden room button
        objects: [
            { actionId: 'examine_tools', x: 32.23, y: 36.13, side: 'right' },
            { actionId: 'examine_workbench', x: 38, y: 66, side: 'right' },
            { actionId: 'examine_potting_shelf', x: 22, y: 50, side: 'left' },
            { actionId: 'go_garden', x: 78.13, y: 47.85, side: 'left' }
        ],
        talkSlots: []
    },
    medicalRoom: { anchorY: ROOM_FRAME_Y, objects: spotsFor(['examine_medical_bag', 'examine_medical_supplies', 'examine_instruments', 'examine_cot']), talkSlots: [] }
};

/**
 * Where a character FIGURE stands in each room (percent of the room image, feet position),
 * its height as a share of the image height, and the pan framing that keeps it in view.
 * Presentation only: who is in a room is decided by the game (gameState.characterLocations,
 * surfaced as the room's existing "Talk to ..." actions). Extra people in the same room
 * are spaced out sideways from the first slot.
 */
export const ROOM_FIGURES = {
    // standing on the floor of the Grand Hall panorama (floor runs from about y 82% to the bottom edge)
    grandHall:   { x: 47, y: 85, h: 50, anchorY: 0.95 },
    study:       { x: 56, y: 85, h: 50, anchorY: 0.95 },
    kitchen:     { x: 50, y: 85, h: 50, anchorY: 0.95 },
    corridor:    { x: 50, y: 85, h: 50, anchorY: 0.95 },
    servants:    { x: 50, y: 85, h: 50, anchorY: 0.95 },
    medicalRoom: { x: 48, y: 85, h: 50, anchorY: 0.95 },
    garden:      { x: 50, y: 85, h: 50, anchorY: 0.95 },
    gardenShed:  { x: 58, y: 85, h: 50, anchorY: 0.95 },
    eleanorRoom: { x: 38, y: 85, h: 50, anchorY: 0.95 }, // left of the pillow, inside the floor zone
    marcusRoom:  { x: 60, y: 90, h: 26, anchorY: 0.88 }
};
const FIGURE_SPACING = 12; // percent of image width between people sharing a room
const DEFAULT_FIGURE = { x: 60, y: 90, h: 22, anchorY: 0.85 };

/**
 * Character art, reusing the portraits already shipped with the game (media.js ids).
 * The portraits have their backgrounds baked in (no cut-outs exist yet), so each figure is
 * a crop of the person with a soft feathered edge. crop = fractions of the source image.
 * `cutout` is reserved: when the art team supplies transparent PNGs, set it and it wins.
 */
export const CHARACTER_ART = {
    eleanor: { imageId: 'portrait_eleanor', name: 'Eleanor Blackthorn', crop: { x: 0.26, y: 0.03, w: 0.46, h: 0.97 } },
    victor:  { imageId: 'portrait_victor',  name: 'Victor Hale',        crop: { x: 0.14, y: 0.03, w: 0.60, h: 0.97 } },
    thomas:  { imageId: 'portrait_thomas',  name: 'Thomas Reed',        crop: { x: 0.06, y: 0.06, w: 0.56, h: 0.94 } },
    doctor:  { imageId: 'portrait_doctor',  name: 'Dr. Adrian Whitlock', crop: { x: 0.13, y: 0.08, w: 0.55, h: 0.92 } },
    lydia:   { imageId: 'portrait_lydia',   name: 'Lydia Crane',        crop: { x: 0.25, y: 0.08, w: 0.58, h: 0.92 } }
};

/**
 * Figure art is looked up per character at  characters/<id>-figure.png  (transparent PNG, feet at
 * the bottom edge). To swap in the art team's full-body art, just replace that file. If it is
 * missing, the cropped portrait above is used, then a labelled silhouette.
 * The current files are background-removed cut-outs of the existing portraits (waist-up).
 */
export function figureArtPath(suspectId) {
    return assetUrl(`/characters/${suspectId}-figure.png`);
}
const SOURCE_ASPECT = 2304 / 1728;

export function figureSlot(roomId, index) {
    const base = ROOM_FIGURES[roomId] || DEFAULT_FIGURE;
    const dir = index % 2 === 0 ? 1 : -1;
    const step = Math.ceil(index / 2) * FIGURE_SPACING * dir;
    return { x: base.x + step, y: base.y, h: base.h, anchorY: base.anchorY };
}

/**
 * Short room-button labels for the right-edge column (matches the approved design).
 * Anything not listed falls back to the action's own text with the leading
 * "Go to the " / "Return to " style words trimmed. aria-label keeps the full text.
 */
export const NAV_SHORT_LABELS = {
    go_study: 'Study',
    go_kitchen: 'Kitchen',
    go_corridor: 'Upstairs',
    go_garden: 'Garden',
    go_hall: 'Grand Hall'
};

export function shortNavLabel(action) {
    if (NAV_SHORT_LABELS[action.id]) return NAV_SHORT_LABELS[action.id];
    return String(action.text || '')
        .replace(/^(Go to|Return to)\s+(the\s+)?/i, '')
        .trim() || action.text;
}

export function roomConfig(roomId) {
    // Rooms with only figures (no object hotspots) still get an empty config so talk hotspots resolve.
    if (PANORAMA_HOTSPOTS[roomId] && ROOM_ART[roomId]) return PANORAMA_HOTSPOTS[roomId];
    return ROOM_HOTSPOTS[roomId] || LEGACY_HOTSPOTS[roomId] || (ROOM_FIGURES[roomId] ? { objects: [], talkSlots: [] } : null);
}

/**
 * Work out which actions get a hotspot in this room.
 * @returns {Array<{action:object, x:number, y:number, kind:'examine'|'talk'}>}
 */
export function resolveHotspots(roomId, actions) {
    const cfg = roomConfig(roomId);
    if (!cfg || !Array.isArray(actions)) return [];
    const out = [];

    (cfg.objects || []).forEach((spot) => {
        const action = actions.find((a) => a.id === spot.actionId && (a.type === 'examine' || a.type === 'navigate'));
        if (action) out.push({ action, x: spot.x, y: spot.y, kind: action.type === 'navigate' ? 'door' : 'examine', box: spot.w && spot.h ? { w: spot.w, h: spot.h } : null, label: spot.label || null, side: spot.side || (spot.x > 62 ? 'left' : 'right') });
    });

    // One figure per person who is actually here (an existing "Talk to ..." action), and the
    // talk hotspot sits on that figure's chest. Nobody present means nothing is drawn.
    actions.filter((a) => a.type === 'interrogate').forEach((action, i) => {
        const slot = figureSlot(roomId, i);
        out.push({
            action,
            x: slot.x + 6,
            y: slot.y - slot.h * 0.86,
            kind: 'talk',
            figure: { suspectId: action.target, x: slot.x, y: slot.y, h: slot.h }
        });
    });

    return out;
}

/**
 * A person standing in the room. Uses the character's existing portrait art (cropped, feathered);
 * if the art is missing or fails to load, a labelled silhouette placeholder is shown instead.
 */
function buildFigure({ suspectId, x, y, h }) {
    const art = CHARACTER_ART[suspectId];
    const label = art ? art.name : suspectId;
    const el = document.createElement('div');
    el.className = 'figure';
    el.dataset.suspectId = suspectId;
    el.dataset.art = 'loading';
    el.style.left = `${x}%`;
    el.style.top = `${y}%`;
    el.style.height = `${h}%`;

    const name = document.createElement('span');
    name.className = 'figure__name';
    name.textContent = label;

    const done = (kind) => {
        el.dataset.art = kind;
        el.dispatchEvent(new CustomEvent('figure-ready', { bubbles: true }));
    };

    const toPlaceholder = () => {
        el.classList.add('figure--placeholder');
        el.style.backgroundImage = '';
        el.style.aspectRatio = '0.5';
        name.textContent = `${label} (art missing)`;
        done('missing');
    };

    const toPortrait = () => {
        const src = art ? getImagePath(art.imageId) : null;
        if (!src) { toPlaceholder(); return; }
        const { crop } = art;
        el.classList.add('figure--portrait');
        el.style.aspectRatio = String((crop.w * SOURCE_ASPECT) / crop.h);
        el.style.backgroundImage = `url("${src}")`;
        el.style.backgroundSize = `${100 / crop.w}% ${100 / crop.h}%`;
        el.style.backgroundPosition = `${crop.w >= 1 ? 0 : (crop.x / (1 - crop.w)) * 100}% ${crop.h >= 1 ? 0 : (crop.y / (1 - crop.h)) * 100}%`;
        const probe = new Image();
        probe.onload = () => done('portrait');
        probe.onerror = toPlaceholder;
        probe.src = src;
    };

    // 1) transparent figure art  2) cropped portrait  3) labelled silhouette
    const img = new Image();
    img.className = 'figure__img';
    img.alt = '';
    img.draggable = false;
    img.onload = () => { el.classList.add('figure--cutout'); el.prepend(img); done('cutout'); };
    img.onerror = toPortrait;
    img.src = figureArtPath(suspectId);

    el.appendChild(name);
    return el;
}

/**
 * Put the talk bubble beside the figure's head (just off its right shoulder), measured from the
 * real figure size so it works for any art.
 */
function placeBesideHead(layer, figureEl, button, figure) {
    const lw = layer.clientWidth;
    if (!lw || !figureEl.offsetWidth) return;
    const halfW = (figureEl.offsetWidth / lw) * 100 / 2;
    button.style.left = `${figure.x + halfW - 0.5}%`;
    button.style.top = `${figure.y - figure.h * 0.86}%`;
}

/**
 * Re-seat every talk bubble beside its figure's head. The figure's pixel size depends on the
 * picture's shape, which is only known once the room image has loaded (or after a resize).
 */
export function layoutBubbles(layer) {
    if (!layer) return;
    layer.querySelectorAll('.hotspot--talk').forEach((btn) => {
        if (btn._bubble && btn._bubble.figureEl.dataset.art !== 'loading') {
            placeBesideHead(layer, btn._bubble.figureEl, btn, btn._bubble.figure);
        }
    });
}

/**
 * Draw hotspot buttons into the layer. Returns the set of action ids they cover.
 * @param {HTMLElement} layer
 * @param {string} roomId
 * @param {object[]} actions   result of getAvailableActions()
 * @param {(action:object, el:HTMLElement)=>void} onAction  same handler as the choice buttons
 */
export function renderHotspots(layer, roomId, actions, onAction) {
    if (!layer) return new Set();
    layer.innerHTML = '';
    const covered = new Set();

    const spots = resolveHotspots(roomId, actions);
    // The older 4:3 pictures are close-ups with no floor in them: lay a dark floor under the people
    // so they stand on the floor rather than on a desk or a bench.
    const floorFigure = !ROOM_ART[roomId] && spots.find((h) => h.figure);
    if (floorFigure) {
        const band = document.createElement('div');
        band.className = 'floor-band';
        band.style.top = `${floorFigure.figure.y - 17}%`; // a plain dark floor: these close-up pictures have none of their own
        layer.appendChild(band);
    }
    const hasFigures = spots.some((h) => h.kind === 'talk');
    spots.forEach(({ action, x, y, kind, figure, side, box, label: labelText }) => {
        const figureEl = figure ? buildFigure(figure) : null;
        if (figureEl) layer.appendChild(figureEl);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `hotspot hotspot--${kind}`;
        if (action.examined || action.interrogated) button.classList.add('is-done');
        button.style.left = `${x}%`;
        button.style.top = `${y}%`;
        button.dataset.actionId = action.id;
        button.dataset.actionType = action.type;
        button.setAttribute('aria-label', action.text);

        const ring = document.createElement('span');
        ring.className = 'hotspot__ring';
        ring.setAttribute('aria-hidden', 'true');
        if (kind === 'talk') ring.textContent = '\u2026'; // speech bubble dots
        button.appendChild(ring);

        const label = document.createElement('span');
        label.className = 'hotspot__label';
        if (kind !== 'talk' && side === 'left') button.classList.add('hotspot--label-left');
        if (kind !== 'talk' && side === 'top') button.classList.add('hotspot--label-top'); // keep labels off the room buttons and each other
        label.textContent = labelText || action.text; // aria-label keeps the full action text
        if (box) {
            button.classList.add('hotspot--box');
            button.style.setProperty('--box-w', `${box.w}%`);
            button.style.setProperty('--box-h', `${box.h}%`);
        }
        button.appendChild(label);

        button.addEventListener('click', () => onAction(action, button));
        if (figureEl) {
            figureEl.addEventListener('click', () => button.click()); // tapping the person talks to them
            button._bubble = { figureEl, figure };
            figureEl.addEventListener('figure-ready', () => placeBesideHead(layer, figureEl, button, figure), { once: true });
        }
        layer.appendChild(button);
        // A door hotspot keeps its room button. An object near either far edge can be out of reach
        // while someone stands in the room (they limit the swipe), so it keeps its button as well.
        const farRight = kind === 'examine' && ((x > 78 && hasFigures) || (x < 20 && (hasFigures || y > 60))) /* low on the left: the story panel sits there */;
        if (kind !== 'door' && !farRight) covered.add(action.id);
    });

    return covered;
}

/**
 * Pan framing for a room that has people in it: keep the standing figures' feet a little above the
 * bottom HUD so the whole person is on screen. Returns a (worldH, viewportH) => anchorY function,
 * or null when there is nobody to frame (the room's normal framing is used).
 */
/** World x (percent) and height (percent) of every figure drawn for these actions. */
export function figureSpots(roomId, actions) {
    if (!Array.isArray(actions)) return [];
    return actions.filter((a) => a.type === 'interrogate').map((a, i) => {
        const slot = figureSlot(roomId, i);
        return { id: a.target, x: slot.x, h: slot.h };
    });
}

export function figureAnchor(roomId, actions) {
    const fig = ROOM_FIGURES[roomId] || DEFAULT_FIGURE;
    if (!Array.isArray(actions) || !actions.some((a) => a.type === 'interrogate')) return null;
    const FEET_CLEARANCE_PX = 86; // bottom HUD + the name plate under the feet
    return (worldH, vh) => {
        const range = worldH - vh;
        if (range <= 0) return 0;
        return (((fig.y / 100) * worldH) - (vh - FEET_CLEARANCE_PX)) / range;
    };
}
