const fs = require('fs');
const path = require('path');
const vm = require('vm');

function createDomMock() {
  const elements = new Map();
  const getOrCreate = (id) => {
    if (!elements.has(id)) {
      elements.set(id, {
        id,
        style: {},
        textContent: '',
        innerHTML: ''
      });
    }
    return elements.get(id);
  };

  const mockWindow = {
    BTW: {
      Audio: {
        explode() {},
        hitArmor() {},
        ricochet() {},
        coin() {},
        powerup() {},
        upgrade() {},
        breakBlock() {}
      },
      Renderer3D: {
        drawBox() {},
        drawQuad() {},
        drawTank() {}
      }
    },
    document: {
      getElementById(id) { return getOrCreate(id); },
      createElement() { return { style: {}, classList: { add() {}, remove() {} } }; }
    },
    Math,
    Date,
    console
  };
  mockWindow.window = mockWindow;
  return mockWindow;
}

function runTokenAndTeammateTests() {
  console.log('=== TEST SUITE: PLAYER KILL DROPS & BASE TOKEN CONVERSION ===\n');

  const baseDir = path.resolve(__dirname, '..');
  const domMock = createDomMock();
  vm.createContext(domMock);

  const dataJs = fs.readFileSync(path.join(baseDir, 'js/data.js'), 'utf-8');
  const entitiesJs = fs.readFileSync(path.join(baseDir, 'js/entities.js'), 'utf-8');

  vm.runInContext(dataJs, domMock);
  vm.runInContext(entitiesJs, domMock);

  const BTW = domMock.window.BTW;
  const WorldSim = BTW.WorldSim;

  const mockGame = {
    saveData: { coins: 0, supplies: { mine: 5 } },
    addCoins(val) { this.saveData.coins += val; },
    addLifetimeKill() {},
    getSelectedTankComputedStats() {
      return {
        hp: 120,
        damage: 35,
        fireRate: 1.5,
        speed: 3.8,
        def: { hullColor: '#4cd964', trimColor: '#2e7d32', turretColor: '#1b5e20' }
      };
    }
  };

  const mapGrid = [
    '####################',
    '#P.................#',
    '#..................#',
    '#..................#',
    '#..................#',
    '#..................#',
    '#..................#',
    '#..................#',
    '#..................#',
    '####################'
  ];

  const sim = new WorldSim(mockGame);
  sim.loadMap(mapGrid, 'city', false, false, false);
  sim.initPlayer(1.5, 1.5);
  sim.spawnX = 1.5;
  sim.spawnZ = 1.5;

  // --------------------------------------------------------------------------
  // TEST 1: Enemy killed by Allied Bot drops NO coins and NO spawn tokens
  // --------------------------------------------------------------------------
  console.log('--- TEST 1: Allied AI Kill vs Player Kill Drops ---');
  const enemy1 = sim.spawnEnemy('1', 5.5, 5.5);
  enemy1.hp = 20;

  // Create an allied bot (NOT player)
  const allyBot = sim.spawnTerritoryUnit({ name: 'Allied Vanguard', hp: 150 }, 4.5, 5.5, 'player');
  allyBot.isPlayer = false;

  // Ally bot lands lethal damage
  sim.pickups = [];
  sim.damageTank(enemy1, 25, allyBot);

  if (!enemy1.dead) throw new Error('Expected enemy1 to be dead');
  const coinsFromAllyKill = sim.pickups.filter(p => p.type === 'coin');
  const tokensFromAllyKill = sim.pickups.filter(p => p.type === 'spawn_token');

  if (coinsFromAllyKill.length > 0) throw new Error('Allied AI kill should NOT drop coins!');
  if (tokensFromAllyKill.length > 0) throw new Error('Allied AI kill should NOT drop spawn tokens!');
  console.log('Verified: Enemy destroyed by allied bot dropped 0 coins and 0 spawn tokens.');

  // --------------------------------------------------------------------------
  // TEST 2: Tokens only exist in Territory War
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 2: Non-Territory Mode vs Territory Mode Token Drops ---');
  sim.isTerritory = false;
  const nonTerrEnemy = sim.spawnEnemy('1', 6.5, 5.5);
  nonTerrEnemy.hp = 10;
  sim.pickups = [];
  sim.damageTank(nonTerrEnemy, 15, sim.player);
  if (sim.pickups.some(p => p.type === 'spawn_token')) {
    throw new Error('Non-territory mode should NOT drop spawn tokens!');
  }
  console.log('Verified: Non-territory modes do NOT drop spawn tokens.');

  // In Territory War, player kill drops coins AND spawn token
  sim.isTerritory = true;
  const enemy2 = sim.spawnEnemy('1', 7.5, 5.5);
  enemy2.hp = 30;

  // Player lands lethal damage
  sim.pickups = [];
  sim.damageTank(enemy2, 35, sim.player);

  if (!enemy2.dead) throw new Error('Expected enemy2 to be dead');
  const coinsFromPlayerKill = sim.pickups.filter(p => p.type === 'coin');
  const tokensFromPlayerKill = sim.pickups.filter(p => p.type === 'spawn_token');

  if (coinsFromPlayerKill.length === 0) throw new Error('Player kill MUST drop coins!');
  if (tokensFromPlayerKill.length === 0) throw new Error('Player kill MUST drop a spawn token!');
  console.log(`Verified: Player kill dropped ${coinsFromPlayerKill.length} coin pickups and ${tokensFromPlayerKill.length} spawn token pickup!`);

  // --------------------------------------------------------------------------
  // TEST 3: Collecting Spawn Tokens
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 3: Collecting Spawn Tokens ---');
  sim.player.x = tokensFromPlayerKill[0].x;
  sim.player.z = tokensFromPlayerKill[0].z;
  sim.updatePickups(0.1);

  if (sim.spawnTokens !== 1) throw new Error(`Expected sim.spawnTokens to be 1, got: ${sim.spawnTokens}`);
  if (sim.player.spawnTokens !== 1) throw new Error(`Expected sim.player.spawnTokens to be 1, got: ${sim.player.spawnTokens}`);
  console.log(`Verified: Player collected spawn token (inventory: ${sim.spawnTokens} tokens).`);

  // --------------------------------------------------------------------------
  // TEST 4: Away from Base - No Conversion occurs
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 4: Away from Base (No Early Conversion) ---');
  // Give player 5 tokens, but move far out into the battlefield (x: 15.0, z: 5.0)
  sim.spawnTokens = 5;
  sim.player.spawnTokens = 5;
  sim.player.x = 15.0;
  sim.player.z = 5.0;

  const alliesBefore = sim.allies.length;
  sim.checkPlayerBaseTokens();

  if (sim.spawnTokens !== 5) throw new Error('Tokens should NOT be spent when away from base');
  if (sim.allies.length !== alliesBefore) throw new Error('No bot should spawn away from base');
  console.log('Verified: Player has 5 tokens in open field; no bots converted until returning to base.');

  // --------------------------------------------------------------------------
  // TEST 5: Return to HQ Spawn Base - 5 Tokens converts into 1 Teammate Bot
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 5: Returning to HQ Spawn Base Converts Tokens to Teammate Bot ---');
  // Move player back to base (spawn location: 1.5, 1.5)
  sim.player.x = 1.5;
  sim.player.z = 1.5;

  sim.checkPlayerBaseTokens();

  if (sim.spawnTokens !== 0) throw new Error(`Expected 0 tokens remaining after converting 5, got: ${sim.spawnTokens}`);
  if (sim.allies.length !== alliesBefore + 1) throw new Error(`Expected 1 new teammate bot, allies: ${sim.allies.length}`);

  const newBot = sim.allies[sim.allies.length - 1];
  if (!newBot.isTeammate || !newBot.isAlly || newBot.team !== 'player') {
    throw new Error('New bot missing teammate/ally flags');
  }
  console.log(`Verified: Returned to HQ base! 5 tokens converted into 1 teammate bot (${newBot.name}, HP: ${newBot.hp}).`);

  // --------------------------------------------------------------------------
  // TEST 6: Multiple Conversions (12 tokens at Outpost Base -> 2 Bots, 2 tokens left)
  // --------------------------------------------------------------------------
  console.log('\n--- TEST 6: Multiple Token Conversion at Captured Outpost Base ---');
  sim.isTerritory = true;
  sim.strongpoints = [
    { id: 'alpha_outpost', name: 'Alpha Outpost', x: 8.5, z: 4.5, radius: 5.0, owner: 'player' }
  ];

  // Move player to Alpha Outpost
  sim.player.x = 8.5;
  sim.player.z = 4.5;
  sim.spawnTokens = 12;
  sim.player.spawnTokens = 12;

  const countBefore = sim.allies.length;
  sim.checkPlayerBaseTokens();

  if (sim.spawnTokens !== 2) throw new Error(`Expected 2 tokens left after converting 12 (10 spent), got: ${sim.spawnTokens}`);
  if (sim.allies.length !== countBefore + 2) throw new Error(`Expected 2 new bots spawned, got: ${sim.allies.length - countBefore}`);
  console.log(`Verified: Outpost base converted 10 tokens into 2 teammate bots; 2 tokens retained in reserve.`);

  console.log('\n>>> ALL 6 PLAYER KILL DROPS & TOKEN CONVERSION TESTS PASSED FLAWLESSLY! <<<');
}

runTokenAndTeammateTests();
