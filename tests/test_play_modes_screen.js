// tests/test_play_modes_screen.js
// Automated verification suite for the new Battle Mode Select screen (User's sketch: Campaign, Survival, Duel, Co-op with map cyclers)

const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Mock browser environment
const domElements = {};
function getOrCreateElem(id, tag = 'div') {
  if (!domElements[id]) {
    domElements[id] = {
      id,
      tagName: tag.toUpperCase(),
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); },
        contains(c) { return this.classes.has(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this.classes.has(c)) { this.classes.delete(c); return false; }
            else { this.classes.add(c); return true; }
          }
          if (force) { this.classes.add(c); return true; }
          this.classes.delete(c); return false;
        }
      },
      style: {},
      listeners: {},
      addEventListener(evt, cb) {
        if (!this.listeners[evt]) this.listeners[evt] = [];
        this.listeners[evt].push(cb);
      },
      dispatchEvent(evt) {
        const type = typeof evt === 'string' ? evt : evt.type;
        const cbs = this.listeners[type] || [];
        cbs.forEach(cb => cb(evt));
      },
      click() { this.dispatchEvent({ type: 'click', stopPropagation: () => {} }); },
      getContext: () => ({
        clearRect: () => {}, fillRect: () => {}, fillText: () => {}, strokeRect: () => {},
        beginPath: () => {}, arc: () => {}, stroke: () => {}, fill: () => {}
      }),
      textContent: '',
      innerHTML: '',
      querySelector(sel) { return null; },
      querySelectorAll(sel) { return []; },
      appendChild(child) {},
      removeChild(child) {}
    };
  }
  return domElements[id];
}

global.window = {
  BTW: {
    Audio: {
      uiClick: () => {},
      coin: () => {},
      upgrade: () => {},
      powerup: () => {},
      startMusic: () => {},
      stopMusic: () => {},
      breakBlock: () => {}
    },
    Renderer3D: {
      init: () => true,
      beginFrame: () => {},
      drawQuad: () => {},
      drawBox: () => {},
      endFrame: () => {}
    }
  },
  addEventListener: () => {}
};
global.document = {
  getElementById: (id) => getOrCreateElem(id),
  createElement: (tag) => getOrCreateElem('elem_' + Math.random(), tag),
  addEventListener: () => {},
  querySelectorAll: () => []
};
global.localStorage = {
  data: {},
  getItem(k) { return this.data[k] || null; },
  setItem(k, v) { return this.data[k] = String(v); },
  removeItem(k) { delete this.data[k]; }
};
global.performance = { now: () => Date.now() };
global.requestAnimationFrame = (cb) => setTimeout(cb, 16);

// Load data and game
require('../js/data.js');
require('../js/entities.js');
window.BTW.NetplayManager = class {
  constructor() {}
  cleanup() {}
};
require('../js/game.js');

console.log('=== BATTLE MODE SELECT SCREEN VERIFICATION SUITE ===');

const Game = window.BTW.Game;
Game.init();

console.log('--- TEST 1: Main Menu PLAY Button triggers Mode Select ---');
const mmBtnPlay = document.getElementById('mm-btn-play');
assert(mmBtnPlay, 'mm-btn-play must exist');
mmBtnPlay.click();
const playModal = document.getElementById('modal-play-modes');
assert(playModal.classList.contains('active'), 'modal-play-modes must be active after clicking PLAY');
console.log('Verified: PLAY button correctly opens Battle Mode Select screen.');

console.log('--- TEST 2: Campaign Sector Cycler ---');
const btnCampNext = document.getElementById('btn-campaign-next');
const nameCamp = document.getElementById('campaign-cycle-name');
assert(btnCampNext && nameCamp, 'Campaign cycle controls must exist');
assert.strictEqual(nameCamp.textContent, 'WORLD 1: CITY SECTOR');

btnCampNext.click();
assert.strictEqual(nameCamp.textContent, 'WORLD 2: ICE SECTOR', 'Next sector should cycle to World 2');
assert.strictEqual(Game.selectedWorldTab, 'ice', 'selectedWorldTab should update to ice');

