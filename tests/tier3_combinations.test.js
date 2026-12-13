'use strict';

const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createVmHarness } = require('./helpers/vm_harness');
const { MockNetworkHub } = require('./helpers/net_mock');

const ROOKIE_BASE_DAMAGE = 28;
const RATE_PER_UNIT = 0.37; // 1/10 firing rate = 0.37 shots/sec

function getNewTanksOrFail(harness) {
  const newTanks = harness.getNewTanks();
  assert.equal(
    newTanks.length,
    5,
    `Expected 5 new tanks in TANKS.slice(4), found ${newTanks.length}`
  );
  return {
    tank5: newTanks[0],
    tank6: newTanks[1],
    tank7: newTanks[2],
    tank8: newTanks[3],
    tank9: newTanks[4],
    all: newTanks
  };
}

function setupCoopPair(options = {}) {
  const hub = new MockNetworkHub({ autoFlush: false });
  const host = createVmHarness({ networkHub: hub, seed: options.seed || 101 });
  const guest = createVmHarness({ networkHub: hub, seed: options.seed ? options.seed + 1 : 102 });

  if (options.hostTank) host.equipTank(options.hostTank, { coins: options.hostCoins ?? 1000 });
  if (options.guestTank) guest.equipTank(options.guestTank, { coins: options.guestCoins ?? 500 });

  let roomCode = null;
  let joined = false;
  host.net.hostSquad(options.mode || 'coop', (c) => { roomCode = c; });
  hub.flush();
  assert.ok(roomCode, 'Host should receive a 4-char room code');

  guest.net.joinSquad(roomCode, () => { joined = true; });
  hub.flush();
  assert.equal(joined, true, 'Guest should join squad lobby');

  guest.net.setReady(true);
  hub.flush();

  if (options.mapId) {
    host.net.updatePartySettings(options.mode || 'coop', options.mapId);
    hub.flush();
  }

  host.net.launchBattle();
  hub.flush();

  return { hub, host, guest, roomCode };
}

function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

