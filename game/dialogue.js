/**
 * Adaptive Dialogue System
 *
 * Full spoken lines per character per scenario.
 * Culprits stay guarded; innocents lead the narrative trail.
 */

import { gameState } from './state.js';

const BASE_OPENERS = {
    eleanor: 'I can\'t believe he\'s gone. We had our differences, but this is terrible.',
    victor: 'This is a disaster. Charles and I had unfinished business — important business.',
    thomas: 'I... I don\'t know what happened. I was just doing my work.',
    doctor: 'I examined the body. The cause of death is clear, but the circumstances are troubling.',
    lydia: 'I was in the kitchen most of the evening. This is all so terrible.'
};

// Guarded, not guilty-sounding: a culprit's first conversation gives nothing away.
const CULPRIT_CLOSERS = {
    eleanor: 'I would rather not speak of private matters tonight. Ask what you must, and be quick about it.',
    victor: 'I have said what I intend to say. Charles and I disagreed, as partners do, and that is all.',
    thomas: 'I did my rounds as I always do. Ask anyone. I keep my head down and my hands busy.',
    doctor: 'I will answer what is medically relevant. The rest is conjecture, and I do not deal in conjecture.',
    lydia: 'I only want to do my work and keep my place. Please, I have nothing more to say.'
};

/**
 * Spoken lead lines keyed by scenario then suspect — clearer than raw notes alone
 */
const DIALOGUE_LEADS = {
    wife_poison: {
        eleanor: 'No one tells a widow anything in this house. I could not say how he died.',
        victor: 'Poison is a household weapon. A business quarrel ends with raised voices, not a silent cup.',
        thomas: 'Lady Eleanor made his drink that night. I remember because it was so unusual.',
        doctor: 'No struggle. No wounds. Only what he swallowed. He was poisoned — that much is medical fact.',
        lydia: 'I saw her carry a tray to the study. Whatever was in that cup... I wish I had looked closer.'
    },
    victor_sharp: {
        eleanor: 'Victor stormed out after shouting about the accounts. Charles meant to cut him off.',
        victor: 'We argued numbers, nothing else. I fail to see why my accounts matter tonight.',
        thomas: 'Shouting, then metal scraping. Then quiet. Something sharp was used in that room.',
        doctor: 'These are stab wounds from a slender blade — personal, not surgical. Find that blade.',
        lydia: 'Victor begged for one more day. Charles would not give it. That is when the shouting started.'
    },
    gardener_blunt: {
        eleanor: 'Charles was going to dismiss staff. Thomas knew his place was next — fear makes people reckless.',
        victor: 'Thomas hovered by the study with something dark in his grip. Call it a tool if you like.',
        thomas: 'The floor was wet in there. I heard he fell. These old study floors are treacherous in a storm.',
        doctor: 'The skull was struck from behind with force. A fall does not do this. Look for a heavy iron weapon.',
        lydia: 'Thomas stood outside the study holding something long. I told myself it was gardening work.'
    },
    doctor_precision: {
        eleanor: 'Charles kept papers about medical malpractice locked away. He was ready to expose someone.',
        victor: 'Whitlock\'s reputation was cracking. Charles said he would report it — no more covering up.',
        thomas: 'The doctor stayed alone with Charles after we left. Only a physician would make a cut that neat.',
        doctor: 'I examined him as any physician would. The cause of death is a medical matter, not a parlour game.',
        lydia: 'He arrived early with his bag, calm as a house call. Looking back, that calm frightens me.'
    },
    maid_knife: {
        eleanor: 'Lydia was to be dismissed for theft. Charles would not keep a thief under this roof.',
        victor: 'A servant\'s secret can cut deep. Charles was angry about missing silver — and about Lydia.',
        thomas: 'She left the kitchen late, wiping her hands, crying. A kitchen knife was missing from the block.',
        doctor: 'These cuts are frantic and domestic — a kitchen blade, not a scalpel. Ask who works the kitchen.',
        lydia: 'I serve the meals and keep the kitchen. I was nowhere near the study tonight.'
    }
};

/**
 * Get dialogue for a suspect based on active scenario
 * @param {string} suspectId
 * @returns {object}
 */
export function getBestDialogue(suspectId) {
    const opener = BASE_OPENERS[suspectId] || '...';

    if (!gameState.activeScenario) {
        return {
            text: opener,
            suspicionIncrease: 5
        };
    }

    const scenario = gameState.activeScenario;
    const isCulprit = suspectId === scenario.culprit;
    const lead = DIALOGUE_LEADS[scenario.id]?.[suspectId]
        || scenario.narrativeNotes?.[suspectId]
        || '';

    let text = opener;
    if (lead) {
        text += ' ' + lead;
    }
    if (isCulprit) {
        text += ' ' + (CULPRIT_CLOSERS[suspectId] || '');
    }

    // The same for everyone: the meter must not tell you who the culprit is
    const suspicionIncrease = 3;

    return {
        text: text.trim(),
        suspicionIncrease
    };
}

/**
 * Previously granted the culprit's motive and opportunity automatically after one
 * conversation. Evidence is now worked out in game/deduction.js (spread across rooms,
 * statements and confrontations), so a conversation no longer hands it over.
 * Kept as a no-op so existing callers keep working.
 */
export function updateProfileFromDialogue() {
    // intentionally empty
}
