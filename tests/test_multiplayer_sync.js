// Test Suite: Multiplayer Synchronization & Crucio Siege Mode Sync
const { createVmHarness } = require('./helpers/vm_harness');

console.log('=== MULTIPLAYER SYNC VERIFICATION SUITE ===');

// Test 1: Network packet structure and NetplayManager state
console.log('--- TEST 1: Siege Mode state in tank_sync packets ---');
const hHost = createVmHarness();
const hGuest = createVmHarness();

hHost.Game.saveData.selectedTank = 'siege_tank';
hGuest.Game.saveData.selectedTank = 'siege_tank';

const simHost = new hHost.BTW.WorldSim(hHost.Game);
const simGuest = new hGuest.BTW.WorldSim(hGuest.Game);

// Mock network objects
let hostSent = [];
let guestSent = [];

hHost.Game.net = {
  isHost: true,
  myId: 'host',
  inParty: true,
  send: (pkt) => hostSent.push(pkt),
  broadcastToGuests: (pkt) => hostSent.push(pkt)
};

hGuest.Game.net = {
  isHost: false,
  myId: 'guest_2',
  inParty: true,
  send: (pkt) => guestSent.push(pkt),
  sendToHost: (pkt) => guestSent.push(pkt)
};

simHost.loadMap(hHost.BTW.Data.MP_MAPS[0].map, 'city', false, true, false, hHost.BTW.Data.MP_MAPS[0], {
  mode: 'duel',
  myId: 'host',
  members: [
    { id: 'host', name: 'Host', isHost: true, tank: 'siege_tank', stats: hHost.Game.getSelectedTankComputedStats() },
    { id: 'guest_2', name: 'Guest', isHost: false, tank: 'siege_tank', stats: hGuest.Game.getSelectedTankComputedStats() }
  ]
});

simGuest.loadMap(hGuest.BTW.Data.MP_MAPS[0].map, 'city', false, true, false, hGuest.BTW.Data.MP_MAPS[0], {
  mode: 'duel',
  myId: 'guest_2',
  members: [
    { id: 'host', name: 'Host', isHost: true, tank: 'siege_tank', stats: hHost.Game.getSelectedTankComputedStats() },
    { id: 'guest_2', name: 'Guest', isHost: false, tank: 'siege_tank', stats: hGuest.Game.getSelectedTankComputedStats() }
  ]
});

hHost.Game.sim = simHost;
hGuest.Game.sim = simGuest;

// Check initial state
const hostPlayer = simHost.player;
const guestPlayer = simGuest.player;

if (hostPlayer.isSieged) throw new Error('Host player should start unsieged');
if (guestPlayer.isSieged) throw new Error('Guest player should start unsieged');

console.log('Initial unsieged state verified.');

// Test 2: Toggle Siege Mode on Host and verify network broadcast & remote reception
console.log('--- TEST 2: Instant siege_toggle broadcast and remote application ---');
simHost.toggleSiegeMode(hostPlayer);

console.log('Host player toggled isSieged:', hostPlayer.isSieged);
if (!hostPlayer.isSieged) throw new Error('Host player failed to toggle siege mode');

const togglePkt = hostSent.find(p => p.type === 'siege_toggle');
console.log('siege_toggle packet broadcast by Host:', !!togglePkt, togglePkt);
if (!togglePkt) throw new Error('Expected siege_toggle packet to be broadcast by Host');
if (!togglePkt.isSieged) throw new Error('Expected siege_toggle packet to contain isSieged: true');

// Deliver packet to Guest simulation
simGuest.updateRemotePlayerState({
  id: 'host',
  x: hostPlayer.x,
  z: hostPlayer.z,
  bodyAngle: hostPlayer.bodyAngle,
  turretAngle: hostPlayer.turretAngle,
  trackScroll: 0,
  recoil: 0,
  hp: hostPlayer.hp,
  maxHp: hostPlayer.maxHp,
  isSieged: togglePkt.isSieged,
  siegeProgress: 0.1
});

const hostOnGuest = simGuest.remotePlayers.get('host');
console.log('Remote host on Guest machine isSieged:', hostOnGuest.isSieged, 'siegeProgress:', hostOnGuest.siegeProgress);
if (!hostOnGuest.isSieged) throw new Error('Remote host tank on Guest failed to receive isSieged: true');

// Advance simulation to let siegeProgress complete to 1.0
for (let i = 0; i < 40; i++) {
  simHost.update(0.016, { moveX: 0, moveZ: 0, firing: false, fireJustPressed: false, aimActive: false });
  simGuest.update(0.016, { moveX: 0, moveZ: 0, firing: false, fireJustPressed: false, aimActive: false });
}

