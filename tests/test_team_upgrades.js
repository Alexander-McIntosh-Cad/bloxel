const fs = require('fs');
const path = require('path');
const vm = require('vm');

function createDomMock() {
  const elements = {};
  const createElement = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      id: '',
      className: '',
      classList: {
        _classes: new Set(),
        add(...cls) { cls.forEach(c => this._classes.add(c)); },
        remove(...cls) { cls.forEach(c => this._classes.delete(c)); },
        contains(c) { return this._classes.has(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._classes.has(c)) this._classes.delete(c); else this._classes.add(c);
          } else if (force) this._classes.add(c); else this._classes.delete(c);
        }
      },
      style: {},
      children: [],
      appendChild(child) { this.children.push(child); return child; },
      querySelector(sel) { return null; },
      querySelectorAll(sel) { return []; },
      addEventListener() {},
      removeEventListener() {},
      setAttribute() {},
      getAttribute() { return null; }
    };
    return el;
  };

  const getElementById = (id) => {
    if (!elements[id]) {
      elements[id] = createElement('div');
      elements[id].id = id;
    }
    return elements[id];
  };

  const context = {
    window: {
      addEventListener: () => {},
      removeEventListener: () => {},
      innerWidth: 1280,
      innerHeight: 720
    },
    document: {
      getElementById,
      createElement,
      querySelectorAll: () => [],
      addEventListener: () => {}
    },
    localStorage: {
      _store: {},
      getItem(k) { return this._store[k] !== undefined ? this._store[k] : null; },
      setItem(k, v) { this._store[k] = String(v); },
      removeItem(k) { delete this._store[k]; }
    },
    performance: { now: () => Date.now() },
    console: console,
    Math: Math,
    Date: Date,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval
  };

  context.addEventListener = () => {};
  context.removeEventListener = () => {};
  context.window = context;
  context.window.document = context.document;
  context.window.localStorage = context.localStorage;
  context.window.performance = context.performance;
  return context;
}

const domMock = createDomMock();
vm.createContext(domMock);

const baseDir = path.resolve(__dirname, '..');
const audioCode = fs.readFileSync(path.join(baseDir, 'js', 'audio.js'), 'utf8');
const dataCode = fs.readFileSync(path.join(baseDir, 'js', 'data.js'), 'utf8');
const entitiesCode = fs.readFileSync(path.join(baseDir, 'js', 'entities.js'), 'utf8');
const networkCode = fs.readFileSync(path.join(baseDir, 'js', 'network.js'), 'utf8');
const gameCode = fs.readFileSync(path.join(baseDir, 'js', 'game.js'), 'utf8');

vm.runInContext(audioCode, domMock);
vm.runInContext(dataCode, domMock);
vm.runInContext(entitiesCode, domMock);
vm.runInContext(networkCode, domMock);
vm.runInContext(gameCode, domMock);

const { WorldSim } = domMock.window.BTW;
const { TEAM_UPGRADES, TERRITORY_WAR_MAP_DEF } = domMock.window.BTW.Data;

function assert(condition, message) {
  if (!condition) {
    console.error(`FAILED: ${message}`);
    process.exit(1);
  }
}

console.log('=== TEST SUITE: FACTION COMMAND POINTS & TEAM UPGRADES ===\n');

// TEST 1: TEAM_UPGRADES Definitions Exist & Well-Formed
console.log('--- TEST 1: Doctrine Upgrade Data Catalog ---');
assert(TEAM_UPGRADES, 'TEAM_UPGRADES is defined');
assert(TEAM_UPGRADES.damage, 'Damage doctrine exists');
assert(TEAM_UPGRADES.speed, 'Speed doctrine exists');
assert(TEAM_UPGRADES.fireRate, 'Fire Rate doctrine exists');
assert(TEAM_UPGRADES.armor, 'Armor doctrine exists');
assert(TEAM_UPGRADES.regen, 'Regen doctrine exists');
assert(TEAM_UPGRADES.artillery, 'Artillery doctrine exists');
assert(TEAM_UPGRADES.damage.costs.length === 5, 'Damage doctrine has 5 tier costs');
console.log('Verified: All 6 Faction Doctrines defined with 5 upgrade tiers.\n');

