/**
 * Regression checks for comic session behaviour:
 * - a comic scrolled to the end must not leave the next comic at the bottom
 * - the game must be covered before the opening comic is ready
 *
 *   npm run build && PORT=4173 npm run preview
 *   COMIC_BASE_URL=http://127.0.0.1:4173/play/blackthorn/ node tests/comic-session-reset.mjs
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PW_PATH || '/opt/node-tools/node_modules/');
let pw;
try {
  pw = await import('playwright');
} catch {
  pw = require('playwright');
}
const { chromium, webkit, devices } = pw.chromium ? pw : pw.default;

const BASE = process.env.COMIC_BASE_URL || 'http://127.0.0.1:4173/play/blackthorn/';

function seedInit(seed) {
  return (s) => {
    let t = s >>> 0;
    Math.random = function random() {
      t += 0x6D2B79F5;
      let r = Math.imul(t ^ (t >>> 15), 1 | t);
      r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  };
}

function findSeedForScenario(scenarioId) {
  for (let seed = 1; seed < 20000; seed++) {
    let t = seed >>> 0;
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    const value = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    const ids = ['wife_poison', 'victor_sharp', 'gardener_blunt', 'doctor_precision', 'maid_knife'];
    if (ids[Math.floor(value * ids.length)] === scenarioId) return seed;
  }
  throw new Error('No seed for ' + scenarioId);
}

async function comicState(page) {
  return page.evaluate(() => {
    const overlay = document.getElementById('comic-overlay');
    const scroller = document.getElementById('comic-scroller');
    const first = document.querySelector('#comic-column img');
    const hallButton = document.querySelector('#choices-container .choice-button');
    return {
      open: Boolean(overlay && !overlay.hidden),
      scrollTop: scroller ? scroller.scrollTop : null,
      firstSrc: first?.getAttribute('src') || '',
      hallVisible: Boolean(hallButton && hallButton.offsetParent !== null),
      inert: document.getElementById('app')?.hasAttribute('inert') || false
    };
  });
}

// Landscape art lives in comics/landscape/<folder>/NN.webp (see public/comics/landscape-comics.json),
// so identify a comic by the first panel the manifest lists for it.
import fs from 'node:fs';
const LANDSCAPE = JSON.parse(fs.readFileSync(new URL('../public/comics/landscape-comics.json', import.meta.url), 'utf8'));
const firstPanel = (id) => `/${LANDSCAPE[id][0]}`;

async function waitForComic(page, comicId) {
  await page.waitForFunction((wanted) => {
    const overlay = document.getElementById('comic-overlay');
    const first = document.querySelector('#comic-column img');
    return overlay && !overlay.hidden && first?.getAttribute('src')?.includes(wanted);
  }, firstPanel(comicId), { timeout: 10000 });
}

async function scrollComicToEnd(page) {
  await page.locator('#comic-scroller').focus();
  await page.keyboard.press('End');
  await page.waitForFunction(() => {
    const scroller = document.getElementById('comic-scroller');
    const btn = document.getElementById('comic-continue-btn');
    return scroller && btn && !btn.classList.contains('is-pending')
      && scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 2;
  }, null, { timeout: 8000 });
}

async function continueComic(page) {
  await page.locator('#comic-continue-btn').click();
  await page.waitForFunction(() => document.getElementById('comic-overlay')?.hidden === true, null, { timeout: 8000 });
}

async function clickChoice(page, text) {
  // Landscape moves room buttons into #room-nav with short labels; the full text is kept in data-full-text.
  const handle = await page.evaluateHandle((wanted) => {
    const buttons = Array.from(document.querySelectorAll('#choices-container .choice-button, #room-nav .choice-button, #hotspot-layer .hotspot'));
    return buttons.find((b) => (b.dataset.fullText || b.getAttribute('aria-label') || b.textContent || '').includes(wanted)
      && (b.offsetParent !== null || b.classList.contains('hotspot'))) || null;
  }, text);
  const el = handle.asElement();
  if (!el) throw new Error(`No visible choice containing "${text}"`);
  // hotspots can sit off-screen until the scene is panned; a DOM click runs the same handler
  await el.evaluate((node) => node.click());
}

async function closeModal(page) {
  const btn = page.locator('#modal-overlay .choice-button').first();
  if (await btn.isVisible().catch(() => false)) await btn.click();
}

async function runViewport(browserType, contextOptions, label) {
  const browser = await browserType.launch({ headless: true });
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  const seed = findSeedForScenario('doctor_precision');
  await page.addInitScript(seedInit(seed), seed);

  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });

  const begin = page.locator('#title-begin-btn');
  await begin.click();
  await page.waitForFunction(() => {
    const overlay = document.getElementById('comic-overlay');
    return overlay && !overlay.hidden;
  }, null, { timeout: 2000 });
  const early = await comicState(page);
  assert.equal(early.open, true, `${label}: opening cover should appear immediately`);
  assert.equal(early.inert, true, `${label}: game should be inert while the opening comic loads`);

  await waitForComic(page, 'cs-01');
  let state = await comicState(page);
  assert.ok(state.scrollTop <= 60, `${label}: opening comic should start at the top`); // auto-scroll has already started

  await page.waitForFunction(() => document.querySelector('#comic-column img')?.getAttribute('src'));
  await scrollComicToEnd(page);
  await continueComic(page);

  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')));
  assert.equal(save.activeScenarioId, 'doctor_precision');

  await clickChoice(page, 'Go to the Study');
  await clickChoice(page, 'Examine the body');
  await closeModal(page);

  const wrongWeapon = Object.keys(save.weaponLocations).find((id) => id !== 'scalpel');
  const objectId = save.weaponLocations[wrongWeapon];
  // every examinable object, straight from the game's own room data (new objects included)
  const { rooms: gameRooms } = await import('../game/scenes.js');
  const roomOf = {};
  const labels = {};
  for (const [rid, room] of Object.entries(gameRooms)) {
    for (const a of room.actions || []) {
      if (!a.object) continue;
      roomOf[a.object] = rid;
      if (a.object !== 'body') labels[a.object] = a.text;
    }
  }
  const pathTo = {
    grandHall: [], study: ['Go to the Study'], kitchen: ['Go to the Kitchen'],
    servants: ['Go to the Kitchen', "Go to Servants' Quarters"], corridor: ['Go to the Upstairs Corridor'],
    eleanorRoom: ['Go to the Upstairs Corridor', "Go to Eleanor's Room"],
    marcusRoom: ['Go to the Upstairs Corridor', "Go to Victor's Room"],
    garden: ['Go to the Garden'], gardenShed: ['Go to the Garden', 'Go to Garden Shed'],
    medicalRoom: ['Go to the Upstairs Corridor', 'Go to Medical Room']
  };
  const toHall = {
    grandHall: [], study: ['Return to Grand Hall'], kitchen: ['Return to Grand Hall'],
    servants: ['Return to Kitchen', 'Return to Grand Hall'], corridor: ['Return to Grand Hall'],
    eleanorRoom: ['Return to Corridor', 'Return to Grand Hall'], marcusRoom: ['Return to Corridor', 'Return to Grand Hall'],
    garden: ['Return to Grand Hall'], gardenShed: ['Return to Garden', 'Return to Grand Hall'],
    medicalRoom: ['Return to Corridor', 'Return to Grand Hall']
  };
  async function go(target) {
    const cur = await page.evaluate(() => JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')).currentLocation);
    if (cur === target) return;
    for (const step of toHall[cur] || []) await clickChoice(page, step);
    for (const step of pathTo[target] || []) await clickChoice(page, step);
  }

  await go(roomOf[objectId]);
  await clickChoice(page, labels[objectId]);
  await closeModal(page);

  for (let i = 0; i < 12; i++) {
    if (await page.locator('#choices-container .choice-button', { hasText: 'Make an Accusation' }).count()) break;
    const current = await page.evaluate(() => JSON.parse(localStorage.getItem('wbts_blackthorn_save_v1')));
    const next = Object.keys(labels).find((id) => !(current.examinedObjects || []).includes(id));
    if (!next) break;
    await go(roomOf[next]);
    await clickChoice(page, labels[next]);
    await closeModal(page);
  }

  await clickChoice(page, 'Make an Accusation');
  await page.click('[data-suspect-id="doctor"]');
  page.on('dialog', (dialog) => dialog.accept().catch(() => {}));
  await page.click(`[data-weapon-id="${wrongWeapon}"]`);
  await page.click('#final-accusation-btn');

  await waitForComic(page, 'cs-10');
  state = await comicState(page);
  assert.ok(state.scrollTop <= 60, `${label}: ending comic opened at scrollTop ${state.scrollTop}, expected 0`); // auto-scroll has already started
  assert.ok(state.firstSrc.includes(firstPanel('cs-10')), `expected cs-10 first panel, got ${state.firstSrc}`);

  await scrollComicToEnd(page);
  await continueComic(page);
  await page.locator('.ending-scene h2').waitFor({ state: 'visible' });
  await page.locator('.play-again-button').click();
  await page.locator('#title-begin-btn').click();
  await waitForComic(page, 'cs-01');
  state = await comicState(page);
  assert.ok(state.scrollTop <= 60, `${label}: next opening comic opened at scrollTop ${state.scrollTop}, expected 0`); // auto-scroll has already started

  await browser.close();
}

async function runPhone() {
  // Phones are landscape now. Prefer WebKit (real iOS engine); fall back to Chromium where it isn't installed.
  const phone = { ...devices['iPhone 12 landscape'], viewport: { width: 844, height: 390 } };
  try {
    await runViewport(webkit, phone, 'phone landscape (webkit)');
  } catch (err) {
    if (!/Executable doesn't exist|browserType\.launch/.test(String(err.message))) throw err;
    console.warn('WebKit not installed; running the phone-landscape check in Chromium.');
    const { defaultBrowserType, ...rest } = phone;
    await runViewport(chromium, rest, 'phone landscape (chromium)');
  }
}

await runViewport(chromium, { viewport: { width: 1280, height: 720 } }, 'desktop');
await runPhone();
console.log('Comic session reset checks passed on desktop and phone.');