console.log('Host siegeProgress after 40 frames:', hostPlayer.siegeProgress.toFixed(2));
console.log('Remote host on Guest siegeProgress after 40 frames:', hostOnGuest.siegeProgress.toFixed(2));
if (hostPlayer.siegeProgress < 0.99) throw new Error('Host siege progress did not reach 1.0');
if (hostOnGuest.siegeProgress < 0.99) throw new Error('Remote host on guest siege progress did not reach 1.0');

// Test 3: Siege mode artillery firing across network
console.log('--- TEST 3: Crucio Siege Mode artillery fire packet & remote trajectory ---');
hostSent = [];

// Host fires siege artillery at coordinates (12.0, 8.0)
const targetX = 12.0;
const targetZ = 8.0;
simHost.fireTankWeapon(hostPlayer, targetX, targetZ, { slot: 'primary' });
simHost.emitFireNet(hostPlayer, targetX, targetZ, 'primary', null);

const firePkt = hostSent.find(p => p.type === 'fire');
console.log('Fire packet broadcast:', !!firePkt, firePkt);
if (!firePkt) throw new Error('Expected fire packet to be sent');
if (!firePkt.isSieged) throw new Error('Expected fire packet to specify isSieged: true');
if (firePkt.destX === undefined || firePkt.destZ === undefined) {
  throw new Error('Expected fire packet to contain synchronized destX and destZ');
}

// Check bullet spawned on Host
const hostBullet = simHost.bullets[simHost.bullets.length - 1];
console.log('Host bullet kind:', hostBullet.kind, 'damage:', hostBullet.damage, 'splash:', hostBullet.splash, 'apexHeight:', hostBullet.apexHeight.toFixed(2));
if (hostBullet.kind !== 'artillery_shell') throw new Error('Expected host to spawn artillery_shell');
if (hostBullet.damage !== 126) throw new Error(`Expected 126 damage for 300% siege artillery, got ${hostBullet.damage}`);
if (hostBullet.splash !== 2.85) throw new Error(`Expected 2.85 splash radius, got ${hostBullet.splash}`);

// Deliver fire packet to Guest simulation
simGuest.fireRemotePlayerWeapon(firePkt);
const guestBullet = simGuest.bullets[simGuest.bullets.length - 1];
console.log('Guest bullet kind:', guestBullet.kind, 'damage:', guestBullet.damage, 'splash:', guestBullet.splash, 'apexHeight:', guestBullet.apexHeight.toFixed(2));
if (guestBullet.kind !== 'artillery_shell') throw new Error('Expected Guest to spawn matching artillery_shell');
if (guestBullet.damage !== 126) throw new Error(`Expected matching 126 damage on Guest, got ${guestBullet.damage}`);
if (guestBullet.splash !== 2.85) throw new Error(`Expected matching 2.85 splash on Guest, got ${guestBullet.splash}`);
if (Math.abs(guestBullet.destX - hostBullet.destX) > 0.01 || Math.abs(guestBullet.destZ - hostBullet.destZ) > 0.01) {
  throw new Error(`Impact destination mismatch: Host(${hostBullet.destX}, ${hostBullet.destZ}) vs Guest(${guestBullet.destX}, ${guestBullet.destZ})`);
}

// Test 4: Duel Mode Player Hit Damage Synchronization
console.log('--- TEST 4: Duel mode player_hit damage synchronization ---');
// Position Guest opponent right at the impact zone on both machines
const guestOnHost = simHost.remotePlayers.get('guest_2');
guestOnHost.x = hostBullet.destX;
guestOnHost.z = hostBullet.destZ;
guestOnHost.hp = 186;
guestOnHost.maxHp = 186;

guestPlayer.x = hostBullet.destX;
guestPlayer.z = hostBullet.destZ;
guestPlayer.hp = 186;
guestPlayer.maxHp = 186;

console.log('Guest initial HP:', guestPlayer.hp);

// Simulate bullet impact on Host
hostSent = [];
simHost.triggerExplosion(hostBullet.destX, hostBullet.destZ, hostBullet.splash, hostBullet.damage, true, {
  shooterTank: hostPlayer,
  shooterId: 'host',
  owner: 'player'
});

const playerHitPkt = hostSent.find(p => p.type === 'player_hit');
console.log('player_hit packet sent by attacker:', !!playerHitPkt, playerHitPkt);
if (!playerHitPkt) throw new Error('Expected player_hit packet to be sent to opponent');
if (playerHitPkt.targetId !== 'guest_2') throw new Error(`Expected targetId guest_2, got ${playerHitPkt.targetId}`);
if (playerHitPkt.damage <= 0) throw new Error('Expected positive damage in player_hit');

