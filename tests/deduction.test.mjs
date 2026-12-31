/**
 * Deduction logic: motive/opportunity are evidence-gated, confront works, red herrings clear.
 *   node tests/deduction.test.mjs
 */
import assert from 'node:assert/strict';

const ROOT = process.env.GAME_ROOT || new URL('..', import.meta.url).pathname;
const { gameState, resetGameState, addClue } = await import(ROOT + 'game/state.js');
const logic = await import(ROOT + 'game/logic.js');
const scenarios = await import(ROOT + 'game/scenarios.js');
const scenes = await import(ROOT + 'game/scenes.js');
const ded = await import(ROOT + 'game/deduction.js');
const { migrateLegacyEvidence } = ded;

const IDS = ['wife_poison', 'victor_sharp', 'gardener_blunt', 'doctor_precision', 'maid_knife'];
const snap = JSON.parse(JSON.stringify(scenarios.SCENARIOS));
function force(id) {
  for (const k of Object.keys(scenarios.SCENARIOS)) {
    for (const key of Object.keys(scenarios.SCENARIOS[k])) delete scenarios.SCENARIOS[k][key];
    Object.assign(scenarios.SCENARIOS[k], JSON.parse(JSON.stringify(snap[id])));
  }
}
function restore() {
  for (const k of Object.keys(scenarios.SCENARIOS)) {
    for (const key of Object.keys(scenarios.SCENARIOS[k])) delete scenarios.SCENARIOS[k][key];
    Object.assign(scenarios.SCENARIOS[k], JSON.parse(JSON.stringify(snap[k])));
  }
}
const graph = {};
for (const [id, room] of Object.entries(scenes.rooms)) graph[id] = (room.actions || []).filter(a => a.location).map(a => a.location);
function path(from, to) {
  if (from === to) return [];
  const prev = { [from]: null }; const q = [from];
  while (q.length) {
    const c = q.shift();
    for (const n of graph[c] || []) {
      if (n in prev) continue; prev[n] = c;
      if (n === to) { const out = []; let x = to; while (x !== from) { out.unshift(x); x = prev[x]; } return out; }
      q.push(n);
    }
  }
  throw new Error('no path');
}
function goTo(room) { for (const s of path(gameState.currentLocation, room)) logic.navigateToLocation(s); }
const objRoom = {};
for (const [r, room] of Object.entries(scenes.rooms)) for (const a of room.actions || []) if (a.object) objRoom[a.object] = r;
function examine(obj) { goTo(objRoom[obj]); return logic.examineObject(obj); }
function talk(id) { goTo(gameState.characterLocations[id]); return logic.interrogateSuspect(id); }
function fresh(id) { force(id); resetGameState(); gameState.timeRemaining = 500; gameState.maxTime = 500; }

let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };

for (const sid of IDS) {
  fresh(sid);
  const culprit = gameState.activeScenario.culprit;
  const pieces = ded.culpritPieces();
  ok(pieces.filter(p => p.kind === 'motive').length >= 3, sid + ' has >=3 motive pieces');
  ok(pieces.filter(p => p.kind === 'opportunity').length >= 3, sid + ' has >=3 opportunity pieces');

  // 1) a conversation with the culprit alone reveals NOTHING
  talk(culprit);
  let b = ded.getSuspectBoard(culprit);
  ok(b.motive.count === 0 && b.opportunity.count === 0, sid + ': talking to the culprit alone reveals no motive/opportunity');
  ok(!ded.hasCase(culprit), sid + ': no case yet');

  // 2) pieces are in different rooms (not all reachable in a single room)
  const rooms = new Set();
  for (const p of pieces) {
    if (p.via.clue) {
      for (const [oid, o] of Object.entries(scenes.objects)) if (o.getClueId && o.getClueId() === p.via.clue) rooms.add(objRoom[oid]);
    } else if (p.via.talk) rooms.add('talk:' + gameState.characterLocations[p.via.talk]);
  }
  ok(rooms.size >= 3, sid + ': evidence spread over 3+ places (' + [...rooms].join(',') + ')');

  // 3) gather everything the world offers: examine every object, talk to everyone
  for (const oid of Object.keys(objRoom)) examine(oid);
  for (const who of Object.keys(scenes.suspects)) talk(who);
  b = ded.getSuspectBoard(culprit);
  ok(b.motive.count >= 2 && b.opportunity.count >= 2, sid + ': searching + talking builds a case (m' + b.motive.count + ' o' + b.opportunity.count + ')');

  // 4) the confront piece is NOT available without confronting
  const cpiece = pieces.find(p => p.via.confront);
  ok(cpiece, sid + ' has a confront piece');
  ok(!gameState.discoveredClues.has(cpiece.id), sid + ': confront piece stays locked until confronted');
  const susp0 = gameState.suspicionLevel;
  const miss = logic.confrontSuspect(culprit, 'body_examination');
  ok(gameState.suspicionLevel === susp0, sid + ': a valid or warned confront costs no suspicion');
  ok(miss.outcome === 'hint' || miss.outcome === 'valid', sid + ': wrong evidence gives a free warning first (' + miss.outcome + ')');
  const hit = logic.confrontSuspect(culprit, cpiece.via.confront);
  ok(hit.outcome === 'contradiction' && gameState.discoveredClues.has(cpiece.id), sid + ': right evidence unlocks a new clue');
  ok(logic.confrontSuspect(culprit, cpiece.via.confront).outcome === 'repeat', sid + ': confronting twice gives nothing new');

  // 5) red herrings: found, count against the innocent, and clear
  for (const sus of Object.keys(scenes.suspects).filter(s => s !== culprit)) {
    const nb = ded.getSuspectBoard(sus);
    ok(nb.motive.items.length === 1 && nb.opportunity.items.length === 1, sid + ': ' + sus + ' has a red-herring motive and opportunity once searched');
    ok(nb.motive.count <= 1 && nb.opportunity.count <= 1, sid + ': ' + sus + ' can never reach 2 pieces (no false case)');
    ok(!ded.hasCase(sus), sid + ': innocent ' + sus + ' never has a case');
    const mh = ded.HERRINGS[sus].motive, oh = ded.HERRINGS[sus].opportunity;
    const r1 = logic.confrontSuspect(sus, mh.id);
    ok(r1.outcome === 'explained' || r1.outcome === 'repeat', sid + ': ' + sus + ' motive clears');
    const r2 = logic.confrontSuspect(sus, oh.id);
    ok(r2.outcome === 'explained' || r2.outcome === 'repeat', sid + ': ' + sus + ' opportunity clears');
    const ab = ded.getSuspectBoard(sus);
    ok(ab.motive.count === 0 && ab.opportunity.count === 0, sid + ': ' + sus + ' fully cleared');
  }
}

