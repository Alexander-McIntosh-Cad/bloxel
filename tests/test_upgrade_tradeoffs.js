// Block Tank Wars - Specialized Orderable Parts & Pure Internal Benefits Verification Suite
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
      upgrade: () => {},
      coin: () => {},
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
  createElement: (tag) => {
    let innerHtmlVal = '';
    return {
      tagName: tag,
      className: '',
      textContent: '',
      get innerHTML() { return innerHtmlVal; },
      set innerHTML(val) { innerHtmlVal = val; },
      style: {},
      children: [],
      appendChild(c) { this.children.push(c); },
      addEventListener: () => {},
      querySelector: (q) => ({ textContent: '', style: {}, addEventListener: () => {} })
    };
  }
};

// Load Data and Game modules
require('../js/data.js');
require('../js/entities.js');
require('../js/game.js');

const Game = window.BTW.Game;
const Data = window.BTW.Data;

console.log('=== SPECIALIZED ORDERABLE PARTS & PURE INTERNAL BENEFITS VERIFICATION SUITE ===');

// --- TEST 1: Specialized Parts Catalog & Baseline Trade-Offs ---
console.log('--- TEST 1: Specialized Parts Catalog & Baseline Trade-Offs ---');
Game.loadSave();
const rookieDef = Game.getTankDef('rookie');

// Base standard setup
const standardStats = Game.getTankComputedStats('rookie');
assert.strictEqual(standardStats.damage, rookieDef.baseDamage);
assert.strictEqual(standardStats.fireRate, rookieDef.baseFireRate);
assert.strictEqual(standardStats.hp, rookieDef.baseHp);
assert.strictEqual(standardStats.speed, rookieDef.baseSpeed);
console.log(`Standard Tank: HP=${standardStats.hp}, DMG=${standardStats.damage}, ROF=${standardStats.fireRate}/s, SPD=${standardStats.speed}`);

// 1. Equip Vulcan Rotary Autocannon: High Fire Rate (+65%), Lower Damage (-25%)
Game.saveData.parts.owned['gun_vulcan'] = { tier: 0 };
Game.saveData.parts.tankEquipped['rookie'].gun = 'gun_vulcan';
const vulcanStats = Game.getTankComputedStats('rookie');
assert.ok(vulcanStats.fireRate > standardStats.fireRate * 1.5, 'Vulcan must have high fire rate (+65%)');
assert.ok(vulcanStats.damage < standardStats.damage, 'Vulcan tradeoff: lower alpha damage (-25%)');
assert.ok(vulcanStats.bulletSpeedMult > 1.0, 'Vulcan provides +15% shell velocity');
console.log(`Verified Vulcan Rotary Autocannon: ROF ⬆ ${standardStats.fireRate}/s ➔ ${vulcanStats.fireRate}/s (+65%), DMG ⬇ ${standardStats.damage} ➔ ${vulcanStats.damage} (-25%), VEL ⬆ ${vulcanStats.bulletSpeedMult}x`);

// 2. Equip Howitzer Heavy Siege Gun: High Alpha Damage (+55%), Slower Fire Rate (-32%), Blast Radius
Game.saveData.parts.owned['gun_howitzer'] = { tier: 0 };
Game.saveData.parts.tankEquipped['rookie'].gun = 'gun_howitzer';
const howitzerStats = Game.getTankComputedStats('rookie');
assert.ok(howitzerStats.damage > standardStats.damage * 1.5, 'Howitzer must deliver high alpha damage (+55%)');
assert.ok(howitzerStats.fireRate < standardStats.fireRate, 'Howitzer tradeoff: slower cycling (-32%)');
assert.ok(howitzerStats.splashAdd > 0.5, 'Howitzer adds AoE explosive splash radius');
console.log(`Verified Howitzer Siege Gun: DMG ⬆ ${standardStats.damage} ➔ ${howitzerStats.damage} (+55%), ROF ⬇ ${standardStats.fireRate}/s ➔ ${howitzerStats.fireRate}/s (-32%), Splash Radius: +${howitzerStats.splashAdd}`);

