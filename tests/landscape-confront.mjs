// Confront UI: present a journal clue in a conversation, get new evidence; the journal shows progress.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
const BASE = process.env.BASE || 'http://127.0.0.1:4173/play/blackthorn/';
const SAVE = 'wbts_blackthorn_save_v1';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.tap('#title-begin-btn');
await page.waitForSelector('#comic-overlay:not([hidden])');
await page.tap('#comic-skip-btn');
await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true);

// Put the culprit in the Grand Hall holding the "confront" clue in the journal.
const info = await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    return { id: s.activeScenarioId };
}, SAVE);
const { CULPRIT_PIECES } = await import('../game/deduction.js');
const { SCENARIOS } = await import('../game/scenarios.js');
const sc = SCENARIOS[info.id];
const piece = CULPRIT_PIECES[sc.id].find((p) => p.via.confront);
await page.evaluate(([key, culprit, clueId]) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.currentLocation = 'grandHall';
    const locs = { eleanor: 'study', victor: 'kitchen', thomas: 'garden', doctor: 'medicalRoom', lydia: 'servants' };
    locs[culprit] = 'grandHall';
    // keep one character per room
    const others = ['study', 'kitchen', 'garden', 'medicalRoom', 'servants'];
    let i = 0;
    for (const c of Object.keys(locs)) if (c !== culprit) locs[c] = others[i++];
    s.characterLocations = locs;
    s.discoveredClues = [...new Set([...(s.discoveredClues || []), clueId])];
    s.journalEntries = [...(s.journalEntries || []), { id: clueId, title: 'Test clue', text: 'A clue.', timestamp: 1 }];
    localStorage.setItem(key, JSON.stringify(s));
}, [SAVE, sc.culprit, piece.via.confront]);
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(800);
await page.tap('#title-continue-btn');
await page.waitForFunction(() => document.getElementById('title-screen').classList.contains('hidden'));
await page.waitForTimeout(600);

await page.tap(`[data-action-id="talk_${sc.culprit}"]:visible`);
await page.waitForSelector('#modal-overlay.result-open');
// talking alone gives no motive/opportunity piece
const afterTalk = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).discoveredClues, SAVE);
assert.ok(!afterTalk.includes(piece.id), 'the confront piece is not handed out by talking');
const confrontBtn = page.locator('#modal-actions .result-extra');
assert.equal(await confrontBtn.count(), 1, 'a Confront button is offered in the conversation');
await page.tap('#modal-actions .result-extra');
await page.waitForSelector('.result-choice');
const labels = await page.locator('.result-choice').allTextContents();
assert.ok(labels.length >= 1, 'journal clues are listed to present');
await page.locator('.result-choice', { hasText: 'Test clue' }).first().tap();
await page.waitForFunction(([key, id]) => JSON.parse(localStorage.getItem(key)).discoveredClues.includes(id), [SAVE, piece.id], { timeout: 4000 });
const txt = await page.locator('#modal-text').innerText();
assert.ok(txt.includes(piece.via.title), 'the new journal clue is shown in the conversation');
console.log('  confront flow: presenting the clue unlocks new evidence');

// close, open the journal: per-suspect motive/opportunity progress is shown
await page.tap('#modal-actions .result-continue');
await page.waitForSelector('#modal-overlay.hidden', { state: 'attached' });
await page.tap('#bottom-menu-toggle');
await page.tap('.bottom-menu-item[data-panel="journal"]');
await page.waitForSelector('#panel-content .board-row');
const board = await page.locator(`#panel-content .board-row[data-board-suspect="${sc.culprit}"]`).innerText();
assert.ok(/Motive/.test(board) && /Opportunity/.test(board) && /lead/.test(board) && !/Case ready/i.test(board) && !/\d\/2/.test(board), 'journal shows motive/opportunity progress per suspect: ' + board);
console.log('  journal board ok');
// a search that finds a new clue shows it in the dialog, not only in the Journal
await page.tap('#bottom-menu-toggle').catch(() => {});
await page.evaluate(() => document.getElementById('panel-close')?.click());
await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('.hotspot[data-action-id="examine_portrait"]').click());
await page.waitForSelector('#modal-overlay.result-open');
const dlg = await page.locator('#modal-text').innerText();
assert.ok(/Journal:/.test(dlg), 'the portrait dialog shows the clue it added to the journal: ' + dlg.slice(0, 120));
await page.tap('#modal-actions .result-continue');
console.log('  new clues shown in the examine dialog');
// the free Confront action is offered next to the culprit and opens the picker without spending time
const t0 = (await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE)).timeRemaining;
await page.waitForSelector('#choices-container [data-action-type="confront"]', { state: 'attached' });
await page.evaluate(() => document.querySelector('#choices-container [data-action-type="confront"]').click());
await page.waitForSelector('.result-choice');
const t1 = (await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), SAVE)).timeRemaining;
assert.equal(t1, t0, 'opening Confront costs no time');
console.log('  free Confront action ok');
assert.deepEqual(errors, [], 'console is clean: ' + errors.join(' | '));
await browser.close();
console.log('Confront UI checks passed.');