// TEST 2: Simulation Initialization & Continuous Command Point Generation
console.log('--- TEST 2: Outpost Point Accumulation & Instant Capture Bounty ---');
const mapGrid = domMock.window.BTW.Data.buildTerritoryWarMap();
const terrMapDef = domMock.window.BTW.Data.TERRITORY_WAR_MAP_DEF;
assert(terrMapDef, 'Territory War map definition exists');

const mockGame = {
  getSelectedTankComputedStats() {
    return {
      id: 'rookie',
      name: 'M1 Rookie',
      hp: 120,
      speed: 3.8,
      damage: 28,
      fireRate: 1.85,
      def: { id: 'rookie', hullColor: '#4cd964', weaponType: 'single', speed: 3.8 }
    };
  },
  saveData: { coins: 500, supplies: {} }
};
const sim = new WorldSim(mockGame);
sim.initPlayer();
sim.loadMap(mapGrid, 'city', true, false, false, terrMapDef);

assert(sim.teamPoints && sim.teamPoints.player === 0, 'Initial player team points is 0');
assert(sim.teamPoints && sim.teamPoints.enemy === 0, 'Initial enemy team points is 0');

// Run initial tick
sim.updateStrongpoints(0.1);
// Initial rate with player holding 1 initial outpost (Tiger Redoubt)
assert(sim.teamPointsRate.player > 0, `Player baseline income rate positive: ${sim.teamPointsRate.player}`);

// Run 2 seconds of simulation
sim.update(2.0, { moveX: 0, moveZ: 0 });
assert(sim.teamPoints.player > 0, `Player accumulated team points: ${sim.teamPoints.player.toFixed(1)}`);
assert(sim.teamPoints.enemy > 0, `Enemy accumulated team points: ${sim.teamPoints.enemy.toFixed(1)}`);

// Capture neutral/enemy outpost -> instant +40 bounty
const prevPts = sim.teamPoints.player;
const targetSP = sim.strongpoints.find(s => s.owner === 'enemy' || s.owner === 'neutral');
assert(targetSP, 'Found neutral/enemy outpost');
targetSP.owner = 'neutral';
targetSP.capturePct = 95;
sim.player.x = targetSP.x;
sim.player.z = targetSP.z;
// Trigger outpost update so player captures it
sim.updateStrongpoints(0.5);
assert(targetSP.owner === 'player', `Outpost transitioned to player ownership: got ${targetSP.owner}`);
assert(sim.teamPoints.player >= prevPts + 40, `Capture awarded +40 instant bounty: prev=${prevPts.toFixed(1)}, now=${sim.teamPoints.player.toFixed(1)}`);
console.log('Verified: Continuous point accumulation and +40 capture bounty work perfectly.\n');

// TEST 3: Player Purchasing Doctrines & Affordability Checks
console.log('--- TEST 3: Doctrine Purchases & Point Deduction ---');
sim.teamPoints.player = 300; // Grant points for testing
const tier0Damage = sim.getTeamBuff('player', 'damageMult');
assert(tier0Damage === 1.0, `Baseline damage buff is 1.0: got ${tier0Damage}`);

// Buy tier 1 damage (cost: 50)
const boughtDmg1 = sim.buyTeamUpgrade('player', 'damage');
assert(boughtDmg1 === true, 'Successfully bought Tier 1 Damage');
assert(sim.teamUpgrades.player.damage === 1, 'Player damage doctrine tier is 1');
assert(sim.teamPoints.player === 250, `Points correctly deducted (300 - 50 = 250): got ${sim.teamPoints.player}`);
assert(sim.getTeamBuff('player', 'damageMult') === 1.12, `Tier 1 damageMult is +12% (1.12): got ${sim.getTeamBuff('player', 'damageMult')}`);