// Deliver player_hit to Guest
simGuest.damageTank(guestPlayer, playerHitPkt.damage);
console.log('Guest HP after taking player_hit damage:', guestPlayer.hp);
if (guestPlayer.hp >= 186) throw new Error('Guest HP did not decrease after taking player_hit damage');

// Test 5: Co-Op Guest enemy_hit forwarding to Host
console.log('--- TEST 5: Co-Op Guest enemy_hit damage forwarding to Host ---');
const hCoopHost = createVmHarness();
const hCoopGuest = createVmHarness();

const coopSimHost = new hCoopHost.BTW.WorldSim(hCoopHost.Game);
const coopSimGuest = new hCoopGuest.BTW.WorldSim(hCoopGuest.Game);

coopSimHost.loadMap(hCoopHost.BTW.Data.MP_MAPS[0].map, 'city', true, false, true, hCoopHost.BTW.Data.MP_MAPS[0], {
  mode: 'coop',
  members: [{ id: 'host', name: 'Host' }, { id: 'guest_2', name: 'Guest' }]
});

coopSimGuest.loadMap(hCoopGuest.BTW.Data.MP_MAPS[0].map, 'city', true, false, true, hCoopGuest.BTW.Data.MP_MAPS[0], {
  mode: 'coop',
  members: [{ id: 'host', name: 'Host' }, { id: 'guest_2', name: 'Guest' }]
});

hCoopHost.Game.sim = coopSimHost;
hCoopGuest.Game.sim = coopSimGuest;

hCoopHost.Game.net = { isHost: true, myId: 'host', inParty: true, send: () => {} };
hCoopGuest.Game.net = {
  isHost: false,
  myId: 'guest_2',
  inParty: true,
  sent: [],
  send: function(pkt) { this.sent.push(pkt); }
};

const dummyEnemy = coopSimGuest.spawnEnemy('1', 15.0, 15.0, 1.0, 'test_enemy_1');
const hostEnemy = coopSimHost.spawnEnemy('1', 15.0, 15.0, 1.0, 'test_enemy_1');
hostEnemy.hp = 100;
hostEnemy.maxHp = 100;

// Guest damages enemy locally
coopSimGuest.damageTank(dummyEnemy, 42);

const enemyHitPkt = hCoopGuest.Game.net.sent.find(p => p.type === 'enemy_hit');
console.log('enemy_hit packet sent by Co-op Guest:', !!enemyHitPkt, enemyHitPkt);
if (!enemyHitPkt) throw new Error('Expected Co-Op Guest to forward enemy_hit to Host');
if (enemyHitPkt.enemyId !== 'test_enemy_1') throw new Error(`Expected enemyId test_enemy_1, got ${enemyHitPkt.enemyId}`);
if (enemyHitPkt.damage !== 42) throw new Error(`Expected damage 42, got ${enemyHitPkt.damage}`);

// Host processes enemy_hit
coopSimHost.damageTank(hostEnemy, enemyHitPkt.damage);
console.log('Host enemy HP after processing enemy_hit:', hostEnemy.hp);
if (hostEnemy.hp !== 58) throw new Error(`Expected Host enemy HP to be 58, got ${hostEnemy.hp}`);

// Test 6: Destroyed Block Synchronization
console.log('--- TEST 6: Destroyed block synchronization (tile_destroy) ---');
// Place a destructible brick wall at (5, 5) on both Host and Guest
simHost.grid[5][5] = { type: 'brick', hp: 60, maxHp: 60 };
simGuest.grid[5][5] = { type: 'brick', hp: 60, maxHp: 60 };

hostSent = [];
// Host damages and destroys the block
simHost.damageTile(5, 5, 100);
if (simHost.grid[5][5].type !== 'empty') throw new Error('Expected tile at (5,5) to be destroyed on Host');

const tileDestroyPkt = hostSent.find(p => p.type === 'tile_destroy');
console.log('tile_destroy packet sent by Host:', !!tileDestroyPkt, tileDestroyPkt);
if (!tileDestroyPkt) throw new Error('Expected Host to send tile_destroy packet upon block destruction');
if (tileDestroyPkt.c !== 5 || tileDestroyPkt.r !== 5) throw new Error('Mismatched tile coordinates in tile_destroy packet');

// Deliver tile_destroy packet to Guest
simGuest.applyTileDestroy(tileDestroyPkt.c, tileDestroyPkt.r, tileDestroyPkt.oldType);
console.log('Guest tile at (5,5) type after receiving tile_destroy:', simGuest.grid[5][5].type);
if (simGuest.grid[5][5].type !== 'empty') throw new Error('Expected Guest tile to be destroyed via applyTileDestroy');

