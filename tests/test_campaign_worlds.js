// Block Tank Wars - Multi-World Campaign Verification Test
const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Mock browser globals
global.window = global;
global.document = {
  getElementById: () => ({ addEventListener: () => {}, classList: { add: () => {}, remove: () => {} } }),
  createElement: () => ({
    width: 16,
    height: 16,
    getContext: () => ({
      fillStyle: '',
      fillRect: () => {},
      imageSmoothingEnabled: false
    }),
    addEventListener: () => {},
    appendChild: () => {},
    classList: { add: () => {} }
  })
};
global.navigator = { userAgent: 'Node' };

// Load textures, data, and entities
require('../js/textures.js');
require('../js/data.js');
require('../js/entities.js');

console.log('=== MULTI-WORLD CAMPAIGN PROGRESSION VERIFICATION ===\n');

const levels = window.BTW.Data.LEVELS;
const enemies = window.BTW.Data.ENEMIES;

// Test 1: Level Count & World Segments
console.log('--- TEST 1: Level Count & World Segments ---');
assert.strictEqual(levels.length, 30, `Expected 30 levels, found ${levels.length}`);
const worlds = ['city', 'ice', 'desert', 'volcano', 'cyber'];
for (let i = 0; i < worlds.length; i++) {
  const w = worlds[i];
  const wLevels = levels.filter(l => l.world === w);
  assert.strictEqual(wLevels.length, 6, `World ${w} should have exactly 6 missions, found ${wLevels.length}`);
  const startId = i * 6 + 1;
  const endId = (i + 1) * 6;
  assert.strictEqual(wLevels[0].id, startId, `World ${w} first level should be ${startId}`);
  assert.strictEqual(wLevels[5].id, endId, `World ${w} last level should be ${endId}`);
  console.log(`Verified ${w.toUpperCase()} Sector: Missions ${startId}–${endId} (6 handcrafted maps)`);
}

// Test 2: Boss Level Design
console.log('\n--- TEST 2: Boss Level Design ---');
const bossLevels = [6, 12, 18, 24, 30];
const expectedBosses = ['W', 'Z', 'D', 'V', 'A'];
for (let i = 0; i < bossLevels.length; i++) {
  const lvlId = bossLevels[i];
  const lvl = levels.find(l => l.id === lvlId);
  assert(lvl, `Level ${lvlId} not found`);
  assert.strictEqual(lvl.isBoss, true, `Level ${lvlId} must have isBoss=true`);
  const bossChar = expectedBosses[i];
  assert(enemies[bossChar], `Boss enemy '${bossChar}' must be registered in ENEMIES`);
  assert.strictEqual(enemies[bossChar].isBoss, true, `Enemy '${bossChar}' must be marked as boss`);
  
  // Verify boss symbol exists in level map
  const mapStr = lvl.map.join('');
  assert(mapStr.includes(bossChar), `Level ${lvlId} map must contain boss spawn '${bossChar}'`);
  console.log(`Verified Level ${lvlId} Boss: ${enemies[bossChar].name} (HP: ${enemies[bossChar].hp}, DMG: ${enemies[bossChar].damage}, Reward: ${lvl.reward} Coins)`);
}

// Test 3: Progressive Scaling
console.log('\n--- TEST 3: Progressive Difficulty & Reward Scaling ---');
for (let i = 1; i < levels.length; i++) {
  assert(levels[i].reward >= levels[i - 1].reward || levels[i - 1].isBoss, `Reward should scale progressively (Level ${levels[i].id}: ${levels[i].reward} vs Level ${levels[i-1].id}: ${levels[i-1].reward})`);
}
console.log(`Verified Reward Scaling: Level 1 (${levels[0].reward} Coins) ➔ Level 30 (${levels[29].reward} Coins)`);

// Test 4: WorldSim Biome Loading
console.log('\n--- TEST 4: WorldSim Biome & Map Loading ---');
const sim = new window.BTW.WorldSim({
  saveData: { selectedTank: 'rookie' },
  getSelectedTankComputedStats: () => ({ hp: 100, speed: 3.0, damage: 15, fireRate: 1.0, range: 10 })
});
for (const w of worlds) {
  const sampleLevel = levels.find(l => l.world === w);
  sim.loadMap(sampleLevel.map, sampleLevel.world, false);
  assert.strictEqual(sim.biome, w, `WorldSim biome must equal '${w}'`);
  assert(sim.rows > 0 && sim.cols > 0, `Map must load valid grid dimensions`);
  assert(sim.player, `Player must spawn in map`);
  assert(sim.enemies.length > 0, `Enemies must spawn in map`);
  console.log(`Verified WorldSim loading for ${w} biome: ${sim.cols}x${sim.rows} grid, ${sim.enemies.length} enemies`);
}

// Test 5: Procedural Biome Textures
console.log('\n--- TEST 5: Procedural Biome Textures ---');
window.BTW.Textures.buildAll();
const C = window.BTW.Textures.canvases;
const requiredTextures = [
  'desertFloor', 'desertFloorAlt', 'sandstone', 'sandstoneCracked', 'desertSteel',
  'volcanoFloor', 'volcanoFloorAlt', 'obsidian', 'obsidianCracked', 'volcanoSteel', 'lava',
  'cyberFloor', 'cyberFloorAlt', 'cyberWall', 'cyberWallCracked', 'cyberSteel'
];
for (const tex of requiredTextures) {
  assert(C[tex], `Texture '${tex}' must be registered in Textures.canvases`);
}
console.log(`Verified all ${requiredTextures.length} new biome textures built and ready.`);

console.log('\n>>> ALL MULTI-WORLD CAMPAIGN VERIFICATION TESTS PASSED FLAWLESSLY! <<<');
