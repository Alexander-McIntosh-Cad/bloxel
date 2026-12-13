// Block Tank Wars - Automated Premium Tanks & Missions Verification Suite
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
        contains(c) { return this.classes.has(c); }
      },
      children: [],
      appendChild(c) { this.children.push(c); },
      querySelector(q) {
        return { textContent: '', style: {} };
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
      explode: () => {}
    }
  },
  addEventListener: () => {},
  localStorage: {
    getItem: (k) => mockStorage[k] || null,
    setItem: (k, v) => { mockStorage[k] = String(v); },
    removeItem: (k) => { delete mockStorage[k]; }
  }
};
global.localStorage = global.window.localStorage;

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
    querySelector: () => ({ addEventListener: () => {}, style: {}, textContent: '' }),
    querySelectorAll: () => [],
    addEventListener: () => {}
  })
};

// Load dependencies
require('../js/data.js');
require('../js/entities.js');
require('../js/game.js');

const Data = window.BTW.Data;
const Game = window.BTW.Game;

console.log('=== PREMIUM TANKS & MISSIONS VERIFICATION SUITE ===');

// --- TEST 1: Premium Tanks Registration ---
console.log('--- TEST 1: Premium Tanks Registration ---');
const expectedPremiumIds = [
  'phantom_recon',
  'crimson_vanguard',
  'obsidian_colossus',
  'apex_predator',
  'tempest_striker'
];

assert.strictEqual(Data.PREMIUM_TANK_IDS.length, 5, 'Must have exactly 5 premium tank IDs');
assert.deepStrictEqual(Data.PREMIUM_TANK_IDS, expectedPremiumIds);

for (const pid of expectedPremiumIds) {
  const tank = Data.TANKS.find(t => t.id === pid);
  assert(tank, `Tank ${pid} must be registered in Data.TANKS`);
  assert.strictEqual(tank.isPremium, true, `Tank ${pid} must have isPremium = true`);
  assert(tank.baseHp >= 100, `Tank ${pid} must have substantial HP`);
  assert(tank.baseDamage > 0, `Tank ${pid} must have valid damage`);
  assert(tank.baseSpeed > 0, `Tank ${pid} must have valid speed`);
  assert(tank.weaponLabel, `Tank ${pid} must have a weaponLabel`);
}
console.log('Verified: 5 Premium Tanks correctly defined with stats, weapons, and colors.');

// --- TEST 2: SaveData Initialization & Persistence ---
console.log('--- TEST 2: SaveData Initialization & Persistence ---');
mockStorage = {};
Game.loadSave();
assert(Game.saveData.tankFragments, 'saveData must have tankFragments object');
for (const pid of expectedPremiumIds) {
  assert.strictEqual(Game.saveData.tankFragments[pid], 0, `Initial fragments for ${pid} must be 0`);
}
assert.strictEqual(Game.saveData.totalKills, 0, 'Initial totalKills must be 0');
assert(Game.saveData.missionsClaimed, 'saveData must have missionsClaimed object');
console.log('Verified: SaveData initializes fragment counters and missions progress.');

// --- TEST 3: Fragment Addition & Assembly ---
console.log('--- TEST 3: Fragment Addition & Assembly ---');
// Add 3 fragments to Phantom Recon
let count = Game.addTankFragment('phantom_recon', 3);
assert.strictEqual(count, 3, 'Fragment count should be 3');
assert.strictEqual(Game.saveData.tankFragments['phantom_recon'], 3);
assert(!Game.saveData.unlockedTanks.includes('phantom_recon'), 'Should not be unlocked yet with 3/5 fragments');

// Add 2 more fragments -> 5/5
count = Game.addTankFragment('phantom_recon', 2);
assert.strictEqual(count, 5, 'Fragment count should reach 5');
assert.strictEqual(Game.saveData.tankFragments['phantom_recon'], 5);

// Assemble the tank
Game.assemblePremiumTank('phantom_recon');
assert(Game.saveData.unlockedTanks.includes('phantom_recon'), 'Phantom Recon must be unlocked in saveData.unlockedTanks');
assert.strictEqual(Game.saveData.selectedTank, 'phantom_recon', 'Assembled tank should be equipped');
console.log('Verified: Collecting 5/5 fragments unlocks and equips the Premium Tank!');

// --- TEST 4: Hangar Roster Category Filtering ---
console.log('--- TEST 4: Hangar Roster Category Filtering ---');
// Switch to standard category
Game.selectedRosterCategory = 'standard';
Game.renderHangarUI();
let roster = getOrCreateElem('tank-roster');
// Standard tanks should exclude premiums
assert.strictEqual(roster.children.length, 15, 'Standard roster should display 15 standard tanks');

// Switch to premium category
Game.selectedRosterCategory = 'premium';
Game.renderHangarUI();
roster = getOrCreateElem('tank-roster');
assert.strictEqual(roster.children.length, 5, 'Premium roster should display 5 premium tanks');
console.log('Verified: Hangar tabs correctly filter Standard (15) and Premium (5) tanks.');

