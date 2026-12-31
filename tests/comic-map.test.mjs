import test from 'node:test';
import assert from 'node:assert/strict';
import { OPENING_COMIC_ID, resolveEndingComicId } from '../game/comic-map.js';

test('opening comic uses a neutral id', () => {
    assert.equal(OPENING_COMIC_ID, 'cs-01');
});

test('true endings map by active scenario', () => {
    assert.equal(resolveEndingComicId({ ending: 'true', scenarioId: 'wife_poison', autopsyUnlocked: true }), 'cs-02');
    assert.equal(resolveEndingComicId({ ending: 'true', scenarioId: 'victor_sharp', autopsyUnlocked: true }), 'cs-03');
    assert.equal(resolveEndingComicId({ ending: 'true', scenarioId: 'gardener_blunt', autopsyUnlocked: true }), 'cs-04');
    assert.equal(resolveEndingComicId({ ending: 'true', scenarioId: 'doctor_precision', autopsyUnlocked: true }), 'cs-05');
    assert.equal(resolveEndingComicId({ ending: 'true', scenarioId: 'maid_knife', autopsyUnlocked: true }), 'cs-06');
});

test('partial ending maps to incomplete justice comic', () => {
    assert.equal(resolveEndingComicId({ ending: 'partial', scenarioId: 'wife_poison', autopsyUnlocked: true }), 'cs-07');
});

test('wrong accusation with autopsy maps to cs-08', () => {
    assert.equal(resolveEndingComicId({ ending: 'false', scenarioId: 'victor_sharp', autopsyUnlocked: true }), 'cs-08');
});

test('accusation without autopsy maps to cs-09 even if the named suspect is correct', () => {
    assert.equal(resolveEndingComicId({ ending: 'false', scenarioId: 'wife_poison', autopsyUnlocked: false }), 'cs-09');
});

test('inconsistent evidence maps to cs-10', () => {
    assert.equal(resolveEndingComicId({ ending: 'false_weapon_type', scenarioId: 'maid_knife', autopsyUnlocked: true }), 'cs-10');
});

test('timeout maps to cs-11', () => {
    assert.equal(resolveEndingComicId({ ending: 'timeout', scenarioId: 'doctor_precision', autopsyUnlocked: false }), 'cs-11');
});

test('unknown endings produce no comic', () => {
    assert.equal(resolveEndingComicId({ ending: 'mystery', scenarioId: 'wife_poison', autopsyUnlocked: true }), null);
    assert.equal(resolveEndingComicId({ ending: 'true', scenarioId: 'unknown', autopsyUnlocked: true }), null);
    assert.equal(resolveEndingComicId({}), null);
});

test('suspicion ending uses the Inconsistent Evidence comic, running out of time keeps cs-11', () => {
    assert.equal(resolveEndingComicId({ ending: 'timeout', scenarioId: 'wife_poison', autopsyUnlocked: false, cause: 'suspicion' }), 'cs-10');
    assert.equal(resolveEndingComicId({ ending: 'timeout', scenarioId: 'wife_poison', autopsyUnlocked: false }), 'cs-11');
});
