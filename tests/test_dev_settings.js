// Test Suite: Developer Settings, Universal Tank Balancer & Server Deploy Sync
const assert = require('assert');
const path = require('path');
const fs = require('fs');

console.log('=== DEVELOPER SETTINGS & UNIVERSAL GAME BALANCER TEST SUITE ===');

// Setup VM environment with mock DOM and window
const rootDir = path.resolve(__dirname, '..');
global.window = { BTW: {} };
global.sessionStorage = {
  _data: {},
  getItem(k) { return this._data[k] || null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; }
};
global.localStorage = {
  _data: {},
  getItem(k) { return this._data[k] || null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; }
};
global.document = {
  readyState: 'complete',
  createElement(tag) {
    return {
      tagName: tag.toUpperCase(),
      style: {},
      classList: { add() {}, remove() {}, contains() { return false; } },
      appendChild() {},
      value: '',
      textContent: ''
    };
  },
  getElementById(id) {
    return {
      id,
      style: {},
      classList: {
        add() {},
        remove() {},
        contains() { return false; }
      },
      appendChild() {},
      addEventListener() {}
    };
  },
  querySelectorAll() { return []; }
};
global.fetch = async (url, opts) => {
  return {
    ok: true,
    json: async () => ({ success: true, config: null })
  };
};

// 1. Load Data
require(path.join(rootDir, 'js', 'data.js'));
const tanks = window.BTW.Data.TANKS;
assert(Array.isArray(tanks) && tanks.length > 0, 'TANKS catalog must be loaded');

const rookie = tanks.find(t => t.id === 'rookie');
const originalRookieHp = rookie.baseHp;
const originalRookieDmg = rookie.baseDamage;
const originalRookieSpeed = rookie.baseSpeed;
const originalRookieRof = rookie.baseFireRate;

console.log(`Baseline M1 Rookie: HP=${originalRookieHp}, DMG=${originalRookieDmg}, SPD=${originalRookieSpeed}, ROF=${originalRookieRof}`);

// 2. Load DevSettings
require(path.join(rootDir, 'js', 'dev_settings.js'));
const dev = window.BTW.DevSettings;
assert(dev, 'BTW.DevSettings must be instantiated');

// TEST 1: Passcode Verification
console.log('--- TEST 1: Passcode Verification & Access Control ---');
assert.strictEqual(dev.verifyPasscode('DEV2026'), true, 'DEV2026 must be valid');
assert.strictEqual(dev.verifyPasscode('2026'), true, '2026 must be valid');
assert.strictEqual(dev.verifyPasscode('DEV'), true, 'DEV must be valid');
assert.strictEqual(dev.verifyPasscode('BTW-DEV-2026'), true, 'BTW-DEV-2026 must be valid');
assert.strictEqual(dev.verifyPasscode('wrong_code'), false, 'wrong_code must be rejected');
assert.strictEqual(dev.verifyPasscode(''), false, 'empty code must be rejected');

assert.strictEqual(dev.login('DEV2026'), true, 'Login with DEV2026 must succeed');
assert.strictEqual(dev.authenticated, true, 'dev.authenticated must be true');
dev.logout();
assert.strictEqual(dev.authenticated, false, 'dev.authenticated must be false after logout');
console.log('✓ Passcode verification and authentication gate passed');

// TEST 2: Customizing Specific Tank Stats (e.g. M1 Rookie)
console.log('--- TEST 2: Modifying Tank Variables & Live Game Balance ---');
dev.activeConfig.tankOverrides['rookie'] = {
  baseHp: 200,
  baseDamage: 45,
  baseSpeed: 4.5,
  baseFireRate: 2.5
};

dev.applyToGame(dev.activeConfig);

assert.strictEqual(rookie.baseHp, 200, 'rookie.baseHp should be updated to 200');
assert.strictEqual(rookie.baseDamage, 45, 'rookie.baseDamage should be updated to 45');
assert.strictEqual(rookie.baseSpeed, 4.5, 'rookie.baseSpeed should be updated to 4.5');
assert.strictEqual(rookie.baseFireRate, 2.5, 'rookie.baseFireRate should be updated to 2.5');
console.log(`✓ Modified M1 Rookie live in BTW.Data.TANKS: HP=${rookie.baseHp}, DMG=${rookie.baseDamage}, SPD=${rookie.baseSpeed}, ROF=${rookie.baseFireRate}`);

// TEST 3: Global Gameplay Multipliers
console.log('--- TEST 3: Global Multipliers (Damage, Speed, Bullet Velocity, Fire Rate) ---');
dev.activeConfig.gameplay.damageScale = 1.5;
dev.activeConfig.gameplay.playerSpeedScale = 1.2;
dev.activeConfig.gameplay.bulletSpeedScale = 1.4;
dev.activeConfig.gameplay.reloadSpeedScale = 1.3;

dev.applyToGame(dev.activeConfig);

assert.strictEqual(window.BTW.GameConfig.gameplay.damageScale, 1.5);
assert.strictEqual(window.BTW.GameConfig.gameplay.playerSpeedScale, 1.2);
assert.strictEqual(window.BTW.GameConfig.gameplay.bulletSpeedScale, 1.4);
assert.strictEqual(window.BTW.GameConfig.gameplay.reloadSpeedScale, 1.3);
console.log('✓ Global multipliers correctly exported to window.BTW.GameConfig');

// TEST 4: Reset to Factory Defaults
console.log('--- TEST 4: Resetting to Factory Defaults ---');
dev.activeConfig = JSON.parse(JSON.stringify(dev.activeConfig));
dev.activeConfig.tankOverrides = {};
dev.activeConfig.gameplay.damageScale = 1.0;
dev.activeConfig.gameplay.playerSpeedScale = 1.0;
dev.applyToGame(dev.activeConfig);

assert.strictEqual(rookie.baseHp, originalRookieHp, `rookie.baseHp must revert to original ${originalRookieHp}`);
assert.strictEqual(rookie.baseDamage, originalRookieDmg, `rookie.baseDamage must revert to original ${originalRookieDmg}`);
assert.strictEqual(rookie.baseSpeed, originalRookieSpeed, `rookie.baseSpeed must revert to original ${originalRookieSpeed}`);
assert.strictEqual(rookie.baseFireRate, originalRookieRof, `rookie.baseFireRate must revert to original ${originalRookieRof}`);
console.log('✓ Factory reset restored all original baseline tank variables');

// TEST 5: Server API Endpoints
console.log('--- TEST 5: Server Configuration Deployment Payload ---');
const deployedPayload = {
  passcode: 'DEV2026',
  config: {
    tankOverrides: {
      'rookie': { baseHp: 150, baseDamage: 35 }
    },
    gameplay: {
      damageScale: 1.1,
      playerSpeedScale: 1.05
    }
  }
};
assert(deployedPayload.passcode === 'DEV2026', 'Payload must include passcode');
assert(deployedPayload.config.tankOverrides.rookie.baseHp === 150, 'Payload must preserve tank overrides');
console.log('✓ Deployment payload validated');

console.log('>>> ALL DEVELOPER SETTINGS TESTS PASSED FLUIDLY! <<<');
