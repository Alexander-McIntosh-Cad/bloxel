'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { createVmHarness } = require('./helpers/vm_harness');
const { MockNetworkHub } = require('./helpers/net_mock');
const { ensureServer } = require('./helpers/server_manager');
const { launchBrowser } = require('./helpers/cdp_harness');

const ROOT_DIR = path.resolve(__dirname, '..');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function setupSquad(mode, memberConfigs, options = {}) {
  const hub = new MockNetworkHub({ autoFlush: false });
  const host = createVmHarness({ networkHub: hub, seed: options.seed || 501 });
  if (options.hostTank) {
    host.equipTank(options.hostTank, { coins: 5000 });
  }
  let roomCode = null;
  host.net.hostSquad(mode, (c) => { roomCode = c; });
  hub.flush();
  assert.ok(roomCode, 'Host should receive room code');

  const guests = [];
  for (let i = 0; i < memberConfigs.length; i++) {
    const cfg = memberConfigs[i] || {};
    const g = createVmHarness({ networkHub: hub, seed: (options.seed || 501) + i + 1 });
    if (cfg.tank) g.equipTank(cfg.tank, { coins: 5000 });
    let joined = false;
    g.net.joinSquad(roomCode, () => { joined = true; });
    hub.flush();
    assert.equal(joined, true, `Guest ${i + 1} should join squad`);
    g.net.setReady(true);
    hub.flush();
    guests.push(g);
  }

  if (options.mapId) {
    host.net.updatePartySettings(mode, options.mapId);
    hub.flush();
  }

  if (options.launch !== false) {
    host.net.launchBattle();
    hub.flush();
  }

  return { hub, host, guests, roomCode };
}

function spawnIsolatedServer(port, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(ROOT_DIR, 'server.js')], {
      cwd: ROOT_DIR,
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { proc.kill(); } catch (_) {}
      reject(new Error(`Isolated server.js timeout. stderr=${stderr}`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      if (!settled && stdout.includes('BLOCK_TANK_WARS_SERVER_READY')) {
        settled = true;
        clearTimeout(timer);
        resolve({
          baseUrl: `http://127.0.0.1:${port}`,
          stop: async () => {
            if (proc.exitCode !== null) return;
            await new Promise((resStop) => {
              const kt = setTimeout(() => {
                try { proc.kill('SIGKILL'); } catch (_) {}
                resStop();
              }, 1500);
              proc.once('exit', () => {
                clearTimeout(kt);
                resStop();
              });
              try { proc.kill(); } catch (_) { clearTimeout(kt); resStop(); }
            });
          }
        });
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    proc.once('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Isolated server.js exited early (code=${code}): ${stderr}`));
      }
    });
  });
}

