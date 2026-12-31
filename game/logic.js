/**
 * Core Game Logic
 * 
 * This module handles game mechanics:
 * - Room navigation
 * - Object examination
 * - Suspect interrogation
 * - Clue collection
 * - Accusation handling
 */

import { gameState, consumeTime, increaseSuspicion, addClue, canAccuse, makeAccusation, updateCharacterProfile, unlockAutopsy, isWeaponConsistentWithAutopsy } from './state.js';
import { rooms, getObject, getSuspect, getWeapons, getAllWeapons, suspects } from './scenes.js';
import { getClueById } from './clues.js';
import { getBestDialogue, updateProfileFromDialogue } from './dialogue.js';
import { isWeaponInObject, getWeapon, migrateWeaponPlacements, isWeaponSlotAllowed, ALL_WEAPONS } from './weapons.js';
import { isWeaponValidForScenario } from './validation.js';
import { getObjectEvidence, getTalkEvidence, confront, failedConfronts, confrontHint } from './deduction.js';

/**
 * Navigate to a new location
 * @param {string} locationId - ID of the location to move to
 * @returns {boolean} - True if navigation successful
 */
export function navigateToLocation(locationId) {
    if (!rooms[locationId]) {
        return false;
    }
    
    if (!consumeTime(1, 'navigate')) {
        return false; // Time ran out
    }
    
    gameState.currentLocation = locationId;
    gameState.visitedRooms.add(locationId);
    
    return true;
}

/** Quick travel from the manor map: any room you have already visited, for a flat cost. */
export const QUICK_TRAVEL_COST = 1;

/**
 * Rooms the map lets you jump to right now (visited, and not the room you are in).
 * @returns {string[]}
 */
export function getQuickTravelTargets() {
    if (gameState.gameOver) return [];
    return Array.from(gameState.visitedRooms).filter((id) => rooms[id] && id !== gameState.currentLocation);
}

/**
 * Move to any visited room for a flat QUICK_TRAVEL_COST, however far away it is.
 * Unvisited rooms must still be reached on foot.
 * @param {string} locationId
 * @returns {boolean} true when the move happened
 */
export function quickTravel(locationId) {
    if (!rooms[locationId] || gameState.gameOver) return false;
    if (!gameState.visitedRooms.has(locationId) || locationId === gameState.currentLocation) return false;
    if (!consumeTime(QUICK_TRAVEL_COST, 'navigate')) return false;
    gameState.currentLocation = locationId;
    return true;
}

/**
 * Examine an object
 * @param {string} objectId - ID of the object to examine
 * @returns {object|null} - Object data or null if examination failed
 */
