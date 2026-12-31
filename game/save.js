/**
 * Persist game progress in localStorage so refresh does not restart.
 */

import { gameState, applyLoadedState, resetGameState } from './state.js';
import { getScenarioById } from './scenarios.js';
import { migrateWeaponPlacements, ALL_WEAPONS } from './weapons.js';
import { validateWeaponPlacements } from './validation.js';
import { migrateLegacyEvidence } from './deduction.js';

const SAVE_KEY = 'wbts_blackthorn_save_v1';

/**
 * Serialize gameState for storage
 * @returns {object}
 */
export function serializeGameState() {
    return {
        version: 1,
        deductionVersion: 2,
        activeScenarioId: gameState.activeScenario?.id || null,
        timeRemaining: gameState.timeRemaining,
        maxTime: gameState.maxTime,
        suspicionLevel: gameState.suspicionLevel,
        maxSuspicion: gameState.maxSuspicion,
        currentLocation: gameState.currentLocation,
        visitedRooms: Array.from(gameState.visitedRooms || []),
        examinedObjects: Array.from(gameState.examinedObjects || []),
        interrogatedSuspects: Array.from(gameState.interrogatedSuspects || []),
        discoveredClues: Array.from(gameState.discoveredClues || []),
        journalEntries: gameState.journalEntries || [],
        weaponLocations: gameState.weaponLocations || {},
        foundWeapons: gameState.foundWeapons || [],
        characterLocations: gameState.characterLocations || {},
        autopsyUnlocked: gameState.autopsyUnlocked,
        causeOfDeath: gameState.causeOfDeath,
        knownCharacters: gameState.knownCharacters,
        phase: gameState.phase,
        accusation: gameState.accusation,
        gameOver: gameState.gameOver,
        ending: gameState.ending,
        endingCause: gameState.endingCause
    };
}

/**
 * Save current game to localStorage
 */
export function saveGame() {
    try {
        if (!gameState.activeScenario) {
            return;
        }
        // Do not keep finished games as resumable saves
        if (gameState.gameOver) {
            clearSave();
            return;
        }
        localStorage.setItem(SAVE_KEY, JSON.stringify(serializeGameState()));
    } catch (err) {
        console.warn('Could not save game:', err);
    }
}

/**
 * Load saved game into gameState
 * @returns {boolean} True if a valid in-progress save was restored
 */
export function loadGame() {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) {
            return false;
        }

        const data = JSON.parse(raw);
        if (!data || data.gameOver || !data.activeScenarioId) {
            clearSave();
            return false;
        }

        const scenario = getScenarioById(data.activeScenarioId);
        if (!scenario) {
            clearSave();
            return false;
        }

        if (!data.characterLocations || Object.keys(data.characterLocations).length !== 5) {
            clearSave();
            return false;
        }

        if (!data.weaponLocations || Object.keys(data.weaponLocations).length !== 5) {
            clearSave();
            return false;
        }

        // Migrate weapon placements on the parsed save before validation / applying.
        const migrated = migrateWeaponPlacements({
            weaponLocations: data.weaponLocations,
            foundWeapons: data.foundWeapons || [],
            examinedObjects: data.examinedObjects || []
        }, data.activeScenarioId);

        let next = data;
        if (migrated.changed) {
            next = {
                ...data,
                weaponLocations: migrated.weaponLocations,
                foundWeapons: migrated.foundWeapons,
                examinedObjects: migrated.examinedObjects
            };
            if (migrated.recoveredWeapons.length > 0) {
                const clues = new Set(next.discoveredClues || []);
                const journal = [...(next.journalEntries || [])];
                for (const weaponId of migrated.recoveredWeapons) {
                    const clueId = `weapon_${weaponId}`;
                    if (clues.has(clueId)) continue;
                    const w = ALL_WEAPONS[weaponId];
                    clues.add(clueId);
                    journal.push({
                        id: clueId,
                        title: `Weapon Found: ${w.name}`,
                        text: `Found: ${w.name}. ${w.description}`,
                        timestamp: (next.maxTime ?? 30) - (next.timeRemaining ?? 0)
                    });
                }
                next = { ...next, discoveredClues: Array.from(clues), journalEntries: journal };
            }
        }

        // Saves from before evidence was spread out: keep the credit the culprit already had
        if (next.deductionVersion !== 2) {
            const legacy = migrateLegacyEvidence(next.knownCharacters, scenario.culprit);
            if (legacy.length > 0) {
                next = { ...next, discoveredClues: Array.from(new Set([...(next.discoveredClues || []), ...legacy])), deductionVersion: 2 };
            } else {
                next = { ...next, deductionVersion: 2 };
            }
            try { localStorage.setItem(SAVE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
        }

        applyLoadedState({
            ...next,
            activeScenario: scenario
        });

        validateWeaponPlacements();

        if (migrated.changed) {
            try {
                // Persist migrated data, keeping unknown saved fields and version 1
                localStorage.setItem(SAVE_KEY, JSON.stringify({ ...next, version: next.version ?? 1 }));
            } catch (err) {
                console.warn('Could not persist migrated save:', err);
            }
        }

        return true;
    } catch (err) {
        console.warn('Could not load save:', err);
        clearSave();
        return false;
    }
}

/**
 * Whether a resumable in-progress save exists
 * @returns {boolean}
 */
export function hasSave() {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) {
            return false;
        }
        const data = JSON.parse(raw);
        return Boolean(data && !data.gameOver && data.activeScenarioId);
    } catch {
        return false;
    }
}

/**
 * Clear saved game
 */
export function clearSave() {
    try {
        localStorage.removeItem(SAVE_KEY);
    } catch (err) {
        console.warn('Could not clear save:', err);
    }
}

/**
 * Start a new run (clears save and resets state)
 */
export function startNewGame() {
    clearSave();
    resetGameState();
    saveGame();
}
