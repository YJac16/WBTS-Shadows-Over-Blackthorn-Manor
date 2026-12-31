/**
 * Comic cutscene mapping.
 *
 * Player-facing code should only ever receive a neutral comic id (cs-01 … cs-11).
 * Scenario ids stay inside this module.
 */

export const OPENING_COMIC_ID = 'cs-01';

const TRUE_ENDING_COMICS = {
    wife_poison: 'cs-02',
    victor_sharp: 'cs-03',
    gardener_blunt: 'cs-04',
    doctor_precision: 'cs-05',
    maid_knife: 'cs-06'
};

/**
 * Resolve which comic, if any, should play for a finished case.
 *
 * Matches the live ending ids produced by makeAccusation / consumeTime:
 * - true
 * - partial
 * - false (split by whether the body was examined)
 * - false_weapon_type
 * - timeout
 *
 * @param {object} input
 * @param {string|null} input.ending
 * @param {string|null} input.scenarioId
 * @param {boolean} input.autopsyUnlocked
 * @returns {string|null}
 */
export function resolveEndingComicId({ ending, scenarioId, autopsyUnlocked, cause } = {}) {
    if (!ending) return null;

    if (ending === 'true') {
        return TRUE_ENDING_COMICS[scenarioId] || null;
    }
    if (ending === 'partial') {
        return 'cs-07';
    }
    if (ending === 'false') {
        return autopsyUnlocked ? 'cs-08' : 'cs-09';
    }
    if (ending === 'false_weapon_type') {
        return 'cs-10';
    }
    if (ending === 'timeout') {
        // being noticed (suspicion 100) is not running out of time: use the Inconsistent Evidence comic
        return cause === 'suspicion' ? 'cs-10' : 'cs-11';
    }
    return null;
}

export function comicMetaPath(comicId) {
    return `comics/${comicId}/meta.json`;
}

export function comicSlicePath(comicId, file) {
    return `comics/${comicId}/${file}`;
}
