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
 *   talkSlots: [{ x, y }, ...]               speech-bubble spots. Present characters
 *                                            (talk actions that currently exist in
 *                                            this room) fill the slots in order. A
 *                                            talk hotspot is NEVER drawn for a
 *                                            character who isn't there.
 *   anchorY: 0..1                            optional vertical framing for the pan
 */
export const ROOM_HOTSPOTS = {
    grandHall: {
        anchorY: 0.62,
        objects: [
            { actionId: 'examine_portrait', x: 26, y: 52 }
        ],
        talkSlots: [
            { x: 50, y: 58 },
            { x: 68, y: 60 },
            { x: 36, y: 62 }
        ]
    }
};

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
    return ROOM_HOTSPOTS[roomId] || null;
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
        const action = actions.find((a) => a.id === spot.actionId && a.type === 'examine');
        if (action) out.push({ action, x: spot.x, y: spot.y, kind: 'examine' });
    });

    const talkers = actions.filter((a) => a.type === 'interrogate');
    (cfg.talkSlots || []).forEach((slot, i) => {
        if (talkers[i]) out.push({ action: talkers[i], x: slot.x, y: slot.y, kind: 'talk' });
    });

    return out;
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

    resolveHotspots(roomId, actions).forEach(({ action, x, y, kind }) => {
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
        label.textContent = action.text;
        button.appendChild(label);

        button.addEventListener('click', () => onAction(action, button));
        layer.appendChild(button);
        covered.add(action.id);
    });

    return covered;
}
