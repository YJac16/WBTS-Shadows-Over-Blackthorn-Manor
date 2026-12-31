/**
 * Central Game State Management
 * 
 * This module manages the entire game state in a single object.
 * All game logic reads from and writes to this state.
 * 
 * IMPORTANT: This is the SINGLE SOURCE OF TRUTH for game state.
 * - Never create duplicate state variables elsewhere
 * - All state changes should go through functions in this file
 * - UI reads from this, logic writes to this
 * 
 * SOLUTION SYSTEM:
 * - Each playthrough randomly selects ONE solution profile
 * - Solution is stored in gameState.solution
 * - All narrative logic adapts to the active solution
 */

import { getRandomScenario } from './scenarios.js';
import { randomizeWeaponLocations } from './weapons.js';
import { randomizeCharacterLocations } from './scenes.js';
import { getSuspectBoard, failedConfronts, hintCounts } from './deduction.js';
import { validateScenarioInitialization, validateReplayIntegrity, logDebugInfo, validateAccusationPrerequisites, isWeaponValidForScenario } from './validation.js';

export const gameState = {
    // Active scenario (randomly selected at game start)
    activeScenario: null,
    
    // Time system
    timeRemaining: 45,
    maxTime: 45,
    
    // Suspicion system
    suspicionLevel: 0,
    maxSuspicion: 100,
    
    // Current location
    currentLocation: 'grandHall',
    
    // Investigation progress
    visitedRooms: new Set(['grandHall']),
    examinedObjects: new Set(),
    interrogatedSuspects: new Set(),
    discoveredClues: new Set(),
    journalEntries: [],
    
    // Weapon system
    weaponLocations: {},
    foundWeapons: [],
    
    // Character placement (randomized each playthrough)
    characterLocations: {},
    
    // Autopsy system
    autopsyUnlocked: false,
    causeOfDeath: null,
    
    // Character profile data
    knownCharacters: {
        eleanor: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] },
        victor: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] },
        thomas: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] },
        doctor: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] },
        lydia: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] }
    },
    
    phase: 'investigation',
    
    accusation: {
        suspect: null,
        weapon: null
    },
    
    gameOver: false,
    ending: null,
    endingCause: null, // 'suspicion' when the killer noticed you before time ran out
    
    // Legacy support
    solution: null,
    suspicion: 0,
    collectedClues: null,
    characterProfiles: null,
    discoveredWeapons: null
};

function applyLegacyAccessors() {
    gameState.solution = gameState.activeScenario;
    Object.defineProperty(gameState, 'suspicion', {
        get: () => gameState.suspicionLevel,
        set: (val) => { gameState.suspicionLevel = val; },
        configurable: true
    });
    Object.defineProperty(gameState, 'collectedClues', {
        get: () => gameState.discoveredClues,
        configurable: true
    });
    Object.defineProperty(gameState, 'characterProfiles', {
        get: () => gameState.knownCharacters,
        configurable: true
    });
    Object.defineProperty(gameState, 'discoveredWeapons', {
        get: () => new Set(gameState.foundWeapons),
        configurable: true
    });
}

/**
 * Reset game state to initial values
 * Randomly selects scenario, weapon slots, and character rooms
 */
export function resetGameState() {
    failedConfronts.clear();
    hintCounts.clear();
    gameState.activeScenario = getRandomScenario();
    gameState.weaponLocations = randomizeWeaponLocations(gameState.activeScenario?.id || null);
    gameState.characterLocations = randomizeCharacterLocations();
    
    gameState.currentLocation = 'grandHall';
    gameState.phase = 'investigation';
    
    gameState.timeRemaining = 45;
    gameState.maxTime = 45;
    
    gameState.suspicionLevel = 0;
    
    gameState.visitedRooms = new Set(['grandHall']);
    gameState.examinedObjects = new Set();
    gameState.interrogatedSuspects = new Set();
    gameState.discoveredClues = new Set();
    gameState.journalEntries = [];
    gameState.foundWeapons = [];
    
    gameState.autopsyUnlocked = false;
    gameState.causeOfDeath = null;
    
    gameState.knownCharacters = {
        eleanor: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] },
        victor: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] },
        thomas: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] },
        doctor: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] },
        lydia: { unlocked: false, facts: [], suspicious: [], motives: [], opportunities: [] }
    };
    
    gameState.accusation = { suspect: null, weapon: null };
    gameState.gameOver = false;
    gameState.ending = null;
    gameState.endingCause = null;
    
    applyLegacyAccessors();
    
    validateScenarioInitialization();
    validateReplayIntegrity();
    logDebugInfo();
}

/**
 * Apply a previously saved plain object onto gameState
 * @param {object} data
 */