export function examineObject(objectId) {
    const obj = getObject(objectId);
    
    if (!obj) {
        return null;
    }
    
    // Check if object has prerequisite clue
    if (obj.requiredClue && !gameState.discoveredClues.has(obj.requiredClue)) {
        return {
            error: 'You need to examine something else first.',
            description: 'Something about this object seems important, but you\'re missing a piece of the puzzle.'
        };
    }
    
    // Only consume time if we can actually examine it
    if (!obj.flavour && !consumeTime(1, 'examine')) {
        return null; // Time ran out
    }
    
    // Increase suspicion when examining objects (investigating raises suspicion); scenery costs nothing
    if (!obj.flavour) increaseSuspicion(2, 'examine_object');
    
    gameState.examinedObjects.add(objectId);
    
    // Check if examining the body (unlocks autopsy)
    let autopsyText = null;
    if (objectId === 'body' && gameState.activeScenario) {
        if (!gameState.autopsyUnlocked) {
            unlockAutopsy();
            increaseSuspicion(3, 'examine_body');
        }
        autopsyText = gameState.activeScenario.autopsyText || null;
    }
    
    // Safety net: if an unfound weapon sits in a forbidden slot (e.g. an old save
    // that bypassed load-time migration), move it before awarding anything.
    const scenarioId = gameState.activeScenario?.id || null;
    const needsMigration = Object.keys(gameState.weaponLocations || {}).some(weaponId =>
        !gameState.foundWeapons.includes(weaponId) &&
        !isWeaponSlotAllowed(weaponId, gameState.weaponLocations[weaponId], scenarioId));
    if (needsMigration) {
        const migrated = migrateWeaponPlacements({
            weaponLocations: gameState.weaponLocations,
            foundWeapons: gameState.foundWeapons,
            examinedObjects: Array.from(gameState.examinedObjects)
        }, scenarioId);
        gameState.weaponLocations = migrated.weaponLocations;
        gameState.foundWeapons = migrated.foundWeapons;
        gameState.examinedObjects = new Set(migrated.examinedObjects);
        gameState.examinedObjects.add(objectId);
        for (const weaponId of migrated.recoveredWeapons) {
            const w = ALL_WEAPONS[weaponId];
            if (w) addClue(`weapon_${weaponId}`, `Weapon Found: ${w.name}`, `Found: ${w.name}. ${w.description}`);
        }
    }

    // Track if a weapon was found during this examination
    let foundWeapon = null;
    
    // Check if a weapon is found by examining this object
    const allWeapons = getAllWeapons();
    for (const weapon of allWeapons) {
        if (isWeaponInObject(weapon.id, objectId, gameState.weaponLocations) &&
            isWeaponSlotAllowed(weapon.id, objectId, scenarioId)) {
            if (!gameState.foundWeapons.includes(weapon.id)) {
                gameState.foundWeapons.push(weapon.id);
                foundWeapon = weapon;
                
                let weaponText = `Found: ${weapon.name}. ${weapon.description}`;
                if (gameState.autopsyUnlocked) {
                    const isValid = isWeaponValidForScenario(weapon.id, gameState.activeScenario);
                    if (!isValid) {
                        weaponText += ' NOTE: This weapon is INCONSISTENT with the autopsy report.';
                    }
                }
                
                addClue(`weapon_${weapon.id}`, `Weapon Found: ${weapon.name}`, weaponText);
            }
        }
    }
    
    // Add clue if object has one (from dynamic clue system)
    const clueIsNew = Boolean(obj.clue) && !gameState.discoveredClues.has(obj.clue.id);
    if (obj.clue) {
        addClue(obj.clue.id, obj.clue.title, obj.clue.text);
    }

    // Red-herring evidence and the evidence that clears it (innocent suspects only)
    const extraClues = [];
    getObjectEvidence(objectId).forEach((e) => {
        if (!gameState.discoveredClues.has(e.id)) {
            addClue(e.id, e.title, e.text);
            extraClues.push(e);
        }
    });
    
    return {
        objectId,
        name: obj.name,
        description: obj.description,
        clue: obj.clue,
        clueIsNew,
        extraClues,
        foundWeapon: foundWeapon,
        autopsyText: autopsyText
    };
}

/**
 * Interrogate a suspect
 * @param {string} suspectId - ID of the suspect to interrogate
 * @returns {object|null} - Dialogue data or null if interrogation failed
 */
