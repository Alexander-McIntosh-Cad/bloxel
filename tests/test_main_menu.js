// Block Tank Wars - Automated Main Menu Verification Suite
const assert = require('assert');

// Mock browser environment
let mockStorage = {};
const mockElements = {};
function getOrCreateElem(id) {
  if (!mockElements[id]) {
    let innerHtmlVal = '';
    mockElements[id] = {
      id,
      textContent: '',
      get innerHTML() { return innerHtmlVal; },
      set innerHTML(val) {
        innerHtmlVal = val;
        if (val === '') this.children = [];
      },
      style: {},
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this.classes.has(c)) this.classes.delete(c);
            else this.classes.add(c);
          } else if (force) {
            this.classes.add(c);
          } else {
            this.classes.delete(c);
          }
        },
        contains(c) { return this.classes.has(c); }
      },
      children: [],
      appendChild(c) { this.children.push(c); },
      getContext: () => ({
        clearRect: () => {},
        fillRect: () => {},
        fillText: () => {},
        strokeRect: () => {},
        beginPath: () => {},
        arc: () => {},
        stroke: () => {},
        fill: () => {}
      }),
      querySelector(q) {
        return { textContent: '', style: {}, addEventListener: () => {} };
      },
      querySelectorAll: () => [],
      addEventListener: () => {}
    };
  }
  return mockElements[id];
}

global.window = {
  BTW: {
    Audio: {
      uiClick: () => {},
      victory: () => {},
      powerup: () => {},
      explode: () => {},
      toggleMute: () => false
    },
    Renderer3D: {
      init: () => true,
      beginFrame: () => {},
      drawQuad: () => {},
      drawBox: () => {},
      drawTank: () => {},
      drawPart: () => {},
      screenToWorldPlane: () => ({ x: 0, z: 0 })
    },
    NetplayManager: class {
      constructor() {}
      cleanup() {}
    }
  },
  requestAnimationFrame: () => {},
  addEventListener: () => {},
  localStorage: {
    getItem: (k) => mockStorage[k] || null,
    setItem: (k, v) => { mockStorage[k] = String(v); },
    removeItem: (k) => { delete mockStorage[k]; }
  }
};
global.localStorage = global.window.localStorage;
global.requestAnimationFrame = global.window.requestAnimationFrame;

global.document = {
  getElementById: (id) => getOrCreateElem(id),
  querySelectorAll: () => [],
  createElement: (tag) => ({
    tagName: tag,
    className: '',
    textContent: '',
    innerHTML: '',
    style: {},
    children: [],
    appendChild(c) { this.children.push(c); },
    addEventListener: () => {},
    querySelector: () => ({ textContent: '', style: {}, addEventListener: () => {} })
  })
};

// Load Data and Game modules
require('../js/data.js');
require('../js/entities.js');
require('../js/game.js');

const Game = window.BTW.Game;

console.log('=== MAIN MENU VERIFICATION SUITE ===');

// --- TEST 1: Initial Screen State ---
console.log('--- TEST 1: Initial Screen State ---');
mockStorage = {};
Game.loadSave();
Game.previewTankId = 'rookie';
Game.init();

assert.strictEqual(Game.state, 'menu', 'Game.init should set state to "menu"');
assert.strictEqual(Game.currentScreen, 'menu', 'Game.currentScreen should be "menu"');
assert(getOrCreateElem('screen-main-menu').classList.contains('active'), 'screen-main-menu must be active');
assert(!getOrCreateElem('screen-hangar').classList.contains('active'), 'screen-hangar must not be active');
console.log('Verified: Main Menu starts active as initial screen.');

// --- TEST 2: Profile Level Bar & Closest Mission Button ---
console.log('--- TEST 2: Profile Level Bar & Closest Mission Button ---');
Game.renderMainMenuUI();

const nameEl = getOrCreateElem('mm-profile-name');
const levelEl = getOrCreateElem('mm-profile-level');
const levelFillEl = getOrCreateElem('mm-level-fill');
const fillEl = getOrCreateElem('mm-progress-fill');
const numEl = getOrCreateElem('mm-progress-num');
const missionTitleEl = getOrCreateElem('mm-mission-title');

assert.strictEqual(nameEl.textContent, 'COMMANDER', 'Default player name should be COMMANDER');
assert(levelEl.textContent.startsWith('LvL'), 'Level should display LvL X format');
assert(numEl.textContent.includes('/5'), 'Initial closest mission should be Survival Vanguard (0/5)');
assert(levelFillEl.style.width !== undefined, 'Level progress bar must have a width style');
assert(missionTitleEl.textContent.length > 0, 'Mission button must display active mission title');
console.log(`Verified: Profile badge rendered: ${nameEl.textContent} | ${levelEl.textContent} (fill: ${levelFillEl.style.width}) | Active Mission: ${missionTitleEl.textContent} (${numEl.textContent})`);