btnCampNext.click();
assert.strictEqual(nameCamp.textContent, 'WORLD 1: CITY SECTOR', 'Should cycle back to World 1');
assert.strictEqual(Game.selectedWorldTab, 'city');
console.log('Verified: Campaign Sector cycler toggles City and Ice sectors.');

console.log('--- TEST 3: Survival Map Cycler ---');
const btnSurvNext = document.getElementById('btn-survival-next');
const nameSurv = document.getElementById('survival-cycle-name');
assert(btnSurvNext && nameSurv, 'Survival cycle controls must exist');
assert.strictEqual(nameSurv.textContent, 'SURVIVAL ARENA');

btnSurvNext.click();
assert.strictEqual(nameSurv.textContent, 'GLACIER WASTELAND');

btnSurvNext.click();
assert.strictEqual(nameSurv.textContent, 'COLOSSAL WARZONE');

btnSurvNext.click();
assert.strictEqual(nameSurv.textContent, 'GRAND PLAINS');

btnSurvNext.click();
assert.strictEqual(nameSurv.textContent, 'FORTRESS OUTPOST');

btnSurvNext.click();
assert.strictEqual(nameSurv.textContent, 'FRONTLINE BASTION (10×)');

btnSurvNext.click();
assert.strictEqual(nameSurv.textContent, 'SURVIVAL ARENA', 'Cycles back to first map');
console.log('Verified: Survival map cycler cycles all 6 tactical & territory maps.');

console.log('--- TEST 4: Campaign Deployment ---');
btnCampNext.click(); // Select World 2
const btnDeployCamp = document.getElementById('btn-deploy-campaign');
btnDeployCamp.click();
assert(!playModal.classList.contains('active'), 'Modal must close on deploy');
assert.strictEqual(Game.state, 'levels', 'Game state must transition to levels');
assert.strictEqual(Game.selectedWorldTab, 'ice', 'Ice world should be active in levels screen');
console.log('Verified: Starting Campaign deploys to levels screen with chosen sector.');

console.log('--- TEST 5: Survival Deployment with Selected Map ---');
Game.showScreen('menu');
mmBtnPlay.click();
assert(playModal.classList.contains('active'));

btnSurvNext.click(); // Select Glacier Wasteland (Ice)
let loadedMap = null, loadedBiome = null;
Game.sim = {
  player: { x: 10, z: 10, hp: 100, maxHp: 100, weapon: 'standard' },
  enemies: [],
  loadMap: (map, biome) => { loadedMap = map; loadedBiome = biome; }
};
const btnDeploySurv = document.getElementById('btn-deploy-survival');
btnDeploySurv.click();
assert(!playModal.classList.contains('active'));
assert.strictEqual(Game.state, 'playing', 'Game state must transition to playing');
assert.strictEqual(loadedBiome, 'ice', 'Survival must launch with selected ice biome');
console.log('Verified: Starting Survival deploys directly with chosen map and biome.');

console.log('--- TEST 6: Duel and Co-Op Deployment ---');
Game.showScreen('menu');
mmBtnPlay.click();
const btnDeployDuel = document.getElementById('btn-deploy-duel');
btnDeployDuel.click();
assert.strictEqual(Game.state, 'duel');
assert.strictEqual(Game.selectedMpMode, 'duel');

Game.showScreen('menu');
mmBtnPlay.click();
const btnDeployCoop = document.getElementById('btn-deploy-coop');
btnDeployCoop.click();
assert.strictEqual(Game.state, 'duel');
assert.strictEqual(Game.selectedMpMode, 'coop');
console.log('Verified: Duel and Co-Op buttons transition to respective lobbies.');

console.log('--- TEST 7: Back / Close button returns to Main Menu ---');
Game.showScreen('menu');
mmBtnPlay.click();
assert(playModal.classList.contains('active'));
const btnClose = document.getElementById('btn-close-play-modes');
btnClose.click();
assert(!playModal.classList.contains('active'), 'Modal must close when clicking Back button');
console.log('Verified: Back button closes Battle Mode Select screen.');

console.log('\n>>> ALL 7 BATTLE MODE SELECT TESTS PASSED FLAWLESSLY! <<<');
process.exit(0);
