// Block Tank Wars - Automated Co-Op Map Leaderboard Test Suite
const assert = require('assert');

// Mock browser environment
let mockStorage = {};
global.window = {
  BTW: {},
  addEventListener: () => {},
  localStorage: {
    getItem: (k) => mockStorage[k] || null,
    setItem: (k, v) => { mockStorage[k] = String(v); },
    removeItem: (k) => { delete mockStorage[k]; }
  }
};
global.localStorage = global.window.localStorage;

const mockElements = {};
function getOrCreateElem(id) {
  if (!mockElements[id]) {
    mockElements[id] = {
      id,
      textContent: '',
      innerHTML: '',
      style: {},
      classList: {
        classes: new Set(),
        add(c) { this.classes.add(c); },
        remove(c) { this.classes.delete(c); },
        contains(c) { return this.classes.has(c); }
      },
      children: [],
      appendChild(c) { this.children.push(c); },
      addEventListener: () => {}
    };
  }
  return mockElements[id];
}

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
    addEventListener: () => {}
  })
};

// Load dependencies
require('../js/data.js');
require('../js/game.js');

const Data = window.BTW.Data;
const Game = window.BTW.Game;

console.log('=== CO-OP MAP LEADERBOARD VERIFICATION SUITE ===');

// --- TEST 1: Default Leaderboards for all 9 Maps ---
console.log('--- TEST 1: Default Leaderboards for all 9 Maps ---');
const expectedMaps = [
  'colossal_warzone',
  'grand_plains',
  'arctic_expanse',
  'desert_colosseum',
  'fortress',
  'canyon',
  'citadel',
  'glacier',
  'urban_siege',
  'territory_war'
];

assert.strictEqual(Data.MP_MAPS.length, 10, 'Expected 10 Co-Op multiplayer maps');
const defaultBoards = Data.getDefaultCoopLeaderboards();
for (const mapId of expectedMaps) {
  assert(Array.isArray(defaultBoards[mapId]), `Map ${mapId} must have an array of records`);
  assert(defaultBoards[mapId].length >= 5, `Map ${mapId} must have at least 5 default records`);
  const topRec = defaultBoards[mapId][0];
  assert(topRec.wave > 0, `Map ${mapId} top record must have wave > 0 (got ${topRec.wave})`);
  assert(topRec.kills > 0, `Map ${mapId} top record must have kills > 0`);
  assert(topRec.score > 0, `Map ${mapId} top record must have score > 0`);
  assert(Array.isArray(topRec.members) && topRec.members.length > 0, `Map ${mapId} top record must have squad members`);
  assert(Array.isArray(topRec.tanks) && topRec.tanks.length > 0, `Map ${mapId} top record must have tanks`);
}
console.log('Verified all 10 maps have rich default leaderboards with waves, kills, scores, squads and tanks.');

// --- TEST 2: SaveData Initialization & Persistence ---
console.log('--- TEST 2: SaveData Initialization & Persistence ---');
mockStorage = {};
Game.loadSave();
assert(Game.saveData.coopLeaderboards, 'saveData must contain coopLeaderboards');
for (const mapId of expectedMaps) {
  assert(Array.isArray(Game.saveData.coopLeaderboards[mapId]), `saveData.coopLeaderboards must contain ${mapId}`);
  assert.strictEqual(Game.saveData.coopLeaderboards[mapId].length, 5, `Expected 5 records for ${mapId}`);
}
console.log('Verified saveData initializes all 9 map leaderboards cleanly.');

// --- TEST 3: Record Insertion & Rank 1 (New Map Record) ---
console.log('--- TEST 3: Record Insertion & Rank 1 (New Map Record) ---');
Game.net = {
  inParty: true,
  playerName: 'ApexCaptain',
  partyMembers: [
    { name: 'ApexCaptain', isHost: true, stats: { def: { name: 'Crucio Siege Tank' } } },
    { name: 'SiegeAlly', isHost: false, stats: { def: { name: 'Titan Heavy' } } }
  ]
};