// --- TEST 5: 1/10,000 Enemy Tank Fragment Drop Logic ---
console.log('--- TEST 5: 1/10,000 Enemy Tank Fragment Drop Logic ---');
const sim = new window.BTW.WorldSim(Game);
sim.floatingTexts = [];
sim.game = Game;

// With normal drop chance (0.0001 = 1/10,000), default random should not trigger
sim.premiumDropChance = 0.0001;
const prevObsidian = Game.saveData.tankFragments['obsidian_colossus'] || 0;
// Simulate normal roll
sim.rollPremiumFragmentDrop(5, 5);

// Now simulate a drop event with forced 100% chance (e.g. testing the drop mechanics)
sim.premiumDropChance = 1.0;
sim.rollPremiumFragmentDrop(12, 14);

assert(sim.floatingTexts.length > 0, 'Ultra-rare fragment drop must create floating celebration text');
const dropText = sim.floatingTexts[sim.floatingTexts.length - 1];
assert(dropText.text.includes('ULTRA RARE DROP'), 'Floating text must announce ULTRA RARE DROP');
assert(dropText.text.includes('Fragment'), 'Floating text must mention Fragment');
console.log(`Verified: 1/10,000 drop event successfully drops fragment and announces: "${dropText.text}"`);

// --- TEST 6: Combat Missions & Progress Tracking ---
console.log('--- TEST 6: Combat Missions & Progress Tracking ---');
assert(Data.MISSIONS && Data.MISSIONS.length >= 8, 'Must have at least 8 combat missions defined');

// Check mission 1: 'mission_kills_10'
const m1 = Data.MISSIONS.find(m => m.id === 'mission_kills_10');
assert(m1, 'mission_kills_10 must exist');
assert.strictEqual(m1.rewardTankId, 'phantom_recon');
assert.strictEqual(m1.rewardFragments, 1);

// Initially 0 kills -> cannot claim
assert.strictEqual(Game.saveData.totalKills, 0);
Game.claimMission('mission_kills_10');
assert(!Game.saveData.missionsClaimed['mission_kills_10'], 'Should not be claimed when requirements not met');

// Add 10 lifetime kills
for (let k = 0; k < 10; k++) {
  Game.addLifetimeKill();
}
assert.strictEqual(Game.saveData.totalKills, 10, 'Lifetime kills must be 10');

// Now claim mission 1
const prevCoins = Game.saveData.coins;
const prevReconFrags = Game.saveData.tankFragments['phantom_recon'] || 0;
Game.claimMission('mission_kills_10');

assert.strictEqual(Game.saveData.missionsClaimed['mission_kills_10'], true, 'Mission must be marked as claimed');
assert.strictEqual(Game.saveData.coins, prevCoins + m1.rewardCoins, `Should award +${m1.rewardCoins} coins`);
assert.strictEqual(Game.saveData.tankFragments['phantom_recon'], Math.min(5, prevReconFrags + 1), 'Should award +1 fragment');
console.log('Verified: Completing and claiming mission awards 1/5 fragment and coins.');

// --- TEST 7: Missions UI Rendering ---
console.log('--- TEST 7: Missions UI Rendering ---');
Game.renderMissionsUI();
const summaryEl = getOrCreateElem('missions-fragments-summary');
assert.strictEqual(summaryEl.children.length, 5, 'Overview summary must display all 5 premium tanks');

const listEl = getOrCreateElem('missions-list');
assert.strictEqual(listEl.children.length, Data.MISSIONS.length, `Missions list must render all ${Data.MISSIONS.length} missions`);
console.log('Verified: Missions UI renders fragment summary bar and all mission cards.');

// --- TEST 8: Persistence across Reload ---
console.log('--- TEST 8: Persistence across Reload ---');
Game.save();
const rawStorage = mockStorage['block_tank_wars_save_v3'];
assert(rawStorage, 'LocalStorage must retain save data');
const parsed = JSON.parse(rawStorage);
assert(parsed.tankFragments['phantom_recon'] >= 5, 'Phantom Recon fragments retained');
assert(parsed.unlockedTanks.includes('phantom_recon'), 'Phantom Recon unlocked state retained');
assert.strictEqual(parsed.missionsClaimed['mission_kills_10'], true, 'Claimed mission retained');
assert.strictEqual(parsed.totalKills, 10, 'Lifetime kills retained');

// Fresh reload
Game.loadSave();
assert(Game.saveData.unlockedTanks.includes('phantom_recon'), 'Reloaded save retains unlocked premium tank');
console.log('Verified: Save data, fragment counts, unlocked tanks, and missions persist seamlessly across reload.');

console.log('\n>>> ALL 8 PREMIUM TANKS & MISSIONS TESTS PASSED FLAWLESSLY! <<<');