export function interrogateSuspect(suspectId) {
    const suspect = getSuspect(suspectId);
    
    if (!suspect) {
        return null;
    }
    
    if (!consumeTime(1, 'interrogate')) {
        return null; // Time ran out
    }
    
    const firstTalk = !gameState.interrogatedSuspects.has(suspectId);
    gameState.interrogatedSuspects.add(suspectId);
    
    // Unlock character profile (validation: profiles hidden until interaction)
    if (!gameState.knownCharacters[suspectId].unlocked) {
        gameState.knownCharacters[suspectId].unlocked = true;
    }
    
    // Get dialogue from dynamic system
    const dialogue = getBestDialogue(suspectId);
    
    if (!dialogue) {
        return {
            suspect: suspect,
            dialogue: { text: '...', suspicionIncrease: 0 }
        };
    }
    
    // Increase suspicion based on dialogue
    if (dialogue.suspicionIncrease && firstTalk) {
        increaseSuspicion(dialogue.suspicionIncrease, `interrogate_${suspectId}`);
    }
    
    // What this person tells you becomes journal evidence (only where it applies to this case)
    const newEvidence = [];
    getTalkEvidence(suspectId).forEach((e) => {
        if (!gameState.discoveredClues.has(e.id)) {
            addClue(e.id, e.title, e.text);
            newEvidence.push(e);
        }
    });
    
    // Update character profile with dialogue text
    updateCharacterProfile(suspectId, dialogue.text, dialogue.suspicionIncrease > 10);
    
    return {
        suspect: suspect,
        dialogue: dialogue,
        newEvidence
    };
}

/**
 * Confront a suspect with a clue from the journal. Free of time, but a wasted
 * confrontation raises suspicion a little; pushing the culprit does too.
 * @param {string} suspectId
 * @param {string} clueId  id of a discovered journal clue
 * @returns {{outcome:string, reply:string, newClues:object[], suspect:object}|null}
 */
export function confrontSuspect(suspectId, clueId) {
    const suspect = suspects[suspectId];
    if (!suspect || gameState.gameOver) return null;
    const result = confront(suspectId, clueId);
    result.newClues.forEach((c) => addClue(c.id, c.title, c.text));
    if (result.outcome === 'nothing') {
        // The first miss with a given clue is a free warning; repeating it costs suspicion
        const key = `${suspectId}|${clueId}`;
        if (!failedConfronts.has(key)) {
            failedConfronts.add(key);
            result.outcome = 'hint';
            result.reply = confrontHint(suspectId, clueId) + ' (No harm done this time, but pressing the same point again will raise suspicion.)';
        } else {
            increaseSuspicion(2, 'confront_miss');
        }
    }
    if (result.outcome === 'contradiction') increaseSuspicion(3, 'confront_culprit');
    return { ...result, suspect };
}

/**
 * Get available actions for current location
 * @returns {array} - Array of available actions
 */
export function getAvailableActions() {
    // Only check for loading state, don't block rendering
    if (!gameState.activeScenario) {
        return []; // Return empty during loading
    }
    
    // Ensure current location is set
    if (!gameState.currentLocation) {
        gameState.currentLocation = 'grandHall';
        gameState.visitedRooms.add('grandHall');
    }
    
    const location = rooms[gameState.currentLocation];
    if (!location) {
        return []; // Return empty if room not found
    }
    
    const actions = [];
    
    // Navigation and examine actions from room definition
    location.actions.forEach(action => {
        if (action.location) {
            actions.push({
                type: 'navigate',
                id: action.id,
                text: action.text,
                target: action.location,
                timeCost: action.timeCost ?? 1
            });
        } else if (action.object) {
            const examined = gameState.examinedObjects.has(action.object);
            actions.push({
                type: 'examine',
                id: action.id,
                text: examined ? `${action.text} (Examined)` : action.text,
                target: action.object,
                timeCost: action.timeCost ?? 1,
                examined: examined
            });
        }
        // Hard-coded suspect talk actions ignored — characters come from characterLocations
    });
    
    // Talk actions from randomized character placement
    const characterLocations = gameState.characterLocations || {};
    Object.entries(characterLocations).forEach(([suspectId, roomId]) => {
        if (roomId !== gameState.currentLocation) {
            return;
        }
        const suspect = suspects[suspectId];
        if (!suspect) {
            return;
        }
        const interrogated = gameState.interrogatedSuspects.has(suspectId);
        actions.push({
            type: 'interrogate',
            id: `talk_${suspectId}`,
            text: interrogated ? `Talk to ${suspect.name} (Spoken)` : `Talk to ${suspect.name}`,
            target: suspectId,
            timeCost: 1,
            interrogated: interrogated
        });
    });
    
    // Confronting someone who is here is free: no time, no suspicion just to open the conversation
    if (gameState.journalEntries.length > 0 && !gameState.gameOver) {
        actions.filter((a) => a.type === 'interrogate').forEach((a) => {
            actions.push({
                type: 'confront',
                id: `confront_${a.target}`,
                target: a.target,
                text: `Confront ${suspects[a.target]?.name || a.target} with evidence`,
                timeCost: 0
            });
        });
    }

    // Add accusation action if conditions are met
    if (canAccuse() && gameState.phase === 'investigation') {
        actions.push({
            type: 'accuse',
            id: 'accuse',
            text: 'Make an Accusation',
            timeCost: 0
        });
    }
    
    return actions;
}