export function applyLoadedState(data) {
    gameState.activeScenario = data.activeScenario;
    gameState.timeRemaining = data.timeRemaining;
    gameState.maxTime = data.maxTime;
    gameState.suspicionLevel = data.suspicionLevel;
    gameState.maxSuspicion = data.maxSuspicion ?? 100;
    gameState.currentLocation = data.currentLocation || 'grandHall';
    gameState.visitedRooms = new Set(data.visitedRooms || ['grandHall']);
    gameState.examinedObjects = new Set(data.examinedObjects || []);
    gameState.interrogatedSuspects = new Set(data.interrogatedSuspects || []);
    gameState.discoveredClues = new Set(data.discoveredClues || []);
    gameState.journalEntries = data.journalEntries || [];
    gameState.weaponLocations = data.weaponLocations || {};
    gameState.foundWeapons = data.foundWeapons || [];
    gameState.characterLocations = data.characterLocations || {};
    gameState.autopsyUnlocked = !!data.autopsyUnlocked;
    gameState.causeOfDeath = data.causeOfDeath;
    gameState.knownCharacters = data.knownCharacters;
    gameState.phase = data.phase || 'investigation';
    gameState.accusation = data.accusation || { suspect: null, weapon: null };
    gameState.gameOver = !!data.gameOver;
    gameState.ending = data.ending;
    gameState.endingCause = data.endingCause || null;
    applyLegacyAccessors();
}

/**
 * Consume time
 * @param {number} amount - Amount of time to consume
 * @param {string} actionType - Type of action consuming time (for validation)
 * @returns {boolean} - True if time remains, false if game over
 */
export function consumeTime(amount = 1, actionType = 'unknown') {
    const timeBefore = gameState.timeRemaining;
    gameState.timeRemaining = Math.max(0, gameState.timeRemaining - amount);
    const timeAfter = gameState.timeRemaining;
    
    // Validate time consumption
    if (timeAfter >= timeBefore && amount > 0) {
        console.error(`VALIDATION ERROR: Time not consumed for action: ${actionType}. Before: ${timeBefore}, After: ${timeAfter}, Amount: ${amount}`);
    }
    
    if (gameState.timeRemaining <= 0) {
        gameState.gameOver = true;
        gameState.phase = 'ending';
        gameState.ending = 'timeout';
        return false;
    }
    
    return true;
}

/**
 * Increase suspicion
 * @param {number} amount - Amount to increase suspicion
 * @param {string} reason - Reason for suspicion increase (for validation)
 */
export function increaseSuspicion(amount = 10, reason = 'unknown') {
    // Validate suspicion increase
    if (amount < 0) {
        console.error(`VALIDATION ERROR: Suspicion cannot decrease. Reason: ${reason}`);
        return;
    }
    
    if (amount > 50 && !reason.includes('accusation') && !reason.includes('body')) {
        console.warn(`VALIDATION WARNING: Large suspicion increase (${amount}) for reason: ${reason}`);
    }
    
    gameState.suspicionLevel = Math.min(gameState.maxSuspicion, gameState.suspicionLevel + amount);

    // Reaching the limit means the killer has noticed you: same ending as running out of time
    if (gameState.suspicionLevel >= gameState.maxSuspicion && !gameState.gameOver && gameState.activeScenario
        && !reason.includes('accusation')) {
        gameState.gameOver = true;
        gameState.phase = 'ending';
        gameState.ending = 'timeout';
        gameState.endingCause = 'suspicion';
    }
}

/**
 * Add clue to journal
 * @param {string} clueId - Unique clue identifier
 * @param {string} title - Clue title
 * @param {string} text - Clue description
 */
export function addClue(clueId, title, text) {
    if (gameState.discoveredClues.has(clueId)) {
        return; // Already collected
    }
    
    gameState.discoveredClues.add(clueId);
    gameState.journalEntries.push({
        id: clueId,
        title,
        text,
        timestamp: gameState.maxTime - gameState.timeRemaining
    });
}

/**
 * Check if player can make accusation
 * Conditions: Low time remaining or enough clues collected
 */
export function canAccuse() {
    return gameState.timeRemaining <= 10 || gameState.discoveredClues.size >= 6;
}

/**
 * Make accusation
 * @param {string} suspect - Suspect ID
 * @param {string} weapon - Weapon ID
 */
