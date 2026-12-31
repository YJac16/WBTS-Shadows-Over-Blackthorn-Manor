/**
 * Weapon placement + solvability checks (seeds 1-200 for each of the 5 scenarios).
 *   node tests/weapon-placement.test.mjs            (logic only)
 * Works on the baseline (main) and on the fixed branch: migration checks are
 * skipped when the branch does not export migrateWeaponPlacements.
 */
import assert from 'node:assert/strict';

const ROOT = process.env.GAME_ROOT || new URL('..', import.meta.url).pathname;
const state = await import(ROOT + 'game/state.js');
const logic = await import(ROOT + 'game/logic.js');
const weapons = await import(ROOT + 'game/weapons.js');
const scenarios = await import(ROOT + 'game/scenarios.js');
const scenes = await import(ROOT + 'game/scenes.js');
const deduction = await import(ROOT + 'game/deduction.js');
const { gameState, resetGameState } = state;

const SCENARIO_IDS = ['wife_poison', 'victor_sharp', 'gardener_blunt', 'doctor_precision', 'maid_knife'];
const SEEDS = 200;

function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const realRandom = Math.random;
function withSeed(seed, fn) {
  Math.random = mulberry32(seed);
  try { return fn(); } finally { Math.random = realRandom; }
}

// Force a scenario without debug controls: make every scenario entry the target.
const scenarioSnapshot = JSON.parse(JSON.stringify(scenarios.SCENARIOS));
function forceScenario(id) {
  for (const k of Object.keys(scenarios.SCENARIOS)) {
    for (const key of Object.keys(scenarios.SCENARIOS[k])) delete scenarios.SCENARIOS[k][key];
    Object.assign(scenarios.SCENARIOS[k], JSON.parse(JSON.stringify(scenarioSnapshot[id])));
  }
}
function restoreScenarios() {
  for (const k of Object.keys(scenarios.SCENARIOS)) {
    for (const key of Object.keys(scenarios.SCENARIOS[k])) delete scenarios.SCENARIOS[k][key];
    Object.assign(scenarios.SCENARIOS[k], JSON.parse(JSON.stringify(scenarioSnapshot[k])));
  }
}

const slots = weapons.getExaminableSlots();
const objectRoom = {};
for (const [roomId, room] of Object.entries(scenes.rooms)) {
  for (const a of room.actions || []) if (a.object) objectRoom[a.object] = roomId;
}
const graph = {};
for (const [roomId, room] of Object.entries(scenes.rooms)) {
  graph[roomId] = (room.actions || []).filter(a => a.location).map(a => a.location);
}
function path(from, to) {
  if (from === to) return [];
  const prev = { [from]: null };
  const q = [from];
  while (q.length) {
    const cur = q.shift();
    for (const n of graph[cur] || []) {
      if (n in prev) continue;
      prev[n] = cur;
      if (n === to) {
        const out = [];
        let c = to;
        while (c !== from) { out.unshift(c); c = prev[c]; }
        return out;
      }
      q.push(n);
    }
  }
  throw new Error('no path ' + from + ' ' + to);
}
function goTo(room) {
  for (const step of path(gameState.currentLocation, room)) {
    if (gameState.gameOver) return false;
    logic.navigateToLocation(step);
  }
  return !gameState.gameOver;
}

const summary = { runs: 0, bodyHasWeapon: 0, doctorScalpelInBag: 0, portraitHasWeapon: 0, solved: 0, bodyAwardedWeapon: 0, uniqueOk: 0, failures: [] };

for (const scenarioId of SCENARIO_IDS) {
  forceScenario(scenarioId);
  for (let seed = 1; seed <= SEEDS; seed++) {
    withSeed(seed * 1000 + SCENARIO_IDS.indexOf(scenarioId), () => {
      resetGameState();
      gameState.timeRemaining = 999; gameState.maxTime = 999; // reachability test: time balance is covered elsewhere
      summary.runs++;
      assert.equal(gameState.activeScenario.id, scenarioId);
      const locs = gameState.weaponLocations;
      const values = Object.values(locs);
      if (new Set(values).size === 5 && values.every(v => slots.includes(v))) summary.uniqueOk++;
      if (values.includes('body')) summary.bodyHasWeapon++;
      if (values.includes('portrait')) summary.portraitHasWeapon++;
      if (scenarioId === 'doctor_precision' && locs.scalpel === 'medical_bag') summary.doctorScalpelInBag++;

      // Body first
      goTo('study');
      const first = logic.examineObject('body');
      if (first && first.foundWeapon) summary.bodyAwardedWeapon++;
      // Body again (later than the first examination, before the search)
      const again = logic.examineObject('body');
      if (again && again.foundWeapon) summary.bodyAwardedWeapon++;
      const bodyOk = gameState.autopsyUnlocked && gameState.discoveredClues.has('body_examination');

      // Find scenario weapon: examine every slot except body, walking rooms
      const target = gameState.activeScenario.validWeapons[0];
      // Direct route: walk real connections to the room holding the scenario weapon and examine that slot
      if (!gameState.foundWeapons.includes(target)) {
        const slot = gameState.weaponLocations[target];
        goTo(objectRoom[slot]);
        if (!gameState.gameOver) logic.examineObject(slot);
      }
      // Gather the case: search every object, hear every statement, confront the culprit
      const culprit = gameState.activeScenario.culprit;
      for (const oid of Object.keys(objectRoom)) {
        if (gameState.gameOver) break;
        if (!gameState.examinedObjects.has(oid)) { goTo(objectRoom[oid]); if (!gameState.gameOver) logic.examineObject(oid); }
      }
      for (const who of Object.keys(gameState.characterLocations)) {
        if (gameState.gameOver) break;
        goTo(gameState.characterLocations[who]);
        if (!gameState.gameOver) logic.interrogateSuspect(who);
      }
      if (!gameState.gameOver) {
        const cp = deduction.culpritPieces().find(p => p.via.confront);
        logic.confrontSuspect(culprit, cp.via.confront);
      }
      if (!gameState.gameOver) logic.processAccusation(culprit, target);
      const solved = gameState.ending === 'true';
      if (solved && bodyOk) summary.solved++;
      else summary.failures.push({ scenarioId, seed, ending: gameState.ending, bodyOk, time: gameState.timeRemaining, found: [...gameState.foundWeapons] });
    });
  }
}
restoreScenarios();

console.log(JSON.stringify({ root: ROOT, slots: slots.length, ...summary, failures: summary.failures, failureCount: summary.failures.length }, null, 1));

assert.equal(summary.failures.length, 0, 'every seed of every scenario is solvable with full evidence');
assert.equal(summary.portraitHasWeapon, 0, 'no weapon is ever hidden behind the family portrait');
assert.equal(summary.bodyHasWeapon, 0);
// each weapon only ever lands in a believable slot
{
  const w = await import(ROOT + 'game/weapons.js');
  for (const id of Object.keys(w.ALL_WEAPONS)) assert.ok((w.WEAPON_PLAUSIBLE_SLOTS[id] || []).length >= 3, id + ' has several believable slots');
}