/**
 * Get current scene data
 * @returns {object} - Current scene information
 */
export function getCurrentScene() {
    // Ensure scenario is initialized (should always be true after resetGameState)
    if (!gameState.activeScenario) {
        // Return default scene to ensure text always renders
        return {
            name: 'Grand Hall',
            description: 'You stand in the grand hall of Blackthorn Manor. The storm rages outside, and you know there is no escape until morning. Charles Blackthorn lies dead in his study. Someone in this house is the killer.',
            location: rooms['grandHall'] || null
        };
    }
    
    // Ensure current location is set (fallback to grandHall)
    if (!gameState.currentLocation) {
        gameState.currentLocation = 'grandHall';
        gameState.visitedRooms.add('grandHall');
    }
    
    const location = rooms[gameState.currentLocation];
    if (!location) {
        // Fallback to grandHall if room not found
        gameState.currentLocation = 'grandHall';
        const fallbackRoom = rooms['grandHall'];
        if (fallbackRoom) {
            return {
                name: fallbackRoom.name,
                location: fallbackRoom,
                description: fallbackRoom.initialDescription || fallbackRoom.description,
                isFirstVisit: true
            };
        }
        return null;
    }
    
    // Use initial description if first visit, otherwise use regular description
    // Preserve original intro narrative text
    const isFirstVisit = !gameState.visitedRooms.has(location.id) || 
                         (gameState.visitedRooms.size === 1 && location.id === 'grandHall');
    
    let description = isFirstVisit && location.initialDescription 
        ? location.initialDescription 
        : location.description;

    // Note who is present in this room
    const present = Object.entries(gameState.characterLocations || {})
        .filter(([, roomId]) => roomId === location.id)
        .map(([suspectId]) => suspects[suspectId]?.name)
        .filter(Boolean);
    if (present.length === 1) {
        description += ` ${present[0]} is here.`;
    } else if (present.length > 1) {
        description += ` ${present.slice(0, -1).join(', ')} and ${present[present.length - 1]} are here.`;
    }
    
    return {
        name: location.name,
        location: location,
        description,
        isFirstVisit: isFirstVisit
    };
}

/**
 * Get accusation data (suspects and weapons)
 * @returns {object} - Available suspects and weapons for accusation
 */
export function getAccusationData() {
    // Guard: Only show weapons that player has found
    const allWeapons = getAllWeapons();
    const availableWeapons = allWeapons.filter(weapon => 
        gameState.foundWeapons.includes(weapon.id)
    );
    
    // Validation: Ensure only discovered weapons are shown
    if (availableWeapons.length === 0 && allWeapons.length > 0) {
        console.warn('VALIDATION: No weapons discovered yet. Player cannot make accusation.');
    }
    
    return {
        suspects: Object.values(suspects).map(s => ({
            id: s.id,
            name: s.name,
            title: s.title
        })),
        weapons: availableWeapons // Only show found weapons
    };
}

/**
 * Process accusation
 * @param {string} suspectId - Accused suspect
 * @param {string} weaponId - Accused weapon
 */
export function processAccusation(suspectId, weaponId) {
    makeAccusation(suspectId, weaponId);
}