export function makeAccusation(suspect, weapon) {
    
    // Consume time for making accusation
    consumeTime(1, 'accusation');
    
    gameState.accusation.suspect = suspect;
    gameState.accusation.weapon = weapon;
    
    // Determine ending based on active scenario
    if (!gameState.activeScenario) {
        gameState.ending = 'false';
        gameState.gameOver = true;
        gameState.phase = 'ending';
        increaseSuspicion(20, 'accusation_no_scenario'); // Wrong accusation increases suspicion
        return;
    }
    
    // Validate accusation prerequisites
    const validation = validateAccusationPrerequisites(suspect, weapon);
    
    // Guard: Autopsy must be unlocked
    if (!gameState.autopsyUnlocked) {
        gameState.ending = 'false';
        gameState.gameOver = true;
        gameState.phase = 'ending';
        increaseSuspicion(15, 'accusation_no_autopsy');
        console.warn('VALIDATION: Accusation attempted without autopsy');
        return;
    }
    
    const correctSuspect = suspect === gameState.activeScenario.culprit;
    const correctWeapon = gameState.activeScenario.validWeapons.includes(weapon);
    
    // Check autopsy consistency using validation function
    const weaponConsistent = isWeaponValidForScenario(weapon, gameState.activeScenario);
    
    // Check if player has discovered motive and opportunity for the suspect
    // (worked out from evidence in game/deduction.js: two motive pieces and two opportunity pieces)
    const board = getSuspectBoard(suspect);
    const hasMotive = board.motive.count >= board.motive.needed;
    const hasOpportunity = board.opportunity.count >= board.opportunity.needed;
    
    // Success requires: correct suspect, correct weapon, autopsy consistency, and evidence
    if (correctSuspect && correctWeapon && weaponConsistent && hasMotive && hasOpportunity) {
        gameState.ending = 'true';
    } else if (correctSuspect && correctWeapon && weaponConsistent) {
        // Right suspect and weapon, but missing evidence
        gameState.ending = 'partial';
        increaseSuspicion(5, 'accusation_missing_evidence');
    } else if (correctSuspect && !weaponConsistent) {
        // Right suspect but wrong weapon type (inconsistent with autopsy)
        gameState.ending = 'false_weapon_type';
        increaseSuspicion(15, 'accusation_wrong_weapon_type');
    } else if (correctSuspect && !correctWeapon) {
        // Right suspect but wrong weapon
        gameState.ending = 'partial';
        increaseSuspicion(10, 'accusation_wrong_weapon');
    } else {
        // Wrong suspect
        gameState.ending = 'false';
        increaseSuspicion(20, 'accusation_wrong_suspect');
    }
    
    gameState.gameOver = true;
    gameState.phase = 'ending';
}

/**
 * Update character profile with new information
 * @param {string} suspectId - Suspect ID
 * @param {string} fact - Fact to add
 * @param {boolean} suspicious - Whether this is suspicious behavior
 * @param {string} type - Type of information: 'fact', 'motive', 'opportunity', 'suspicious'
 */
export function updateCharacterProfile(suspectId, fact, suspicious = false, type = 'fact') {
    if (!gameState.knownCharacters[suspectId]) {
        return;
    }
    
    gameState.knownCharacters[suspectId].unlocked = true;
    
    if (type === 'motive') {
        if (!gameState.knownCharacters[suspectId].motives.includes(fact)) {
            gameState.knownCharacters[suspectId].motives.push(fact);
        }
    } else if (type === 'opportunity') {
        if (!gameState.knownCharacters[suspectId].opportunities.includes(fact)) {
            gameState.knownCharacters[suspectId].opportunities.push(fact);
        }
    } else if (suspicious) {
        if (!gameState.knownCharacters[suspectId].suspicious.includes(fact)) {
            gameState.knownCharacters[suspectId].suspicious.push(fact);
        }
    } else {
        if (!gameState.knownCharacters[suspectId].facts.includes(fact)) {
            gameState.knownCharacters[suspectId].facts.push(fact);
        }
    }
}

/**
 * Unlock autopsy
 * @param {string} causeOfDeath - Cause of death ('poison', 'laceration', 'blunt_trauma', 'precision_incision')
 */
export function unlockAutopsy() {
    if (!gameState.activeScenario) {
        return; // Cannot unlock without scenario
    }
    
    gameState.autopsyUnlocked = true;
    gameState.causeOfDeath = gameState.activeScenario.causeOfDeath;
    
    // Add autopsy clue to journal using scenario's autopsyText from narrative data
    addClue('autopsy', 'Autopsy Report', gameState.activeScenario.autopsyText);
}

/**
 * Check if a weapon is consistent with autopsy
 * @param {string} weaponId - Weapon ID
 * @returns {boolean} True if weapon matches autopsy cause of death
 */
export function isWeaponConsistentWithAutopsy(weaponId) {
    if (!gameState.autopsyUnlocked || !gameState.causeOfDeath) {
        return true; // Can't check if autopsy not unlocked
    }
    
    if (!gameState.activeScenario) {
        return false;
    }
    
    // Check if weapon is in validWeapons array from scenario
    return gameState.activeScenario.validWeapons.includes(weaponId);
}