describe('Tier 3: Pairwise Feature Combinations (T3-01 .. T3-15)', () => {
  const activeHarnesses = [];
  function track(h) {
    activeHarnesses.push(h);
    return h;
  }

  afterEach(() => {
    while (activeHarnesses.length > 0) {
      const h = activeHarnesses.pop();
      try { h.dispose(); } catch (_) {}
    }
  });

  it('T3-01: Tank 5 dual weapons x firepower and reload upgrades preserve fractional MG scaling & independent missile cooldown', () => {
    const h = track(createVmHarness({ seed: 11 }));
    const { tank5 } = getNewTanksOrFail(h);
    const cfg = h.Data.UPGRADE_CONFIG;

    for (const tier of [0, 1, 3, 5]) {
      h.equipTank(tank5, { upgrades: { damage: tier, fireRate: tier }, coins: 5000 });
      const stats = h.Game.getTankComputedStats(tank5.id);
      const expectedMgDmg = +(ROOKIE_BASE_DAMAGE * 0.05 * (1 + tier * cfg.bonuses.damage)).toFixed(2);
      const expectedMslDmg = +(ROOKIE_BASE_DAMAGE * 4.0 * (1 + tier * cfg.bonuses.damage)).toFixed(2);
      const expectedMgRate = +(tank5.baseFireRate * (1 + tier * cfg.bonuses.fireRate)).toFixed(2);
      const secBaseRate = tank5.secondaryFireRate ?? tank5.secondaryBaseFireRate;
      const expectedSecRate = +(secBaseRate * (1 + tier * cfg.bonuses.fireRate)).toFixed(2);

      assert.ok(
        Math.abs(stats.damage - expectedMgDmg) < 0.02,
        `Tier ${tier} MG damage ${stats.damage} should preserve fractional value ~${expectedMgDmg} (not rounded to integer)`
      );
      assert.ok(
        !Number.isInteger(stats.damage),
        `Tier ${tier} MG damage (${stats.damage}) must stay fractional rather than integer-rounded`
      );
      assert.ok(
        Math.abs((stats.secondaryDamage ?? 0) - expectedMslDmg) <= 1.0,
        `Tier ${tier} secondary missile damage ${stats.secondaryDamage} should scale to ~${expectedMslDmg}`
      );
      assert.ok(Math.abs(stats.fireRate - expectedMgRate) < 0.05);
      assert.ok(Math.abs((stats.secondaryFireRate ?? 0) - expectedSecRate) < 0.05);
    }

    // Exercise live firing at tier 3 in simulation
    h.equipTank(tank5, { upgrades: { damage: 3, fireRate: 3 }, coins: 5000 });
    const sim = h.spawnTestArena({ tank: tank5, cols: 25, rows: 15, playerPos: { x: 4.5, z: 7.5 } });
    const expectedUpgradedMgDmg = +(ROOKIE_BASE_DAMAGE * 0.05 * (1 + 3 * cfg.bonuses.damage)).toFixed(2);
    const seenBullets = new Map();

    for (let i = 0; i < 96; i++) {
      h.stepSim(1 / 60, 1 / 60, {
        aimWorldX: sim.player.x + 8,
        aimWorldZ: sim.player.z,
        aimActive: true,
        firing: true,
        fireJustPressed: i === 0
      });
      for (const b of sim.bullets) {
        if (!seenBullets.has(b)) seenBullets.set(b, { damage: b.damage, kind: b.kind, t: sim.elapsed });
      }
    }

    const spawned = Array.from(seenBullets.values());
    const mgShots = spawned.filter((b) => b.damage < 10);
    const missileShots = spawned.filter((b) => b.damage >= 100);
    assert.ok(mgShots.length >= 10, `Expected rapid upgraded MG bullets (>=10 in 1.6s), got ${mgShots.length}`);
    assert.ok(missileShots.length >= 2, `Expected upgraded side missiles (>=2 in 1.6s), got ${missileShots.length}`);
    assert.ok(
      Math.abs(mgShots[0].damage - expectedUpgradedMgDmg) < 0.05,
      `Live MG bullet damage ${mgShots[0].damage} should match fractional upgraded damage ~${expectedUpgradedMgDmg}`
    );
  });

  it('T3-02: Tank 5 moving North x independent East cursor aim fires front MGs North and staggered side missiles East', () => {
    const h = track(createVmHarness({ seed: 12 }));
    const { tank5 } = getNewTanksOrFail(h);
    const sim = h.spawnTestArena({ tank: tank5, cols: 25, rows: 25, playerPos: { x: 12.5, z: 16.5 } });

    // Pre-orient hull North first while driving North
    h.stepSim(0.35, 1 / 60, {
      moveX: 0,
      moveZ: -1,
      aimWorldX: sim.player.x + 9,
      aimWorldZ: sim.player.z,
      aimActive: true,
      firing: false,
      fireJustPressed: false
    });

    const recorded = [];
    const seen = new Set();
    for (let i = 0; i < 42; i++) {
      h.stepSim(1 / 60, 1 / 60, {
        moveX: 0,
        moveZ: -1,
        aimWorldX: sim.player.x + 9,
        aimWorldZ: sim.player.z,
        aimActive: true,
        firing: true,
        fireJustPressed: i === 0
      });
      for (const b of sim.bullets) {
        if (!seen.has(b)) {
          seen.add(b);
          recorded.push({ damage: b.damage, vx: b.vx, vz: b.vz, t: sim.elapsed });
        }
      }
    }

    assert.ok(Math.abs(angleDiff(sim.player.bodyAngle, -Math.PI / 2)) < 0.3, 'Hull should point North (-pi/2)');
    assert.ok(Math.abs(angleDiff(sim.player.turretAngle, 0)) < 0.3, 'Turret should point East (0)');

    const mgs = recorded.filter((b) => b.damage < 10);
    const missiles = recorded.filter((b) => b.damage >= 100);
    assert.ok(mgs.length >= 4, `Expected >=4 front MG bullets, got ${mgs.length}`);
    assert.equal(missiles.length, 2, `Expected 2 staggered side missiles in 0.7s, got ${missiles.length}`);

    for (const mg of mgs) {
      assert.ok(mg.vz < -Math.abs(mg.vx), `Front MG should travel North along bodyAngle, got vx=${mg.vx}, vz=${mg.vz}`);
    }
    for (const ms of missiles) {
      assert.ok(ms.vx > Math.abs(ms.vz), `Turreted missile should travel East toward cursor, got vx=${ms.vx}, vz=${ms.vz}`);
    }
    const staggerDelta = Math.abs(missiles[1].t - missiles[0].t);
    assert.ok(
      staggerDelta >= 0.18 && staggerDelta <= 0.35,
      `Side missiles should be staggered by ~0.25s, got ${staggerDelta.toFixed(3)}s`
    );
  });

  it('T3-03: Tank 6 fixed side artillery x angled hull spread cone, 50% damage per round, and brick destruction', () => {
    const h = track(createVmHarness({ seed: 13 }));
    const { tank6 } = getNewTanksOrFail(h);
    const sim = h.spawnTestArena({
      tank: tank6,
      cols: 23,
      rows: 23,
      playerPos: { x: 6.5, z: 6.5 },
      walls: [
        { c: 9, r: 9, type: 'brick' },
        { c: 10, r: 9, type: 'brick' }
      ],
      enemies: [{ code: '4', x: 10.5, z: 10.5, hp: 200, stationary: true }]
    });

    // Align hull to ~+45 deg (pi/4) while aiming cursor West (-pi)
    h.stepSim(0.3, 1 / 60, {
      moveX: 1,
      moveZ: 1,
      aimWorldX: sim.player.x - 8,
      aimWorldZ: sim.player.z,
      aimActive: true,
      firing: false
    });
    const hullAngle = sim.player.bodyAngle;
    assert.ok(Math.abs(angleDiff(hullAngle, Math.PI / 4)) < 0.25, 'Hull should align diagonally (~pi/4)');

    h.stepSim(1 / 60, 1 / 60, {
      moveX: 0,
      moveZ: 0,
      aimWorldX: sim.player.x - 8,
      aimWorldZ: sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });

    const volley = sim.bullets.slice();
    assert.equal(volley.length, 10, `Tank 6 must fire 10 projectiles (5 per side artillery), got ${volley.length}`);

    const expectedDmg = ROOKIE_BASE_DAMAGE * 0.5; // 14
    for (const b of volley) {
      assert.equal(b.damage, expectedDmg, `Each Tank 6 projectile should deal ${expectedDmg} (50% of 28)`);
      const err = Math.abs(angleDiff(Math.atan2(b.vz, b.vx), hullAngle));
      assert.ok(err < 0.35, `Projectile angle error ${err} from fixed hull ${hullAngle} should stay in tight forward spread cone`);
    }

    // Immediate second press should be blocked by 3/10 cooldown (~0.9s)
    h.stepSim(0.2, 1 / 60, { firing: true, fireJustPressed: true });
    assert.ok(sim.bullets.length <= 10, '3/10 fire rate cooldown must block immediate second volley');

    // Step forward so projectiles strike bricks/enemy ahead
    h.stepSim(1.0, 1 / 60, { firing: false });
    const targetEnemy = sim.enemies[0];
    assert.ok(targetEnemy.hp < 200 || sim.getTile(9, 9).type === 'empty', 'Forward artillery spread should damage diagonal targets/bricks');
  });

  it('T3-04: Tank 7 quad staggered homing x multi-target curving and 1v1 duel shooter exclusion', () => {
    // Part A: Solo multi-target homing & stagger
    const h = track(createVmHarness({ seed: 14 }));
    const { tank7 } = getNewTanksOrFail(h);
    const sim = h.spawnTestArena({
      tank: tank7,
      cols: 25,
      rows: 21,
      playerPos: { x: 4.5, z: 10.5 },
      enemies: [
        { code: '1', x: 10.5, z: 6.5, hp: 150, stationary: true },
        { code: '1', x: 18.5, z: 15.5, hp: 150, stationary: true }
      ]
    });

    const initialAngles = new Map();
    const spawnTimes = [];
    const seen = new Set();

    // Trigger single shot
    for (let i = 0; i < 50; i++) {
      h.stepSim(1 / 60, 1 / 60, {
        aimWorldX: sim.player.x + 8,
        aimWorldZ: sim.player.z,
        aimActive: true,
        firing: i === 0,
        fireJustPressed: i === 0
      });
      for (const b of sim.bullets) {
        if (!seen.has(b)) {
          seen.add(b);
          spawnTimes.push(sim.elapsed);
          initialAngles.set(b, Math.atan2(b.vz, b.vx));
        }
      }
    }

    assert.equal(spawnTimes.length, 4, `Tank 7 must spawn 4 tracking missiles per salvo, got ${spawnTimes.length}`);
    assert.ok(
      spawnTimes[3] - spawnTimes[0] >= 0.15,
      `4 missiles should have staggered launches, got spread ${(spawnTimes[3] - spawnTimes[0]).toFixed(3)}s`
    );
    for (const b of seen) {
      assert.equal(b.damage, ROOKIE_BASE_DAMAGE, 'Each Tank 7 missile must deal 100% of Rookie base damage (28)');
    }
    const curved = Array.from(seen).some((b) => {
      const init = initialAngles.get(b);
      const cur = Math.atan2(b.vz, b.vx);
      return Math.abs(angleDiff(init, cur)) > 0.08;
    });
    assert.ok(curved || sim.enemies[0].hp < 150, 'Tracking missiles should curve toward nearby valid target');

    // Part B: 1v1 Duel shooter exclusion
    const { hub, host, guest } = setupCoopPair({ mode: 'duel', hostTank: tank7, guestTank: tank7 });
    track(host);
    track(guest);

    // Place guest (remote opponent from host perspective) near host, then guest fires
    const hostOpp = Array.from(host.sim.remotePlayers.values())[0];
    assert.ok(hostOpp, 'Duel should have remote opponent');
    const oppHpBefore = hostOpp.hp;

    guest.stepSim(1 / 60, 1 / 60, {
      aimWorldX: guest.sim.player.x + 5,
      aimWorldZ: guest.sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    hub.flush();
    host.stepSim(0.6, 1 / 60, { firing: false });
    assert.equal(hostOpp.hp, oppHpBefore, 'Remote Tank 7 homing missile must NEVER home onto or damage its own shooter');
  });

  it('T3-05: Tank 8 fixed large side MGs x fractional damage (2.8) and turning hull without cursor override', () => {
    const h = track(createVmHarness({ seed: 15 }));
    const { tank8 } = getNewTanksOrFail(h);
    const sim = h.spawnTestArena({
      tank: tank8,
      cols: 23,
      rows: 17,
      playerPos: { x: 4.5, z: 8.5 },
      enemies: [{ code: '4', x: 7.2, z: 8.5, hp: 100, stationary: true }]
    });
    const enemy = sim.enemies[0];
    const startHp = enemy.hp;

    // Aim cursor South while hull points East (+X) and hold fire
    const seen = new Set();
    let hitsRecorded = 0;
    let prevHp = startHp;
    const hpDrops = [];

    for (let i = 0; i < 60; i++) {
      h.stepSim(1 / 60, 1 / 60, {
        aimWorldX: sim.player.x,
        aimWorldZ: sim.player.z + 8,
        aimActive: true,
        firing: true,
        fireJustPressed: i === 0
      });
      for (const b of sim.bullets) {
        if (!seen.has(b)) {
          seen.add(b);
          assert.ok(b.vx > Math.abs(b.vz), `Tank 8 MG must fire fixed-forward East along hull, got vx=${b.vx}, vz=${b.vz}`);
          assert.ok(Math.abs(b.damage - 2.8) < 0.01, `Tank 8 MG bullet damage must be 2.8 (10% of 28), got ${b.damage}`);
        }
      }
      if (enemy.hp < prevHp) {
        hpDrops.push(+(prevHp - enemy.hp).toFixed(2));
        prevHp = enemy.hp;
        hitsRecorded++;
      }
    }

    assert.ok(seen.size >= 6, `Expected rapid twin MGs (>=6 bullets in 1s), got ${seen.size}`);
    assert.ok(hitsRecorded >= 1, 'Fixed-forward Tank 8 bullets should hit East enemy');
    assert.ok(
      hpDrops.some((d) => Math.abs(d - 2.8) < 0.05 || Math.abs(d - 5.6) < 0.05),
      `Enemy HP must decrement in exact 2.8 fractional increments, saw drops: ${JSON.stringify(hpDrops)}`
    );
  });

  it('T3-06: Tank 9 active-shot gate x wall impact vs command detonation (edge-triggered 2nd fire press)', () => {
    const h = track(createVmHarness({ seed: 16 }));
    const { tank9 } = getNewTanksOrFail(h);
    const sim = h.spawnTestArena({
      tank: tank9,
      cols: 23,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      walls: [{ c: 9, r: 7, type: 'steel' }]
    });

    // 1st click fires a single slow projectile
    h.stepSim(1 / 60, 1 / 60, {
      aimWorldX: 9.5,
      aimWorldZ: 7.5,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    assert.equal(sim.bullets.length, 1, 'First fire press must spawn exactly 1 slow projectile');
    const firstProj = sim.bullets[0];
    assert.ok(firstProj.speed <= 7.0, `Tank 9 projectile should be ~2x slower than ~11.8, got ${firstProj.speed}`);

    // Holding fire (fireJustPressed: false) across cooldown must NOT detonate or spawn a 2nd shot
    h.stepSim(0.5, 1 / 60, {
      aimWorldX: 9.5,
      aimWorldZ: 7.5,
      aimActive: true,
      firing: true,
      fireJustPressed: false
    });
    assert.equal(sim.bullets.length, 1, 'Holding fire while shot is in flight must stay gated (no 2nd shot, no accidental detonate)');

    // Let projectile impact the steel wall at col 9 (~0.4s more) -> explodes and clears gate
    h.stepSim(0.7, 1 / 60, { firing: false });
    assert.equal(sim.bullets.length, 0, 'Projectile should explode on wall impact');

    // Now aim West into open corridor and fire again
    h.stepSim(1 / 60, 1 / 60, {
      aimWorldX: 1.5,
      aimWorldZ: 7.5,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    assert.equal(sim.bullets.length, 1, 'Gate should open after wall impact');

    const scorchBefore = sim.scorchMarks.length;
    h.stepSim(0.25, 1 / 60, { firing: false });
    assert.equal(sim.bullets.length, 1, 'Shot should still be in flight in open corridor');

    // Second rising-edge press detonates immediately in flight!
    h.stepSim(1 / 60, 1 / 60, {
      aimWorldX: 1.5,
      aimWorldZ: 7.5,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    assert.equal(sim.bullets.length, 0, 'Second fire press must immediately detonate active Tank 9 projectile');
    assert.ok(sim.scorchMarks.length > scorchBefore, 'Command detonation must trigger AoE explosion scorch mark');

    // After 7/10 cooldown (~0.39s), Tank 9 can fire again
    h.stepSim(0.45, 1 / 60, { firing: false });
    h.stepSim(1 / 60, 1 / 60, {
      aimWorldX: 1.5,
      aimWorldZ: 7.5,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    assert.equal(sim.bullets.length, 1, 'Tank 9 must be able to fire again after detonation & 7/10 cooldown');
  });

  it('T3-07: Tank 9 proximity AoE falloff x center vs edge enemies vs destructible bricks', () => {
    const h = track(createVmHarness({ seed: 17 }));
    const { tank9 } = getNewTanksOrFail(h);
    const sim = h.spawnTestArena({
      tank: tank9,
      cols: 23,
      rows: 17,
      playerPos: { x: 4.5, z: 8.5 },
      walls: [{ c: 9, r: 9, type: 'brick' }],
      enemies: [
        { code: '4', x: 9.2, z: 7.6, hp: 300, stationary: true }, // close to detonation center (~0.3 away)
        { code: '4', x: 10.6, z: 8.5, hp: 300, stationary: true } // near outer splash edge (~1.6 away)
      ]
    });

    const closeEnemy = sim.enemies[0];
    const edgeEnemy = sim.enemies[1];
    const brickBefore = sim.getTile(9, 9).hp;

    // Fire along (x -> 9.0, z -> 7.8) and command-detonate right over closeEnemy's vicinity
    h.stepSim(1 / 60, 1 / 60, {
      aimWorldX: 9.0,
      aimWorldZ: 7.8,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    assert.equal(sim.bullets.length, 1);

    // Advance until bullet reaches x >= 8.9 (avoiding direct contact with enemy center at (9.2, 7.6))
    for (let i = 0; i < 90 && sim.bullets.length > 0; i++) {
      const b = sim.bullets[0];
      if (Math.hypot(b.x - 9.0, b.z - 7.8) < 0.35 || b.x >= 8.8) {
        h.stepSim(1 / 60, 1 / 60, {
          aimWorldX: 9.0,
          aimWorldZ: 7.8,
          aimActive: true,
          firing: true,
          fireJustPressed: true
        });
        break;
      }
      h.stepSim(1 / 60, 1 / 60, { firing: false });
    }

    const dmgClose = 300 - closeEnemy.hp;
    const dmgEdge = 300 - edgeEnemy.hp;
    assert.ok(dmgClose > 0, `Center target must take AoE damage, got ${dmgClose}`);
    assert.ok(dmgEdge > 0, `Edge target within splash radius must take AoE damage, got ${dmgEdge}`);
    assert.ok(
      dmgClose > dmgEdge,
      `Proximity scaling requires center damage (${dmgClose}) > edge damage (${dmgEdge})`
    );
    assert.ok(sim.getTile(9, 9).hp < brickBefore, 'Destructible brick in AoE radius must also take splash damage');
  });

  it('T3-08: Tanks 5-9 x upgrade tiers 0..5 progression and coin economy', () => {
    const h = track(createVmHarness({ seed: 18 }));
    const { all: newTanks } = getNewTanksOrFail(h);
    const upCfg = h.Data.UPGRADE_CONFIG;

    let expectedCoins = 50000;
    h.Game.saveData.coins = expectedCoins;
    h.Game.save();

    for (const def of newTanks) {
      h.Game.previewTankId = def.id;
      h.Game.buyPreviewTank();
      expectedCoins -= def.cost;
      assert.equal(h.Game.saveData.coins, expectedCoins, `Unlocking ${def.id} should deduct ${def.cost} coins`);
      assert.ok(h.Game.saveData.unlockedTanks.includes(def.id));

      for (const axis of ['hp', 'damage', 'fireRate', 'speed']) {
        for (let tier = 0; tier < upCfg.maxLevel; tier++) {
          const cost = upCfg.baseCosts[tier];
          assert.ok(h.Game.saveData.coins >= cost);
          h.Game.saveData.coins -= cost;
          expectedCoins -= cost;
          h.Game.saveData.upgrades[def.id][axis] = tier + 1;
        }
      }

      const maxStats = h.Game.getTankComputedStats(def.id);
      const expectedHp = Math.round(def.baseHp * (1 + 5 * upCfg.bonuses.hp));
      const expectedSpd = +(def.baseSpeed * (1 + 5 * upCfg.bonuses.speed)).toFixed(2);
      assert.equal(maxStats.hp, expectedHp);
      assert.equal(maxStats.speed, expectedSpd);
    }

    h.Game.save();
    assert.equal(h.Game.saveData.coins, expectedCoins);
  });

  it('T3-09: Bigger open maps x all 4 modes (Campaign, Survival, Duel, Co-op) with dynamic survival spawns', () => {
    const h = track(createVmHarness({ seed: 19 }));
    const Data = h.Data;

    const bigMpMaps = Data.MP_MAPS.filter((m) => m.map.length >= 15 && m.map[0].length >= 25);
    assert.ok(bigMpMaps.length >= 2, `Expected >=2 bigger open MP maps (>=25x15), found ${bigMpMaps.length}`);

    // Verify open map criteria across modes (including Campaign, Survival, Duel, Co-op)
    const allMapsToVerify = [
      { mode: 'Campaign', map: Data.LEVELS[0].map, biome: Data.LEVELS[0].biome, isSurvival: false, isDuel: false, isCoop: false, mapDef: null },
      { mode: 'Survival', map: Data.SURVIVAL_MAP, biome: 'city', isSurvival: true, isDuel: false, isCoop: false, mapDef: null },
      { mode: 'Duel', map: bigMpMaps[0].map, biome: bigMpMaps[0].biome, isSurvival: false, isDuel: true, isCoop: false, mapDef: bigMpMaps[0] },
      { mode: 'Co-op', map: bigMpMaps[1].map, biome: bigMpMaps[1].biome, isSurvival: true, isDuel: false, isCoop: true, mapDef: bigMpMaps[1] }
    ];

    for (const entry of allMapsToVerify) {
      h.Game.currentLevel = { id: 1, name: entry.mode, biome: entry.biome, map: entry.map };
      h.Game.state = 'playing';
      h.sim.loadMap(entry.map, entry.biome, entry.isSurvival, entry.isDuel, entry.isCoop, entry.mapDef, null);

      assert.ok(h.sim.player, `${entry.mode}: player must spawn`);
      // Closed steel perimeter
      for (let c = 0; c < h.sim.cols; c++) {
        assert.equal(h.sim.getTile(c, 0).type, 'steel', `${entry.mode}: top border must be steel`);
        assert.equal(h.sim.getTile(c, h.sim.rows - 1).type, 'steel', `${entry.mode}: bottom border must be steel`);
      }
      for (let r = 0; r < h.sim.rows; r++) {
        assert.equal(h.sim.getTile(0, r).type, 'steel', `${entry.mode}: left border must be steel`);
        assert.equal(h.sim.getTile(h.sim.cols - 1, r).type, 'steel', `${entry.mode}: right border must be steel`);
      }

      if (entry.isSurvival && entry.mapDef && Array.isArray(entry.mapDef.enemySpawns)) {
        h.sim.enemies = [];
        h.sim.wave = 1;
        h.sim.spawnSurvivalWave();
        assert.ok(h.sim.enemies.length >= 2, `${entry.mode}: wave 1 must spawn enemies`);
        for (const e of h.sim.enemies) {
          assert.ok(e.x > 1 && e.x < h.sim.cols - 1 && e.z > 1 && e.z < h.sim.rows - 1, 'Enemy must spawn inside map bounds');
          const tile = h.sim.getTile(Math.floor(e.x), Math.floor(e.z));
          assert.equal(tile.type, 'empty', `Enemy spawned on non-empty tile (${tile.type}) at (${e.x},${e.z})`);
          const matchesMapDefSpawn = entry.mapDef.enemySpawns.some(
            (sp) => Math.hypot(sp[0] - e.x, sp[1] - e.z) < 0.25
          );
          assert.ok(
            matchesMapDefSpawn,
            `spawnSurvivalWave() must use mapDef.enemySpawns on big map (${h.sim.cols}x${h.sim.rows}), got (${e.x},${e.z})`
          );
        }
      }
    }
  });

  it('T3-10: Open ice biome x survival waves 1..5 & boss wave 5 with BFS reachability', () => {
    const h = track(createVmHarness({ seed: 20 }));
    const iceMap = h.Data.MP_MAPS.find((m) => m.biome === 'ice' && m.map[0].length >= 25);
    assert.ok(iceMap, 'Expected an open ice biome map in MP_MAPS');

    h.Game.currentLevel = { id: 90, name: iceMap.name, biome: 'ice', map: iceMap.map };
    h.Game.state = 'playing';
    const sp = iceMap.spawns[0];
    h.sim.loadMap(iceMap.map, 'ice', true, false, false, iceMap, {
      myId: 'host',
      members: [{ id: 'host', name: 'Host', isHost: true, stats: h.Game.getSelectedTankComputedStats() }]
    });
    // Ensure player is on open floor tile
    if (h.sim.getTile(Math.floor(sp[0]), Math.floor(sp[1])).type !== 'empty') {
      h.sim.player.x = 15.5;
      h.sim.player.z = 1.5;
    }
    h.sim.computeBFS();

    // Verify ice inertia physics
    h.stepSim(0.1, 1 / 60, { moveX: 1, moveZ: 0 });
    const vxMoving = h.sim.player.vx;
    h.stepSim(0.05, 1 / 60, { moveX: 0, moveZ: 0 });
    assert.ok(Math.abs(h.sim.player.vx) > 0.1 && Math.abs(h.sim.player.vx) < Math.abs(vxMoving), 'Ice biome should glide with momentum');

    // Run waves 1..5
    for (let w = 1; w <= 5; w++) {
      h.sim.enemies = [];
      h.sim.wave = w;
      h.sim.spawnSurvivalWave();
    }

    const boss = h.sim.enemies.find((e) => e.isBoss);
    assert.ok(boss, 'Wave 5 must spawn an epic boss');
    for (const e of h.sim.enemies) {
      const er = Math.floor(e.z);
      const ec = Math.floor(e.x);
      assert.equal(h.sim.getTile(ec, er).type, 'empty', `Wave 5 entity (${e.name}) must spawn on empty tile`);
      assert.ok(h.sim.bfsDist[er][ec] < 999, `Wave 5 entity at (${ec},${er}) must be reachable from player via BFS`);
    }
  });

  it('T3-11: Save reset (v1 + v2 + stale v3) x post-reset v3 reload persistence', () => {
    const h = track(createVmHarness({
      seed: 21,
      localStorageSeed: {
        block_tank_wars_save_v1: JSON.stringify({ coins: 500, unlockedTanks: ['rookie', 'artillery'] }),
        block_tank_wars_save_v2: JSON.stringify({
          coins: 9999,
          selectedTank: 'dreadnought',
          unlockedTanks: ['rookie', 'artillery', 'tri_cannon', 'dreadnought'],
          upgrades: { rookie: { hp: 5, damage: 5, fireRate: 5, speed: 5 } },
          supplies: { mine: 9, shield: 9, repair: 9 },
          levelStars: { 1: 3, 2: 3 },
          unlockedLevel: 12,
          bestWave: 20
        }),
        block_tank_wars_save_v3: JSON.stringify({
          coins: 777,
          selectedTank: 'dreadnought',
          unlockedTanks: ['rookie', 'dreadnought'],
          unlockedLevel: 6,
          bestWave: 8
        })
      }
    }));

    assert.equal(h.localStorage.getItem('block_tank_wars_save_v1'), null, 'v1 save must be removed');
    assert.equal(h.localStorage.getItem('block_tank_wars_save_v2'), null, 'v2 save must be removed');

    const rawV3 = h.localStorage.getItem('block_tank_wars_save_v3');
    assert.ok(rawV3, 'v3 save must be initialized and persisted');
    const v3 = JSON.parse(rawV3);
    assert.equal(v3.coins, 0, 'Coins must reset to 0');
    assert.equal(v3.selectedTank, 'rookie', 'Selected tank must reset to rookie');
    assert.deepEqual(v3.unlockedTanks, ['rookie'], 'Unlocked tanks must reset to only rookie');
    assert.deepEqual(v3.supplies, { mine: 0, shield: 0, repair: 0 }, 'Supplies must reset to 0');
    assert.deepEqual(v3.levelStars, {}, 'Level stars must reset');
    assert.equal(v3.unlockedLevel, 1, 'Unlocked level must reset to 1');
    assert.equal(v3.bestWave, 0, 'Best wave must reset to 0');

    // Post-reset progress in v3 must survive subsequent reload
    const { tank5 } = getNewTanksOrFail(h);
    h.Game.addCoins(2000);
    h.Game.previewTankId = tank5.id;
    h.Game.buyPreviewTank();
    const coinsAfterUnlock = h.Game.saveData.coins;
    h.reload();

    assert.equal(h.Game.saveData.coins, coinsAfterUnlock, 'Post-reset v3 coins must persist across reload');
    assert.ok(h.Game.saveData.unlockedTanks.includes(tank5.id), 'Post-reset v3 unlocked Tank 5 must persist');
    assert.equal(h.Game.saveData.selectedTank, tank5.id);
  });

  it('T3-12: Co-op Guest all pickup types (coin, medkit, shield, mine_pack) x 15Hz coop_world_sync', () => {
    const { hub, host, guest } = setupCoopPair({ mode: 'coop', mapId: 'grand_plains' });
    track(host);
    track(guest);

    // Position Guest in open lane and clear default wave interference
    host.sim.enemies = [];
    guest.sim.enemies = [];
    guest.sim.player.x = 5.5;
    guest.sim.player.z = 1.5;
    guest.sim.player.hp = Math.max(10, guest.sim.player.maxHp - 50);
    const hpBefore = guest.sim.player.hp;
    const coinsBefore = guest.Game.saveData.coins;
    const minesBefore = guest.Game.saveData.supplies.mine;

    host.sim.pickups = [
      { id: 101, type: 'coin', value: 17, x: 5.5, z: 1.5, bob: 0 },
      { id: 102, type: 'medkit', x: 6.8, z: 1.5, bob: 0 },
      { id: 103, type: 'shield', x: 8.1, z: 1.5, bob: 0 },
      { id: 104, type: 'mine_pack', x: 9.4, z: 1.5, bob: 0 }
    ];

    // Trigger 15Hz coop_world_sync from Host to Guest
    host.net.worldSyncTimer = 0;
    host.net.update(0.07);
    hub.flush();

    assert.equal(guest.sim.pickups.length, 4, 'Guest should receive all 4 pickups from Host sync');
    const guestCoin = guest.sim.pickups.find((p) => p.type === 'coin');
    assert.equal(guestCoin.value, 17, 'coop_world_sync must preserve coin value (never undefined -> NaN)');

    // Guest collects coin, medkit, shield, mine_pack one by one
    for (const targetX of [5.5, 6.8, 8.1, 9.4]) {
      guest.sim.player.x = targetX;
      guest.sim.player.z = 1.5;
      guest.sim.updatePickups(1 / 60);
      // Run multiple 15Hz Host sync ticks to ensure removed pickups stay gone
      for (let tick = 0; tick < 3; tick++) {
        host.net.worldSyncTimer = 0;
        host.net.update(0.07);
        hub.flush();
      }
    }

    assert.equal(Number.isNaN(guest.Game.saveData.coins), false, 'Guest coins must never become NaN');
    assert.equal(guest.Game.saveData.coins, coinsBefore + 17, 'Guest coin must credit exactly +17 once');
    assert.ok(guest.sim.player.hp > hpBefore, 'Guest medkit must heal once');
    assert.ok(guest.sim.player.shieldTimer > 0, 'Guest shield pickup must grant shield');
    assert.equal(guest.Game.saveData.supplies.mine, minesBefore + 2, 'Guest mine_pack must add +2 mines once');
    assert.equal(host.sim.pickups.length, 0, 'Host must remove all Guest-collected pickups via pickup_collect');
    assert.equal(guest.sim.pickups.length, 0, 'Guest must not resurrect collected pickups after subsequent syncs');
  });

  it('T3-13: Co-op simultaneous Host + Guest pickup race x collectedPickupIds dedup & in-flight hold', () => {
    const { hub, host, guest } = setupCoopPair({ mode: 'coop', mapId: 'grand_plains' });
    track(host);
    track(guest);

    host.sim.enemies = [];
    guest.sim.enemies = [];
    host.sim.pickups = [{ id: 505, type: 'coin', value: 25, x: 10.5, z: 1.5, bob: 0 }];

    // Initial sync so Guest sees pickup 505
    host.net.worldSyncTimer = 0;
    host.net.update(0.07);
    hub.flush();
    assert.equal(guest.sim.pickups.length, 1);

    // Hold pickup_collect in flight while stale coop_world_sync still arrives at Guest
    const holdPred = (pkt) => pkt.type === 'pickup_collect';
    hub.holdMatching(holdPred);

    const guestCoinsStart = guest.Game.saveData.coins;
    const hostCoinsStart = host.Game.saveData.coins;

    guest.sim.player.x = 10.5;
    guest.sim.player.z = 1.5;
    guest.sim.updatePickups(1 / 60);
    assert.equal(guest.Game.saveData.coins, guestCoinsStart + 25, 'Guest collects coin once locally');

    // Host hasn't received pickup_collect yet and sends another 15Hz sync containing id 505!
    host.net.worldSyncTimer = 0;
    host.net.update(0.07);
    hub.flush(); // delivers coop_world_sync while pickup_collect remains held

    assert.equal(
      guest.sim.pickups.some((pk) => pk.id === 505),
      false,
      'Guest collectedPickupIds dedup must prevent stale sync from resurrecting pickup 505'
    );

    // Now Host ALSO walks onto 505 in the same window before pickup_collect arrives
    host.sim.player.x = 10.5;
    host.sim.player.z = 1.5;
    host.sim.updatePickups(1 / 60);

    // Release and deliver held pickup_collect to Host
    hub.releaseMatching(holdPred);
    hub.flush();

    assert.equal(host.sim.pickups.length, 0);
    assert.equal(guest.Game.saveData.coins, guestCoinsStart + 25, 'Guest total coins must remain +25 (never duplicated)');
    assert.equal(host.Game.saveData.coins, hostCoinsStart + 25, 'Host handles pickup_collect cleanly without negative side effects');
  });

  it('T3-14: Tanks 5-9 co-op/duel net sync x bodyAngle, dual weapon slot, and Tank 9 detonate packet', () => {
    const temp = track(createVmHarness({ seed: 24 }));
    const { tank5, tank6, tank9 } = getNewTanksOrFail(temp);
    temp.dispose();

    // 1. Tank 5 dual slot & bodyAngle sync + Tank 6 fixed hull sync
    const pair1 = setupCoopPair({ mode: 'coop', hostTank: tank5, guestTank: tank6, mapId: 'grand_plains' });
    track(pair1.host);
    track(pair1.guest);

    pair1.host.sim.enemies = [];
    pair1.guest.sim.enemies = [];
    // Host moves North (bodyAngle = -pi/2) while aiming East (turretAngle = 0)
    pair1.host.stepSim(0.3, 1 / 60, {
      moveX: 0,
      moveZ: -1,
      aimWorldX: pair1.host.sim.player.x + 8,
      aimWorldZ: pair1.host.sim.player.z,
      aimActive: true,
      firing: false
    });
    pair1.hub.flush();

    pair1.host.stepSim(0.05, 1 / 60, {
      moveX: 0,
      moveZ: -1,
      aimWorldX: pair1.host.sim.player.x + 8,
      aimWorldZ: pair1.host.sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });

    const firePackets = pair1.hub.packetLog.filter((p) => p.type === 'fire' && p.from === pair1.host.net.peer.id);
    assert.ok(firePackets.length >= 1, 'Host must emit fire packet');
    assert.ok(
      firePackets.some((p) => typeof p.data.bodyAngle === 'number'),
      'fire packet must include bodyAngle for fixed-hull weapons'
    );
    assert.ok(
      firePackets.some((p) => p.data.slot === 'primary' || p.data.slot === 'secondary'),
      'Tank 5 fire packets must include weapon slot'
    );

    pair1.hub.flush();
    assert.ok(pair1.guest.sim.bullets.length >= 1, 'Guest must spawn remote Tank 5 bullets on synced fire');
    const guestRemoteMg = pair1.guest.sim.bullets.find((b) => b.damage < 10);
    if (guestRemoteMg) {
      assert.ok(
        guestRemoteMg.vz < -Math.abs(guestRemoteMg.vx),
        'Guest remote Tank 5 primary MG must orient along synced bodyAngle (North), not turretAngle (East)'
      );
    }

    // 2. Tank 9 remote detonate packet propagation
    const pair2 = setupCoopPair({ mode: 'duel', hostTank: tank9, guestTank: tank6, mapId: 'grand_plains' });
    track(pair2.host);
    track(pair2.guest);

    pair2.host.stepSim(1 / 60, 1 / 60, {
      aimWorldX: pair2.host.sim.player.x + 8,
      aimWorldZ: pair2.host.sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    pair2.hub.flush();
    assert.equal(pair2.guest.sim.bullets.length, 1, 'Guest should have remote Tank 9 projectile in flight');

    pair2.host.stepSim(0.2, 1 / 60, { firing: false });
    pair2.hub.flush();

    const guestScorchBefore = pair2.guest.sim.scorchMarks.length;
    pair2.host.stepSim(1 / 60, 1 / 60, {
      aimWorldX: pair2.host.sim.player.x + 8,
      aimWorldZ: pair2.host.sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    const detonatePackets = pair2.hub.packetLog.filter((p) => p.type === 'detonate');
    assert.ok(detonatePackets.length >= 1, 'Host Tank 9 command detonation must send detonate packet');

    pair2.hub.flush();
    assert.equal(pair2.guest.sim.bullets.length, 0, 'Guest must remove remote Tank 9 projectile on detonate packet');
    assert.ok(pair2.guest.sim.scorchMarks.length > guestScorchBefore, 'Guest must trigger AoE explosion on detonate packet');
  });

  it('T3-15: Hangar 3D turntable & voxel geometry x Tanks 5-9 fixed vs turreted mounts', () => {
    const h = track(createVmHarness({ seed: 25 }));
    const { tank5, tank6, tank7, tank8, tank9, all: newTanks } = getNewTanksOrFail(h);

    const rookieGeom = h.captureTankGeometry(h.Data.TANKS[0], { bodyAngle: 0, turretAngle: Math.PI / 2 });
    const rookieTotalBoxes = rookieGeom.boxes.length + rookieGeom.parts.length;
    assert.ok(rookieTotalBoxes >= 8);

    // Verify Hangar UI + 3D pedestal render for every new tank without alerts or errors
    for (const def of newTanks) {
      h.Game.previewTankId = def.id;
      h.Game.renderHangarUI();
      h.Game.renderHangar3D(0.016);
      assert.equal(h.document.getElementById('preview-tank-name').textContent, def.name);
      const specsHtml = h.document.getElementById('preview-tank-specs').innerHTML;
      assert.ok(specsHtml.length > 0, `Hangar specs UI should populate for ${def.id}`);
    }
    assert.equal(h.alerts.length, 0, 'Hangar 3D rendering of Tanks 5-9 must produce zero alerts');

    // Tanks 5-8: verify 2x1 blocky hull (smaller front section, larger rear section)
    for (const def of [tank5, tank6, tank7, tank8]) {
      const geom = h.captureTankGeometry(def, { bodyAngle: 0, turretAngle: Math.PI / 2 });
      const hullParts = geom.parts.filter(
        (p) => p.angle === 0 && (p.texName === 'armor' || p.texName === 'camo') &&
               p.oy >= 0.15 && p.oy <= 0.30 && p.sx >= 0.35 && p.sz >= 0.28
      );
      const frontParts = hullParts.filter((p) => p.ox > 0.05);
      const rearParts = hullParts.filter((p) => p.ox < -0.05);
      assert.ok(
        frontParts.length >= 1 && rearParts.length >= 1,
        `${def.id} 2x1 hull must have distinct front and rear hull sections (found front=${frontParts.length}, rear=${rearParts.length})`
      );
      const maxFrontVol = Math.max(...frontParts.map((p) => p.sx * p.sy * p.sz));
      const maxRearVol = Math.max(...rearParts.map((p) => p.sx * p.sy * p.sz));
      assert.ok(
        maxFrontVol < maxRearVol,
        `${def.id} front hull volume (${maxFrontVol.toFixed(3)}) must be smaller than rear hull volume (${maxRearVol.toFixed(3)})`
      );
    }

    // Fixed vs turreted mount rotation check: bodyAngle = 0, turretAngle = pi/2
    const t6Geom = h.captureTankGeometry(tank6, { bodyAngle: 0, turretAngle: Math.PI / 2 });
    const t6TurretRotatedParts = t6Geom.parts.filter((p) => Math.abs(angleDiff(p.angle, Math.PI / 2)) < 0.05);
    assert.equal(t6TurretRotatedParts.length, 0, 'Tank 6 fixed-forward artillery mounts must stay aligned to bodyAngle (0), not turretAngle');

    const t5Geom = h.captureTankGeometry(tank5, { bodyAngle: 0, turretAngle: Math.PI / 2 });
    const t5BodyParts = t5Geom.parts.filter((p) => Math.abs(angleDiff(p.angle, 0)) < 0.05);
    const t5TurretParts = t5Geom.parts.filter((p) => Math.abs(angleDiff(p.angle, Math.PI / 2)) < 0.05);
    assert.ok(t5BodyParts.length >= 4 && t5TurretParts.length >= 2, 'Tank 5 must have both fixed-hull front MGs (angle 0) and turreted side missiles (angle pi/2)');

    // Tank 9: large-cannon model check
    const t9Geom = h.captureTankGeometry(tank9, { bodyAngle: 0, turretAngle: Math.PI / 2 });
    const t9TurretParts = t9Geom.parts.filter((p) => Math.abs(angleDiff(p.angle, Math.PI / 2)) < 0.05);
    const maxT9BarrelVol = Math.max(...t9TurretParts.map((p) => p.sx * p.sy * p.sz));
    const rookieTurretParts = rookieGeom.parts.filter((p) => Math.abs(angleDiff(p.angle, Math.PI / 2)) < 0.05);
    const maxRookieTurretVol = Math.max(...rookieTurretParts.map((p) => p.sx * p.sy * p.sz));
    assert.ok(
      maxT9BarrelVol > maxRookieTurretVol,
      `Tank 9 large cannon/turret volume (${maxT9BarrelVol.toFixed(3)}) must exceed Rookie (${maxRookieTurretVol.toFixed(3)})`
    );
  });
});