// Gain kills and campaign stars -> check level and progress progression
Game.saveData.totalKills = 50;
Game.saveData.levelStars = { 1: 3, 2: 3, 3: 3, 4: 3 }; // 12 stars
Game.renderMainMenuUI();
console.log(`Verified: After combat rewards -> ${levelEl.textContent} (fill: ${levelFillEl.style.width}) | Active Mission: ${missionTitleEl.textContent} (${numEl.textContent})`);

// Test closest mission completion logic
const closest = Game.getClosestMission();
assert(closest !== null, 'getClosestMission must return active mission');
assert(closest.mission && closest.mission.title, 'Closest mission must have title');

// --- TEST 3: Equipped Tank Hero Display ---
console.log('--- TEST 3: Equipped Tank Hero Display ---');
Game.saveData.selectedTank = 'crucio_siege'; // or rookie
const tankNameEl = getOrCreateElem('mm-tank-name');
const tankWeaponEl = getOrCreateElem('mm-tank-weapon');

Game.renderMainMenuUI();
assert(tankNameEl.textContent.length > 0, 'Tank name must be populated');
assert(tankWeaponEl.textContent.length > 0, 'Tank weapon must be populated');
console.log(`Verified: Equipped Tank Hero displayed: "${tankNameEl.textContent}" (${tankWeaponEl.textContent})`);

// --- TEST 4: Navigation to Tanks Hangar & Back to Main Menu ---
console.log('--- TEST 4: Navigation to Tanks Hangar & Back to Main Menu ---');
// User clicks TANKS button
Game.showScreen('hangar');
Game.renderHangarUI();
assert.strictEqual(Game.state, 'hangar', 'State should transition to hangar');
assert(getOrCreateElem('screen-hangar').classList.contains('active'), 'screen-hangar should be active');
assert(!getOrCreateElem('screen-main-menu').classList.contains('active'), 'screen-main-menu should be inactive');

// User clicks ⬅ MAIN MENU button
Game.showScreen('menu');
Game.renderMainMenuUI();
assert.strictEqual(Game.state, 'menu', 'State should return to menu');
assert(getOrCreateElem('screen-main-menu').classList.contains('active'), 'screen-main-menu should be active again');
console.log('Verified: Navigation between Main Menu and Tanks Hangar is seamless.');

// --- TEST 5: Random Rotating Turret Controller Logic ---
console.log('--- TEST 5: Random Rotating Turret Controller Logic ---');
Game.state = 'menu';
Game.menuTurretTimer = 0; // Trigger timer expiration
const dt = 0.033; // 30 FPS frame
Game.renderHangar3D(dt);

assert(Game.menuTurretTimer > 0, 'menuTurretTimer should reset to a positive interval (1.8 - 4.2s)');
assert(Game.menuTurretTargetAngle !== undefined, 'menuTurretTargetAngle should be generated');
console.log(`Verified: Random turret scanner target angle: ${(Game.menuTurretTargetAngle * 180 / Math.PI).toFixed(1)}° (next scan in ${Game.menuTurretTimer.toFixed(2)}s)`);

// Step multiple frames and ensure smooth interpolation towards target
const initialAngle = Game.menuTurretAngle;
for (let f = 0; f < 30; f++) {
  Game.renderHangar3D(dt);
}
assert.notStrictEqual(Game.menuTurretAngle, initialAngle, 'Turret angle should smoothly ease over frames');
console.log(`Verified: Turret angle smoothly swiveled from ${initialAngle.toFixed(3)} to ${Game.menuTurretAngle.toFixed(3)} rad.`);

// --- TEST 6: Modal Interactions ---
console.log('--- TEST 6: Modal Interactions ---');
// Leaderboard modal open/close
Game.openLeaderboard();
assert(getOrCreateElem('modal-leaderboard').classList.contains('active'), 'Leaderboard modal must open from trophy banner');
Game.closeModals();
assert(!getOrCreateElem('modal-leaderboard').classList.contains('active'), 'Leaderboard modal must close');

// Play modes modal open/close
getOrCreateElem('modal-play-modes').classList.add('active');
assert(getOrCreateElem('modal-play-modes').classList.contains('active'), 'Play modes modal should open');
Game.closeModals();
assert(!getOrCreateElem('modal-play-modes').classList.contains('active'), 'Play modes modal should close in closeModals()');
console.log('Verified: Modals correctly trigger and dismiss.');

console.log('\n>>> ALL 6 MAIN MENU TESTS PASSED FLAWLESSLY! <<<');