// Endings keep their rules, fed by the new evidence
for (const sid of IDS) {
  const run = (prep) => {
    fresh(sid);
    const s = gameState.activeScenario;
    prep(s);
    return s;
  };
  // no evidence: right suspect + weapon after autopsy -> partial, not true
  run((s) => {
    examine('body');
    gameState.foundWeapons.push(s.validWeapons[0]);
    logic.processAccusation(s.culprit, s.validWeapons[0]);
    assert.equal(gameState.ending, 'partial', sid + ' without evidence is partial'); checks++;
  });
  // full evidence: true
  run((s) => {
    examine('body');
    for (const oid of Object.keys(objRoom)) examine(oid);
    for (const who of Object.keys(scenes.suspects)) talk(who);
    const cp = ded.culpritPieces().find(p => p.via.confront);
    logic.confrontSuspect(s.culprit, cp.via.confront);
    if (!gameState.foundWeapons.includes(s.validWeapons[0])) gameState.foundWeapons.push(s.validWeapons[0]);
    logic.processAccusation(s.culprit, s.validWeapons[0]);
    assert.equal(gameState.ending, 'true', sid + ' with evidence is true'); checks++;
  });
  // wrong suspect: false
  run((s) => {
    examine('body');
    const other = Object.keys(scenes.suspects).find(x => x !== s.culprit);
    gameState.foundWeapons.push(s.validWeapons[0]);
    logic.processAccusation(other, s.validWeapons[0]);
    assert.equal(gameState.ending, 'false', sid + ' wrong suspect is false'); checks++;
  });
}

// Legacy saves keep credit
fresh('wife_poison');
{
  const known = { eleanor: { motives: ['x'], opportunities: ['y'] } };
  const ids = migrateLegacyEvidence(known, 'eleanor');
  ids.forEach(i => addClue(i, 'legacy', 'legacy'));
  const b = ded.getSuspectBoard('eleanor');
  ok(b.motive.count >= 2 && b.opportunity.count >= 2, 'old saves keep their culprit credit');
  ok(migrateLegacyEvidence({ eleanor: { motives: [], opportunities: [] } }, 'eleanor').length === 0, 'old saves without evidence get no credit');
}

// Final endings read as final, with bold labels and clean punctuation
for (const sid of IDS) {
  fresh(sid);
  const s = gameState.activeScenario;
  gameState.accusation = { suspect: s.culprit, weapon: s.validWeapons[0] };
  const t = scenes.getEnding('true').text;
  ok(!/\.—|\.\s*—/.test(t) && /\*\*TRUE ENDING/.test(t) && !/\.\./.test(t), sid + ': true ending punctuation is clean');
  gameState.accusation = { suspect: Object.keys(scenes.suspects).find(x => x !== s.culprit), weapon: s.validWeapons[0] };
  gameState.autopsyUnlocked = true;
  for (const k of ['false', 'false_weapon_type']) {
    const e = scenes.getEnding(k).text;
    ok(!/reconsider|investigation continues/i.test(e), sid + ': ' + k + ' ending reads as final');
    ok(/\*\*[A-Z]/.test(e), sid + ': ' + k + ' ending has a bold label');
  }
  gameState.autopsyUnlocked = false;
  ok(/\*\*[A-Z]/.test(scenes.getEnding('false').text), sid + ': no-autopsy ending has a bold label');
}