describe('Tier 5: White-Box Adversarial & Regression Hardening', () => {
  const harnesses = [];
  function track(h) {
    harnesses.push(h);
    return h;
  }

  afterEach(() => {
    while (harnesses.length > 0) {
      const h = harnesses.pop();
      try { h.dispose(); } catch (_) {}
    }
  });

  // =========================================================================
  // Challenger 1 Adversarial Tests (T5-01 .. T5-10)
  // =========================================================================

  it('T5-01: Squad disconnect + reconnect assigns monotonic guest_N IDs without colliding with active guest_3', () => {
    const hub = new MockNetworkHub({ autoFlush: false });
    const host = track(createVmHarness({ networkHub: hub, seed: 51 }));
    const guestA = track(createVmHarness({ networkHub: hub, seed: 52 }));
    const guestB = track(createVmHarness({ networkHub: hub, seed: 53 }));
    const guestC = track(createVmHarness({ networkHub: hub, seed: 54 }));

    let roomCode = null;
    host.net.hostSquad('coop', (c) => { roomCode = c; });
    hub.flush();
    assert.ok(roomCode);

    guestA.net.joinSquad(roomCode);
    hub.flush();
    guestB.net.joinSquad(roomCode);
    hub.flush();

    assert.equal(guestA.net.myId, 'guest_2');
    assert.equal(guestB.net.myId, 'guest_3');

    // Guest A disconnects while Guest B stays connected
    guestA.net.cleanup();
    hub.flush();
    assert.deepEqual(
      Array.from(host.net.partyMembers.map((m) => m.id)),
      ['host', 'guest_3']
    );

    // Guest C joins -> must receive guest_4, NOT guest_3!
    guestC.net.joinSquad(roomCode);
    hub.flush();
    assert.equal(guestC.net.myId, 'guest_4', 'New guest after disconnect must not collide with active guest_3');
    assert.notEqual(guestB.net.myId, guestC.net.myId);
    const ids = Array.from(host.net.partyMembers.map((m) => m.id));
    assert.deepEqual(ids, ['host', 'guest_3', 'guest_4']);
    assert.equal(new Set(ids).size, 3, 'All squad member IDs must be unique');

    // Launch battle and verify distinct remotePlayers entries
    guestB.net.setReady(true);
    guestC.net.setReady(true);
    hub.flush();
    host.net.launchBattle();
    hub.flush();
    assert.equal(host.sim.remotePlayers.size, 2);

    // Resetting host squad resets nextGuestSeq back to 2
    host.net.cleanup();
    assert.equal(host.net.nextGuestSeq, 2);
  });

  it('T5-02: Co-op Laser Sentinel hits living teammate and passes through downed teammate to hit living player', () => {
    const { host, guests } = setupSquad('coop', [{}], { mapId: 'grand_plains', seed: 52 });
    track(host);
    track(guests[0]);

    const sim = host.sim;
    sim.enemies = [];
    for (let c = 5; c <= 14; c++) {
      sim.grid[7][c] = { type: 'empty', hp: 0, maxHp: 0 };
    }
    sim.player.x = 6.5;
    sim.player.z = 7.5;
    const tm = sim.teammate;
    assert.ok(tm, 'Co-op teammate must exist');
    tm.x = 9.5;
    tm.z = 7.5;
    tm.downed = false;
    tm.dead = false;
    const tmHpBefore = tm.hp;
    const playerHpBefore = sim.player.hp;

    const sentinel = sim.spawnEnemy('8', 12.5, 7.5, 1.0);
    sentinel.isStationary = true;
    sentinel.turretAngle = Math.PI;

    sim.fireInstantLaser(sentinel, 11.8, 7.5, Math.PI, 12.5);
    assert.ok(tm.hp < tmHpBefore, `Living teammate at (9.5,7.5) must be hit by Laser Sentinel (before=${tmHpBefore}, after=${tm.hp})`);
    assert.equal(sim.player.hp, playerHpBefore, 'Living teammate must block laser from hitting player behind');

    tm.downed = true;
    tm.hp = 0;
    sim.fireInstantLaser(sentinel, 11.8, 7.5, Math.PI, 12.5);
    assert.equal(tm.hp, 0, 'Downed teammate must remain at 0 HP');
    assert.ok(sim.player.hp < playerHpBefore, 'Laser Sentinel must pass through downed teammate and hit living player behind');
  });

  it('T5-03: Duel remote mine excludes placer from detonation on peer simulation', () => {
    const { hub, host, guests } = setupSquad('duel', [{}], { mapId: 'grand_plains', seed: 53 });
    const guest = guests[0];
    track(host);
    track(guest);

    host.sim.player.x = 18.5;
    host.sim.player.z = 1.5;
    guest.sim.player.x = 6.5;
    guest.sim.player.z = 1.5;
    guest.net.syncTimer = 0;
    guest.net.update(0.05);
    hub.flush();
    host.stepSim(0.25, 1 / 60, {});

    const hostOpp = host.sim.remotePlayers.get(guest.net.myId);
    assert.ok(hostOpp, 'Host must track Guest opponent');
    const oppHpBefore = hostOpp.hp;

    guest.sim.placePlayerMine();
    hub.flush();
    assert.equal(host.sim.mines.length, 1, 'Host must receive remote mine');

    host.stepSim(0.6, 1 / 60, {});
    assert.equal(host.sim.mines.length, 1, 'Duel remote mine must NOT detonate on its own placer');
    assert.equal(hostOpp.hp, oppHpBefore, 'Placer must not take damage from own mine');

    const hostHpBefore = host.sim.player.hp;
    host.sim.player.x = 6.5;
    host.sim.player.z = 1.5;
    host.stepSim(0.1, 1 / 60, {});
    assert.equal(host.sim.mines.length, 0, 'Mine must detonate when Duel enemy (Host) walks over it');
    assert.ok(host.sim.player.hp < hostHpBefore, 'Duel enemy must take damage from remote mine');
  });

  it('T5-04: Duel tank_sync with hp=0 resolves opponent death and match victory', () => {
    const { hub, host, guests } = setupSquad('duel', [{}], { mapId: 'grand_plains', seed: 54 });
    const guest = guests[0];
    track(host);
    track(guest);

    const hostOpp = host.sim.remotePlayers.get(guest.net.myId);
    assert.ok(hostOpp);
    host.Game.state = 'playing';
    const coinsBefore = host.Game.saveData.coins;

    guest.sim.damageTank(guest.sim.player, 9999);
    assert.equal(guest.sim.player.hp, 0);
    guest.net.syncTimer = 0;
    guest.net.update(0.05);
    hub.flush();

    assert.equal(hostOpp.hp, 0);
    assert.equal(hostOpp.dead, true, '0-HP Duel opponent sync must mark rp.dead = true');
    assert.equal(host.sim.enemies.length, 0, 'Dead Duel opponent must be removed from sim.enemies');

    host.Game.checkMatchOutcome();
    assert.equal(host.Game.state, 'result', '0-HP Duel opponent must resolve Victory');
    assert.equal(host.Game.saveData.coins, coinsBefore + 100);
  });

  it('T5-05: Sub-frame click (firing=false, fireJustPressed=true) fires all Tanks 1-8 and Tank 5 secondary', () => {
    const h = track(createVmHarness({ seed: 55 }));
    const tanks = h.Data.TANKS;
    assert.ok(tanks.length >= 9);

    for (let i = 0; i < 8; i++) {
      const tDef = tanks[i];
      h.spawnTestArena({ tank: tDef, cols: 21, rows: 15, playerPos: { x: 5.5, z: 7.5 } });
      h.Game._firePressedLatch = true;
      h.Game.mouseDown = false;
      h.Game.mouseMoved = true;
      h.Game.mouseX = 900;
      h.Game.mouseY = 360;
      const inp = h.Game.gatherInput();
      assert.equal(inp.firing, false);
      assert.equal(inp.fireJustPressed, true);
      h.sim.update(1 / 60, inp);
      const totalSpawned = h.sim.bullets.length + h.sim.beams.length;
      assert.ok(totalSpawned >= 1, `Tank ${i + 1} (${tDef.id}) must fire on sub-frame tap`);
      if (tDef.id === 'twin_viper') {
        assert.ok(totalSpawned >= 3, 'Tank 5 sub-frame tap must fire both front MGs and side missile');
      }
    }
  });

  it('T5-06: Co-op getValidEnemySpawns excludes all living allies, fallback chain & Wave 10 Boss Z + auto-revive', () => {
    const { hub, host, guests } = setupSquad('coop', [{}], { mapId: 'grand_plains', seed: 56 });
    const guest = guests[0];
    track(host);
    track(guest);

    // 1. Multi-ally spawn distance exclusion (C1-BUG-6)
    host.sim.mapDef = { enemySpawns: [[4.5, 1.5], [20.5, 1.5]] };
    host.sim.player.x = 12.5;
    host.sim.player.z = 8.5;
    const hostTm = host.sim.remotePlayers.get(guest.net.myId);
    hostTm.x = 4.6;
    hostTm.z = 1.5;
    hostTm.dead = false;
    const validSpawns = host.sim.getValidEnemySpawns();
    assert.equal(validSpawns.length, 1, 'getValidEnemySpawns must exclude spawns < 2.5 units from remote allies');
    assert.deepEqual(validSpawns[0], [20.5, 1.5]);

    // 2. Co-op Guest enemy damage/kill authority & kills sync (C1-BUG-7)
    host.sim.enemies = [];
    guest.sim.enemies = [];
    const eHost = host.sim.spawnEnemy('1', 10.5, 1.5, 1.0);
    eHost.hp = 28;
    eHost.maxHp = 28;
    eHost.isStationary = true;

    host.net.worldSyncTimer = 0;
    host.net.update(0.07);
    hub.flush();
    assert.equal(guest.sim.enemies.length, 1);
    const eGuest = guest.sim.enemies[0];

    guest.sim.damageTank(eGuest, 999);
    assert.equal(eGuest.dead, false, 'Guest must not locally kill Host-authoritative enemy');
    assert.equal(eGuest.hp, 28, 'Guest enemy HP remains authoritative from Host');
    assert.equal(guest.sim.kills, 0, 'Guest kills must not diverge locally');

    host.sim.damageTank(eHost, 999);
    assert.equal(host.sim.kills, 1);
    host.stepSim(1 / 60, 1 / 60, {});
    guest.sim.particles = [];
    host.net.worldSyncTimer = 0;
    host.net.update(0.07);
    hub.flush();

    assert.equal(guest.sim.enemies.length, 0, 'Guest must remove enemy killed by Host');
    assert.equal(guest.sim.kills, 1, 'Guest kills must sync to Host kills via coop_world_sync');
    assert.ok(guest.sim.particles.length > 0, 'Guest must emit explosion VFX when Host kills synced enemy');

    // 3. Fallback when authored enemySpawns are blocked
    host.sim.mapDef = { enemySpawns: [[0.5, 0.5], [-1, -1]] };
    const fallbackSpawns = host.sim.getValidEnemySpawns();
    assert.ok(fallbackSpawns.length >= 1, 'Fallback spawns must find empty tiles');
    for (const [sx, sz] of fallbackSpawns) {
      assert.equal(host.sim.getTile(Math.floor(sx), Math.floor(sz)).type, 'empty');
    }

    // 4. Wave 10 Boss 'Z' & Co-op auto-revive
    host.sim.mapDef = host.Data.MP_MAPS[0];
    host.sim.wave = 10;
    host.sim.enemies = [];
    host.sim.player.downed = true;
    host.sim.player.hp = 0;
    hostTm.downed = true;
    hostTm.hp = 0;
    host.sim.spawnSurvivalWave();

    const bossZ = host.sim.enemies.find((e) => e.code === 'Z' && e.isBoss);
    assert.ok(bossZ, 'Wave 10 must spawn Boss Z');
    assert.equal(host.sim.player.downed, false, 'Wave spawn must auto-revive downed player in Co-op');
    assert.equal(hostTm.downed, false, 'Wave spawn must auto-revive downed ally in Co-op');
  });

  it('T5-07: pendingShots cancellation on death, Co-op downed state & teammate disconnect', () => {
    const h = track(createVmHarness({ seed: 57 }));
    const t7 = h.Data.TANKS[6];
    const t5 = h.Data.TANKS[4];

    // 1. Solo death cancels Tank 7 pendingShots
    h.spawnTestArena({ tank: t7, cols: 21, rows: 15, playerPos: { x: 5.5, z: 7.5 } });
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 14, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.pendingShots.length, 3);
    h.sim.bullets = [];
    h.sim.damageTank(h.sim.player, 9999);
    assert.equal(h.sim.player.dead, true);
    assert.equal(h.sim.pendingShots.length, 0);
    h.stepSim(0.5, 1 / 60, { firing: false });
    assert.equal(h.sim.bullets.length, 0);

    // 2. Co-op downed cancels pendingShots even if revived immediately
    const { hub, host, guests } = setupSquad('coop', [{ tank: t7 }], { hostTank: t5, mapId: 'grand_plains', seed: 570 });
    track(host);
    track(guests[0]);
    host.sim.enemies = [];
    host.stepSim(1 / 60, 1 / 60, { aimWorldX: host.sim.player.x + 6, aimWorldZ: host.sim.player.z, aimActive: true, firing: true, fireJustPressed: true });
    assert.ok(host.sim.pendingShots.length >= 1);
    host.sim.bullets = [];
    host.sim.damageTank(host.sim.player, 9999);
    assert.equal(host.sim.player.downed, true);
    host.sim.revivePlayer(host.sim.player.id);
    host.stepSim(0.5, 1 / 60, { firing: false });
    assert.equal(host.sim.bullets.length, 0);

    // 3. Co-op Guest disconnect clears pendingShots & resolves defeat if Host is downed
    const tmId = guests[0].net.myId;
    const tmTank = host.sim.remotePlayers.get(tmId);
    host.sim.fireTankWeapon(tmTank, tmTank.x + 5, tmTank.z, { slot: 'primary' });
    assert.ok(host.sim.pendingShots.length >= 1);
    host.sim.bullets = [];

    host.Game.state = 'playing';
    host.sim.player.downed = true;
    host.sim.player.hp = 0;

    guests[0].net.cleanup();
    hub.flush();
    assert.equal(host.sim.pendingShots.length, 0, 'Guest disconnect must clear pendingShots');
    assert.equal(host.sim.remotePlayers.size, 0, 'Guest disconnect must remove remotePlayer');
    host.stepSim(0.5, 1 / 60, { firing: false });
    assert.equal(host.sim.bullets.length, 0);
    host.Game.checkMatchOutcome();
    assert.equal(host.Game.state, 'result', 'Downed Host alone after Guest disconnect must resolve squad defeat');
  });

  it('T5-08: Tank 7 splay wall-avoidance & Tank 9 mine hit, shield immunity, expiry & detonate idempotency', () => {
    const h = track(createVmHarness({ seed: 58 }));
    const t7 = h.Data.TANKS[6];
    const t9 = h.Data.TANKS[8];

    // Tank 7 splay wall-avoidance: clear center East, steel flanking walls at (5,6) & (5,8)
    h.spawnTestArena({
      tank: t7,
      cols: 21,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      walls: [
        { c: 5, r: 6, type: 'steel' },
        { c: 5, r: 8, type: 'steel' }
      ]
    });
    const sim7 = h.sim;
    sim7.player.turretAngle = 0;
    sim7.player.bodyAngle = 0;
    // Check angled splay ray is blocked while center ray is clear
    const pivPos = { x: sim7.player.x, z: sim7.player.z - 0.24 };
    assert.equal(sim7.isPathClearForRay(pivPos.x + 0.20, pivPos.z - 0.04, 0, 1.5), true);
    sim7.fireTankWeapon(sim7.player, 15, 7.5, { slot: 'primary' });
    assert.equal(sim7.bullets.length, 1);
    assert.equal(sim7.pendingShots.length, 3);
    const firstSplayAngle = Math.atan2(sim7.bullets[0].vz, sim7.bullets[0].vx);
    // If splay angle (-0.08) is blocked by steel, it snaps to 0; if unobstructed at 0.08 radius it's <= 0.081
    assert.ok(Math.abs(firstSplayAngle) <= 0.081);

    // Explicit blocked-splay scenario: place steel at (5,7) partially? No, verify with flanking steel at c=4/c=5
    sim7.grid[6][4] = { type: 'steel', hp: 9999, maxHp: 9999 };
    sim7.grid[8][4] = { type: 'steel', hp: 9999, maxHp: 9999 };
    sim7.bullets = [];
    sim7.pendingShots = [];
    // With turretAngle = 0 and player at (4.5, 7.5), ray at -0.08 from z=7.22 hits r=6 at x~4.7? At d=1.5, z = 7.22 + sin(-0.08)*1.5 = 7.10 (still r=7).
    // Place player close to top wall r=6 at z=7.08 so -0.08 ray crosses into r=6 steel while angle=0 stays in r=7!
    sim7.player.z = 7.08;
    sim7.fireTankWeapon(sim7.player, 15, 7.08, { slot: 'primary' });
    const snappedAngle = Math.atan2(sim7.bullets[0].vz, sim7.bullets[0].vx);
    assert.ok(Math.abs(snappedAngle) < 1e-6, `Blocked splay must fall back to turretAngle=0, got ${snappedAngle}`);

    // Tank 9: mine hit, shield immunity, expiry & detonate idempotency
    h.spawnTestArena({
      tank: t9,
      cols: 31,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      enemies: [{ code: '4', x: 9.5, z: 8.2, hp: 300, stationary: true }]
    });
    const sim9 = h.sim;
    const shieldedEnemy = sim9.enemies[0];
    shieldedEnemy.shieldTimer = 5.0;

    sim9.mines.push({ x: 7.5, z: 7.5, owner: 'enemy', armTimer: 0, blink: 0, radius: 1.85, damage: 115 });
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 15, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(sim9.bullets.length, 1);
    const orbId = sim9.bullets[0].id;

    h.stepSim(0.7, 1 / 60, { firing: false });
    assert.equal(sim9.bullets.length, 0);
    assert.equal(sim9.mines.length, 0);
    assert.equal(sim9.player.activeDetonatorBullet, null);
    assert.equal(shieldedEnemy.hp, 300, 'Shielded enemy must take 0 damage from Tank 9 AoE');
    assert.equal(sim9.detonateBulletById(orbId, 7.5, 7.5), null, 'Duplicate detonateBulletById must return null');

    // Expiry auto-detonation
    sim9.mines = [];
    const scorchBefore = sim9.scorchMarks.length;
    const expOrb = sim9.spawnBullet({
      id: 'exp_orb',
      owner: 'player',
      kind: 'detonator_orb',
      x: 12.5,
      z: 7.5,
      angle: 0,
      speed: 5.8,
      damage: 112,
      splash: 2.4,
      life: 0.1,
      shooterTank: sim9.player,
      shooterId: sim9.player.id,
      isBigExplosion: true
    });
    sim9.player.activeDetonatorBullet = expOrb;
    h.stepSim(0.2, 1 / 60, { firing: false });
    assert.equal(sim9.bullets.length, 0);
    assert.ok(sim9.scorchMarks.length > scorchBefore, 'Expired Tank 9 orb must auto-explode');
    assert.equal(sim9.player.activeDetonatorBullet, null);
    assert.equal(sim9.detonateBulletById('exp_orb'), null);
  });

  it('T5-09: Co-op proximity revive (2.5s hold + interruption + sync) & key/gate pickup sync', () => {
    const { hub, host, guests } = setupSquad('coop', [{}], { mapId: 'grand_plains', seed: 59 });
    const guest = guests[0];
    track(host);
    track(guest);

    host.sim.enemies = [];
    guest.sim.enemies = [];
    host.sim.waveCooldown = 999;

    host.sim.player.x = 5.5;
    host.sim.player.z = 1.5;
    guest.sim.player.x = 6.5;
    guest.sim.player.z = 1.5;
    guest.sim.damageTank(guest.sim.player, 9999);
    assert.equal(guest.sim.player.downed, true);

    guest.net.syncTimer = 0;
    guest.net.update(0.05);
    hub.flush();

    const tmOnHost = host.sim.remotePlayers.get(guest.net.myId);
    assert.equal(tmOnHost.downed, true);
    tmOnHost.x = 6.5;
    tmOnHost.z = 1.5;

    host.stepSim(1.5, 1 / 60, {});
    assert.ok(host.sim.reviveProgress >= 1.4 && host.sim.reviveProgress < 2.5);
    assert.equal(tmOnHost.downed, true);

    host.sim.player.x = 12.5;
    host.stepSim(0.1, 1 / 60, {});
    assert.equal(host.sim.reviveProgress, 0);

    host.sim.player.x = 5.8;
    host.stepSim(2.6, 1 / 60, {});
    hub.flush();
    assert.equal(tmOnHost.downed, false);
    assert.equal(guest.sim.player.downed, false);
    assert.equal(guest.sim.player.hp, Math.round(guest.sim.player.maxHp * 0.5));
    assert.equal(guest.sim.player.shieldTimer, 3.0);

    // Key + Gate sync across Co-op
    const keyMap = [
      '###########',
      '#....G....#',
      '#..K......#',
      '###########'
    ];
    host.sim.loadMap(keyMap, 'city', false, false, true, null, {
      myId: 'host',
      members: [{ id: 'host', name: 'Host' }, { id: guest.net.myId, name: 'Player 2' }]
    });
    guest.sim.loadMap(keyMap, 'city', false, false, true, null, {
      myId: guest.net.myId,
      members: [{ id: 'host', name: 'Host' }, { id: guest.net.myId, name: 'Player 2' }]
    });
    assert.equal(host.sim.keysRemaining, 1);
    assert.equal(host.sim.getTile(5, 1).type, 'gate');
    assert.equal(guest.sim.getTile(5, 1).type, 'gate');

    host.net.worldSyncTimer = 0;
    host.net.update(0.07);
    hub.flush();

    const keyPk = guest.sim.pickups.find((p) => p.type === 'key');
    assert.ok(keyPk);
    guest.sim.player.x = keyPk.x;
    guest.sim.player.z = keyPk.z;
    guest.stepSim(0.05, 1 / 60, {});
    hub.flush();

    assert.equal(guest.sim.keysRemaining, 0);
    assert.equal(guest.sim.getTile(5, 1).type, 'empty');
    assert.equal(host.sim.keysRemaining, 0);
    assert.equal(host.sim.getTile(5, 1).type, 'empty');
  });

  it('T5-10: Chain barrel explosions, mine_pack 99 cap, NaN guards & NetplayManager error/3P relay paths', () => {
    const h = track(createVmHarness({ seed: 60 }));
    h.spawnTestArena({
      cols: 21,
      rows: 15,
      playerPos: { x: 3.5, z: 7.5 },
      walls: [
        { c: 8, r: 7, type: 'barrel' },
        { c: 9, r: 7, type: 'barrel' },
        { c: 10, r: 7, type: 'crate' }
      ],
      enemies: [{ code: '4', x: 13.5, z: 7.5, hp: 100, stationary: true }]
    });
    const sim = h.sim;
    const enemy = sim.enemies[0];

    sim.damageTile(8, 7, 30);
    assert.equal(sim.getTile(8, 7).type, 'empty', 'Barrel 1 must explode');
    assert.equal(sim.getTile(9, 7).type, 'empty', 'Barrel 2 must chain-explode');
    assert.equal(sim.getTile(10, 7).type, 'empty', 'Crate within chain explosion must break');

    h.Game.saveData.supplies.mine = 98;
    sim.createPickup('mine_pack', sim.player.x, sim.player.z);
    sim.updatePickups(1 / 60);
    assert.equal(h.Game.saveData.supplies.mine, 99, 'mine_pack must cap at 99');

    const hpBefore = enemy.hp;
    const coinsBefore = h.Game.saveData.coins;
    sim.triggerExplosion(enemy.x, enemy.z, 2.0, NaN, false);
    sim.damageTank(enemy, NaN);
    sim.damageTank(enemy, -25);
    sim.damageTank(enemy, Infinity);
    h.Game.addCoins(NaN);
    h.Game.addCoins('invalid');
    assert.equal(enemy.hp, hpBefore);
    assert.equal(h.Game.saveData.coins, coinsBefore);

    // NetplayManager error callbacks & 3-player Tank 9 fire + detonate relay
    const hub = new MockNetworkHub({ autoFlush: false });
    const host = track(createVmHarness({ networkHub: hub, seed: 601 }));
    const guestA = track(createVmHarness({ networkHub: hub, seed: 602 }));
    const guestB = track(createVmHarness({ networkHub: hub, seed: 603 }));
    const t9 = h.Data.TANKS[8];
    guestA.equipTank(t9, { coins: 5000 });

    let joinErr = null;
    guestA.net.joinSquad('ZZZZ', () => {}, (err) => { joinErr = err; });
    hub.flush();
    assert.ok(joinErr, 'joinSquad to invalid room must trigger onError');

    let code = null;
    host.net.hostSquad('coop', (c) => { code = c; });
    hub.flush();
    assert.ok(code);

    const dupHost = track(createVmHarness({ networkHub: hub, seed: 604 }));
    let hostErr = null;
    dupHost.net.generateRoomCode = () => code;
    dupHost.net.hostSquad('coop', () => {}, (err) => { hostErr = err; });
    hub.flush();
    assert.ok(hostErr, 'Duplicate peer ID must trigger hostSquad onError');

    guestA.net.joinSquad(code);
    guestB.net.joinSquad(code);
    hub.flush();
    guestA.net.setReady(true);
    guestB.net.setReady(true);
    hub.flush();
    host.net.launchBattle();
    hub.flush();

    host.sim.enemies = [];
    guestA.sim.enemies = [];
    guestB.sim.enemies = [];

    hub.packetLog = [];
    guestA.stepSim(1 / 60, 1 / 60, {
      aimWorldX: guestA.sim.player.x + 8,
      aimWorldZ: guestA.sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    hub.flush();

    assert.equal(host.sim.bullets.length, 1, 'Host must spawn Guest A Tank 9 orb');
    assert.equal(guestB.sim.bullets.length, 1, 'Guest B must spawn relayed Guest A Tank 9 orb');

    guestA.stepSim(0.08, 1 / 60, { firing: false, fireJustPressed: false });
    guestA.stepSim(1 / 60, 1 / 60, {
      aimWorldX: guestA.sim.player.x + 8,
      aimWorldZ: guestA.sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    hub.flush();

    assert.equal(host.sim.bullets.length, 0, 'Host must detonate relayed Tank 9 orb');
    assert.equal(guestB.sim.bullets.length, 0, 'Guest B must detonate relayed Tank 9 orb');
    const echoedDet = hub.packetLog.filter((p) => p.type === 'detonate' && p.from === host.net.peer.id && p.to === guestA.net.peer.id);
    assert.equal(echoedDet.length, 0, 'Host must NOT echo detonate packet back to Guest A');
  });

  // =========================================================================
  // Challenger 2 Adversarial Tests (T5-C2-01 .. T5-C2-06)
  // =========================================================================

  it('T5-C2-01: Save sanitization matrix & localStorage exception recovery', () => {
    for (const badSeed of ['[1,2,3]', '"corrupt_string"', 'null']) {
      const h = track(createVmHarness({
        localStorageSeed: { block_tank_wars_save_v3: badSeed }
      }));
      assert.equal(h.Game.saveData.coins, 0);
      assert.equal(h.Game.saveData.selectedTank, 'rookie');
      assert.deepEqual(Array.from(h.Game.saveData.unlockedTanks), ['rookie']);
    }

    const tampered = track(createVmHarness({
      localStorageSeed: {
        block_tank_wars_save_v3: {
          coins: -500,
          unlockedTanks: ['twin_viper', 'bogus', 123],
          selectedTank: 'twin_viper',
          upgrades: { rookie: { hp: 99, damage: -3, fireRate: '3', speed: 2.9 } },
          supplies: { mine: 999, shield: -5, repair: 4.8 },
          levelStars: { 1: 9, 999: 3, bad: 2, 2: -1 },
          unlockedLevel: 999,
          bestWave: -10
        }
      }
    }));
    const sd = tampered.Game.saveData;
    assert.equal(sd.coins, 0);
    assert.ok(sd.unlockedTanks.includes('rookie') && sd.unlockedTanks.includes('twin_viper'));
    assert.ok(!sd.unlockedTanks.includes('bogus'));
    assert.equal(sd.selectedTank, 'twin_viper');
    assert.equal(sd.upgrades.rookie.hp, 5);
    assert.equal(sd.upgrades.rookie.damage, 0);
    assert.equal(sd.upgrades.rookie.fireRate, 0);
    assert.equal(sd.upgrades.rookie.speed, 2);
    assert.equal(sd.supplies.mine, 99);
    assert.equal(sd.supplies.shield, 0);
    assert.equal(sd.supplies.repair, 4);
    assert.equal(sd.levelStars['1'], 3);
    assert.equal(sd.levelStars['999'], undefined);
    assert.equal(sd.levelStars['bad'], undefined);
    assert.equal(sd.levelStars['2'], undefined);
    assert.equal(sd.unlockedLevel, tampered.Data.LEVELS.length);
    assert.equal(sd.bestWave, 0);

    const emptyV2 = track(createVmHarness({
      localStorageSeed: {
        block_tank_wars_save_v2: '',
        block_tank_wars_save_v3: { coins: 7777, selectedTank: 'rookie', unlockedTanks: ['rookie'] }
      }
    }));
    assert.equal(emptyV2.localStorage.getItem('block_tank_wars_save_v2'), null);
    assert.equal(emptyV2.Game.saveData.coins, 0);

    const errH = track(createVmHarness({ autoBoot: false }));
    errH.localStorage.getItem = () => { throw new Error('SecurityError'); };
    errH.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
    errH.localStorage.removeItem = () => { throw new Error('SecurityError'); };
    assert.doesNotThrow(() => errH.boot());
    assert.equal(errH.Game.saveData.selectedTank, 'rookie');
  });

  it('T5-C2-02: gatherInput(), fireJustPressed, virtual stick reset & live Space focused HUD button', async () => {
    const h = track(createVmHarness({ seed: 62 }));
    const t9 = h.Data.TANKS[8];
    h.equipTank(t9);
    h.Game.startSurvival();

    const glCanvas = h.document.getElementById('gl-canvas');
    glCanvas.dispatchEvent({ type: 'mousedown', button: 0, clientX: 800, clientY: 360 });
    h.window.dispatchEvent({ type: 'mouseup', button: 0 });
    const tapInput = h.Game.gatherInput();
    assert.equal(tapInput.firing, false);
    assert.equal(tapInput.fireJustPressed, true);
    h.sim.update(1 / 60, tapInput);
    assert.equal(h.sim.bullets.length, 1);
    assert.equal(h.sim.player.detonateHoldLock, false);

    h.Game.clearInputState();
    h.window.dispatchEvent({ type: 'keydown', code: 'Space', repeat: true, preventDefault() {} });
    const repInput = h.Game.gatherInput();
    assert.equal(repInput.fireJustPressed, false);

    h.Game.mouseDown = true;
    h.Game.gatherInput();
    h.window.dispatchEvent({ type: 'keydown', code: 'Space', repeat: false, preventDefault() {} });
    const detInput = h.Game.gatherInput();
    assert.equal(detInput.fireJustPressed, true);
    h.sim.update(1 / 60, detInput);
    assert.equal(h.sim.bullets.length, 0);

    const leftRef = h.Game.leftStick;
    const rightRef = h.Game.rightStick;
    h.Game.leftStick.active = true;
    h.Game.leftStick.id = 1;
    h.Game.leftStick.dx = 0.9;
    h.Game.leftStick.dz = 0.0;
    h.Game.rightStick.active = true;
    h.Game.rightStick.id = 2;
    h.Game.rightStick.dx = 0.85;
    h.Game.rightStick.dz = 0.0;
    h.document.getElementById('nub-left').style.transform = 'translate(41px, 0px)';
    h.document.getElementById('nub-right').style.transform = 'translate(39px, 0px)';

    h.window.dispatchEvent({ type: 'blur' });
    assert.equal(h.Game.leftStick, leftRef);
    assert.equal(h.Game.rightStick, rightRef);
    assert.equal(h.Game.leftStick.active, false);
    assert.equal(h.Game.rightStick.active, false);
    assert.equal(h.document.getElementById('nub-left').style.transform, 'translate(0px, 0px)');
    assert.equal(h.document.getElementById('nub-right').style.transform, 'translate(0px, 0px)');
    const blurInput = h.Game.gatherInput();
    assert.equal(blurInput.moveX, 0);
    assert.equal(blurInput.firing, false);

    h.Game.leftStick.active = true;
    h.Game.leftStick.dx = -0.8;
    h.Game.rightStick.active = true;
    h.Game.rightStick.dx = 0.8;
    h.Game.pauseGame();
    h.Game.resumeGame();
    const resInput = h.Game.gatherInput();
    assert.equal(resInput.moveX, 0);
    assert.equal(resInput.firing, false);

    let serverHandle = null;
    let browser = null;
    try {
      serverHandle = await ensureServer({ allowFallbackPort: process.env.BTW_ALLOW_FALLBACK === '1' });
      browser = await launchBrowser({
        headless: process.env.BTW_HEADLESS !== 'false',
        noSandbox: process.env.BTW_NO_SANDBOX === '1',
        viewport: { width: 1280, height: 720 }
      });
      await browser.navigate(serverHandle.baseUrl);
      await browser.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Game.saveData));
      await browser.clickSelector('#btn-start-survival');
      await browser.waitFor(() => window.BTW.Game.state === 'playing');

      await browser.clickSelector('#btn-toggle-touch');
      const touchAfterClick = await browser.evaluate(() => window.BTW.Game.touchEnabled);
      assert.equal(touchAfterClick, true);

      await browser.pressKey('Space', 60);
      const afterSpace = await browser.evaluate(() => ({
        touchEnabled: window.BTW.Game.touchEnabled,
        activeId: document.activeElement ? document.activeElement.id : ''
      }));
      assert.equal(afterSpace.touchEnabled, true, 'Space must NOT re-click focused #btn-toggle-touch');
      assert.notEqual(afterSpace.activeId, 'btn-toggle-touch');
      browser.assertNoErrors('T5-C2-02 CDP');
    } finally {
      if (browser) await browser.close().catch(() => {});
      if (serverHandle) await serverHandle.stop().catch(() => {});
    }
  });

  it('T5-C2-03: Supply store 99 cap, downed Co-op useSupply guard & solo Duel outcome/restart', () => {
    const h = track(createVmHarness({ seed: 63 }));

    h.Game.saveData.supplies.mine = 99;
    h.Game.saveData.coins = 1000;
    h.Game.renderHangarUI();
    const mineBtn = h.document.getElementById('supply-grid').children[0].querySelector('button');
    assert.equal(mineBtn.disabled, true);
    assert.equal(mineBtn.textContent.trim(), 'MAX');
    mineBtn.click();
    assert.equal(h.Game.saveData.supplies.mine, 99);
    assert.equal(h.Game.saveData.coins, 1000);

    h.Game.startCoopMatch(true);
    h.Game.saveData.supplies = { mine: 2, shield: 2, repair: 2 };
    h.sim.player.downed = true;
    h.sim.player.hp = 0;
    h.Game.useSupply('repair');
    h.Game.useSupply('shield');
    h.Game.useSupply('mine');
    assert.deepEqual(
      {
        mine: h.Game.saveData.supplies.mine,
        shield: h.Game.saveData.supplies.shield,
        repair: h.Game.saveData.supplies.repair
      },
      { mine: 2, shield: 2, repair: 2 }
    );
    assert.equal(h.sim.player.hp, 0);

    const duelSolo = track(createVmHarness({ seed: 64 }));
    const coinsStart = duelSolo.Game.saveData.coins;
    duelSolo.net.hostSquad('duel');
    duelSolo.networkHub.flush();
    duelSolo.net.launchBattle();
    duelSolo.networkHub.flush();
    duelSolo.Game.checkMatchOutcome();
    assert.equal(duelSolo.Game.state, 'playing');
    assert.equal(duelSolo.Game.saveData.coins, coinsStart);

    h.Game.startDuelMatch(true);
    assert.equal(h.sim.isDuel, true);
    h.Game.restartCurrentMatch();
    assert.equal(h.sim.isDuel, true);
    assert.equal(h.sim.isSurvival, false);
  });

  it('T5-C2-04: Renderer3D 0x0 canvas rect NaN guard, behind-camera projection & Tanks 5-9 edge variants', () => {
    const h = track(createVmHarness({ seed: 65 }));
    const R = h.Renderer3D;
    const glCanvas = h.document.getElementById('gl-canvas');

    h.Game.startSurvival();
    h.Game.renderBattlefield3D(1.0);

    // WorldSim.checkSolidCircle check (border steel vs open player tile)
    assert.equal(h.sim.checkSolidCircle(0.5, 0.5, 0.45), true, 'Border steel tile must be solid');
    assert.equal(h.sim.checkSolidCircle(h.sim.player.x, h.sim.player.z, 0.36), false, 'Player spawn tile must be clear');
    assert.equal(h.sim.checkSolidCircle(NaN, 1.5, 0.4), true, 'NaN coords must return true defensively');

    const behind = R.worldToScreen(R.camTarget[0], 0.5, R.camTarget[2] + 50);
    assert.equal(behind, null);

    glCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });
    const wp = R.screenToWorldPlane(640, 360, 0.45);
    assert.ok(Number.isFinite(wp.x) && Number.isFinite(wp.z));
    h.Game.mouseMoved = true;
    h.Game.mouseX = 640;
    h.Game.mouseY = 360;
    const inp = h.Game.gatherInput();
    assert.ok(Number.isFinite(inp.aimWorldX) && Number.isFinite(inp.aimWorldZ));
    assert.equal(R.worldToScreen(0, 0, 0), null);

    const newTanks = h.Data.TANKS.slice(4, 9);
    assert.equal(newTanks.length, 5);
    for (const def of newTanks) {
      const geom = h.captureTankGeometry(def, {
        isStationary: true,
        bodyAngle: -Math.PI,
        turretAngle: Math.PI,
        flash: 0.1,
        shield: 1.0
      });
      assert.ok(geom.boxes.length + geom.parts.length >= 6);
      for (const b of geom.boxes) {
        assert.ok(Number.isFinite(b.wx) && Number.isFinite(b.wy) && Number.isFinite(b.wz));
      }
      for (const p of geom.parts) {
        assert.ok(Number.isFinite(p.px) && Number.isFinite(p.py) && Number.isFinite(p.pz));
      }
    }
  });

  it('T5-C2-05: Audio resilience when AudioContext throws & mute/music/SFX lifecycle', () => {
    const errAudioH = track(createVmHarness({ seed: 66 }));
    errAudioH.window.AudioContext = function ThrowingAC() { throw new Error('AudioContext blocked'); };
    errAudioH.window.webkitAudioContext = errAudioH.window.AudioContext;
    assert.doesNotThrow(() => {
      errAudioH.Audio.init();
      errAudioH.Audio.uiClick();
      errAudioH.Audio.shootDetonator();
      errAudioH.Audio.explode(true);
    });

    const h = track(createVmHarness({ seed: 67 }));
    assert.doesNotThrow(() => {
      h.Audio.init();
      h.Audio.startMusic();
      assert.equal(h.Audio.toggleMute(), true);
      h.Audio.startMusic();
      assert.equal(h.Audio.toggleMute(), false);
      for (let i = 0; i < 4; i++) {
        h.Audio.shootMG();
        h.Audio.shootHeavyMG();
        h.Audio.shootScatter();
        h.Audio.shootDetonator();
        h.Audio.shootRocket();
        h.Audio.explode(i % 2 === 0);
      }
      h.Audio.stopMusic();
    });
  });

  it('T5-C2-06: Live Chrome Battle Simulator play, strict favicon, Squad Lobby UI, 800x600 Hangar CSS & isolated server.js URI check', async () => {
    // 1. Isolated server.js subprocess GET /%ZZ -> 400 (never touch shared port 8080!)
    const freePort = await getFreePort();
    const isoServer = await spawnIsolatedServer(freePort);
    try {
      const badRes = await fetch(`${isoServer.baseUrl}/%ZZ`);
      assert.equal(badRes.status, 400, 'Malformed URI must return 400 Bad Request');
      await badRes.text();

      const okRes = await fetch(`${isoServer.baseUrl}/`);
      assert.equal(okRes.status, 200, 'server.js must remain alive after malformed URI request');
      await okRes.text();
    } finally {
      await isoServer.stop();
    }

    // 2. Live Chrome CDP checks
    let serverHandle = null;
    let browser = null;
    try {
      serverHandle = await ensureServer({ allowFallbackPort: process.env.BTW_ALLOW_FALLBACK === '1' });
      browser = await launchBrowser({
        headless: process.env.BTW_HEADLESS !== 'false',
        noSandbox: process.env.BTW_NO_SANDBOX === '1',
        viewport: { width: 1280, height: 720 }
      });

      await browser.injectBroadcastChannelPeerMock({ persistOnReload: false });
      await browser.navigate(serverHandle.baseUrl);
      await browser.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Renderer3D && window.BTW.Renderer3D.gl));

      browser.assertNoErrors('Strict load favicon', { ignoreFavicon404: false });

      // Squad Lobby full UI flow
      await browser.clickSelector('#btn-open-coop');
      await browser.clickSelector('#btn-host-room');
      await browser.waitFor(() => document.getElementById('screen-party').classList.contains('active'));
      await browser.clickSelector('#btn-party-hangar');
      await browser.waitFor(() => document.getElementById('screen-hangar').classList.contains('active'));
      const ribbonDisplay = await browser.evaluate(() => getComputedStyle(document.getElementById('party-top-ribbon')).display);
      assert.equal(ribbonDisplay, 'flex');
      await browser.clickSelector('#btn-ribbon-lobby');
      await browser.waitFor(() => document.getElementById('screen-party').classList.contains('active'));
      await browser.clickSelector('#btn-open-map-select');
      await browser.waitFor(() => document.getElementById('modal-map-select').classList.contains('active'));
      await browser.clickSelector('#btn-close-map-select');
      await browser.clickSelector('#btn-party-leave');
      await browser.waitFor(() => document.getElementById('screen-hangar').classList.contains('active'));
      const inPartyAfterLeave = await browser.evaluate(() => window.BTW.Game.net.inParty);
      assert.equal(inPartyAfterLeave, false);

      // Battle Simulator live placement & play
      await browser.clickSelector('#btn-open-simulator');
      await browser.waitFor(() => window.BTW.Game.state === 'simulator' && Boolean(window.BTW.Game.simulator));
      await browser.evaluate(() => {
        const sim = window.BTW.Game.simulator;
        sim.placeUnit(5.5, 5.5, 'red', 'player', 'rookie');
        sim.placeUnit(12.5, 5.5, 'blue', 'player', 'rookie');
      });
      await browser.clickSelector('#sim-btn-play');
      await browser.waitFor(() => window.BTW.Game.simulator.state === 'simulating');
      await browser.waitFor(() => window.BTW.Game.simulator.simTime > 0.1, { timeoutMs: 4000 });
      const simInfo = await browser.evaluate(() => ({
        state: window.BTW.Game.simulator.state,
        simTime: window.BTW.Game.simulator.simTime
      }));
      assert.ok(simInfo.simTime > 0.1);
      await browser.verifyWebGLFrame();
      browser.assertNoErrors('T5-C2-06 Battle Simulator');

      await browser.clickSelector('#sim-btn-exit');
      await browser.waitFor(() => window.BTW.Game.state === 'hangar');

      // 800x600 Hangar CSS layout check
      await browser.send('Emulation.setDeviceMetricsOverride', {
        width: 800,
        height: 600,
        deviceScaleFactor: 1,
        mobile: false
      });
      await browser.evaluate(() => window.dispatchEvent(new Event('resize')));
      await sleep(60);
      const layout800 = await browser.evaluate(() => {
        const panels = Array.from(document.querySelectorAll('#screen-hangar .panel')).map((p) => ({
          clientH: p.clientHeight,
          scrollH: p.scrollHeight
        }));
        const playBtns = Array.from(document.querySelectorAll('#play-buttons-row .btn')).map((b) => {
          const r = b.getBoundingClientRect();
          return { id: b.id, width: r.width, height: r.height };
        });
        return { panels, playBtns };
      });
      assert.ok(layout800.panels.length >= 2);
      for (const p of layout800.panels) {
        assert.ok(p.clientH >= 220, `800x600 Hangar panel must not squish (got clientH=${p.clientH})`);
      }
      for (const b of layout800.playBtns) {
        assert.ok(b.width > 20 && b.height > 20);
      }

      browser.assertNoErrors('T5-C2-06 CDP');
    } finally {
      if (browser) await browser.close().catch(() => {});
      if (serverHandle) await serverHandle.stop().catch(() => {});
    }
  });

  // =========================================================================
  // Iteration 2 Adversarial Hardening Tests (T5-11, T5-C2-07 .. T5-C2-09)
  // =========================================================================

  it('T5-11: Colossal Warzone (95x55) architecture, Co-op wave/pickup/bridge crossing & hostSquad unavailable-id cleanup', () => {
    const baseH = track(createVmHarness({ seed: 71 }));
    const colossal = baseH.Data.MP_MAPS.find((m) => m.id === 'colossal_warzone');
    assert.ok(colossal, 'colossal_warzone must exist in MP_MAPS');
    assert.equal(colossal.map.length, 55, 'colossal_warzone must have 55 rows');
    for (let r = 0; r < 55; r++) {
      assert.equal(colossal.map[r].length, 95, `Row ${r} must have 95 cols`);
    }
    const totalTiles = colossal.map.length * colossal.map[0].length;
    assert.equal(totalTiles, 5225, 'colossal_warzone must be 5,225 tiles');

    // Perimeter '#' and central river at cols 46..48 with 3 wide bridges (rows 10..14, 25..29, 40..44)
    for (let c = 0; c < 95; c++) {
      assert.equal(colossal.map[0][c], '#');
      assert.equal(colossal.map[54][c], '#');
    }
    for (let r = 0; r < 55; r++) {
      assert.equal(colossal.map[r][0], '#');
      assert.equal(colossal.map[r][94], '#');
      if (r >= 1 && r <= 53) {
        const isBridge = (r >= 10 && r <= 14) || (r >= 25 && r <= 29) || (r >= 40 && r <= 44);
        const expected = isBridge ? '.' : '~';
        assert.equal(colossal.map[r][46], expected);
        assert.equal(colossal.map[r][47], expected);
        assert.equal(colossal.map[r][48], expected);
      }
    }

    // Strict '.' empty tiles for all spawns and enemySpawns
    for (const [sx, sz] of colossal.spawns) {
      assert.equal(colossal.map[Math.floor(sz)][Math.floor(sx)], '.', `Player spawn (${sx},${sz}) must be '.'`);
    }
    for (const [ex, ez] of colossal.enemySpawns) {
      assert.equal(colossal.map[Math.floor(ez)][Math.floor(ex)], '.', `Enemy spawn (${ex},${ez}) must be '.'`);
    }

    // Co-op Host + Guest launch on colossal_warzone, Wave 1 sync, pickup sync & enemy bridge crossing
    const { hub, host, guests } = setupSquad('coop', [{}], { mapId: 'colossal_warzone', seed: 710 });
    const guest = guests[0];
    track(host);
    track(guest);

    assert.equal(host.sim.cols, 95);
    assert.equal(host.sim.rows, 55);
    assert.equal(guest.sim.cols, 95);
    assert.equal(guest.sim.rows, 55);
    assert.ok(Math.hypot(host.sim.player.x - 10.5, host.sim.player.z - 27.5) < 0.01);
    assert.ok(Math.hypot(guest.sim.player.x - 12.5, guest.sim.player.z - 25.5) < 0.01);

    // Trigger Wave 1 on Host and sync to Guest
    host.sim.enemies = [];
    host.sim.wave = 1;
    host.sim.spawnSurvivalWave();
    assert.ok(host.sim.enemies.length >= 1, 'Host must spawn Wave 1 enemies on colossal_warzone');
    host.net.worldSyncTimer = 0;
    host.net.update(0.07);
    hub.flush();
    assert.equal(guest.sim.enemies.length, host.sim.enemies.length, 'Guest must sync Wave 1 enemies on colossal_warzone');

    // Guest collects a Host-synced pickup
    const pk = host.sim.createPickup('coin', guest.sim.player.x, guest.sim.player.z, { value: 25 });
    host.net.worldSyncTimer = 0;
    host.net.update(0.07);
    hub.flush();
    const coinsBefore = guest.Game.saveData.coins;
    guest.stepSim(0.05, 1 / 60, {});
    hub.flush();
    assert.equal(guest.Game.saveData.coins, coinsBefore + 25);
    assert.equal(host.sim.pickups.some((item) => item.id === pk.id), false, 'Host must remove collected pickup on colossal_warzone');

    // Enemy on Eastern side crosses central river bridge (x < 46) toward Host
    host.sim.enemies = [];
    const eastEnemy = host.sim.spawnEnemy('2', 62.5, 27.5, 1.0);
    eastEnemy.fireCooldown = 99;
    eastEnemy.speed = 5.0;
    host.sim.player.x = 10.5;
    host.sim.player.z = 27.5;
    host.sim.computeBFS();
    for (let step = 0; step < 600; step++) {
      host.stepSim(1 / 30, 1 / 30, {});
      if (eastEnemy.x < 45.5) break;
    }
    assert.ok(eastEnemy.x < 45.5, `Eastern enemy must navigate across central river bridge (x=${eastEnemy.x.toFixed(2)})`);

    // NetplayManager.hostSquad unavailable-id error cleanup (inParty === false, ribbon hidden)
    const errHub = new MockNetworkHub({ autoFlush: false });
    const h1 = track(createVmHarness({ networkHub: errHub, seed: 711 }));
    const dupHost = track(createVmHarness({ networkHub: errHub, seed: 712 }));
    let code = null;
    h1.net.hostSquad('coop', (c) => { code = c; });
    errHub.flush();
    assert.ok(code);

    let hostErr = null;
    dupHost.net.generateRoomCode = () => code;
    dupHost.net.hostSquad('coop', () => {}, (err) => { hostErr = err; });
    errHub.flush();
    assert.ok(hostErr);
    assert.equal(hostErr.type, 'unavailable-id');
    assert.equal(dupHost.net.inParty, false, 'Failed hostSquad must leave inParty === false');
    assert.equal(dupHost.net.connected, false, 'Failed hostSquad must leave connected === false');
    assert.equal(dupHost.net.partyMembers.length, 0, 'Failed hostSquad must clear partyMembers');
    const ribbonEl = dupHost.document.getElementById('party-top-ribbon');
    assert.equal(ribbonEl.style.display, 'none', 'Failed hostSquad must keep #party-top-ribbon hidden');
  });

  it('T5-C2-07: Simulator obstacle placement (5 types), hover ghosts, right-click delete, clear, live grid merge & destruction', async () => {
    let serverHandle = null;
    let browser = null;
    try {
      serverHandle = await ensureServer({ allowFallbackPort: process.env.BTW_ALLOW_FALLBACK === '1' });
      browser = await launchBrowser({
        headless: process.env.BTW_HEADLESS !== 'false',
        noSandbox: process.env.BTW_NO_SANDBOX === '1',
        viewport: { width: 1280, height: 720 }
      });

      await browser.navigate(serverHandle.baseUrl);
      await browser.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Renderer3D && window.BTW.Renderer3D.gl));

      await browser.clickSelector('#btn-open-simulator');
      await browser.waitFor(() => window.BTW.Game.state === 'simulator' && Boolean(window.BTW.Game.simulator));

      // Switch to Grand Plains for compact deterministic tile click coverage and hover ghost inspection
      await browser.clickSelector('#sim-btn-map');
      await browser.waitFor(() => window.BTW.Game.simulator.currentMapDef.id === 'grand_plains');

      // Select Obstacles & Hazards tab
      await browser.clickSelector('#tab-cat-obstacle');
      await browser.waitFor(() => window.BTW.Game.simulator.selectedCategory === 'obstacle');

      // Helper: project a world tile center (wx, 0, wz) to client coordinates using Renderer3D after rendering
      const getScreenForTile = async (col, row) => {
        return browser.evaluate((c, r) => {
          const R = window.BTW.Renderer3D;
          const sim = window.BTW.Game.simulator;
          sim.render3D(R);
          const pt = R.worldToScreen(c + 0.5, 0, r + 0.5);
          const rect = R.canvas.getBoundingClientRect();
          return pt ? { x: rect.left + pt.x, y: rect.top + pt.y } : null;
        }, col, row);
      };

      const typesAndTiles = [
        { key: 'steel', expectedType: 'steel', col: 11, row: 7 },
        { key: 'brick', expectedType: 'brick', col: 12, row: 7 },
        { key: 'crate', expectedType: 'crate', col: 13, row: 7 },
        { key: 'barrel', expectedType: 'barrel', col: 14, row: 7 },
        { key: 'water', expectedType: 'water', col: 15, row: 7 }
      ];

      // Hover over open tile and verify hover ghost draws geometry in render3D
      const hoverPt = await getScreenForTile(11, 7);
      assert.ok(hoverPt, 'Tile (11,7) must project to screen');
      await browser.mouseMove(hoverPt.x, hoverPt.y);
      const ghostCheck = await browser.evaluate(() => {
        const sim = window.BTW.Game.simulator;
        const R = window.BTW.Renderer3D;
        let boxCalls = 0;
        let quadCalls = 0;
        const origBox = R.drawBox.bind(R);
        const origQuad = R.drawQuad.bind(R);
        R.drawBox = (...a) => { boxCalls++; return origBox(...a); };
        R.drawQuad = (...a) => { quadCalls++; return origQuad(...a); };
        try {
          sim.render3D(R);
        } finally {
          R.drawBox = origBox;
          R.drawQuad = origQuad;
        }
        return { valid: sim.mouseWorld.valid, boxCalls, quadCalls };
      });
      assert.equal(ghostCheck.valid, true);
      assert.ok(ghostCheck.boxCalls > 0 && ghostCheck.quadCalls > 0, 'Obstacle hover ghost must draw 3D geometry');

      // Place all 5 obstacle types via UI card click + canvas click
      for (const item of typesAndTiles) {
        await browser.clickSelector(`.sim-unit-card[data-key="${item.key}"]`);
        const pt = await getScreenForTile(item.col, item.row);
        assert.ok(pt);
        await browser.clickAt(pt.x, pt.y, 'left');
      }

      const placedAfterClicks = await browser.evaluate(() => {
        const map = window.BTW.Game.simulator.placedObstacles;
        return Array.from(map.entries()).map(([k, v]) => ({ k, type: v.type, col: v.col, row: v.row }));
      });
      assert.equal(placedAfterClicks.length, 5, 'All 5 obstacle types must be placed via canvas clicks');
      for (const item of typesAndTiles) {
        assert.ok(
          placedAfterClicks.some((p) => p.col === item.col && p.row === item.row && p.type === item.expectedType),
          `Expected ${item.key} at (${item.col},${item.row})`
        );
      }

      // Right-click delete one obstacle (water at 15,7)
      const delPt = await getScreenForTile(15, 7);
      await browser.clickAt(delPt.x, delPt.y, 'right');
      const countAfterRightClick = await browser.evaluate(() => window.BTW.Game.simulator.placedObstacles.size);
      assert.equal(countAfterRightClick, 4, 'Right-click must delete placed obstacle');

      // #sim-btn-clear empties both placedUnits and placedObstacles
      await browser.evaluate(() => {
        window.BTW.Game.simulator.placeUnit(5.5, 8.5, 'red', 'player', 'rookie');
      });
      await browser.clickSelector('#sim-btn-clear');
      const cleared = await browser.evaluate(() => ({
        units: window.BTW.Game.simulator.placedUnits.length,
        obstacles: window.BTW.Game.simulator.placedObstacles.size
      }));
      assert.equal(cleared.units, 0);
      assert.equal(cleared.obstacles, 0);

      // Re-place all 5 obstacles + Red & Blue units, start simulation, verify grid merge & live destruction
      await browser.evaluate(() => {
        const sim = window.BTW.Game.simulator;
        sim.placeObstacle(13, 8, 'steel');
        sim.placeObstacle(14, 8, 'brick');
        sim.placeObstacle(15, 8, 'crate');
        sim.placeObstacle(16, 8, 'barrel');
        sim.placeObstacle(17, 8, 'water');
        sim.placeUnit(5.5, 8.5, 'red', 'player', 'dreadnought');
        sim.placeUnit(24.5, 8.5, 'blue', 'player', 'rookie');
      });
      await browser.clickSelector('#sim-btn-play');
      await browser.waitFor(() => window.BTW.Game.simulator.state === 'simulating' && Boolean(window.BTW.Game.simulator.activeSim));

      const mergedAndDestroyed = await browser.evaluate(() => {
        const asim = window.BTW.Game.simulator.activeSim;
        const merged = {
          steel: asim.grid[8][13].type,
          brick: asim.grid[8][14].type,
          crate: asim.grid[8][15].type,
          barrel: asim.grid[8][16].type,
          water: asim.grid[8][17].type
        };
        // Destroy brick, crate, and barrel via live WorldSim damage/bullets
        asim.damageTile(14, 8, 200);
        asim.damageTile(15, 8, 200);
        asim.damageTile(16, 8, 200);
        return {
          merged,
          after: {
            steel: asim.grid[8][13].type,
            brick: asim.grid[8][14].type,
            crate: asim.grid[8][15].type,
            barrel: asim.grid[8][16].type,
            water: asim.grid[8][17].type
          }
        };
      });
      assert.deepEqual(mergedAndDestroyed.merged, {
        steel: 'steel',
        brick: 'brick',
        crate: 'crate',
        barrel: 'barrel',
        water: 'water'
      });
      assert.equal(mergedAndDestroyed.after.steel, 'steel');
      assert.equal(mergedAndDestroyed.after.water, 'water');
      assert.equal(mergedAndDestroyed.after.brick, 'empty');
      assert.equal(mergedAndDestroyed.after.crate, 'empty');
      assert.equal(mergedAndDestroyed.after.barrel, 'empty');

      browser.assertNoErrors('T5-C2-07 CDP');
    } finally {
      if (browser) await browser.close().catch(() => {});
      if (serverHandle) await serverHandle.stop().catch(() => {});
    }
  });

  it('T5-C2-08: Colossal Warzone far-plane WebGL rendering, raycast accuracy, re-open idempotency, 800x600 layout, Audio.stopMusic & map-switch pruning', async () => {
    let serverHandle = null;
    let browser = null;
    try {
      serverHandle = await ensureServer({ allowFallbackPort: process.env.BTW_ALLOW_FALLBACK === '1' });
      browser = await launchBrowser({
        headless: process.env.BTW_HEADLESS !== 'false',
        noSandbox: process.env.BTW_NO_SANDBOX === '1',
        viewport: { width: 1280, height: 720 }
      });

      await browser.navigate(serverHandle.baseUrl);
      await browser.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Renderer3D && window.BTW.Renderer3D.gl));

      // 1. Hangar #play-buttons-row 5-button containment at 1280x720
      const hangarRowCheck = await browser.evaluate(() => {
        const row = document.getElementById('play-buttons-row');
        const actions = document.querySelector('.hangar-actions');
        const rowRect = row.getBoundingClientRect();
        const actRect = actions.getBoundingClientRect();
        const btns = Array.from(row.querySelectorAll('.btn')).map((b) => {
          const r = b.getBoundingClientRect();
          return { id: b.id, left: r.left, right: r.right, width: r.width, height: r.height };
        });
        return {
          display: getComputedStyle(row).display,
          rowRight: rowRect.right,
          actRight: actRect.right,
          btns
        };
      });
      assert.equal(hangarRowCheck.display, 'grid');
      assert.equal(hangarRowCheck.btns.length, 5);
      for (const b of hangarRowCheck.btns) {
        assert.ok(b.right <= hangarRowCheck.actRight + 1, `${b.id} overflows .hangar-actions (${b.right} > ${hangarRowCheck.actRight})`);
        assert.ok(b.width >= 60 && b.height >= 24, `${b.id} squished (${b.width}x${b.height})`);
      }

      // 2. Open Simulator -> Colossal Warzone far-plane WebGL readPixels at camDist = 68.4 and 110.0
      await browser.clickSelector('#btn-open-simulator');
      await browser.waitFor(() => window.BTW.Game.state === 'simulator' && Boolean(window.BTW.Game.simulator));

      const farPlaneCheck = await browser.evaluate(() => {
        return new Promise((resolve) => {
          requestAnimationFrame(() => {
            const sim = window.BTW.Game.simulator;
            const R = window.BTW.Renderer3D;
            const gl = R.gl;
            const sampleNonBg = () => {
              sim.render3D(R);
              const w = gl.drawingBufferWidth;
              const h = gl.drawingBufferHeight;
              const px = new Uint8Array(w * h * 4);
              gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
              const bgR = px[0], bgG = px[1], bgB = px[2];
              let nonBg = 0;
              for (let i = 0; i < px.length; i += 16) {
                if (Math.abs(px[i] - bgR) > 6 || Math.abs(px[i + 1] - bgG) > 6 || Math.abs(px[i + 2] - bgB) > 6) {
                  nonBg++;
                }
              }
              // Sample northern edge pixel projected from (47.5, 0.5, 2.5)
              const northPt = R.worldToScreen(47.5, 0.5, 2.5);
              let northIsNonBg = false;
              if (northPt) {
                const dpr = w / R.canvas.getBoundingClientRect().width;
                const sx = Math.max(0, Math.min(w - 1, Math.round(northPt.x * dpr)));
                const sy = Math.max(0, Math.min(h - 1, Math.round((R.canvas.getBoundingClientRect().height - northPt.y) * dpr)));
                const idx = (sy * w + sx) * 4;
                northIsNonBg = Math.abs(px[idx] - bgR) > 6 || Math.abs(px[idx + 1] - bgG) > 6 || Math.abs(px[idx + 2] - bgB) > 6;
              }
              return { nonBg, northIsNonBg, camDist: sim.camDist };
            };
            const atDefault = sampleNonBg();
            sim.camDist = 110.0;
            const atZoomOut = sampleNonBg();
            sim.centerCameraOnMap();
            resolve({ atDefault, atZoomOut });
          });
        });
      });
      assert.ok(farPlaneCheck.atDefault.camDist > 60, 'Default camDist for Colossal Warzone');
      assert.equal(farPlaneCheck.atDefault.northIsNonBg, true, 'Northern edge of Colossal Warzone must not be clipped at default zoom');
      assert.ok(farPlaneCheck.atZoomOut.nonBg > 100, `Colossal Warzone must remain visible at camDist=110 (nonBg=${farPlaneCheck.atZoomOut.nonBg})`);

      // 3. updateMouseWorld raycast accuracy in BOTH orbit (0.95) and top-down (1.50) modes
      const testPoints = [
        [640, 200],
        [640, 480],
        [360, 260],
        [920, 380]
      ];
      for (const mode of ['orbit', 'topdown']) {
        if (mode === 'topdown') {
          await browser.evaluate(() => {
            const sim = window.BTW.Game.simulator;
            sim.camMode = 'topdown';
            sim.camPitch = 1.50;
            sim.render3D(window.BTW.Renderer3D);
          });
        } else {
          await browser.evaluate(() => {
            const sim = window.BTW.Game.simulator;
            sim.camMode = 'orbit';
            sim.camPitch = 0.95;
            sim.render3D(window.BTW.Renderer3D);
          });
        }
        for (const [cx, cy] of testPoints) {
          await browser.mouseMove(cx, cy);
          const err = await browser.evaluate((x, y) => {
            const sim = window.BTW.Game.simulator;
            const R = window.BTW.Renderer3D;
            sim.render3D(R);
            const wp = R.screenToWorldPlane(x, y, 0);
            const mw = sim.mouseWorld;
            return {
              valid: mw.valid,
              dist: Math.hypot(mw.x - wp.x, mw.z - wp.z)
            };
          }, cx, cy);
          assert.equal(err.valid, true);
          assert.ok(err.dist < 0.25, `${mode} raycast at (${cx},${cy}) error=${err.dist.toFixed(4)} >= 0.25`);
        }
      }

      // 4. Re-open idempotency (open -> exit -> open -> exit -> open)
      await browser.clickSelector('#sim-btn-exit');
      await browser.waitFor(() => window.BTW.Game.state === 'hangar');
      await browser.clickSelector('#btn-open-simulator');
      await browser.waitFor(() => window.BTW.Game.state === 'simulator');
      await browser.clickSelector('#sim-btn-exit');
      await browser.waitFor(() => window.BTW.Game.state === 'hangar');
      await browser.clickSelector('#btn-open-simulator');
      await browser.waitFor(() => window.BTW.Game.state === 'simulator');

      const reOpenCheck = await browser.evaluate(() => {
        const sim = window.BTW.Game.simulator;
        const canvas = document.getElementById('gl-canvas');
        const distBefore = sim.camDist;
        const expectedZoomStep = +Math.max(2.5, distBefore * 0.055).toFixed(3);
        canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }));
        const distDelta = +(sim.camDist - distBefore).toFixed(3);

        sim.placedUnits = [];
        sim.placedObstacles.clear();
        const rect = canvas.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const idBefore = sim.nextUnitId;
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: cx, clientY: cy }));
        canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: cx, clientY: cy }));
        window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
        const idDelta = sim.nextUnitId - idBefore;

        // Place two adjacent units and dispatch 1 right click between them -> must delete at most 1
        sim.placedUnits = [];
        sim.placeUnit(47.5, 27.5, 'red', 'player', 'rookie');
        sim.placeUnit(48.5, 27.5, 'red', 'player', 'rookie');
        sim.render3D(window.BTW.Renderer3D);
        const pt = window.BTW.Renderer3D.worldToScreen(48.0, 0, 27.5);
        const rx = rect.left + pt.x;
        const ry = rect.top + pt.y;
        window.dispatchEvent(new MouseEvent('mousemove', { clientX: rx, clientY: ry }));
        canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2, clientX: rx, clientY: ry }));
        window.dispatchEvent(new MouseEvent('mouseup', { button: 2 }));
        const remaining = sim.placedUnits.length;

        return { distDelta, expectedZoomStep, idDelta, remaining };
      });
      assert.equal(reOpenCheck.distDelta, reOpenCheck.expectedZoomStep, 'Wheel listener must not duplicate on re-open');
      assert.equal(reOpenCheck.idDelta, 1, 'Click placement must execute once per click after 3 opens');
      assert.equal(reOpenCheck.remaining, 1, 'Right-click delete must delete only 1 unit after 3 opens');

      // 5. #sim-btn-pause label reset + Audio.stopMusic() on exit + map-switch OOB pruning
      await browser.evaluate(() => {
        window.__stopMusicCount = 0;
        const orig = window.BTW.Audio.stopMusic.bind(window.BTW.Audio);
        window.BTW.Audio.stopMusic = () => {
          window.__stopMusicCount++;
          return orig();
        };
        const sim = window.BTW.Game.simulator;
        sim.placedUnits = [];
        sim.placeUnit(10.5, 27.5, 'red', 'player', 'rookie');
        sim.placeUnit(84.5, 27.5, 'blue', 'player', 'rookie');
        sim.placeObstacle(80, 27, 'steel');
      });
      await browser.clickSelector('#sim-btn-play');
      await browser.waitFor(() => window.BTW.Game.simulator.state === 'simulating');
      await browser.clickSelector('#sim-btn-pause');
      const pausedText = await browser.evaluate(() => document.getElementById('sim-btn-pause').textContent);
      assert.equal(pausedText, '▶️ RESUME');
      await browser.clickSelector('#sim-btn-reset');
      await browser.waitFor(() => window.BTW.Game.simulator.state === 'placement');
      const stopAfterEdit = await browser.evaluate(() => window.__stopMusicCount);
      assert.ok(stopAfterEdit >= 1, 'stopSimulation must call Audio.stopMusic()');
      await browser.clickSelector('#sim-btn-play');
      await browser.waitFor(() => window.BTW.Game.simulator.state === 'simulating');
      const pauseResetText = await browser.evaluate(() => document.getElementById('sim-btn-pause').textContent);
      assert.equal(pauseResetText, '⏸️ PAUSE', '#sim-btn-pause label must reset on startSimulation()');
      await browser.clickSelector('#sim-btn-reset');
      await browser.waitFor(() => window.BTW.Game.simulator.state === 'placement');

      // Switch map to Grand Plains (31x17) -> OOB unit (84.5,27.5) & obstacle (80,27) must be pruned
      await browser.clickSelector('#sim-btn-map');
      const afterSwitch = await browser.evaluate(() => ({
        mapId: window.BTW.Game.simulator.currentMapDef.id,
        units: window.BTW.Game.simulator.placedUnits.length,
        obstacles: window.BTW.Game.simulator.placedObstacles.size,
        redCount: document.getElementById('count-red-num').textContent,
        blueCount: document.getElementById('count-blue-num').textContent
      }));
      assert.equal(afterSwitch.mapId, 'grand_plains');
      assert.equal(afterSwitch.units, 0, 'Out-of-bounds units must be pruned on map switch');
      assert.equal(afterSwitch.obstacles, 0, 'Out-of-bounds obstacles must be pruned on map switch');
      assert.equal(afterSwitch.redCount, '0');
      assert.equal(afterSwitch.blueCount, '0');

      // 6. 800x600 Simulator top-bar containment & clickable #sim-btn-exit calling stopMusic()
      await browser.send('Emulation.setDeviceMetricsOverride', {
        width: 800,
        height: 600,
        deviceScaleFactor: 1,
        mobile: false
      });
      await browser.evaluate(() => window.dispatchEvent(new Event('resize')));
      await sleep(60);
      const bar800 = await browser.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('#sim-top-bar button')).map((b) => {
          const r = b.getBoundingClientRect();
          return { id: b.id, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        });
        return { btns, vw: window.innerWidth, vh: window.innerHeight };
      });
      for (const b of bar800.btns) {
        if (b.width === 0 && b.height === 0) continue; // hidden #sim-btn-reset
        assert.ok(b.left >= 0 && b.right <= 800, `${b.id} must fit inside 800px viewport (left=${b.left}, right=${b.right})`);
      }

      const stopBeforeExit = await browser.evaluate(() => window.__stopMusicCount);
      await browser.clickSelector('#sim-btn-exit');
      await browser.waitFor(() => window.BTW.Game.state === 'hangar');
      const stopAfterExit = await browser.evaluate(() => window.__stopMusicCount);
      assert.ok(stopAfterExit > stopBeforeExit, 'Exiting Simulator must call Audio.stopMusic()');

      browser.assertNoErrors('T5-C2-08 CDP');
    } finally {
      if (browser) await browser.close().catch(() => {});
      if (serverHandle) await serverHandle.stop().catch(() => {});
    }
  });

  it('T5-C2-09: BattleSimulator Tank 7 homing curvature, Boss mines opposing-team detonation & fixed-hull Tank 6/8 aiming', () => {
    const h = track(createVmHarness({ seed: 73 }));
    const openMap = {
      id: 'sim_test_open',
      name: 'Sim Test Open',
      biome: 'city',
      map: Array.from({ length: 19 }, (_, r) => {
        if (r === 0 || r === 18) return '#'.repeat(27);
        return '#' + '.'.repeat(25) + '#';
      })
    };

    // 1. Tank 7 (seeker_quad) homing curvature & damage in BattleSimulator
    const sim7 = new h.window.BTW.BattleSimulator(h.Game);
    sim7.currentMapDef = openMap;
    h.Game.state = 'simulator';
    sim7.placeUnit(6.5, 9.5, 'red', 'player', 'seeker_quad');
    sim7.placeUnit(9.5, 9.5, 'red', 'player', 'rookie'); // friendly in line of fire
    sim7.placeUnit(13.5, 13.5, 'blue', 'player', 'rookie'); // off-axis target
    sim7.initBattleSimInstance();
    sim7.state = 'simulating';

    const redSeeker = sim7.simTanks[0];
    const redAlly = sim7.simTanks[1];
    const blueTarget = sim7.simTanks[2];
    redAlly.fireCooldown = 999;
    blueTarget.fireCooldown = 999;
    blueTarget.speed = 0; // stationary off-axis target
    redSeeker.turretAngle = 0; // initially pointing straight East, off-axis from (13.5, 13.5)
    redSeeker.fireCooldown = 0;

    let trackedCurve = false;
    let prevAngle = null;
    for (let i = 0; i < 120; i++) {
      sim7.update(1 / 60);
      const hm = sim7.activeSim.bullets.find((b) => b.kind === 'homing_missile');
      if (hm) {
        if (prevAngle !== null && Math.abs(hm.angle - prevAngle) > 0.01) {
          trackedCurve = true;
        }
        prevAngle = hm.angle;
      }
      if (blueTarget.hp < blueTarget.maxHp && trackedCurve) break;
    }
    assert.equal(trackedCurve, true, 'Tank 7 missiles must curve toward opposing team tank in BattleSimulator');
    assert.ok(blueTarget.hp < blueTarget.maxHp, `Blue target must take homing missile damage (hp=${blueTarget.hp})`);
    assert.equal(redAlly.hp, redAlly.maxHp, 'Tank 7 missiles must NEVER hit or home onto Red ally');

    // 2. Boss mines detonate on opposing team and exclude placer/allies in BattleSimulator
    const simBoss = new h.window.BTW.BattleSimulator(h.Game);
    simBoss.currentMapDef = openMap;
    simBoss.placeUnit(8.5, 9.5, 'red', 'enemy', 'Z');
    simBoss.placeUnit(10.5, 9.5, 'red', 'player', 'rookie');
    simBoss.placeUnit(20.5, 9.5, 'blue', 'player', 'rookie');
    simBoss.initBattleSimInstance();
    simBoss.state = 'simulating';

    const bossTank = simBoss.simTanks[0];
    const bossAlly = simBoss.simTanks[1];
    const blueVictim = simBoss.simTanks[2];
    blueVictim.hp = 200;
    blueVictim.maxHp = 200;
    bossTank.bossAttackMode = 2;
    simBoss.activeSim.fireBossPattern(bossTank, bossTank.x + 0.8, bossTank.z, 0, 1.0);
    assert.equal(simBoss.activeSim.mines.length, 1, 'Boss must place a mine');
    const mine = simBoss.activeSim.mines[0];
    assert.equal(mine.shooterTank, bossTank);
    assert.equal(mine.team, 'red');

    // Arm mine and move Red ally right over it -> must NOT detonate
    bossAlly.x = mine.x;
    bossAlly.z = mine.z;
    simBoss.activeSim.updateMines(0.7);
    assert.equal(simBoss.activeSim.mines.length, 1, 'Boss mine must NOT detonate on same-team ally');
    assert.equal(bossAlly.hp, bossAlly.maxHp);

    // Move Blue opponent into mine -> MUST detonate and damage Blue opponent
    bossAlly.x = 4.5;
    blueVictim.x = mine.x;
    blueVictim.z = mine.z;
    simBoss.activeSim.updateMines(0.1);
    assert.equal(simBoss.activeSim.mines.length, 0, 'Boss mine must detonate on opposing-team tank');
    assert.ok(blueVictim.hp < 200, `Blue tank must take Boss mine damage (hp=${blueVictim.hp})`);

    // 3. Fixed-hull Tank 6 (scatter_bastion) & Tank 8 (iron_vulcan) aiming alignment
    for (const fixedKey of ['scatter_bastion', 'iron_vulcan']) {
      const simFixed = new h.window.BTW.BattleSimulator(h.Game);
      simFixed.currentMapDef = openMap;
      simFixed.placeUnit(8.5, 7.5, 'red', 'player', fixedKey);
      simFixed.placeUnit(16.5, 11.5, 'blue', 'player', 'dreadnought');
      simFixed.initBattleSimInstance();
      simFixed.state = 'simulating';

      const shooter = simFixed.simTanks[0];
      const victim = simFixed.simTanks[1];
      victim.hp = 500;
      victim.maxHp = 500;
      victim.fireCooldown = 999;
      victim.speed = 0;
      shooter.bodyAngle = Math.PI * 0.5; // Start facing perpendicular (South)
      shooter.turretAngle = Math.PI * 0.5;
      shooter.fireCooldown = 0;

      const shotErrors = [];
      const origFire = simFixed.activeSim.fireTankWeapon.bind(simFixed.activeSim);
      simFixed.activeSim.fireTankWeapon = (tank, tx, tz, opts) => {
        if (tank === shooter) {
          const expectedAng = Math.atan2(victim.z - shooter.z, victim.x - shooter.x);
          const diff = Math.abs(simFixed.normalizeAngle(shooter.bodyAngle - expectedAng));
          shotErrors.push(diff);
        }
        return origFire(tank, tx, tz, opts);
      };

      for (let i = 0; i < 120; i++) {
        simFixed.update(1 / 60);
      }
      assert.ok(shotErrors.length >= 1, `${fixedKey} must fire in BattleSimulator`);
      const maxErrDeg = Math.max(...shotErrors) * (180 / Math.PI);
      assert.ok(maxErrDeg < 20, `${fixedKey} fixed-hull shot alignment must be < 20 deg (got maxErrDeg=${maxErrDeg.toFixed(1)})`);
      assert.ok(victim.hp < 500, `${fixedKey} must deal damage to off-axis opponent (hp=${victim.hp})`);
    }
  });

  it('T5-12: Tank 10 (bulldozer) plow toggle, obstacle smash, ramming, front reflection, audio & netplay sync', () => {
    const h = track(createVmHarness({ seed: 74 }));
    const dozerDef = h.Data.TANKS[9];
    assert.ok(dozerDef, 'TANKS[9] (Tank 10) must exist');
    assert.equal(dozerDef.id, 'bulldozer');
    assert.equal(dozerDef.name, 'Goliath Bulldozer');
    assert.equal(dozerDef.weaponType, 'bulldozer_blade');
    assert.equal(dozerDef.hullStyle, 'bulldozer');
    assert.equal(dozerDef.cost, 2100);
    assert.equal(dozerDef.baseHp, 260);
    assert.equal(dozerDef.baseDamage, 20);
    assert.equal(dozerDef.baseSpeed, 3.8);

    // 1. Progression, upgrades & Hangar spec rendering
    h.equipTank('bulldozer', { coins: 10000 });
    h.Game.saveData.upgrades.bulldozer = { hp: 2, damage: 2, fireRate: 1, speed: 2 };
    h.Game.renderHangarUI();
    const specsHtml = h.document.getElementById('preview-tank-specs').innerHTML;
    assert.ok(specsHtml.includes('Plow'), `Hangar specs must describe plow mechanics, got: ${specsHtml}`);
    const upStats = h.Game.getTankComputedStats('bulldozer');
    assert.equal(upStats.hp, Math.round(260 * (1 + 2 * 0.16)));
    assert.equal(upStats.damage, Math.round(20 * (1 + 2 * 0.14)));
    assert.equal(upStats.speed, +(3.8 * (1 + 2 * 0.08)).toFixed(2));

    // 2. Audio methods for bulldozer lifecycle
    assert.doesNotThrow(() => {
      h.Audio.init();
      h.Audio.hydraulicToggle(true);
      h.Audio.hydraulicToggle(false);
      h.Audio.ramImpact();
    });

    // 3. Battle init, edge-triggered toggle UP/DOWN, speed upgrade preservation & cooldown gate
    h.Game.startSurvival();
    const p = h.sim.player;
    assert.equal(p.bladeRaised, false, 'Bulldozer must spawn with plow DOWN');
    assert.ok(Math.abs(p.speed - upStats.speed * 0.9) < 1e-4, `Initial lowered speed must be 90% of upgraded speed (${upStats.speed * 0.9}), got ${p.speed}`);

    // Holding firing=true without fireJustPressed must NOT toggle blade
    h.sim.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: p.x + 1, aimWorldZ: p.z, aimActive: true, firing: true, fireJustPressed: false });
    assert.equal(p.bladeRaised, false, 'Holding fire without fireJustPressed must not toggle blade');

    // Edge press raises blade to 200% upgraded speed
    let toggleSounds = [];
    const origToggle = h.Audio.hydraulicToggle;
    h.Audio.hydraulicToggle = (raised) => { toggleSounds.push(raised); return origToggle.call(h.Audio, raised); };
    h.sim.update(0.02, { moveX: 0, moveZ: 0, aimWorldX: p.x + 1, aimWorldZ: p.z, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(p.bladeRaised, true, 'fireJustPressed must raise plow blade');
    assert.ok(Math.abs(p.speed - upStats.speed * 2.0) < 1e-4, `Raised speed must be 200% of upgraded speed (${upStats.speed * 2.0}), got ${p.speed}`);
    assert.deepEqual(toggleSounds, [true]);

    // Immediate rapid re-press within 0.22s cooldown must be gated
    h.sim.update(0.05, { moveX: 0, moveZ: 0, aimWorldX: p.x + 1, aimWorldZ: p.z, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(p.bladeRaised, true, 'Toggle cooldown (0.22s) must prevent immediate re-toggle');

    // After cooldown expires, second edge press drops blade back to 90% upgraded speed
    h.sim.update(0.25, { moveX: 0, moveZ: 0, aimWorldX: p.x + 1, aimWorldZ: p.z, aimActive: false, firing: false, fireJustPressed: false });
    h.sim.update(0.02, { moveX: 0, moveZ: 0, aimWorldX: p.x + 1, aimWorldZ: p.z, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(p.bladeRaised, false, 'Second edge press after cooldown must lower plow blade');
    assert.ok(Math.abs(p.speed - upStats.speed * 0.9) < 1e-4, 'Lowered speed must preserve upgraded speed * 0.9');
    assert.deepEqual(toggleSounds, [true, false]);

    // 4. Obstacle smashing (DOWN smashes brick/crate/barrel; UP does not smash brick)
    const testMap = Array.from({ length: 11 }, (_, r) => {
      if (r === 0 || r === 10) return '#'.repeat(13);
      return '#' + '.'.repeat(11) + '#';
    });
    const r5 = testMap[5].split('');
    r5[2] = 'P';
    r5[4] = '=';
    r5[5] = 'C';
    r5[6] = 'X';
    testMap[5] = r5.join('');
    h.Game.saveData.upgrades.bulldozer = { hp: 0, damage: 0, fireRate: 0, speed: 0 };
    h.sim.loadMap(testMap, 'city', false, false, false);
    const dPlayer = h.sim.player;
    dPlayer.hp = 1000;
    dPlayer.maxHp = 1000;
    dPlayer.bodyAngle = 0;

    // Raised plow must stop at brick (col 4) without destroying it
    dPlayer.bladeRaised = true;
    dPlayer.speed = 7.6;
    for (let i = 0; i < 30; i++) {
      h.sim.update(1 / 30, { moveX: 1, moveZ: 0, aimWorldX: 10, aimWorldZ: 5.5, aimActive: true, firing: false, fireJustPressed: false });
    }
    assert.equal(h.sim.getTile(4, 5).type, 'brick', 'Raised blade must NOT smash brick on contact');

    // Lowered plow must smash brick, crate & barrel on contact
    dPlayer.bladeRaised = false;
    dPlayer.speed = 3.42;
    for (let i = 0; i < 80; i++) {
      h.sim.update(1 / 30, { moveX: 1, moveZ: 0, aimWorldX: 10, aimWorldZ: 5.5, aimActive: true, firing: false, fireJustPressed: false });
    }
    assert.equal(h.sim.getTile(4, 5).type, 'empty', 'Lowered blade must smash brick on contact');
    assert.equal(h.sim.getTile(5, 5).type, 'empty', 'Lowered blade must smash crate on contact');
    assert.equal(h.sim.getTile(6, 5).type, 'empty', 'Lowered blade must smash barrel on contact');

    // 5. Ramming damage, knockback, cooldown, popup formatting & raised-blade no-ram
    h.sim.loadMap(Array.from({ length: 11 }, (_, r) => (r === 0 || r === 10 ? '#'.repeat(13) : '#' + '.'.repeat(11) + '#')), 'city', false, false, false);
    const rammer = h.sim.player;
    rammer.x = 4.5;
    rammer.z = 5.5;
    rammer.bodyAngle = 0;
    rammer.bladeRaised = false;
    rammer.ramCooldown = 0;
    const victim = h.sim.spawnEnemy('1', 5.0, 5.5, 1.0);
    victim.hp = 200;
    victim.maxHp = 200;
    victim.fireCooldown = 999;

    const startVicX = victim.x;
    h.sim.floatingTexts = [];
    h.sim.resolveTankVsTank();
    assert.equal(victim.hp, 180, 'Lowered bulldozer ram must deal 20 base damage');
    assert.ok(victim.x > startVicX, 'Ramming hit must knock back victim along impact normal');
    assert.ok(rammer.ramCooldown > 0, 'Ramming hit must engage ramCooldown');
    const ramPopup = h.sim.floatingTexts.find((ft) => typeof ft.text === 'string' && ft.text.includes('RAM'));
    assert.ok(ramPopup, `Ram popup must have text "RAM -20", got: ${JSON.stringify(h.sim.floatingTexts)}`);
    assert.equal(ramPopup.z, victim.z, 'Ram popup z coordinate must match victim.z');
    assert.equal(ramPopup.color, '#ff4422');

    // Raised plow must deal 0 ram damage
    rammer.bladeRaised = true;
    rammer.ramCooldown = 0;
    victim.x = rammer.x + 0.5;
    victim.z = rammer.z;
    h.sim.resolveTankVsTank();
    assert.equal(victim.hp, 180, 'Raised plow must NOT deal ramming damage');

    // 6. Front-arc bullet reflection (75% when DOWN, none from rear or UP)
    const vmMathObj = require('vm').runInContext('Math', h.context);
    const origRandom = vmMathObj.random;
    try {
      rammer.bladeRaised = false;
      rammer.bodyAngle = 0; // facing +X (East)
      rammer.x = 5.0;
      rammer.z = 5.5;
      rammer.hp = 260;
      h.sim.floatingTexts = [];

      // Front bullet heading West (-X) into front plow with Math.random() < 0.75 -> REFLECT
      vmMathObj.random = () => 0.25;
      const frontBullet = h.sim.spawnBullet({
        owner: 'enemy',
        kind: 'shell',
        x: 5.30,
        z: 5.5,
        angle: Math.PI,
        speed: 10.0,
        damage: 25,
        shooterTank: victim,
        shooterId: victim.id
      });
      h.sim.updateBullets(0.01);
      assert.equal(rammer.hp, 260, 'Reflected front bullet must deal 0 damage to bulldozer');
      assert.ok(frontBullet.vx > 0, `Reflected bullet must reverse toward +X, got vx=${frontBullet.vx}`);
      assert.equal(frontBullet.shooterTank, rammer, 'Reflected bullet must reassign shooterTank to bulldozer');
      assert.equal(frontBullet.owner, 'player', 'Reflected bullet must flip owner to player');
      const reflectPopup = h.sim.floatingTexts.find((ft) => ft.text === 'REFLECT!');
      assert.ok(reflectPopup, 'Front reflection must push REFLECT! popup');
      assert.equal(reflectPopup.z, rammer.z);
      assert.equal(reflectPopup.color, '#33ccff');

      // Rear bullet heading East (+X) into rear of bulldozer -> NO reflection
      h.sim.bullets = [];
      h.sim.spawnBullet({
        owner: 'enemy',
        kind: 'shell',
        x: 4.65,
        z: 5.5,
        angle: 0,
        speed: 10.0,
        damage: 25,
        shooterTank: victim,
        shooterId: victim.id
      });
      h.sim.updateBullets(0.01);
      assert.equal(rammer.hp, 235, 'Rear bullet must NOT reflect off front plow');

      // Raised plow front bullet -> NO reflection even with Math.random() = 0.0
      rammer.bladeRaised = true;
      vmMathObj.random = () => 0.0;
      h.sim.bullets = [];
      h.sim.spawnBullet({
        owner: 'enemy',
        kind: 'shell',
        x: 5.30,
        z: 5.5,
        angle: Math.PI,
        speed: 10.0,
        damage: 25,
        shooterTank: victim,
        shooterId: victim.id
      });
      h.sim.updateBullets(0.01);
      assert.equal(rammer.hp, 210, 'Raised plow must NOT reflect front bullets');
    } finally {
      vmMathObj.random = origRandom;
    }

    // 7. Co-op / Duel netplay bulldozer_toggle & friendly-ram safety
    const { hub, host, guests } = setupSquad('coop', [{ tank: 'bulldozer' }], { hostTank: 'bulldozer', seed: 75 });
    const guest = track(guests[0]);
    track(host);
    host.sim.update(0.02, { moveX: 0, moveZ: 0, aimWorldX: 5, aimWorldZ: 5, aimActive: true, firing: true, fireJustPressed: true });
    hub.flush();
    assert.equal(host.sim.player.bladeRaised, true);
    const hostViewOnGuest = guest.sim.remotePlayers.get('host');
    assert.equal(hostViewOnGuest.bladeRaised, true, 'Host bulldozer_toggle must sync bladeRaised to guest');

    guest.sim.update(0.02, { moveX: 0, moveZ: 0, aimWorldX: 5, aimWorldZ: 5, aimActive: true, firing: true, fireJustPressed: true });
    hub.flush();
    assert.equal(guest.sim.player.bladeRaised, true);
    const guestViewOnHost = host.sim.remotePlayers.get(guest.net.myId);
    assert.equal(guestViewOnHost.bladeRaised, true, 'Guest bulldozer_toggle must sync bladeRaised to host');

    // Co-op teammate must never be ram-damaged by host bulldozer
    host.sim.player.bladeRaised = false;
    host.sim.player.ramCooldown = 0;
    const prevMateHp = guestViewOnHost.hp;
    host.sim.checkBulldozerRam(host.sim.player, guestViewOnHost, 1, 0);
    assert.equal(guestViewOnHost.hp, prevMateHp, 'Co-op bulldozer must NEVER ram-damage teammate');

    // Co-op Guest bulldozer ramming Host enemy via resolveTankVsTank() + rp.ramCooldown multi-hit + downed 0-dmg guard
    guest.sim.update(0.25, { moveX: 0, moveZ: 0, aimWorldX: 5, aimWorldZ: 5, aimActive: false, firing: false, fireJustPressed: false });
    guest.sim.update(0.02, { moveX: 0, moveZ: 0, aimWorldX: 5, aimWorldZ: 5, aimActive: true, firing: true, fireJustPressed: true });
    hub.flush();
    assert.equal(guest.sim.player.bladeRaised, false, 'Guest bulldozer must toggle plow back DOWN');
    assert.equal(guestViewOnHost.bladeRaised, false, 'Host view of Guest must reflect plow DOWN');

    // Find 3 contiguous empty interior tiles on Host map so knockback has room
    let spanC = -1;
    let spanR = -1;
    for (let r = 1; r < host.sim.rows - 1 && spanC === -1; r++) {
      for (let c = 2; c < host.sim.cols - 2; c++) {
        if (
          host.sim.getTile(c - 1, r).type === 'empty' &&
          host.sim.getTile(c, r).type === 'empty' &&
          host.sim.getTile(c + 1, r).type === 'empty'
        ) {
          spanC = c;
          spanR = r;
          break;
        }
      }
    }
    assert.ok(spanC > 0 && spanR > 0, 'Co-op map must have 3 contiguous empty tiles for ram test');

    // Keep Host player away from the test lane; sync Guest position to Host via tank_sync
    host.sim.player.x = 1.5;
    host.sim.player.z = 1.5;
    guest.sim.player.x = spanC + 0.5;
    guest.sim.player.z = spanR + 0.5;
    guest.sim.player.bodyAngle = 0;
    guest.net.syncTimer = 0;
    guest.net.update(0.05);
    hub.flush();
    guestViewOnHost.x = guestViewOnHost.targetX;
    guestViewOnHost.z = guestViewOnHost.targetZ;
    guestViewOnHost.ramCooldown = 0;

    const coopEnemy = host.sim.spawnEnemy('1', spanC + 0.95, spanR + 0.5, 1.0);
    coopEnemy.hp = 200;
    coopEnemy.maxHp = 200;
    coopEnemy.fireCooldown = 999;
    const enemyStartX = coopEnemy.x;

    // First ram via Host sim.update() -> resolveTankVsTank()
    host.sim.update(0.02, { moveX: 0, moveZ: 0, aimWorldX: 1.5, aimWorldZ: 1.5, aimActive: false, firing: false, fireJustPressed: false });
    assert.equal(coopEnemy.hp, 180, 'Co-op Guest lowered bulldozer must deal 20 ram damage to Host enemy via resolveTankVsTank');
    assert.ok(coopEnemy.x > enemyStartX, 'Co-op Guest bulldozer ram must knock Host enemy back');
    assert.ok(guestViewOnHost.ramCooldown > 0, 'Co-op Guest bulldozer ram must engage guestViewOnHost.ramCooldown');

    // Sync world to Guest and verify enemy HP updates on Guest
    host.net.worldSyncTimer = 0;
    host.net.update(0.05);
    hub.flush();
    const coopEnemyOnGuest = guest.sim.enemies.find((e) => e.id === coopEnemy.id);
    assert.ok(coopEnemyOnGuest, 'Host coop_world_sync must replicate enemy to Guest');
    assert.equal(coopEnemyOnGuest.hp, 180, 'Guest must receive updated enemy HP after Co-op Guest ram');

    // Advance time > 0.38s via update(dt) so 1B decrements guestViewOnHost.ramCooldown, then ram a 2nd time
    coopEnemy.x = spanC + 3.0; // out of contact during cooldown wait
    coopEnemy.fireCooldown = 999;
    host.sim.update(0.20, { moveX: 0, moveZ: 0, aimWorldX: 1.5, aimWorldZ: 1.5, aimActive: false, firing: false, fireJustPressed: false });
    host.sim.update(0.20, { moveX: 0, moveZ: 0, aimWorldX: 1.5, aimWorldZ: 1.5, aimActive: false, firing: false, fireJustPressed: false });
    assert.equal(guestViewOnHost.ramCooldown, 0, '1B. Update Remote Players must decrement rp.ramCooldown to 0 after 0.40s');

    coopEnemy.x = guestViewOnHost.x + 0.45;
    coopEnemy.z = guestViewOnHost.z;
    host.sim.update(0.02, { moveX: 0, moveZ: 0, aimWorldX: 1.5, aimWorldZ: 1.5, aimActive: false, firing: false, fireJustPressed: false });
    assert.equal(coopEnemy.hp, 160, 'Co-op Guest bulldozer must deal 2nd ram hit after rp.ramCooldown elapses');

    // Downed Co-op bulldozer (both Guest & Host) must deal 0 ramming damage
    guestViewOnHost.downed = true;
    guestViewOnHost.ramCooldown = 0;
    guestViewOnHost.bladeRaised = false;
    coopEnemy.x = guestViewOnHost.x + 0.45;
    coopEnemy.z = guestViewOnHost.z;
    host.sim.resolveTankVsTank();
    host.sim.checkBulldozerRam(guestViewOnHost, coopEnemy, 1, 0);
    assert.equal(coopEnemy.hp, 160, 'Downed Co-op Guest bulldozer must deal 0 ramming damage');

    host.sim.player.downed = true;
    host.sim.player.bladeRaised = false;
    host.sim.player.ramCooldown = 0;
    host.sim.player.bodyAngle = 0;
    coopEnemy.x = host.sim.player.x + 0.45;
    coopEnemy.z = host.sim.player.z;
    host.sim.resolveTankVsTank();
    host.sim.checkBulldozerRam(host.sim.player, coopEnemy, 1, 0);
    assert.equal(coopEnemy.hp, 160, 'Downed Co-op Host bulldozer must deal 0 ramming damage');
  });

  it('T5-C2-10: Tank 10 (bulldozer) 3D model geometry (UP/DOWN), Enemy B AI & BattleSimulator demolition charge', () => {
    const h = track(createVmHarness({ seed: 76 }));
    const dozerDef = h.Data.TANKS[9];
    assert.equal(dozerDef.id, 'bulldozer');

    // 1. 3D Model Geometry for bladeRaised=false vs bladeRaised=true + Hangar pedestal render
    const geomDown = h.captureTankGeometry(dozerDef, {
      bladeRaised: false,
      bodyAngle: 0,
      turretAngle: 0,
      flash: 0,
      shield: 0.5
    });
    const geomUp = h.captureTankGeometry(dozerDef, {
      bladeRaised: true,
      bodyAngle: 0,
      turretAngle: 0,
      flash: 0.1,
      shield: 0
    });
    assert.ok(geomDown.parts.length >= 16, `Expected full bulldozer voxel parts when DOWN, got ${geomDown.parts.length}`);
    assert.ok(geomUp.parts.length >= 16, `Expected full bulldozer voxel parts when UP, got ${geomUp.parts.length}`);
    for (const g of [geomDown, geomUp]) {
      for (const b of g.boxes) {
        assert.ok(Number.isFinite(b.wx) && Number.isFinite(b.wy) && Number.isFinite(b.wz), 'All bulldozer box coords must be finite');
      }
      for (const p of g.parts) {
        assert.ok(Number.isFinite(p.px) && Number.isFinite(p.py) && Number.isFinite(p.pz), 'All bulldozer part coords must be finite');
      }
    }
    const maxPyDown = Math.max(...geomDown.parts.map((p) => p.py));
    const maxPyUp = Math.max(...geomUp.parts.map((p) => p.py));
    const minPyDown = Math.min(...geomDown.parts.map((p) => p.py));
    assert.ok(minPyDown <= 0.06, `Lowered blade scraper must reach ground level (minPyDown=${minPyDown})`);
    assert.ok(maxPyUp >= maxPyDown || geomUp.parts.some((p) => p.ox > 0.45 && p.oy >= 0.50), 'Raised blade parts must lift to ~0.52S height');

    h.Game.previewTankId = 'bulldozer';
    assert.doesNotThrow(() => h.Game.renderHangar3D(1 / 60), 'Hangar pedestal render of bulldozer must not throw');

    // 2. Enemy 'B' (Demolition Dozer) data & AI behavior
    const bDef = h.Data.ENEMIES['B'];
    assert.ok(bDef, "ENEMIES['B'] must exist");
    assert.equal(bDef.weaponType, 'bulldozer_blade');
    assert.equal(bDef.hullStyle, 'bulldozer');
    assert.equal(bDef.hp, 260);
    assert.equal(bDef.damage, 20);
    assert.equal(bDef.speed, 3.8);

    const openArena = Array.from({ length: 13 }, (_, r) => (r === 0 || r === 12 ? '#'.repeat(19) : '#' + '.'.repeat(17) + '#'));
    h.sim.loadMap(openArena, 'city', false, false, false);
    h.sim.player.x = 2.5;
    h.sim.player.z = 6.5;
    const bEnemy = h.sim.spawnEnemy('B', 14.5, 6.5, 1.0);
    assert.ok(bEnemy, "spawnEnemy('B') must succeed");

    // Far (dist = 12 > 4.2) -> bladeRaised=true, 200% speed, no bullets fired
    h.sim.updateEnemyAI(bEnemy, 1 / 30);
    assert.equal(bEnemy.bladeRaised, true, "Enemy 'B' must raise blade to sprint when dist > 4.2");
    assert.ok(Math.abs(bEnemy.speed - 7.6) < 1e-4, `Enemy 'B' sprint speed must be 7.6, got ${bEnemy.speed}`);
    assert.equal(h.sim.bullets.length, 0, "Enemy 'B' must never fire projectile bullets");

    // Close (dist = 2.5 <= 4.2) -> bladeRaised=false, 90% speed
    bEnemy.x = 5.0;
    bEnemy.z = 6.5;
    h.sim.updateEnemyAI(bEnemy, 1 / 30);
    assert.equal(bEnemy.bladeRaised, false, "Enemy 'B' must drop blade to ram when dist <= 4.2");
    assert.ok(Math.abs(bEnemy.speed - 3.42) < 1e-4, `Enemy 'B' ram speed must be 3.42, got ${bEnemy.speed}`);

    // 3. BattleSimulator bulldozer AI (player 'bulldozer' & enemy 'B')
    const simB = new h.window.BTW.BattleSimulator(h.Game);
    const enemyBCatalog = simB.enemyUnits.find((u) => u.key === 'B');
    assert.ok(enemyBCatalog, "BattleSimulator enemyUnits must include 'B'");
    assert.equal(enemyBCatalog.hullStyle, 'bulldozer');

    const simMap = {
      id: 'sim_dozer_test',
      name: 'Sim Dozer Test',
      biome: 'city',
      map: Array.from({ length: 13 }, (_, r) => {
        if (r === 0 || r === 12) return '#'.repeat(21);
        if (r === 6) return '#' + '.'.repeat(9) + '=' + '.'.repeat(9) + '#';
        return '#' + '.'.repeat(19) + '#';
      })
    };
    simB.currentMapDef = simMap;
    h.Game.state = 'simulator';
    simB.placeUnit(3.5, 6.5, 'red', 'player', 'bulldozer');
    simB.placeUnit(16.5, 6.5, 'blue', 'enemy', 'B');
    simB.initBattleSimInstance();
    simB.state = 'simulating';

    const redDozer = simB.simTanks[0];
    const blueDozer = simB.simTanks[1];
    assert.equal(redDozer.weaponType, 'bulldozer_blade');
    assert.equal(blueDozer.weaponType, 'bulldozer_blade');

    // Step 1: far apart -> sprint mode (bladeRaised = true)
    simB.update(1 / 60);
    assert.equal(redDozer.bladeRaised, true, 'Simulator bulldozer must raise blade when dist > 4.2');
    assert.equal(blueDozer.bladeRaised, true, 'Simulator enemy B must raise blade when dist > 4.2');

    // Step 2: move close -> drop plow, ram & deal damage
    redDozer.x = 7.0;
    redDozer.z = 6.5;
    blueDozer.x = 9.0;
    blueDozer.z = 6.5;
    for (let i = 0; i < 90; i++) {
      simB.update(1 / 60);
      if (redDozer.hp < redDozer.maxHp || blueDozer.hp < blueDozer.maxHp) break;
    }
    assert.equal(redDozer.bladeRaised, false, 'Simulator bulldozer must lower plow when dist <= 4.2');
    assert.ok(redDozer.hp < redDozer.maxHp || blueDozer.hp < blueDozer.maxHp, 'Simulator bulldozers must ram and deal damage on collision');
  });
});