// 3. Equip Titan Chobham Plating: Massive HP (+50%), Lower Speed (-12%)
Game.saveData.parts.owned['turret_titan'] = { tier: 0 };
Game.saveData.parts.tankEquipped['rookie'].turret = 'turret_titan';
const titanStats = Game.getTankComputedStats('rookie');
assert.ok(titanStats.hp > standardStats.hp * 1.45, 'Titan Chobham must grant massive HP (+50%)');
assert.ok(titanStats.speed < standardStats.speed, 'Titan tradeoff: reduced chassis speed (-12%)');
console.log(`Verified Titan Chobham Armor: HP ⬆ ${standardStats.hp} ➔ ${titanStats.hp} (+50%), SPD ⬇ ${standardStats.speed} ➔ ${titanStats.speed} (-12%)`);

// 4. Equip Twin-Turbo Charger: High Battlefield Speed (+32%), Stripped Armor (-6%)
Game.saveData.parts.owned['engine_turbo'] = { tier: 0 };
Game.saveData.parts.tankEquipped['rookie'].engine = 'engine_turbo';
const turboStats = Game.getTankComputedStats('rookie');
assert.ok(turboStats.speed > standardStats.speed * 1.15, 'Turbo must boost battlefield speed (+32%)');
console.log(`Verified Twin-Turbo Charger: SPD ⬆ ${titanStats.speed} ➔ ${turboStats.speed}`);

// --- TEST 2: Internal Upgrades Provide PURE BENEFITS ONLY (Never Worsen!) ---
console.log('--- TEST 2: Internal Upgrades Provide PURE BENEFITS ONLY (Never Worsen!) ---');
// Test Vulcan Autocannon Mk I ➔ Mk II ➔ Mk III ➔ Mk IV
Game.saveData.parts.tankEquipped['rookie'].gun = 'gun_vulcan';
Game.saveData.parts.tankEquipped['rookie'].turret = 'turret_standard';
Game.saveData.parts.tankEquipped['rookie'].engine = 'engine_standard';

let prevRof = 0;
let prevDmg = 0;
for (let tier = 0; tier <= 3; tier++) {
  Game.saveData.parts.owned['gun_vulcan'] = { tier };
  const s = Game.getTankComputedStats('rookie');
  if (tier > 0) {
    // Crucial rule: upgrades only benefit, NEVER worsen!
    assert.ok(s.fireRate > prevRof, `Vulcan Mk ${tier+1} fire rate (${s.fireRate}) must exceed Mk ${tier} (${prevRof})`);
    assert.ok(s.damage >= prevDmg, `Vulcan Mk ${tier+1} damage (${s.damage}) must NEVER be worsened compared to Mk ${tier} (${prevDmg})`);
    assert.ok(s.hp === standardStats.hp, 'Internal gun upgrade must not worsen HP');
    assert.ok(s.speed === standardStats.speed, 'Internal gun upgrade must not worsen Speed');
  }
  prevRof = s.fireRate;
  prevDmg = s.damage;
  console.log(`Vulcan Mk ${tier + 1}: ROF=${s.fireRate}/s (⬆ Pure Benefit), DMG=${s.damage} (Zero Nerfs!)`);
}

// Test Howitzer Siege Gun Mk I ➔ Mk II ➔ Mk III ➔ Mk IV
Game.saveData.parts.tankEquipped['rookie'].gun = 'gun_howitzer';
let prevHowitzerDmg = 0;
let prevHowitzerRof = 0;
for (let tier = 0; tier <= 3; tier++) {
  Game.saveData.parts.owned['gun_howitzer'] = { tier };
  const s = Game.getTankComputedStats('rookie');
  if (tier > 0) {
    assert.ok(s.damage > prevHowitzerDmg, `Howitzer Mk ${tier+1} damage (${s.damage}) must exceed Mk ${tier} (${prevHowitzerDmg})`);
    assert.ok(s.fireRate >= prevHowitzerRof, `Howitzer Mk ${tier+1} ROF (${s.fireRate}) must NEVER be worsened compared to Mk ${tier} (${prevHowitzerRof})`);
  }
  prevHowitzerDmg = s.damage;
  prevHowitzerRof = s.fireRate;
  console.log(`Howitzer Mk ${tier + 1}: DMG=${s.damage} (⬆ Pure Benefit), Splash=+${s.splashAdd}, ROF=${s.fireRate}/s (Zero Nerfs!)`);
}