// New rules: evasive culprits, free confront action, valid evidence, suspicion limit, no verdict in the journal
for (const sid of IDS) {
  fresh(sid);
  const s = gameState.activeScenario;
  const bad = /didn't mean|I swear|my reasons|no choice|beyond anything|I did it|accident, I/i;
  for (const who of Object.keys(scenes.suspects)) {
    const d = (await import(ROOT + 'game/dialogue.js')).getBestDialogue(who);
    ok(!bad.test(d.text), sid + ': ' + who + "'s first conversation is not self-incriminating");
  }
  const sus = () => gameState.suspicionLevel;
  const t0 = gameState.timeRemaining;
  talk(s.culprit);
  const afterFirst = sus();
  const tt = gameState.timeRemaining;
  logic.interrogateSuspect(s.culprit);
  ok(sus() === afterFirst, sid + ': talking again adds no suspicion');
  // free confront action is offered where someone stands, once there is something in the journal
  examine('body');
  goTo(gameState.characterLocations[s.culprit]);
  const acts = logic.getAvailableActions();
  const ca = acts.find((a) => a.type === 'confront' && a.target === s.culprit);
  ok(ca && ca.timeCost === 0, sid + ': a free Confront action is offered');
  // autopsy is valid evidence against an accident story, for anyone, at no cost
  const tBefore = gameState.timeRemaining, sBefore = sus();
  const r = logic.confrontSuspect(s.culprit, 'body_examination');
  ok(['valid', 'contradiction', 'explained', 'repeat'].includes(r.outcome) && gameState.timeRemaining === tBefore && sus() === sBefore, sid + ': autopsy is accepted as evidence, free');
  // a second identical miss costs suspicion
  const junk = 'family_portrait';
  addClue(junk, 'Portrait', 'x');
  const m1 = logic.confrontSuspect(s.culprit, junk), s1 = sus();
  const m2 = logic.confrontSuspect(s.culprit, junk);
  ok(m1.outcome === 'hint' && m2.outcome === 'nothing' && sus() === s1 + 2, sid + ': repeating a miss raises suspicion');
}
{
  fresh('gardener_blunt');
  examine('body');
  const r = logic.confrontSuspect('thomas', 'body_examination');
  ok(r.outcome === 'valid' && gameState.discoveredClues.has('thomas_fall_story'), 'the autopsy breaks Thomas\'s "he fell" story');
}
{
  fresh('wife_poison');
  gameState.suspicionLevel = 99;
  examine('desk');
  ok(gameState.gameOver && gameState.ending === 'timeout', 'suspicion 100 ends the game (timeout ending)');
  fresh('wife_poison');
  ok(!gameState.gameOver, 'a fresh game is not over');
  // careful play stays well under the limit
  examine('body'); examine('desk'); examine('vanity'); examine('medical_supplies'); examine('cabinet');
  for (const who of Object.keys(scenes.suspects)) talk(who);
  ok(gameState.suspicionLevel < 50, 'careful play stays well below the suspicion limit (' + gameState.suspicionLevel + ')');
}

// Autopsy report (clue id 'autopsy') is valid evidence for everyone; hints are specific and vary
for (const sid of IDS) {
  fresh(sid);
  const s = gameState.activeScenario;
  examine('body');
  logic.unlockAutopsyForTest?.();
  addClue('autopsy', 'Autopsy Report', 'x');
  for (const who of Object.keys(scenes.suspects)) {
    const before = gameState.suspicionLevel;
    const r = logic.confrontSuspect(who, 'autopsy');
    ok(['valid', 'contradiction', 'explained', 'repeat'].includes(r.outcome) && gameState.suspicionLevel === before, sid + ': Autopsy Report is accepted by ' + who);
  }
  const junk = 'family_portrait_x';
  addClue(junk, 'A smudge', 'nothing');
  const seen = new Set();
  for (const who of Object.keys(scenes.suspects)) {
    const h1 = logic.confrontSuspect(who, junk);
    ok(h1.outcome === 'hint' && !/does not seem to contradict/.test(h1.reply), sid + ': ' + who + ' gives a specific hint');
    seen.add(h1.reply);
  }
  ok(seen.size === Object.keys(scenes.suspects).length, sid + ': hints differ per suspect');
}
{
  fresh('wife_poison');
  gameState.suspicionLevel = 99;
  examine('desk');
  ok(gameState.ending === 'timeout' && gameState.endingCause === 'suspicion', 'suspicion ending records its cause');
}

// Garden scenery is free: no time, no suspicion
{
  fresh('wife_poison');
  goTo('garden');
  const t = gameState.timeRemaining, sus = gameState.suspicionLevel;
  const acts = logic.getAvailableActions().filter((a) => ['examine_fountain', 'examine_flower_beds', 'examine_bench'].includes(a.id));
  ok(acts.length === 3 && acts.every((a) => a.timeCost === 0), 'garden flavour actions advertise 0 time');
  for (const a of acts) logic.examineObject(a.target);
  ok(gameState.timeRemaining === t && gameState.suspicionLevel === sus, 'garden flavour actions cost no time and no suspicion');
}

restore();
console.log('deduction checks passed:', checks);