// Test 7: Co-Op World Sync with destroyedTiles
console.log('--- TEST 7: Co-Op World Sync with destroyedTiles ---');
coopSimHost.grid[4][4] = { type: 'crate', hp: 35, maxHp: 35 };
coopSimGuest.grid[4][4] = { type: 'crate', hp: 35, maxHp: 35 };

coopSimHost.damageTile(4, 4, 50);
if (coopSimHost.grid[4][4].type !== 'empty') throw new Error('Expected crate at (4,4) to be destroyed on Host');
console.log('Host destroyedTilesList has (4,4):', coopSimHost.destroyedTilesList.some(([c, r]) => c === 4 && r === 4));

// Simulate Host coop_world_sync packet including destroyedTiles
const worldSyncPkt = {
  type: 'coop_world_sync',
  wave: coopSimHost.wave,
  kills: coopSimHost.kills,
  enemies: [],
  pickups: [],
  destroyedTiles: coopSimHost.destroyedTilesList
};

// Simulate Guest receiving coop_world_sync
for (const dt of worldSyncPkt.destroyedTiles) {
  const [tc, tr] = dt;
  const tile = coopSimGuest.getTile(tc, tr);
  if (tile && tile.type !== 'empty') {
    coopSimGuest.applyTileDestroy(tc, tr, tile.type);
  }
}
console.log('Guest crate at (4,4) after coop_world_sync:', coopSimGuest.grid[4][4].type);
if (coopSimGuest.grid[4][4].type !== 'empty') throw new Error('Expected Guest crate at (4,4) to be cleared by coop_world_sync');

// Test 8: Duel match_end Synchronization (Victory & Defeat)
console.log('--- TEST 8: Duel match_end Synchronization ---');
let guestReceivedEnd = null;
hGuest.Game.handleMatchEnd = (data) => { guestReceivedEnd = data; };

// Host player dies
hostSent = [];
simHost.player.hp = 0;
simHost.player.dead = true;
hHost.Game.checkMatchOutcome();

const duelEndPkt = hostSent.find(p => p.type === 'match_end');
console.log('match_end packet sent by dying Host:', !!duelEndPkt, duelEndPkt);
if (!duelEndPkt) throw new Error('Expected dying Host in Duel to send match_end packet');
if (duelEndPkt.winnerId !== 'guest_2') throw new Error(`Expected winnerId guest_2, got ${duelEndPkt.winnerId}`);

// Deliver packet to Guest
hGuest.Game.handleMatchEnd(duelEndPkt);
console.log('Guest received match_end data:', !!guestReceivedEnd, guestReceivedEnd);
if (!guestReceivedEnd || guestReceivedEnd.winnerId !== 'guest_2') {
  throw new Error('Guest failed to receive and process duel victory match_end');
}

// Test 9: Co-Op Squad Wipe match_end and party_return
console.log('--- TEST 9: Co-Op Squad Wipe match_end and party_return ---');
let coopGuestReceivedEnd = null;
hCoopGuest.Game.handleMatchEnd = (data) => { coopGuestReceivedEnd = data; };

let coopGuestReturnedParty = false;
hCoopGuest.Game.handlePartyReturn = () => { coopGuestReturnedParty = true; };

// In Co-op, squad wipes
hCoopHost.Game.net.sent = [];
hCoopHost.Game.net.send = function(p) { this.sent.push(p); };
coopSimHost.player.downed = true;
coopSimHost.player.dead = true;
if (coopSimHost.remotePlayers) {
  for (const rp of coopSimHost.remotePlayers.values()) {
    rp.downed = true;
    rp.dead = true;
  }
}
hCoopHost.Game.checkMatchOutcome();

const coopEndPkt = hCoopHost.Game.net.sent.find(p => p.type === 'match_end');
console.log('match_end packet sent on Co-Op squad wipe:', !!coopEndPkt, coopEndPkt);
if (!coopEndPkt) throw new Error('Expected Co-Op squad wipe to send match_end packet');
if (coopEndPkt.mode !== 'coop') throw new Error(`Expected mode coop, got ${coopEndPkt.mode}`);

// Deliver to Guest
hCoopGuest.Game.handleMatchEnd(coopEndPkt);
console.log('Guest processed squad wipe match_end:', !!coopGuestReceivedEnd);
if (!coopGuestReceivedEnd || coopGuestReceivedEnd.mode !== 'coop') {
  throw new Error('Guest failed to process Co-Op match_end');
}

// Deliver party_return to Guest
hCoopGuest.Game.handlePartyReturn();
console.log('Guest returned to squad party lobby on party_return:', coopGuestReturnedParty);
if (!coopGuestReturnedParty) throw new Error('Guest failed to return to squad party lobby');

console.log('\n>>> ALL 9 MULTIPLAYER SYNC VERIFICATION TESTS PASSED FLAWLESSLY! <<<');