// Test Titan Chobham Armor Mk I ➔ Mk II ➔ Mk III ➔ Mk IV
Game.saveData.parts.tankEquipped['rookie'].turret = 'turret_titan';
let prevTitanHp = 0;
let prevTitanSpd = 0;
for (let tier = 0; tier <= 3; tier++) {
  Game.saveData.parts.owned['turret_titan'] = { tier };
  const s = Game.getTankComputedStats('rookie');
  if (tier > 0) {
    assert.ok(s.hp > prevTitanHp, `Titan Mk ${tier+1} HP (${s.hp}) must exceed Mk ${tier} (${prevTitanHp})`);
    assert.ok(s.speed >= prevTitanSpd, `Titan Mk ${tier+1} speed (${s.speed}) must NEVER be worsened compared to Mk ${tier} (${prevTitanSpd})`);
  }
  prevTitanHp = s.hp;
  prevTitanSpd = s.speed;
  console.log(`Titan Chobham Mk ${tier + 1}: HP=${s.hp} (⬆ Pure Benefit), SPD=${s.speed} (Zero Nerfs!)`);
}

// --- TEST 3: Ordering Parts with Coins & Equipping ---
console.log('--- TEST 3: Ordering Parts with Coins & Equipping ---');
Game.saveData.coins = 200;
Game.previewTankId = 'rookie';
delete Game.saveData.parts.owned['gun_stalker'];

// Ordering Stalker Long-Bore (cost: 150)
assert.strictEqual(Game.saveData.parts.owned['gun_stalker'], undefined, 'Part unowned before ordering');
Game.orderPart('gun_stalker');
assert.ok(Game.saveData.parts.owned['gun_stalker'], 'Part must be owned after ordering');
assert.strictEqual(Game.saveData.coins, 200 - 150, 'Coins deducted for ordering part');
assert.strictEqual(Game.getTankParts('rookie').gun, 'gun_stalker', 'Newly ordered part auto-equips onto tank');
console.log(`Verified Ordering Part: Stalker Precision Long-Bore ordered (-150 🪙, remaining: ${Game.saveData.coins}), auto-equipped!`);

// Upgrading internal tier with coins (only benefits!)
const stalkerMk1Stats = Game.getTankComputedStats('rookie');
Game.saveData.coins = 500;
Game.upgradePartTier('gun_stalker');
assert.strictEqual(Game.saveData.parts.owned['gun_stalker'].tier, 1, 'Part internal tier upgraded to Mk II');
assert.strictEqual(Game.saveData.coins, 500 - 95, 'Coins deducted for internal Mk II upgrade (95 🪙)');
const stalkerMk2Stats = Game.getTankComputedStats('rookie');
assert.ok(stalkerMk2Stats.damage > stalkerMk1Stats.damage, 'Mk II must increase damage');
assert.ok(stalkerMk2Stats.fireRate >= stalkerMk1Stats.fireRate, 'Mk II must NEVER worsen fire rate');
console.log(`Verified Internal Pure Upgrade: Mk II upgraded (-95 🪙), DMG ⬆ ${stalkerMk1Stats.damage} ➔ ${stalkerMk2Stats.damage}, ROF preserved with zero penalties!`);

// Swapping equipped parts
Game.equipPart('gun_standard');
assert.strictEqual(Game.getTankParts('rookie').gun, 'gun_standard');
Game.equipPart('gun_stalker');
assert.strictEqual(Game.getTankParts('rookie').gun, 'gun_stalker');
console.log('Verified Part Equipping: Swapping between owned parts operates smoothly.');

// --- TEST 4: Persistence across Save / Reload ---
console.log('--- TEST 4: Persistence across Save / Reload ---');
Game.save();
Game.loadSave();
assert.ok(Game.saveData.parts.owned['gun_stalker'], 'Owned parts persist across save/reload');
assert.strictEqual(Game.saveData.parts.owned['gun_stalker'].tier, 1, 'Part internal tier persists across save/reload');
assert.strictEqual(Game.getTankParts('rookie').gun, 'gun_stalker', 'Equipped part persists across save/reload');
console.log('Verified Persistence: Owned parts, equipped loadout, and internal Mk tiers persist flawlessly.');

console.log('>>> ALL 4 SPECIALIZED ORDERABLE PARTS & PURE BENEFIT TESTS PASSED FLAWLESSLY! <<<');
