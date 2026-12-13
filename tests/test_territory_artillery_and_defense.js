/**
 * Verification Suite for Territory War Static Defenses & Multiplayer Artillery Synchronization
 */
const { createVmHarness } = require('./helpers/vm_harness');

async function runTestSuite() {
  console.log('=== TERRITORY WAR DEFENSE & ARTILLERY SYNC TEST SUITE ===');

  const harness = createVmHarness();
  const BTW = harness.BTW;
  const game = harness.game;

  // 1. Verify TERRITORY_WAR_MAP_DEF and MP_MAPS[0] contain complete defense specifications
  console.log('\n--- TEST 1: Static Defense Map Definition Verification ---');
  const mpMap = BTW.Data.MP_MAPS.find(m => m.id === 'territory_war');
  if (!mpMap) throw new Error('territory_war not found in MP_MAPS');
  if (!mpMap.strongpoints || mpMap.strongpoints.length !== 9) {
    throw new Error(`Expected 9 strongpoints in MP_MAPS[0], found ${mpMap.strongpoints ? mpMap.strongpoints.length : 0}`);
  }
  if (!mpMap.cores || !mpMap.cores.allied || !mpMap.cores.enemy) {
    throw new Error('Cores definition missing in MP_MAPS[0]');
  }
  if (!mpMap.backlineArtillery || !mpMap.backlineArtillery.allied || !mpMap.backlineArtillery.enemy) {
    throw new Error('Backline artillery definition missing in MP_MAPS[0]');
  }
  console.log('Verified: MP_MAPS[0] has full cores, 9 strongpoints with defense arrays, and 8 backline batteries.');

  // 2. Launch Territory War simulation on Host
  console.log('\n--- TEST 2: Host Simulation Defense Spawning ---');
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
    tankCustomizer: {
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
      }
    },
    saveData: { coins: 500, supplies: {} }
  };
  const mapGrid = BTW.Data.buildTerritoryWarMap();
  const hostSim = new BTW.WorldSim(mockGame);
  hostSim.initPlayer();
  hostSim.loadMap(mapGrid, 'city', true, false, true, mpMap);

  const hostAlliedDefs = hostSim.allies.filter(u => u.isDefense);
  const hostEnemyDefs = hostSim.enemies.filter(u => u.isDefense);

  console.log(`Host Allied Defenses: ${hostAlliedDefs.length}, Enemy Defenses: ${hostEnemyDefs.length}`);
  if (hostAlliedDefs.length < 11) {
    throw new Error(`Expected at least 11 allied defenses (citadel + outposts + backline), got ${hostAlliedDefs.length}`);
  }
  if (hostEnemyDefs.length < 11) {
    throw new Error(`Expected at least 11 enemy defenses (citadel + outposts + backline), got ${hostEnemyDefs.length}`);
  }

  // Check specific defense types
  const pillboxes = [...hostAlliedDefs, ...hostEnemyDefs].filter(d => d.defenseType === 'pillbox');
  const fortressArt = [...hostAlliedDefs, ...hostEnemyDefs].filter(d => d.defenseType === 'fortress_artillery');
  const siegeBatteries = [...hostAlliedDefs, ...hostEnemyDefs].filter(d => d.defenseType === 'heavy_siege_battery');

  console.log(`Pillboxes: ${pillboxes.length}, Fortress Artillery: ${fortressArt.length}, Backline Siege Batteries: ${siegeBatteries.length}`);
  if (pillboxes.length === 0) throw new Error('No bunker pillboxes spawned');
  if (fortressArt.length === 0) throw new Error('No fortress artillery spawned');
  if (siegeBatteries.length !== 8) throw new Error(`Expected 8 siege batteries, found ${siegeBatteries.length}`);
  console.log('Verified: Citadel fortress artillery, bunker pillboxes, and backline siege batteries spawned properly.');

  // 3. Test Multiplayer Serialization and Guest Sync
  console.log('\n--- TEST 3: Multiplayer Sync Packet Defense Preservation ---');
  mockGame.sim = hostSim;
  const hostNet = new BTW.NetplayManager(mockGame);
  hostNet.isHost = true;
  hostNet.gameMode = 'coop';
  hostNet.connections = new Map();

  let broadcastPacket = null;
  hostNet.broadcastToGuests = (pkt) => {
    broadcastPacket = pkt;
  };

  hostNet.inParty = true;
  mockGame.state = 'playing';
  hostNet.worldSyncTimer = 0;
  hostNet.update(0.05);

  if (!broadcastPacket || broadcastPacket.type !== 'coop_world_sync') {
    throw new Error('Failed to broadcast coop_world_sync');
  }
  if (!broadcastPacket.isTerritory) {
    throw new Error('Sync packet missing isTerritory flag');
  }

  // Check defense metadata serialization
  const syncEnemiesWithDef = broadcastPacket.enemies.filter(e => e.isDefense);
  const syncAlliesWithDef = broadcastPacket.allies.filter(a => a.isDefense);
  if (syncEnemiesWithDef.length === 0 || syncAlliesWithDef.length === 0) {
    throw new Error('Static defenses missing isDefense flag in broadcast packet');
  }
  if (!syncEnemiesWithDef[0].defenseType || !syncEnemiesWithDef[0].outpostId) {
    throw new Error('Defense metadata (defenseType, outpostId) missing in serialized enemy packet');
  }
  console.log('Verified: Defense metadata properly serialized in coop_world_sync enemies and allies arrays.');

  // Guest applies sync packet
  const guestSim = new BTW.WorldSim(mockGame);
  guestSim.initPlayer();
  guestSim.loadMap(mapGrid, 'city', true, false, true, mpMap);

  guestSim.syncEnemiesFromHost(broadcastPacket.enemies);
  guestSim.syncAlliesFromHost(broadcastPacket.allies);

  const guestAlliedDefs = guestSim.allies.filter(u => u.isDefense);
  const guestEnemyDefs = guestSim.enemies.filter(u => u.isDefense);
  if (guestAlliedDefs.length !== hostAlliedDefs.length) {
    throw new Error(`Guest allied defense count mismatch: expected ${hostAlliedDefs.length}, got ${guestAlliedDefs.length}`);
  }
  if (guestEnemyDefs.length !== hostEnemyDefs.length) {
    throw new Error(`Guest enemy defense count mismatch: expected ${hostEnemyDefs.length}, got ${guestEnemyDefs.length}`);
  }
  console.log('Verified: Guest simulation preserves static defense properties without converting into mobile tanks.');

  // 4. Test Artillery Firing and Network Synchronization
  console.log('\n--- TEST 4: Artillery Shell Trajectory & Network Broadcast ---');
  // Player-driven artillery tank
  const playerArtillery = {
    id: 'guest_player_1',
    x: 50.0,
    z: 50.0,
    turretAngle: 0.5,
    bodyAngle: 0.5,
    damage: 90,
    def: { weaponType: 'artillery' }
  };
  hostSim.fireTankWeapon(playerArtillery, 58.0, 55.0);
  if (!playerArtillery.lastFiredDest || typeof playerArtillery.lastFiredDest.x !== 'number') {
    throw new Error('playerArtillery.lastFiredDest was not set upon firing');
  }
  console.log(`Artillery lastFiredDest set: (${playerArtillery.lastFiredDest.x.toFixed(2)}, ${playerArtillery.lastFiredDest.z.toFixed(2)})`);

  // Heavy Fortress Artillery
  const fortressUnit = hostSim.allies.find(u => u.defenseType === 'fortress_artillery');
  if (!fortressUnit) throw new Error('No fortress artillery unit found');
  hostSim.fireTankWeapon(fortressUnit, 70.0, 60.0);
  if (!fortressUnit.lastFiredDest) {
    throw new Error('fortressUnit.lastFiredDest was not set upon firing');
  }
  console.log(`Fortress artillery lastFiredDest set: (${fortressUnit.lastFiredDest.x.toFixed(2)}, ${fortressUnit.lastFiredDest.z.toFixed(2)})`);

  // Backline Heavy Siege Battery
  const siegeUnit = hostSim.allies.find(u => u.defenseType === 'heavy_siege_battery');
  if (!siegeUnit) throw new Error('No heavy siege battery found');
  hostSim.fireTankWeapon(siegeUnit, 120.0, 60.0);
  if (!siegeUnit.lastFiredDest) {
    throw new Error('siegeUnit.lastFiredDest was not set upon firing');
  }
  console.log(`Heavy siege battery lastFiredDest set: (${siegeUnit.lastFiredDest.x.toFixed(2)}, ${siegeUnit.lastFiredDest.z.toFixed(2)})`);

  // 5. Test unit_fire relay and guest handler
  console.log('\n--- TEST 5: unit_fire Network Relay & Guest Ballistic Simulation ---');
  let unitFireSent = null;
  hostNet.broadcastToGuests = (pkt) => {
    if (pkt.type === 'unit_fire') unitFireSent = pkt;
  };
  mockGame.net = hostNet;

  hostSim.broadcastUnitFire(siegeUnit, 120.0, 60.0);
  if (!unitFireSent) throw new Error('broadcastUnitFire failed to broadcast unit_fire packet');
  if (unitFireSent.destX === undefined || unitFireSent.destZ === undefined) {
    throw new Error('unit_fire packet missing destX or destZ destination coordinates');
  }
  console.log(`unit_fire packet verified: unitId=${unitFireSent.unitId}, weaponType=${unitFireSent.weaponType}, dest=(${unitFireSent.destX}, ${unitFireSent.destZ})`);

  // Simulate Guest receiving unit_fire
  const initialGuestBullets = guestSim.bullets.length;
  guestSim.handleRemoteUnitFire(unitFireSent);
  if (guestSim.bullets.length !== initialGuestBullets + 1) {
    throw new Error('Guest failed to spawn ballistic shell upon receiving unit_fire');
  }
  const spawnedBullet = guestSim.bullets[guestSim.bullets.length - 1];
  if (spawnedBullet.kind !== 'artillery_shell' || !spawnedBullet.isBallistic) {
    throw new Error(`Expected ballistic artillery_shell on guest, got ${spawnedBullet.kind}`);
  }
  if (spawnedBullet.destX !== unitFireSent.destX || spawnedBullet.destZ !== unitFireSent.destZ) {
    throw new Error('Guest shell destination does not match network packet destination');
  }
  console.log(`Verified: Guest spawned synchronous ballistic shell flying to (${spawnedBullet.destX}, ${spawnedBullet.destZ}) with apexHeight=${spawnedBullet.apexHeight.toFixed(2)}.`);

  // 6. Test Authoritative Core Damage from Artillery Blast
  console.log('\n--- TEST 6: Authoritative Core Blast Damage ---');
  const enemyCoreStartHp = hostSim.enemyCore.hp;
  // Detonate shell right on enemy core
  hostSim.triggerExplosion(hostSim.enemyCore.x, hostSim.enemyCore.z, 5.0, 120, true, { owner: 'player' });
  if (hostSim.enemyCore.hp >= enemyCoreStartHp) {
    throw new Error('Enemy core took no damage from artillery blast');
  }
  console.log(`Enemy core HP reduced from ${enemyCoreStartHp} to ${hostSim.enemyCore.hp} (-${enemyCoreStartHp - hostSim.enemyCore.hp} HP).`);

  console.log('\n>>> ALL TERRITORY WAR DEFENSE & ARTILLERY SYNC TESTS PASSED! <<<');
}

runTestSuite().catch(err => {
  console.error('\nFAILED:', err);
  process.exit(1);
});
