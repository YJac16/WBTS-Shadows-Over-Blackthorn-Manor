/**
 * Weapon System
 *
 * Weapons are randomized into examinable object slots each playthrough.
 */

import { rooms } from './scenes.js';

/**
 * All weapon definitions — one correct murder weapon per scenario
 */
export const ALL_WEAPONS = {
    poison_vial: {
        id: 'poison_vial',
        name: 'Poison Vial',
        description: 'A small glass vial containing a clear, odorless liquid. The label has been removed.',
        type: 'poison'
    },
    letter_opener: {
        id: 'letter_opener',
        name: 'Antique Letter Opener',
        description: 'A sharp antique letter opener with an ornate handle. The blade is very sharp.',
        type: 'lacerations'
    },
    fireplace_poker: {
        id: 'fireplace_poker',
        name: 'Fireplace Poker',
        description: 'A heavy iron fireplace poker. Shows signs of recent use.',
        type: 'blunt_force'
    },
    scalpel: {
        id: 'scalpel',
        name: 'Surgical Scalpel',
        description: 'A precision surgical scalpel. Extremely sharp, designed for precise incisions.',
        type: 'precision_incision'
    },
    kitchen_knife: {
        id: 'kitchen_knife',
        name: 'Kitchen Knife',
        description: 'A sturdy kitchen carving knife. The blade shows faint traces of recent cleaning.',
        type: 'lacerations'
    }
};

/**
 * Collect examinable object IDs from all rooms
 * @returns {string[]}
 */
export function getExaminableSlots() {
    const slots = new Set();
    Object.values(rooms).forEach(room => {
        (room.actions || []).forEach(action => {
            if (action.object) {
                slots.add(action.object);
            }
        });
    });
    return Array.from(slots);
}

/**
 * Shuffle array in place (Fisher–Yates)
 * @param {array} arr
 * @returns {array}
 */
function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * Shared exclusion list for weapon placement.
 * - The body never holds a weapon (examining it is about the wounds / autopsy).
 * - In the doctor scenario the medical bag is missing its scalpel, so the scalpel
 *   cannot also be found inside it.
 */
export const WEAPON_PLACEMENT_EXCLUSIONS = Object.freeze([
    Object.freeze({ slot: 'body' }),
    Object.freeze({ slot: 'medical_bag', weapon: 'scalpel', scenario: 'doctor_precision' })
]);

/**
 * Where each weapon could believably be hidden. A poker is not tucked behind a family
 * portrait; a scalpel is not in the flower beds. Every weapon has several believable slots.
 */
export const WEAPON_PLAUSIBLE_SLOTS = Object.freeze({
    poison_vial: ['medical_supplies', 'instrument_tray', 'vanity', 'pantry', 'cabinet', 'potting_shelf'],
    letter_opener: ['desk', 'bookshelf', 'briefcase', 'papers', 'side_table', 'travel_trunk'],
    fireplace_poker: ['fireplace', 'tools', 'workbench', 'coat_stand'],
    scalpel: ['medical_bag', 'medical_supplies', 'instrument_tray'],
    kitchen_knife: ['cabinet', 'pantry', 'chest', 'workbench']
});

export function isWeaponSlotAllowed(weaponId, slot, scenarioId) {
    const plausible = WEAPON_PLAUSIBLE_SLOTS[weaponId];
    if (plausible && !plausible.includes(slot)) return false;
    return !WEAPON_PLACEMENT_EXCLUSIONS.some(rule =>
        rule.slot === slot &&
        (!rule.weapon || rule.weapon === weaponId) &&
        (!rule.scenario || rule.scenario === scenarioId));
}

/**
 * Randomly place each weapon in a unique, allowed examinable object slot
 * @param {string|null} scenarioId
 * @returns {object} Map of weaponId -> objectId
 */
export function randomizeWeaponLocations(scenarioId = null) {
    const weaponIds = Object.keys(ALL_WEAPONS);
    const allSlots = getExaminableSlots();

    if (allSlots.length < weaponIds.length) {
        console.error('VALIDATION ERROR: Not enough examinable slots for weapons.');
    }

    const locations = {};
    const used = new Set();
    weaponIds.forEach(weaponId => {
        const candidates = shuffle(allSlots.filter(slot =>
            !used.has(slot) && isWeaponSlotAllowed(weaponId, slot, scenarioId)));
        const slot = candidates[0];
        if (!slot) {
            console.error('VALIDATION ERROR: No allowed slot left for a weapon.');
            return;
        }
        used.add(slot);
        locations[weaponId] = slot;
    });
    return locations;
}

/**
 * Old-save migration: move unfound weapons out of forbidden slots into free slots.
 * Pure: returns copies plus a `changed` flag. Deterministic (no Math.random).
 * Weapons already found keep their stored location.
 * @returns {{ weaponLocations: object, foundWeapons: string[], examinedObjects: string[], recoveredWeapons: string[], changed: boolean }}
 */
export function migrateWeaponPlacements({ weaponLocations, foundWeapons, examinedObjects }, scenarioId) {
    const locations = { ...(weaponLocations || {}) };
    const found = [...(foundWeapons || [])];
    const examined = [...(examinedObjects || [])];
    const recoveredWeapons = [];
    let changed = false;
    const order = getExaminableSlots();

    for (const weaponId of Object.keys(ALL_WEAPONS)) {
        const slot = locations[weaponId];
        if (!slot || found.includes(weaponId)) continue;
        if (isWeaponSlotAllowed(weaponId, slot, scenarioId)) continue;

        const occupied = new Set(Object.values(locations));
        const allowedFree = order.filter(s =>
            !occupied.has(s) && isWeaponSlotAllowed(weaponId, s, scenarioId));
        let destination = allowedFree.find(s => !examined.includes(s));
        let unexamine = false;
        if (!destination && allowedFree.length > 0) {
            destination = allowedFree[0];
            unexamine = true;
        }

        if (destination) {
            locations[weaponId] = destination;
            if (unexamine) {
                const idx = examined.indexOf(destination);
                if (idx !== -1) examined.splice(idx, 1);
            }
        } else {
            // Malformed save with no free allowed slot: recover the weapon as found.
            found.push(weaponId);
            recoveredWeapons.push(weaponId);
        }
        changed = true;
    }

    return { weaponLocations: locations, foundWeapons: found, examinedObjects: examined, recoveredWeapons, changed };
}

/**
 * @deprecated Use randomizeWeaponLocations — kept for compatibility
 */
export function getWeaponLocations(scenarioId = null) {
    return randomizeWeaponLocations(scenarioId);
}

/**
 * Get weapon by ID
 * @param {string} weaponId
 * @returns {object|null}
 */
export function getWeapon(weaponId) {
    return ALL_WEAPONS[weaponId] || null;
}

/**
 * Get all weapons
 * @returns {array}
 */
export function getAllWeapons() {
    return Object.values(ALL_WEAPONS);
}

/**
 * Check if a weapon is in a specific room or object
 */
export function isWeaponInRoom(weaponId, roomId, weaponLocations) {
    return weaponLocations[weaponId] === roomId;
}

/**
 * Check if a weapon is found by examining a specific object
 */
export function isWeaponInObject(weaponId, objectId, weaponLocations) {
    return weaponLocations[weaponId] === objectId;
}