// Top record in Colossal Warzone was Wave 24. Let's record a run of Wave 30!
const resultTop = Game.recordCoopRun('colossal_warzone', 30, 260, 22000);
assert.strictEqual(resultTop.rank, 1, 'Wave 30 run must achieve Rank #1');
assert.strictEqual(resultTop.isNewBest, true, 'Wave 30 run must be flagged as isNewBest');
const updatedCw = Game.saveData.coopLeaderboards['colossal_warzone'];
assert.strictEqual(updatedCw[0].wave, 30, 'Top record wave must be 30');
assert.strictEqual(updatedCw[0].isPlayerSquad, true, 'Top record must be marked as player squad');
assert.deepStrictEqual(updatedCw[0].members, ['ApexCaptain', 'SiegeAlly'], 'Squad members must match party members');
console.log(`Verified new map record achieved Rank #1: Wave ${updatedCw[0].wave}, Score: ${updatedCw[0].score}`);

// --- TEST 4: Secondary Ranking (Ties broken by Kills then Score) ---
console.log('--- TEST 4: Secondary Ranking (Ties broken by Kills then Score) ---');
// Let's insert a run for Grand Plains with Wave 21 (matching existing #1 wave 21) but more kills
const prevGpTop = Game.saveData.coopLeaderboards['grand_plains'][0];
assert.strictEqual(prevGpTop.wave, 21);
const resultTieBreaker = Game.recordCoopRun('grand_plains', 21, prevGpTop.kills + 10, prevGpTop.score + 500);
assert.strictEqual(resultTieBreaker.rank, 1, 'Tie in wave with higher kills must rank higher');
assert.strictEqual(resultTieBreaker.isNewBest, true);
console.log('Verified tie-breaking: higher kills ranks ahead of identical wave.');

// --- TEST 5: Middle Rank Insertion & Top 10 Clamping ---
console.log('--- TEST 5: Middle Rank Insertion & Top 10 Clamping ---');
// Insert 8 more runs of varying waves to exceed 10 records
for (let i = 1; i <= 8; i++) {
  Game.recordCoopRun('fortress', 10 + i, 50 + i * 5, 2000 + i * 200);
}
const fortressList = Game.saveData.coopLeaderboards['fortress'];
assert(fortressList.length <= 10, `Leaderboard list should be clamped to top 10 (got ${fortressList.length})`);
for (let i = 0; i < fortressList.length - 1; i++) {
  const a = fortressList[i];
  const b = fortressList[i + 1];
  assert(a.wave >= b.wave, `Sorting failed: entry ${i} (wave ${a.wave}) < entry ${i+1} (wave ${b.wave})`);
}
console.log('Verified leaderboard sorts descending by wave and clamps to top 10.');

// --- TEST 6: Persistence across Reload ---
console.log('--- TEST 6: Persistence across Reload ---');
Game.save();
const rawStorage = mockStorage['block_tank_wars_save_v3'];
assert(rawStorage, 'LocalStorage must contain block_tank_wars_save_v3');
const parsed = JSON.parse(rawStorage);
assert(parsed.coopLeaderboards.colossal_warzone[0].wave === 30, 'Saved data must retain Wave 30 record');

// Reload into fresh Game state
Game.loadSave();
assert.strictEqual(Game.saveData.coopLeaderboards.colossal_warzone[0].wave, 30, 'Loaded saveData must have Wave 30');
assert.strictEqual(Game.saveData.coopLeaderboards.colossal_warzone[0].isPlayerSquad, true, 'isPlayerSquad preserved');
console.log('Verified persistence across reloads.');

// --- TEST 7: RenderLeaderboard Tabs & Table generation ---
console.log('--- TEST 7: RenderLeaderboard Tabs & Table generation ---');
Game.renderLeaderboard('colossal_warzone');
const tabsElem = getOrCreateElem('leaderboard-map-tabs');
assert.strictEqual(tabsElem.children.length, 10, 'Expected 10 tab buttons for 10 maps');
const activeTab = tabsElem.children.find(b => b.className && b.className.includes('active'));
assert(activeTab && activeTab.textContent.includes('Colossal Warzone'), 'Colossal Warzone tab should be active');

const tbodyElem = getOrCreateElem('leaderboard-table-body');
assert(tbodyElem.children.length > 0, 'Leaderboard table must have rows');
const firstRow = tbodyElem.children[0];
assert(firstRow.className.includes('player-squad-row'), 'First row (player record) must have player-squad-row class');
assert(firstRow.innerHTML.includes('ApexCaptain'), 'First row should show squad member name');
assert(firstRow.innerHTML.includes('30'), 'First row should display Wave 30');
console.log('Verified UI tab generation and table rendering.');

console.log('\n>>> ALL 7 CO-OP MAP LEADERBOARD TESTS PASSED FLAWLESSLY! <<<');