// Buy tier 2 damage (cost: 100)
const boughtDmg2 = sim.buyTeamUpgrade('player', 'damage');
assert(boughtDmg2 === true, 'Successfully bought Tier 2 Damage');
assert(sim.teamUpgrades.player.damage === 2, 'Player damage doctrine tier is 2');
assert(sim.teamPoints.player === 150, `Points correctly deducted: got ${sim.teamPoints.player}`);
assert(Math.abs(sim.getTeamBuff('player', 'damageMult') - 1.24) < 0.001, `Tier 2 damageMult is +24%: got ${sim.getTeamBuff('player', 'damageMult')}`);

// Try buying with insufficient points
sim.teamPoints.player = 20; // Tier 3 cost is 175
const boughtDmg3Fail = sim.buyTeamUpgrade('player', 'damage');
assert(boughtDmg3Fail === false, 'Cannot buy without sufficient points');
assert(sim.teamUpgrades.player.damage === 2, 'Tier remains 2');
console.log('Verified: Doctrine purchasing, tier advancement, and cost deduction verified.\n');

// TEST 4: Faction-Wide Combat Multipliers (Damage, Speed, Armor, Regen, Artillery)
console.log('--- TEST 4: Faction-Wide Unit Buffs ---');
// Max out speed
sim.teamPoints.player = 2000;
sim.buyTeamUpgrade('player', 'speed'); // tier 1 (+10%)
sim.buyTeamUpgrade('player', 'speed'); // tier 2 (+20%)
assert(Math.abs(sim.getTeamBuff('player', 'speedMult') - 1.20) < 0.001, `Tier 2 speed is 1.20: got ${sim.getTeamBuff('player', 'speedMult')}`);

// Max out Armor (+15% per tier, instant +50 heal)
const playerOldMax = sim.player.maxHp;
sim.player.hp = 50; // Damaged
sim.buyTeamUpgrade('player', 'armor');
assert(sim.player.maxHp > playerOldMax, `Player max HP increased with Composite Plating: ${playerOldMax} -> ${sim.player.maxHp}`);
assert(sim.player.hp === 100, `Player immediately repaired +50 HP on armor purchase: ${sim.player.hp}`);

// Regen doctrine
sim.buyTeamUpgrade('player', 'regen');
assert(sim.getTeamBuff('player', 'regen') === 2.5, `Regen rate is +2.5 HP/s: got ${sim.getTeamBuff('player', 'regen')}`);
sim.player.hp = 80;
sim.updateTeamPassiveRegen(2.0); // 2s * 2.5 HP/s = +5 HP
assert(Math.abs(sim.player.hp - 85) < 0.1, `Player passively regenerated HP: got ${sim.player.hp}`);

// Artillery doctrine (+15% range, +0.6 splash radius per tier)
assert(sim.getTeamBuff('player', 'splashBonus') === 0, 'Baseline artillery splash bonus is 0');
sim.buyTeamUpgrade('player', 'artillery');
assert(sim.getTeamBuff('player', 'splashBonus') === 0.6, `Tier 1 artillery splash bonus is 0.6: got ${sim.getTeamBuff('player', 'splashBonus')}`);
console.log('Verified: Armor scaling, field repairs, passive nano-regen, and artillery buffs apply correctly.\n');

// TEST 5: AI Enemy Team Automatic Upgrade Spending
console.log('--- TEST 5: Autonomous AI Enemy Team Doctrine Progression ---');
sim.teamPoints.enemy = 500;
sim.aiUpgradeTimer = 0; // Trigger AI evaluation
sim.updateAITeamUpgrades(1.0);

// Verify enemy bought at least one upgrade
const enemyUgrades = sim.teamUpgrades.enemy;
let totalEnemyTiers = 0;
for (const k in enemyUgrades) {
  totalEnemyTiers += enemyUgrades[k];
}
assert(totalEnemyTiers >= 1, `AI Enemy team autonomously purchased doctrines (total tiers: ${totalEnemyTiers})`);
assert(sim.teamPoints.enemy < 500, `AI Enemy spent its team points: now=${sim.teamPoints.enemy}`);
console.log(`Verified: Enemy AI autonomously allocated doctrine upgrades (Tiers: ${JSON.stringify(enemyUgrades)}).\n`);

console.log('>>> ALL 5 FACTION COMMAND POINTS & TEAM UPGRADE TESTS PASSED FLAWLESSLY! <<<');
