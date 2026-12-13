'use strict';

const { describe, it, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { createVmHarness } = require('./helpers/vm_harness');
const { MockNetworkHub } = require('./helpers/net_mock');
const { ensureServer } = require('./helpers/server_manager');
const { launchBrowser } = require('./helpers/cdp_harness');

const activeHarnesses = [];
const activeHubs = [];

function makeHarness(opts = {}) {
  const h = createVmHarness({ seed: 2468, ...opts });
  activeHarnesses.push(h);
  return h;
}

function getTanks5to9(h) {
  const newTanks = h.getNewTanks();
  assert.ok(newTanks.length >= 5, `Expected at least 5 new tanks (Tanks 5-9) in TANKS.slice(4), found ${newTanks.length}`);
  return {
    t5: newTanks[0],
    t6: newTanks[1],
    t7: newTanks[2],
    t8: newTanks[3],
    t9: newTanks[4],
    all: newTanks.slice(0, 5)
  };
}

function approxEq(actual, expected, tol = 1e-4, msg = '') {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${msg ? msg + ': ' : ''}expected ${actual} to be within ${tol} of ${expected}`
  );
}

function normAngleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function plain(v) {
  return JSON.parse(JSON.stringify(v));
}

function stepInput(h, totalSec, dt, inputOrFn) {
  return h.stepSim(totalSec, dt, (elapsed, stepIdx, s) => {
    const base = {
      moveX: 0,
      moveZ: 0,
      aimWorldX: s && s.player ? s.player.x + 5 : 5,
      aimWorldZ: s && s.player ? s.player.z : 0,
      aimActive: false,
      firing: false,
      fireJustPressed: false
    };
    const res = typeof inputOrFn === 'function' ? inputOrFn(elapsed, stepIdx, s) : inputOrFn;
    return Object.assign(base, res || {});
  });
}

function stepAndTrackBullets(h, totalSec, dt, inputOrFn) {
  const sim = h.sim;
  const spawned = [];
  const seen = new Set(sim.bullets);
  let elapsed = 0;
  let stepIdx = 0;
  let remaining = totalSec;

  while (remaining > 1e-9) {
    const stepDt = Math.min(dt, remaining);
    const inp = typeof inputOrFn === 'function' ? inputOrFn(elapsed, stepIdx, sim) : inputOrFn;
    stepInput(h, stepDt, stepDt, inp);
    for (const b of sim.bullets) {
      if (!seen.has(b)) {
        seen.add(b);
        spawned.push({ bullet: b, time: elapsed });
      }
    }
    remaining -= stepDt;
    elapsed += stepDt;
    stepIdx++;
  }
  return spawned;
}

function setupCoopPair({ hostTankIndex = 0, guestTankIndex = 0, mapId = 'grand_plains' } = {}) {
  const hub = new MockNetworkHub({ autoFlush: false });
  activeHubs.push(hub);
  const host = makeHarness({ networkHub: hub, seed: 111 });
  const guest = makeHarness({ networkHub: hub, seed: 222 });

  const hostTank = host.Data.TANKS[hostTankIndex] || host.Data.TANKS[0];
  const guestTank = guest.Data.TANKS[guestTankIndex] || guest.Data.TANKS[0];
  host.equipTank(hostTank, { coins: 0 });
  guest.equipTank(guestTank, { coins: 0 });

  let roomCode = null;
  host.net.hostSquad('coop', (code) => { roomCode = code; });
  hub.flush();
  assert.ok(roomCode);
  if (mapId) host.net.updatePartySettings('coop', mapId);

  let joined = false;
  guest.net.joinSquad(roomCode, () => { joined = true; });
  hub.flush();
  assert.equal(joined, true);
  guest.net.setReady(true);
  hub.flush();
  host.net.launchBattle();
  hub.flush();

  return { hub, host, guest };
}

function setupCoopTrio({ mapId = 'grand_plains' } = {}) {
  const hub = new MockNetworkHub({ autoFlush: false });
  activeHubs.push(hub);
  const host = makeHarness({ networkHub: hub, seed: 501 });
  const guestA = makeHarness({ networkHub: hub, seed: 502 });
  const guestB = makeHarness({ networkHub: hub, seed: 503 });

  let roomCode = null;
  host.net.hostSquad('coop', (code) => { roomCode = code; });
  hub.flush();
  if (mapId) host.net.updatePartySettings('coop', mapId);

  guestA.net.joinSquad(roomCode);
  guestB.net.joinSquad(roomCode);
  hub.flush();
  guestA.net.setReady(true);
  guestB.net.setReady(true);
  hub.flush();
  host.net.launchBattle();
  hub.flush();

  return { hub, host, guestA, guestB };
}

function setupDuelPair({ hostTankIndex = 0, guestTankIndex = 0, mapId = 'grand_plains' } = {}) {
  const hub = new MockNetworkHub({ autoFlush: false });
  activeHubs.push(hub);
  const host = makeHarness({ networkHub: hub, seed: 333 });
  const guest = makeHarness({ networkHub: hub, seed: 444 });

  const hostTank = host.Data.TANKS[hostTankIndex] || host.Data.TANKS[0];
  const guestTank = guest.Data.TANKS[guestTankIndex] || guest.Data.TANKS[0];
  host.equipTank(hostTank, { coins: 0 });
  guest.equipTank(guestTank, { coins: 0 });

  let roomCode = null;
  host.net.hostSquad('duel', (code) => { roomCode = code; });
  hub.flush();
  if (mapId) host.net.updatePartySettings('duel', mapId);

  guest.net.joinSquad(roomCode);
  hub.flush();
  guest.net.setReady(true);
  hub.flush();
  host.net.launchBattle();
  hub.flush();

  return { hub, host, guest };
}

function bfsReachable(grid, startCol, startRow) {
  const rows = grid.length;
  const cols = grid[0].length;
  const visited = Array.from({ length: rows }, () => new Uint8Array(cols));
  if (startRow < 0 || startRow >= rows || startCol < 0 || startCol >= cols) return visited;
  const q = [[startRow, startCol]];
  visited[startRow][startCol] = 1;
  let head = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (head < q.length) {
    const [r, c] = q[head++];
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || visited[nr][nc]) continue;
      const t = grid[nr][nc].type;
      if (t === 'empty' || t === 'brick' || t === 'crate' || t === 'gate') {
        visited[nr][nc] = 1;
        q.push([nr, nc]);
      }
    }
  }
  return visited;
}

afterEach(() => {
  while (activeHarnesses.length > 0) {
    const h = activeHarnesses.pop();
    try { h.dispose(); } catch (_) {}
  }
  while (activeHubs.length > 0) {
    const hub = activeHubs.pop();
    try { hub.reset(); } catch (_) {}
  }
});

// ============================================================================
// F1: Tanks 5-9 Data & Progression — Boundaries
// ============================================================================
describe('Tier 2 — F1: Tanks 5-9 Data & Progression Boundaries', () => {
  it('F1-T2-01: Insufficient coins (cost - 1) blocks buyPreviewTank and disables #btn-buy-tank', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const G = h.Game;
    for (const t of all) {
      G.saveData.coins = t.cost - 1;
      G.previewTankId = t.id;
      G.renderHangarUI();
      assert.equal(h.document.getElementById('btn-buy-tank').disabled, true);
      G.buyPreviewTank();
      assert.equal(G.saveData.unlockedTanks.includes(t.id), false);
      assert.equal(G.saveData.coins, t.cost - 1);
    }
  });

  it('F1-T2-02: Double-purchase idempotency deducts cost only once', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    const G = h.Game;
    G.saveData.coins = t5.cost * 3;
    G.previewTankId = t5.id;
    G.buyPreviewTank();
    const coinsAfterFirst = G.saveData.coins;
    G.buyPreviewTank();
    assert.equal(G.saveData.coins, coinsAfterFirst, 'Second buyPreviewTank on unlocked tank must not deduct again');
    assert.equal(G.saveData.unlockedTanks.filter((id) => id === t5.id).length, 1);
  });

  it('F1-T2-03: Exact boundary coins === t.cost unlocks tank and leaves coins === 0', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    const G = h.Game;
    G.saveData.coins = t9.cost;
    G.previewTankId = t9.id;
    G.renderHangarUI();
    assert.equal(h.document.getElementById('btn-buy-tank').disabled, false);
    G.buyPreviewTank();
    assert.equal(G.saveData.coins, 0);
    assert.ok(G.saveData.unlockedTanks.includes(t9.id));
    assert.equal(G.saveData.selectedTank, t9.id);
  });

  it('F1-T2-04: Previewing a locked tank in Hangar does NOT overwrite selectedTank', () => {
    const h = makeHarness();
    const { t6, t7 } = getTanks5to9(h);
    const G = h.Game;
    G.saveData.coins = 0;
    G.renderHangarUI();

    const roster = h.document.getElementById('tank-roster');
    const t6Idx = h.Data.TANKS.findIndex((t) => t.id === t6.id);
    const t7Idx = h.Data.TANKS.findIndex((t) => t.id === t7.id);
    roster.children[t6Idx].click();
    assert.equal(G.previewTankId, t6.id);
    assert.equal(G.saveData.selectedTank, 'rookie', 'Locked preview click must not equip locked tank');

    roster.children[t7Idx].click();
    assert.equal(G.previewTankId, t7.id);
    assert.equal(G.saveData.selectedTank, 'rookie');
  });

  it('F1-T2-05: Upgrade tiers 0..5 on Tanks 5-9 scale HP, damage, fireRate, and speed monotonically without NaN/Infinity', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    for (const t of all) {
      let prev = { hp: -1, damage: -1, fireRate: -1, speed: -1 };
      for (let lvl = 0; lvl <= 5; lvl++) {
        h.equipTank(t, { upgrades: { hp: lvl, damage: lvl, fireRate: lvl, speed: lvl } });
        const s = h.Game.getTankComputedStats(t.id);
        for (const k of ['hp', 'damage', 'fireRate', 'speed']) {
          assert.ok(Number.isFinite(s[k]) && s[k] > 0, `${t.id} ${k} at tier ${lvl} invalid: ${s[k]}`);
          assert.ok(s[k] > prev[k], `${t.id} ${k} at tier ${lvl} (${s[k]}) must strictly exceed (${prev[k]})`);
          prev[k] = s[k];
        }
      }
    }
  });
});

// ============================================================================
// F2: Tanks 5-8 2x1 Blocky Hull & Mounts — Boundaries
// ============================================================================
describe('Tier 2 — F2: Tanks 5-8 2x1 Blocky Hull & Mounts Boundaries', () => {
  it('F2-T2-01: Tank 5 with bodyAngle=0, turretAngle=PI/2 keeps front MGs at 0 and rotates side missile mounts to PI/2', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    const g = h.captureTankGeometry(t5, { bodyAngle: 0, turretAngle: Math.PI / 2 });

    const frontMGs = g.boxes.filter((b) => b.wx > 0.30 && b.wy < 0.38 && Math.abs(b.wz) < 0.20);
    const sideMissileTurrets = g.boxes.filter((b) => b.wy >= 0.42 && Math.abs(b.wz) > 0.22);
    assert.ok(frontMGs.length >= 2, 'Front MGs must exist');
    assert.ok(sideMissileTurrets.length >= 4, 'Side turreted missile boxes must exist');

    for (const mg of frontMGs) {
      assert.ok(Math.abs(normAngleDiff(mg.angle, 0)) < 1e-4, 'Front MGs must stay fixed to bodyAngle=0');
    }
    for (const pod of sideMissileTurrets) {
      assert.ok(Math.abs(normAngleDiff(pod.angle, Math.PI / 2)) < 1e-4, 'Side missile turrets must rotate to turretAngle=PI/2');
    }
  });

  it('F2-T2-02: Tanks 6 and 8 with bodyAngle=0, turretAngle=PI/2 keep side weapon mounts fixed at bodyAngle=0', () => {
    const h = makeHarness();
    const { t6, t8 } = getTanks5to9(h);
    for (const t of [t6, t8]) {
      const g = h.captureTankGeometry(t, { bodyAngle: 0, turretAngle: Math.PI / 2 });
      const sideMounts = g.boxes.filter((b) => Math.abs(b.wz) > 0.22 && b.wy >= 0.20);
      assert.ok(sideMounts.length >= 4, `${t.id} must have side weapon mounts`);
      for (const box of g.boxes) {
        assert.ok(Math.abs(normAngleDiff(box.angle, 0)) < 1e-4, `${t.id} box must remain fixed at bodyAngle=0, got ${box.angle}`);
      }
    }
  });

  it('F2-T2-03: Non-unit scales (0.5 and 1.35) scale Tanks 5-8 box dimensions proportionally without NaN', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8 } = getTanks5to9(h);
    for (const t of [t5, t6, t7, t8]) {
      const g1 = h.captureTankGeometry(t, { scale: 1.0 });
      const gHalf = h.captureTankGeometry(t, { scale: 0.5 });
      const gPed = h.captureTankGeometry(t, { scale: 1.35 });
      assert.equal(g1.boxes.length, gHalf.boxes.length);
      assert.equal(g1.boxes.length, gPed.boxes.length);
      for (let i = 0; i < g1.boxes.length; i++) {
        approxEq(gHalf.boxes[i].sx, g1.boxes[i].sx * 0.5, 1e-4);
        approxEq(gPed.boxes[i].sx, g1.boxes[i].sx * 1.35, 1e-4);
        assert.ok(Number.isFinite(gPed.boxes[i].wx) && Number.isFinite(gPed.boxes[i].wz));
      }
    }
  });

  it('F2-T2-04: flash > 0 renders hit-flash white emissive and shield > 0 draws translucent cyan forcefield on Tanks 5-8', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8 } = getTanks5to9(h);
    for (const t of [t5, t6, t7, t8]) {
      const gFlash = h.captureTankGeometry(t, { flash: 0.1, shield: 3.0 });
      const shieldBox = gFlash.boxes.find((b) => String(b.colorHex).toLowerCase() === '#33f0ff' && b.alpha < 0.5);
      assert.ok(shieldBox, `${t.id} must draw translucent cyan shield box when shield > 0`);
      const whiteArmor = gFlash.boxes.filter((b) => (b.texName === 'armor' || b.texName === 'camo') && String(b.colorHex).toLowerCase() === '#ffffff' && b.emissive > 0);
      assert.ok(whiteArmor.length >= 4, `${t.id} armor boxes must flash white emissive when flash > 0`);
    }
  });

  it('F2-T2-05: recoil = 1.0 shifts Tank 5-8 weapon barrels backward (-X) without negative dimensions', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8 } = getTanks5to9(h);
    for (const t of [t5, t6, t7, t8]) {
      const g0 = h.captureTankGeometry(t, { bodyAngle: 0, turretAngle: 0, recoil: 0 });
      const g1 = h.captureTankGeometry(t, { bodyAngle: 0, turretAngle: 0, recoil: 1.0 });
      const maxX0 = Math.max(...g0.boxes.map((b) => b.wx));
      const maxX1 = Math.max(...g1.boxes.map((b) => b.wx));
      for (const b of g1.boxes) {
        assert.ok(b.sx > 0 && b.sy > 0 && b.sz > 0);
      }
      if (t !== t5) {
        // t6, t7, t8 recoil shifts their forward-most weapon elements backward; t5 missile pod shifts backward
        const sumX0 = g0.boxes.reduce((s, b) => s + b.wx, 0);
        const sumX1 = g1.boxes.reduce((s, b) => s + b.wx, 0);
        assert.ok(sumX1 < sumX0 || maxX1 <= maxX0, `${t.id} recoil=1.0 should shift weapon elements backward`);
      } else {
        const sumX0 = g0.boxes.reduce((s, b) => s + b.wx, 0);
        const sumX1 = g1.boxes.reduce((s, b) => s + b.wx, 0);
        assert.ok(sumX1 < sumX0, 'Tank 5 recoil=1.0 should shift missile pods backward');
      }
    }
  });
});

// ============================================================================
// F3: Tank 9 Large-Cannon Model — Boundaries
// ============================================================================
describe('Tier 2 — F3: Tank 9 Large-Cannon Model Boundaries', () => {
  it('F3-T2-01: recoil = 1.0 retracts Tank 9 large cannon barrel along turret -X cleanly', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    const g0 = h.captureTankGeometry(t9, { bodyAngle: 0, turretAngle: 0, recoil: 0 });
    const g1 = h.captureTankGeometry(t9, { bodyAngle: 0, turretAngle: 0, recoil: 1.0 });

    const maxX0 = Math.max(...g0.boxes.filter((b) => b.wy > 0.42).map((b) => b.wx));
    const maxX1 = Math.max(...g1.boxes.filter((b) => b.wy > 0.42).map((b) => b.wx));
    assert.ok(maxX1 < maxX0 - 0.10, `Tank 9 barrel must retract along -X (0=${maxX0}, 1=${maxX1})`);
    for (const b of g1.boxes) assert.ok(b.sx > 0 && b.sy > 0 && b.sz > 0);
  });

  it('F3-T2-02: Tank 9 scale=1.35 vs scale=1.0 maintains exact 1.35x linear dimension ratio', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    const g1 = h.captureTankGeometry(t9, { scale: 1.0 });
    const gPed = h.captureTankGeometry(t9, { scale: 1.35 });
    assert.equal(g1.boxes.length, gPed.boxes.length);
    for (let i = 0; i < g1.boxes.length; i++) {
      approxEq(gPed.boxes[i].sx, g1.boxes[i].sx * 1.35, 1e-4);
      approxEq(gPed.boxes[i].sy, g1.boxes[i].sy * 1.35, 1e-4);
      approxEq(gPed.boxes[i].sz, g1.boxes[i].sz * 1.35, 1e-4);
    }
  });

  it('F3-T2-03: Tank 9 flash > 0 and shield > 0 render white emissive armor and cyan forcefield overlay', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    const g = h.captureTankGeometry(t9, { flash: 0.1, shield: 2.0 });
    assert.ok(g.boxes.some((b) => String(b.colorHex).toLowerCase() === '#33f0ff' && b.alpha < 0.5));
    assert.ok(g.boxes.some((b) => (b.texName === 'armor' || b.texName === 'camo') && String(b.colorHex).toLowerCase() === '#ffffff' && b.emissive > 0));
  });

  it('F3-T2-04: Rapid turretAngle sweep 0..2*PI produces finite bounded coordinates at every step', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const g = h.captureTankGeometry(t9, { bodyAngle: 0, turretAngle: ang });
      for (const b of g.boxes) {
        assert.ok(Number.isFinite(b.wx) && Math.abs(b.wx) < 5);
        assert.ok(Number.isFinite(b.wy) && Math.abs(b.wy) < 5);
        assert.ok(Number.isFinite(b.wz) && Math.abs(b.wz) < 5);
      }
    }
  });

  it('F3-T2-05: Switching previewTankId across Tank 9 and Tanks 5-8 in Hangar leaves no leaked Renderer3D drawPart/drawQuad wrappers', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const R = h.Renderer3D;
    const origDrawPart = R.drawPart;
    const origDrawQuad = R.drawQuad;

    for (const t of all) {
      h.Game.previewTankId = t.id;
      h.Game.renderHangarUI();
      h.Game.renderHangar3D(0.016);
      assert.equal(R.drawPart, origDrawPart, 'drawPart wrapper must be restored after glPushTankOnPedestal');
      assert.equal(R.drawQuad, origDrawQuad, 'drawQuad wrapper must be restored after glPushTankOnPedestal');
    }
  });
});

// ============================================================================
// F4: Hangar 3D Preview & Dual-Weapon UI — Boundaries
// ============================================================================
describe('Tier 2 — F4: Hangar 3D Preview & Dual-Weapon UI Boundaries', () => {
  it('F4-T2-01: Maxed upgrade (tier 5) displays MAX and disables button; clicking does not exceed tier 5 or deduct coins', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.equipTank(t5, { coins: 5000, upgrades: { hp: 5, damage: 5, fireRate: 5, speed: 5 } });

    const upList = h.document.getElementById('upgrade-list');
    for (const row of upList.children) {
      const btn = row.querySelector('button');
      assert.equal(btn.disabled, true, 'Maxed upgrade button must be disabled');
      assert.ok(btn.textContent.includes('MAX'));
      btn.click();
    }
    assert.equal(h.Game.saveData.coins, 5000);
    assert.equal(h.Game.saveData.upgrades[t5.id].hp, 5);
  });

  it('F4-T2-02: Previewing locked Tanks 5-9 disables all 4 upgrade buttons and hides #play-buttons-row', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    h.Game.saveData.coins = 99999;

    for (const t of all) {
      h.Game.previewTankId = t.id;
      h.Game.renderHangarUI();
      assert.equal(h.document.getElementById('play-buttons-row').style.display, 'none');
      const upList = h.document.getElementById('upgrade-list');
      for (const row of upList.children) {
        assert.equal(row.querySelector('button').disabled, true, `${t.id} locked upgrade button must be disabled`);
      }
    }
  });

  it('F4-T2-03: Tank 5 Firepower upgrade increases BOTH primary MG damage (>1.4) and secondary missile damage (>112)', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.equipTank(t5, { coins: 2000 });
    const s0 = h.Game.getTankComputedStats(t5.id);
    approxEq(s0.damage, 1.4, 1e-6);
    approxEq(s0.secondaryDamage, 112, 1e-6);

    const dmgBtn = h.document.getElementById('upgrade-list').children[1].querySelector('button');
    dmgBtn.click();

    const s1 = h.Game.getTankComputedStats(t5.id);
    assert.ok(s1.damage > 1.4, `Primary MG damage (${s1.damage}) must increase > 1.4`);
    assert.ok(s1.secondaryDamage > 112, `Secondary missile damage (${s1.secondaryDamage}) must increase > 112`);
  });

  it('F4-T2-04: Tank 5 Firing Rate upgrade updates displayed rate cleanly without NaN or division errors', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.equipTank(t5, { coins: 2000 });
    const rateBtn = h.document.getElementById('upgrade-list').children[2].querySelector('button');
    rateBtn.click();

    const rateRowText = h.document.getElementById('upgrade-list').children[2].textContent;
    const specsText = h.document.getElementById('preview-tank-specs').textContent;
    assert.ok(!rateRowText.includes('NaN') && !specsText.includes('NaN'));
    assert.ok(!rateRowText.includes('Infinity') && !specsText.includes('Infinity'));
  });

  it('F4-T2-05: Fixed-hull tanks (t6, t8) on Hangar pedestal do not rotate non-turreted side weapons independently of hull', () => {
    const h = makeHarness();
    const { t6, t8 } = getTanks5to9(h);
    const R = h.Renderer3D;

    for (const t of [t6, t8]) {
      h.Game.previewTankId = t.id;
      const calls = [];
      const orig = R.drawTank;
      R.drawTank = function (opts) {
        calls.push(opts);
        return orig.apply(this, arguments);
      };
      try {
        h.Game.renderHangar3D(0.75);
      } finally {
        R.drawTank = orig;
      }
      assert.equal(calls.length, 1);
      approxEq(calls[0].turretAngle, calls[0].bodyAngle, 1e-5, `${t.id} fixed hull on pedestal must keep turretAngle === bodyAngle`);
    }
  });
});

// ============================================================================
// F5: Tank 5 Dual Weapon Mechanics — Boundaries
// ============================================================================
describe('Tier 2 — F5: Tank 5 Dual Weapon Mechanics Boundaries', () => {
  it('F5-T2-01: Releasing fire at t=0.10s stops subsequent MG cycles while completing staggered missile #2 cleanly', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t5, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    const burst = stepAndTrackBullets(h, 0.10, 1 / 60, (_t, idx) => ({
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: idx === 0
    }));
    const mgsBefore = burst.filter((s) => s.bullet.damage < 10).length;
    const mslBefore = burst.filter((s) => s.bullet.damage >= 100).length;
    assert.equal(mgsBefore, 2);
    assert.equal(mslBefore, 1);

    const after = stepAndTrackBullets(h, 0.40, 1 / 60, {
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false
    });
    const mgsAfter = after.filter((s) => s.bullet.damage < 10).length;
    const mslAfter = after.filter((s) => s.bullet.damage >= 100).length;
    assert.equal(mgsAfter, 0, 'Releasing fire must immediately stop MG cycles');
    assert.equal(mslAfter, 1, 'Staggered missile #2 from active volley should fire at 0.25s');
    assert.ok(!h.sim.pendingShots || h.sim.pendingShots.length === 0, 'No orphan pendingShots should remain');
  });

  it('F5-T2-02: Rapid tap-and-release cannot bypass 10/10 MG or 2/10 missile cooldowns', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t5, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 0.25, 1 / 60, (_t, idx) => ({
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true,
      firing: idx % 2 === 0, fireJustPressed: idx % 2 === 0
    }));
    const mgs = spawned.filter((s) => s.bullet.damage < 10);
    const msls = spawned.filter((s) => s.bullet.damage >= 100);
    assert.equal(mgs.length, 2, 'Rapid tapping within 0.25s cannot exceed 1 MG cycle (2 bullets)');
    assert.equal(msls.length, 1, 'Rapid tapping within 0.25s cannot trigger 2nd missile cycle');
  });

  it('F5-T2-03: Sustained 5.4s hold fires MGs ~5x more often than side missiles', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t5, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 5.4, 1 / 60, (_t, idx) => ({
      aimWorldX: 28, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: idx === 0
    }));
    const mgs = spawned.filter((s) => s.bullet.damage < 10);
    const msls = spawned.filter((s) => s.bullet.damage >= 100);
    assert.ok(mgs.length >= 36 && mgs.length <= 44, `Expected ~40 MG bullets in 5.4s, got ${mgs.length}`);
    assert.ok(msls.length >= 7 && msls.length <= 10, `Expected ~8 missiles in 5.4s, got ${msls.length}`);
    assert.ok(mgs.length >= msls.length * 4, 'MG fire cadence should be ~5x missile cadence');
  });

  it('F5-T2-04: Tank 5 side missiles fly straight toward cursor aim without homing curvature', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t5,
      cols: 31,
      rows: 17,
      playerPos: { x: 4.5, z: 8.5 },
      enemies: [{ code: '4', x: 10.5, z: 12.5, hp: 200, stationary: true }]
    });

    const spawned = stepAndTrackBullets(h, 0.05, 1 / 60, {
      aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    const msl = spawned.find((s) => s.bullet.damage >= 100).bullet;
    const initAngle = Math.atan2(msl.vz, msl.vx);
    h.stepSim(0.6, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: false });
    const laterAngle = Math.atan2(msl.vz, msl.vx);
    approxEq(laterAngle, initAngle, 1e-4, 'Tank 5 missiles must fly straight (zero homing)');
    assert.equal(h.sim.enemies[0].hp, 200, 'Off-axis enemy must not be curved into by Tank 5 missile');
  });

  it('F5-T2-05: Moving while firing rotates bodyAngle and redirects front MGs while side missiles follow turretAngle', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t5, cols: 31, rows: 17, playerPos: { x: 12.5, z: 4.5 } });
    h.sim.player.bodyAngle = 0;
    h.sim.player.turretAngle = 0;

    // Move +Z for 0.6s while aiming +X
    const spawned = stepAndTrackBullets(h, 0.60, 1 / 60, (_t, idx) => ({
      moveX: 0, moveZ: 1, aimWorldX: 25, aimWorldZ: 4.5, aimActive: true,
      firing: true, fireJustPressed: idx === 0
    }));
    const lateMgs = spawned.filter((s) => s.bullet.damage < 10 && s.time >= 0.45);
    assert.ok(lateMgs.length >= 2);
    for (const m of lateMgs) {
      assert.ok(m.bullet.vz > 1, 'Front MG must rotate with hull bodyAngle toward +Z movement');
    }
  });
});

// ============================================================================
// F6: Tank 6 Side Artillery Mechanics — Boundaries
// ============================================================================
describe('Tier 2 — F6: Tank 6 Side Artillery Mechanics Boundaries', () => {
  it('F6-T2-01: Aiming cursor 180 degrees behind stationary Tank 6 still fires strictly forward along bodyAngle', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t6, cols: 31, rows: 17, playerPos: { x: 15.5, z: 8.5 } });
    h.sim.player.bodyAngle = 0;

    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 3.5, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.equal(spawned.length, 10);
    for (const s of spawned) {
      assert.ok(s.bullet.vx > 0, 'Must never fire backward when cursor is behind tank');
    }
  });

  it('F6-T2-02: Turning Tank 6 hull 90 degrees redirects subsequent side artillery volleys to +Z', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t6, cols: 31, rows: 17, playerPos: { x: 15.5, z: 4.5 } });
    h.sim.player.bodyAngle = 0;

    h.stepSim(0.6, 1 / 60, { moveX: 0, moveZ: 1, firing: false });
    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      moveX: 0, moveZ: 1, aimWorldX: 25, aimWorldZ: 4.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.equal(spawned.length, 10);
    for (const s of spawned) {
      assert.ok(s.bullet.vz > 1, 'Volley must follow rotated hull (+Z)');
    }
  });

  it('F6-T2-03: Tank 6 spread projectiles hitting a brick wall (60 HP) deal 14 dmg each (5 hits destroy brick)', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t6,
      cols: 21,
      rows: 15,
      playerPos: { x: 5.5, z: 7.5 },
      walls: [{ c: 7, r: 7, type: 'brick' }]
    });
    h.sim.player.bodyAngle = 0;
    const brickBefore = h.sim.getTile(7, 7);
    assert.equal(brickBefore.type, 'brick');
    assert.equal(brickBefore.hp, 60);

    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 10, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true });
    h.stepSim(0.35, 1 / 60, { firing: false });
    const brickAfter = h.sim.getTile(7, 7);
    assert.ok(
      brickAfter.type === 'empty' || brickAfter.hp % 14 === 60 % 14 || (60 - brickAfter.hp) % 14 === 0,
      `Brick wall HP (${brickAfter.hp}, type=${brickAfter.type}) must drop in increments of 14`
    );
  });

  it('F6-T2-04: Clicking repeatedly at 0.1s intervals cannot fire Tank 6 before 1/1.11s cooldown expires', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t6, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 0.85, 1 / 60, (_t, idx) => ({
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true,
      firing: idx % 6 === 0, fireJustPressed: idx % 6 === 0
    }));
    assert.equal(spawned.length, 10, 'Cooldown must prevent 2nd volley before ~0.901s');
  });

  it('F6-T2-05: Firing Tank 6 flush against an adjacent wall produces zero NaN positions or errors', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t6,
      cols: 21,
      rows: 15,
      playerPos: { x: 2.5, z: 7.5 },
      walls: [{ c: 3, r: 7, type: 'steel' }]
    });
    h.sim.player.x = 2.63;
    h.sim.player.bodyAngle = 0;

    assert.doesNotThrow(() => {
      stepInput(h, 0.3, 1 / 60, (_t, idx) => ({
        aimWorldX: 10, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: idx === 0
      }));
    });
    for (const b of h.sim.bullets) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.z));
    }
  });
});

// ============================================================================
// F7: Tank 7 Quad Tracking Missiles — Boundaries
// ============================================================================
describe('Tier 2 — F7: Tank 7 Quad Tracking Missiles Boundaries', () => {
  it('F7-T2-01: With zero valid targets on map, Tank 7 missiles fly straight along launch direction with finite velocities', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t7, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 0.50, 1 / 60, (_t, idx) => ({
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: idx === 0, fireJustPressed: idx === 0
    }));
    assert.equal(spawned.length, 4);
    for (const s of spawned) {
      assert.ok(Number.isFinite(s.bullet.vx) && Number.isFinite(s.bullet.vz));
      assert.ok(s.bullet.vx > 1 && Math.abs(s.bullet.vz) < 1.0);
    }
  });

  it('F7-T2-02: Target dying mid-flight does not throw and missiles either re-acquire next living enemy or continue cleanly', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t7,
      cols: 31,
      rows: 17,
      playerPos: { x: 4.5, z: 8.5 },
      enemies: [
        { code: '1', x: 10.5, z: 8.5, hp: 50, stationary: true },
        { code: '4', x: 15.5, z: 11.5, hp: 200, stationary: true }
      ]
    });

    stepInput(h, 0.20, 1 / 60, (_t, idx) => ({
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: idx === 0, fireJustPressed: idx === 0
    }));
    h.sim.damageTank(h.sim.enemies[0], 100); // kill primary target mid-flight
    assert.doesNotThrow(() => {
      stepInput(h, 1.5, 1 / 60, { aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: false });
    });
    for (const b of h.sim.bullets) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.z));
    }
  });

  it('F7-T2-03: Shooter exclusion in 1v1 Duel prevents remote Tank 7 missiles from homing back onto shooter', () => {
    const { hub, host, guest } = setupDuelPair({ hostTankIndex: 6, guestTankIndex: 0 }); // Tank 7 on Host

    // Position opponent far away and test that host's own missiles on Guest sim never curve onto Host's remote tank
    const hostOnGuest = guest.sim.remotePlayers.get('host');
    assert.ok(hostOnGuest);
    hostOnGuest.x = 5.5;
    hostOnGuest.z = 8.5;
    guest.sim.player.x = 22.5;
    guest.sim.player.z = 8.5;
    const hostHpBefore = hostOnGuest.hp;

    host.sim.player.x = 5.5;
    host.sim.player.z = 8.5;
    host.stepSim(1 / 60, 1 / 60, {
      aimWorldX: 15.5, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    hub.flush();
    guest.stepSim(0.8, 1 / 60, {});

    assert.equal(hostOnGuest.hp, hostHpBefore, 'Remote Tank 7 missiles must exclude shooter from homing/hit targets');
  });

  it('F7-T2-04: Enemy behind indestructible steel wall blocks homing missiles normally without tunneling', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t7,
      cols: 25,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      walls: [
        { c: 8, r: 5, type: 'steel' },
        { c: 8, r: 6, type: 'steel' },
        { c: 8, r: 7, type: 'steel' },
        { c: 8, r: 8, type: 'steel' },
        { c: 8, r: 9, type: 'steel' }
      ],
      enemies: [{ code: '4', x: 10.5, z: 7.5, hp: 160, stationary: true }]
    });

    stepInput(h, 1.2, 1 / 60, (_t, idx) => ({
      aimWorldX: 10.5, aimWorldZ: 7.5, aimActive: true, firing: idx === 0, fireJustPressed: idx === 0
    }));
    assert.equal(h.sim.enemies[0].hp, 160, 'Steel wall must block direct missiles without wall-tunneling');
  });

  it('F7-T2-05: Staggered pendingShots clear cleanly on loadMap() so aborted match missiles do not spawn in next match', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t7, cols: 25, rows: 15, playerPos: { x: 4.5, z: 7.5 } });

    h.stepSim(1 / 60, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true
    });
    // Immediately restart/load new map before remaining staggered missiles spawn
    h.spawnTestArena({ tank: h.Data.TANKS[0], cols: 25, rows: 15, playerPos: { x: 4.5, z: 7.5 } });
    const leaked = stepAndTrackBullets(h, 0.5, 1 / 60, { firing: false });
    assert.equal(leaked.length, 0, 'Pending staggered shots must clear on loadMap/restart');
  });
});

// ============================================================================
// F8: Tank 8 Side Large Machine Guns — Boundaries
// ============================================================================
describe('Tier 2 — F8: Tank 8 Side Large Machine Guns Boundaries', () => {
  it('F8-T2-01: Holding fire across 5.4s yields steady ~3.70/s cadence without drift or double-firing', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t8, cols: 31, rows: 17, playerPos: { x: 3.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 5.4, 1 / 60, (_t, idx) => ({
      aimWorldX: 28, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: idx === 0
    }));
    assert.ok(spawned.length >= 38 && spawned.length <= 42, `Expected ~40 bullets in 5.4s (20 cycles x 2), got ${spawned.length}`);
  });

  it('F8-T2-02: Turning Tank 8 hull 180 degrees rotates side MG spawn offsets and fire direction', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t8, cols: 31, rows: 17, playerPos: { x: 15.5, z: 8.5 } });
    h.sim.player.bodyAngle = Math.PI;

    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.equal(spawned.length, 2);
    for (const s of spawned) {
      assert.ok(s.bullet.vx < -1, 'Bullets must fire along bodyAngle=PI (-X) even when cursor is +X');
    }
  });

  it('F8-T2-03: Rapid click-spam cannot exceed 10/10 (3.70/s) Tank 8 fire rate cap', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t8, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 0.25, 1 / 60, (_t, idx) => ({
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true,
      firing: idx % 2 === 0, fireJustPressed: idx % 2 === 0
    }));
    assert.equal(spawned.length, 2, 'Cannot fire second burst before ~0.270s cooldown');
  });

  it('F8-T2-04: Firing Tank 8 flush against a nearby wall does not crash or leak NaN coordinates', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t8,
      cols: 21,
      rows: 15,
      playerPos: { x: 2.5, z: 7.5 },
      walls: [{ c: 3, r: 7, type: 'steel' }]
    });
    h.sim.player.x = 2.63;
    h.sim.player.bodyAngle = 0;

    assert.doesNotThrow(() => {
      stepInput(h, 0.4, 1 / 60, (_t, idx) => ({
        aimWorldX: 15, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: idx === 0
      }));
    });
    for (const b of h.sim.bullets) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.z));
    }
  });

  it('F8-T2-05: Tank 8 2.8 damage is preserved without rounding to 3 (10 hits on 100 HP leaves 72, not 70)', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t8,
      cols: 25,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      enemies: [{ code: '4', x: 7.5, z: 7.5, hp: 100, stationary: true }]
    });
    const enemy = h.sim.enemies[0];
    const dmg = h.Game.getTankComputedStats(t8.id).damage;
    approxEq(dmg, 2.8, 1e-6);
    for (let i = 0; i < 10; i++) {
      h.sim.damageTank(enemy, dmg);
    }
    approxEq(enemy.hp, 72, 1e-4, '10 hits of 2.8 on 100 HP must leave exact 72 HP, not 70');
  });
});

// ============================================================================
// F9: Tank 9 Detonator Cannon — Boundaries
// ============================================================================
describe('Tier 2 — F9: Tank 9 Detonator Cannon Boundaries', () => {
  it('F9-T2-01: Game.gatherInput emits fireJustPressed=true ONLY on frame 1 of sustained mouseDown hold', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.equipTank(t9);
    h.Game.startSurvival();
    h.Game.mouseMoved = true;
    h.Game.mouseX = 900;
    h.Game.mouseY = 360;
    h.Game.mouseDown = true;

    const f1 = h.Game.gatherInput();
    assert.equal(f1.firing, true);
    assert.equal(f1.fireJustPressed, true, 'Frame 1 rising edge must have fireJustPressed=true');

    for (let i = 2; i <= 10; i++) {
      const fi = h.Game.gatherInput();
      assert.equal(fi.firing, true);
      assert.equal(fi.fireJustPressed, false, `Held frame ${i} must have fireJustPressed=false`);
    }
  });

  it('F9-T2-02: Releasing mouseDown then pressing again produces a fresh fireJustPressed=true rising edge', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.equipTank(t9);
    h.Game.startSurvival();
    h.Game.mouseMoved = true;
    h.Game.mouseDown = true;
    assert.equal(h.Game.gatherInput().fireJustPressed, true);
    assert.equal(h.Game.gatherInput().fireJustPressed, false);

    h.Game.mouseDown = false;
    const rel = h.Game.gatherInput();
    assert.equal(rel.firing, false);
    assert.equal(rel.fireJustPressed, false);

    h.Game.mouseDown = true;
    const rePress = h.Game.gatherInput();
    assert.equal(rePress.firing, true);
    assert.equal(rePress.fireJustPressed, true, 'Second press after release must emit fresh rising edge');
  });

  it('F9-T2-03: Tank 9 projectile life >= 4.5s traverses open 31x17 arena and clears gate if expired', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t9, cols: 31, rows: 17, playerPos: { x: 2.5, z: 8.5 } });

    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 28, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1);
    assert.ok(h.sim.bullets[0].life >= 4.5, `Tank 9 shot life (${h.sim.bullets[0].life}) must be >= 4.5s for large open maps`);

    // Step across open arena until it hits far wall or expires
    h.stepSim(5.5, 1 / 60, { aimWorldX: 28, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false });
    assert.equal(h.sim.bullets.length, 0);

    // Gate must be unlocked for next shot (wait past cooldown, then send 1-frame rising edge)
    h.stepSim(0.45, 1 / 60, { aimWorldX: 28, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false });
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 28, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1, 'Gate must unlock after projectile hits wall or expires');
  });

  it('F9-T2-04: Command detonation destroys/damages nearby brick/crate tiles within AoE blast radius', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t9,
      cols: 25,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      walls: [
        { c: 9, r: 6, type: 'crate' },
        { c: 9, r: 8, type: 'brick' }
      ]
    });

    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 15, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true });
    const b = h.sim.bullets[0];
    for (let i = 0; i < 120 && b.x < 9.3; i++) {
      h.stepSim(1 / 60, 1 / 60, { aimWorldX: 15, aimWorldZ: 7.5, aimActive: true, firing: false, fireJustPressed: false });
    }
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 15, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true });

    assert.equal(h.sim.getTile(9, 6).type, 'empty', 'Crate within AoE must be destroyed by command detonation');
    assert.ok(h.sim.getTile(9, 8).type === 'empty' || h.sim.getTile(9, 8).hp < 60, 'Brick within AoE must take command detonation damage');
  });

  it('F9-T2-05: Rapid multi-click sequence respects gate & 7/10 cooldown cleanly', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t9, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    // Frame 1: fire
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1);

    // Frame 2: held (not edge) -> still 1 bullet
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: false });
    assert.equal(h.sim.bullets.length, 1);

    // Frame 3: 2nd edge -> detonates immediately
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 0);

    // Frame 4 (still < 0.386s cooldown): edge press must wait for 7/10 cooldown
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 0, 'Frame 4 within 0.386s cooldown must not fire yet');

    // After 0.40s total, next press fires
    h.stepSim(0.40, 1 / 60, { firing: false, fireJustPressed: false });
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1);
  });
});

// ============================================================================
// F10: Fractional Damage & Net Weapon Sync — Boundaries
// ============================================================================
describe('Tier 2 — F10: Fractional Damage & Net Weapon Sync Boundaries', () => {
  it('F10-T2-01: Sub-1.0 fractional damage (0.4) is NOT clamped to 1 by damageTank', () => {
    const h = makeHarness();
    h.spawnTestArena({ enemies: [{ code: '1', x: 10.5, z: 7.5, hp: 50, stationary: true }] });
    const e = h.sim.enemies[0];
    h.sim.damageTank(e, 0.4);
    approxEq(e.hp, 49.6, 1e-5, '0.4 damage must subtract exact 0.4 rather than clamping to 1');
  });

  it('F10-T2-02: Enemy with 0 < hp < 0.5 stays alive until next fractional hit kills it cleanly at hp=0', () => {
    const h = makeHarness();
    h.spawnTestArena({ enemies: [{ code: '1', x: 10.5, z: 7.5, hp: 1.6, stationary: true }] });
    const e = h.sim.enemies[0];
    h.sim.damageTank(e, 1.4);
    assert.equal(e.dead, false, 'Enemy at 0.2 HP must stay alive');
    approxEq(e.hp, 0.2, 1e-5);

    h.sim.damageTank(e, 1.4);
    assert.equal(e.dead, true, 'Final fractional hit must kill enemy');
    assert.equal(e.hp, 0, 'Enemy HP must clamp cleanly to 0');
  });

  it('F10-T2-03: Co-op Guest Tank 9 AoE explosion syncs damage to Host without double-applying or losing damage', () => {
    const { hub, host, guest } = setupCoopPair({ hostTankIndex: 0, guestTankIndex: 8 }); // Tank 9 on Guest
    host.sim.enemies = [];
    const hostEnemy = host.sim.spawnEnemy('4', 10.5, 8.5, 1.0);
    hostEnemy.hp = 200;
    hostEnemy.maxHp = 200;

    // Sync enemy to Guest
    host.stepSim(0.10, 1 / 60, {});
    hub.flush();
    assert.equal(guest.sim.enemies.length, 1);

    // Position Guest near enemy, sync tank_sync cleanly, then fire + detonate Tank 9 right on enemy
    guest.sim.player.x = 7.5;
    guest.sim.player.z = 8.5;
    guest.stepSim(1 / 60, 1 / 60, {});
    hub.flush();
    guest.stepSim(1 / 60, 1 / 60, { aimWorldX: 10.5, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    hub.flush();
    for (let i = 0; i < 60 && guest.sim.bullets.length > 0 && guest.sim.bullets[0].x < 10.0; i++) {
      guest.stepSim(1 / 60, 1 / 60, { aimWorldX: 10.5, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false });
    }
    if (guest.sim.bullets.length > 0) {
      guest.stepSim(1 / 60, 1 / 60, { aimWorldX: 10.5, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    }
    hub.flush();

    assert.ok(hostEnemy.hp < 200, 'Host enemy must receive Tank 9 AoE damage from Guest');
    assert.ok(hostEnemy.hp > 0, '200 HP enemy should not be double-damaged past lethal by single blast');
  });

  it('F10-T2-04: Tank 5 remote player fire packet with slot=primary vs slot=secondary fires only that weapon on peer', () => {
    const { hub, host, guest } = setupCoopPair({ hostTankIndex: 4, guestTankIndex: 0 }); // Tank 5 on Host
    host.sim.player.bodyAngle = 0;
    host.sim.player.turretAngle = Math.PI / 2;

    // Force only primary MG on Host by setting secondary cooldown high or checking emitted slot packets
    host.stepSim(1 / 60, 1 / 60, {
      aimWorldX: host.sim.player.x,
      aimWorldZ: host.sim.player.z + 6,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    const firePkts = hub.packetLog.filter((p) => p.type === 'fire');
    assert.ok(firePkts.some((p) => p.data.slot === 'primary'), 'Tank 5 MG burst must tag slot=primary');
    assert.ok(firePkts.some((p) => p.data.slot === 'secondary'), 'Tank 5 missile must tag slot=secondary');

    // Deliver only primary packet manually to Guest
    guest.sim.bullets = [];
    const primaryPkt = firePkts.find((p) => p.data.slot === 'primary').data;
    guest.sim.fireRemotePlayerWeapon(primaryPkt);
    assert.equal(guest.sim.bullets.length, 2, 'Primary slot must spawn only 2 MG bullets on remote peer');
    assert.ok(guest.sim.bullets.every((b) => b.damage < 10));

    guest.sim.bullets = [];
    const secPkt = firePkts.find((p) => p.data.slot === 'secondary').data;
    guest.sim.fireRemotePlayerWeapon(secPkt);
    assert.equal(guest.sim.bullets.length, 1, 'Secondary slot must spawn only 1 missile on remote peer');
    assert.ok(guest.sim.bullets[0].damage >= 100);
  });

  it('F10-T2-05: fire or detonate packet for disconnected or dead remotePlayer is ignored without crashing', () => {
    const h = makeHarness();
    h.spawnTestArena({ isCoop: true });
    assert.doesNotThrow(() => {
      h.sim.fireRemotePlayerWeapon({ id: 'missing_peer', bodyAngle: 0, turretAngle: 0, targetX: 5, targetZ: 5 });
      if (typeof h.sim.detonateRemoteTank9 === 'function') {
        h.sim.detonateRemoteTank9({ id: 'missing_peer' });
      }
      if (h.net && typeof h.net.handleGuestReceivedData === 'function') {
        h.net.handleGuestReceivedData({ type: 'detonate', id: 'missing_peer' });
      }
    });
  });
});

// ============================================================================
// F11: Bigger, More Open Maps Across Modes — Boundaries
// ============================================================================
describe('Tier 2 — F11: Bigger, More Open Maps Across Modes Boundaries', () => {
  it('F11-T2-01: Spawning every Tank 5-9 on Campaign, Survival, Duel, and Co-op maps allows cardinal movement without wall-trap', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const G = h.Game;

    for (const t of all) {
      h.equipTank(t);
      G.startSurvival();
      const sx = h.sim.player.x;
      const sz = h.sim.player.z;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      let movedCount = 0;
      for (const [mx, mz] of dirs) {
        h.sim.player.x = sx;
        h.sim.player.z = sz;
        h.stepSim(0.20, 1 / 60, { moveX: mx, moveZ: mz });
        if (Math.hypot(h.sim.player.x - sx, h.sim.player.z - sz) > 0.15) movedCount++;
      }
      assert.ok(movedCount >= 2, `${t.id} on SURVIVAL_MAP must not be spawn-trapped`);
    }
  });

  it('F11-T2-02: Boss waves (wave 5 & 10) on every MP_MAPS entry spawn boss on reachable open floor', () => {
    const h = makeHarness();
    for (const m of h.Data.MP_MAPS) {
      for (const waveNum of [5, 10]) {
        h.sim.loadMap(m.map, m.biome, true, false, true, m);
        h.sim.wave = waveNum;
        h.sim.enemies = [];
        h.sim.spawnSurvivalWave();
        const boss = h.sim.enemies.find((e) => e.isBoss);
        assert.ok(boss, `${m.id} wave ${waveNum} must spawn boss`);
        const tile = h.sim.getTile(Math.floor(boss.x), Math.floor(boss.z));
        assert.equal(tile.type, 'empty', `${m.id} wave ${waveNum} boss must stand on empty floor`);
        const vis = bfsReachable(h.sim.grid, Math.floor(h.sim.player.x), Math.floor(h.sim.player.z));
        assert.equal(vis[Math.floor(boss.z)][Math.floor(boss.x)], 1, `${m.id} wave ${waveNum} boss must be reachable`);
      }
    }
  });

  it('F11-T2-03: All mode launchers initialize sim.rows, sim.cols, and sim.player cleanly', () => {
    const h = makeHarness();
    const G = h.Game;
    G.startSurvival();
    assert.ok(h.sim.cols >= 21 && h.sim.rows >= 11 && h.sim.player);

    G.startDuelMatch(true);
    assert.ok(h.sim.cols >= 21 && h.sim.rows >= 11 && h.sim.player);

    G.startCoopMatch(true);
    assert.ok(h.sim.cols >= 21 && h.sim.rows >= 11 && h.sim.player);

    const bigMap = h.Data.MP_MAPS.find((m) => m.map[0].length >= 31);
    G.launchBattleFromParty({ mode: 'coop', mapId: bigMap.id, members: [{ id: 'host', name: 'Host' }] });
    assert.equal(h.sim.cols, bigMap.map[0].length);
    assert.equal(h.sim.rows, bigMap.map.length);
  });

  it('F11-T2-04: drawMinimap renders expanded >= 31x17 maps cleanly without throwing', () => {
    const h = makeHarness();
    const bigMap = h.Data.MP_MAPS.find((m) => m.map[0].length >= 31);
    h.Game.launchBattleFromParty({ mode: 'coop', mapId: bigMap.id, members: [{ id: 'host', name: 'Host' }] });
    assert.doesNotThrow(() => h.Game.drawMinimap());
  });

  it('F11-T2-05: renderBattlefield3D culls map edges (0,0) and (cols-1, rows-1) safely on expanded maps', () => {
    const h = makeHarness();
    const bigMap = h.Data.MP_MAPS.find((m) => m.map[0].length >= 31);
    h.Game.launchBattleFromParty({ mode: 'coop', mapId: bigMap.id, members: [{ id: 'host', name: 'Host' }] });
    for (const [cx, cz] of [[0, 0], [h.sim.cols - 1, h.sim.rows - 1], [15, 8]]) {
      h.Game.camX = cx;
      h.Game.camZ = cz;
      assert.doesNotThrow(() => h.Game.renderBattlefield3D(1.0));
    }
  });
});

// ============================================================================
// F12: Full Saved Progress Reset (incl. v2) — Boundaries
// ============================================================================
describe('Tier 2 — F12: Full Saved Progress Reset Boundaries', () => {
  it('F12-T2-01: Presence of both v2 AND v3 forces full wipe (no stale v3 bypass)', () => {
    const h = makeHarness({
      localStorageSeed: {
        block_tank_wars_save_v2: { coins: 1000, unlockedLevel: 5 },
        block_tank_wars_save_v3: {
          coins: 5000,
          selectedTank: 'dreadnought',
          unlockedTanks: ['rookie', 'dreadnought'],
          unlockedLevel: 10,
          bestWave: 15
        }
      }
    });

    assert.equal(h.localStorage.getItem('block_tank_wars_save_v2'), null);
    assert.equal(h.Game.saveData.coins, 0);
    assert.equal(h.Game.saveData.selectedTank, 'rookie');
    assert.deepEqual(plain(h.Game.saveData.unlockedTanks), ['rookie']);
    assert.equal(h.Game.saveData.unlockedLevel, 1);
    assert.equal(h.Game.saveData.bestWave, 0);
  });

  it('F12-T2-02: Corrupted JSON in v2 or v3 recovers cleanly to defaultSave without throwing', () => {
    const h = makeHarness({
      localStorageSeed: {
        block_tank_wars_save_v2: '{not-valid-json',
        block_tank_wars_save_v3: '<<<corrupt>>>'
      }
    });
    assert.equal(h.localStorage.getItem('block_tank_wars_save_v2'), null);
    assert.equal(h.Game.saveData.coins, 0);
    assert.equal(h.Game.saveData.selectedTank, 'rookie');
    assert.deepEqual(plain(h.Game.saveData.unlockedTanks), ['rookie']);
  });

  it('F12-T2-03: Tampered v3 with unknown selectedTank and empty unlockedTanks sanitizes back to rookie', () => {
    const h = makeHarness({
      localStorageSeed: {
        block_tank_wars_save_v3: {
          coins: 100,
          selectedTank: 'nonexistent_tank_id',
          unlockedTanks: []
        }
      }
    });
    assert.equal(h.Game.saveData.selectedTank, 'rookie');
    assert.ok(h.Game.saveData.unlockedTanks.includes('rookie'));
  });

  it('F12-T2-04: resetAllProgress removes v1/v2/v3, resets saveData, and updates #ui-coins and #ui-stars', () => {
    const h = makeHarness();
    h.Game.addCoins(999);
    h.Game.saveData.levelStars[1] = 3;
    h.Game.saveData.unlockedLevel = 5;
    h.localStorage.setItem('block_tank_wars_save_v1', '{}');
    h.localStorage.setItem('block_tank_wars_save_v2', '{}');

    h.Game.resetAllProgress();
    assert.equal(h.localStorage.getItem('block_tank_wars_save_v1'), null);
    assert.equal(h.localStorage.getItem('block_tank_wars_save_v2'), null);
    assert.equal(h.Game.saveData.coins, 0);
    assert.equal(h.document.getElementById('ui-coins').textContent, '0');
    assert.equal(h.document.getElementById('ui-stars').textContent, `0 / ${h.Data.LEVELS.length * 3}`);
  });

  it('F12-T2-05: UI reflects full wipe across #ui-coins, #ui-stars, locked campaign levels, and locked Tanks 5-9', () => {
    const h = makeHarness({
      localStorageSeed: {
        block_tank_wars_save_v2: { coins: 9999, unlockedLevel: 12, levelStars: { 1: 3 } }
      }
    });
    const { all } = getTanks5to9(h);
    h.Game.renderHangarUI();
    h.Game.renderLevelsUI();

    assert.equal(h.document.getElementById('ui-coins').textContent, '0');
    assert.equal(h.document.getElementById('ui-stars').textContent, `0 / ${h.Data.LEVELS.length * 3}`);

    const levelCards = h.document.getElementById('levels-grid').children;
    assert.ok(levelCards.length >= 2);
    assert.equal(levelCards[0].classList.contains('locked'), false, 'Level 1 must be unlocked');
    assert.equal(levelCards[1].classList.contains('locked'), true, 'Level 2 must be locked after reset');

    const roster = h.document.getElementById('tank-roster').children;
    for (const t of all) {
      const idx = h.Data.TANKS.findIndex((x) => x.id === t.id);
      assert.equal(roster[idx].classList.contains('locked'), true, `${t.id} must be locked after reset`);
    }
  });
});

// ============================================================================
// F13: Co-op Pickup Synchronization Fix — Boundaries
// ============================================================================
describe('Tier 2 — F13: Co-op Pickup Synchronization Fix Boundaries', () => {
  it('F13-T2-01: In-flight race: stale coop_world_sync arriving before Host processes pickup_collect does NOT resurrect pickup on Guest', () => {
    const { hub, host, guest } = setupCoopPair();
    host.sim.pickups = [];
    host.sim.spawnCoins(guest.sim.player.x, guest.sim.player.z, 15);
    const coinPk = host.sim.pickups[0];

    host.stepSim(0.10, 1 / 60, {});
    hub.flush();
    assert.equal(guest.sim.pickups.length, 1);

    // Hold pickup_collect in transit while a stale coop_world_sync is queued & delivered first
    hub.holdMatching((pkt) => pkt.type === 'pickup_collect');
    host.stepSim(0.10, 1 / 60, {}); // queues stale coop_world_sync containing coinPk.id
    guest.stepSim(0.05, 1 / 60, {}); // Guest collects coinPk and sends held pickup_collect

    assert.equal(guest.sim.pickups.length, 0);
    assert.equal(hub.getHeldPackets().length, 1);

    hub.flush(); // delivers ONLY stale coop_world_sync
    assert.equal(guest.sim.pickups.length, 0, 'Guest collectedPickupIds must block resurrection from stale coop_world_sync');

    hub.clearHolds();
    hub.flush(); // now Host processes pickup_collect
    assert.equal(host.sim.pickups.length, 0);
  });

  it('F13-T2-02: Simultaneous Host + Guest collection race: delayed Guest pickup_collect after Host already collected does not crash', () => {
    const { hub, host, guest } = setupCoopPair();
    host.sim.pickups = [];
    host.sim.spawnCoins(guest.sim.player.x, guest.sim.player.z, 12);
    const coinPk = host.sim.pickups[0];

    host.stepSim(0.10, 1 / 60, {});
    hub.flush();

    hub.holdMatching((pkt) => pkt.type === 'pickup_collect');
    guest.stepSim(0.05, 1 / 60, {}); // Guest collects and sends held pickup_collect

    // Host also moves onto and collects the same pickup locally
    host.sim.player.x = coinPk.x;
    host.sim.player.z = coinPk.z;
    host.stepSim(0.05, 1 / 60, {});
    assert.equal(host.sim.pickups.length, 0);

    hub.clearHolds();
    assert.doesNotThrow(() => hub.flush(), 'Delayed pickup_collect for already-removed pickup must not throw');
    assert.equal(host.sim.pickups.length, 0);
  });

  it('F13-T2-03: 3-player squad race: two Guests send pickup_collect for same id -> Host ignores duplicate cleanly', () => {
    const { hub, host, guestA, guestB } = setupCoopTrio();
    host.sim.pickups = [];
    const px = guestA.sim.player.x;
    const pz = guestA.sim.player.z;
    guestB.sim.player.x = px;
    guestB.sim.player.z = pz;
    host.sim.spawnCoins(px, pz, 12);
    const coinPk = host.sim.pickups[0];

    host.stepSim(0.10, 1 / 60, {});
    hub.flush();
    assert.equal(guestA.sim.pickups.length, 1);
    assert.equal(guestB.sim.pickups.length, 1);

    guestA.stepSim(0.05, 1 / 60, {});
    guestB.stepSim(0.05, 1 / 60, {});
    const collectCount = hub.packetLog.filter((p) => p.type === 'pickup_collect' && p.data.pickupId === coinPk.id).length;
    assert.equal(collectCount, 2);

    assert.doesNotThrow(() => hub.flush());
    assert.equal(host.sim.pickups.length, 0);
  });

  it('F13-T2-04: Coin magnetic pull on Guest followed by collection still sends valid pickupId and removes coin on Host', () => {
    const { hub, host, guest } = setupCoopPair();
    host.sim.pickups = [];

    // Find an open horizontal lane with empty tiles for Host, Guest, and coin (> 2.5 units between Host and coin)
    let lane = { hx: 3.5, hz: 1.5, gx: 13.5, gz: 1.5, cx: 15.0, cz: 1.5 };
    outer: for (let r = 1; r < host.sim.rows - 1; r++) {
      for (let c = 1; c + 11 < host.sim.cols - 1; c++) {
        let ok = true;
        for (let k = 0; k <= 11; k++) {
          const t = host.sim.getTile(c + k, r);
          if (!t || t.type !== 'empty') { ok = false; break; }
        }
        if (ok) {
          lane = { hx: c + 0.5, hz: r + 0.5, gx: c + 9.5, gz: r + 0.5, cx: c + 11.0, cz: r + 0.5 };
          break outer;
        }
      }
    }

    host.sim.player.x = lane.hx;
    host.sim.player.z = lane.hz;
    guest.sim.player.x = lane.gx;
    guest.sim.player.z = lane.gz;
    guest.stepSim(1 / 60, 1 / 60, {});
    hub.flush();

    // Place coin within Guest magnetic pull range (1.5 < 2.3) but outside instant pickup radius and > 2.5 from Host
    assert.ok(Math.hypot(lane.hx - lane.cx, lane.hz - lane.cz) > 2.5, 'Host must stay well outside coin pull range');
    host.sim.spawnCoins(lane.cx, lane.cz, 10);
    const coinPk = host.sim.pickups[0];

    host.stepSim(0.10, 1 / 60, {});
    hub.flush();

    // Guest steps 0.35s so coin magnet pulls it into collection radius
    guest.stepSim(0.35, 1 / 60, {});
    assert.equal(guest.sim.pickups.length, 0, 'Magnetically pulled coin must be collected by Guest');

    const collectPkt = hub.packetLog.find((p) => p.type === 'pickup_collect');
    assert.ok(collectPkt && collectPkt.data.pickupId === coinPk.id);
    hub.flush();
    assert.equal(host.sim.pickups.length, 0, 'Host must remove magnetically collected coin even though Host coordinates did not pull');
  });

  it('F13-T2-05: NaN guard: synthetic coin sync without value never turns Guest coins or coinsEarned into NaN', () => {
    const { guest } = setupCoopPair();
    guest.sim.syncPickupsFromHost([
      { id: 7777, type: 'coin', x: guest.sim.player.x, z: guest.sim.player.z }
    ]);
    guest.stepSim(0.05, 1 / 60, {});
    assert.ok(Number.isFinite(guest.sim.coinsEarned), `coinsEarned must stay finite, got ${guest.sim.coinsEarned}`);
    assert.ok(Number.isFinite(guest.Game.saveData.coins), `saveData.coins must stay finite, got ${guest.Game.saveData.coins}`);
  });
});

// ============================================================================
// F14: Live Server & Browser WebGL Verification — Boundaries
// ============================================================================
describe('Tier 2 — F14: Live Server & Browser WebGL Verification Boundaries', () => {
  let serverHandle = null;
  let browser = null;

  async function ensureLiveReady() {
    if (!serverHandle) {
      serverHandle = await ensureServer();
    }
    if (!browser) {
      browser = await launchBrowser();
    }
    return { baseUrl: serverHandle.baseUrl, browser };
  }

  after(async () => {
    if (browser) {
      await browser.close().catch(() => {});
      browser = null;
    }
    if (serverHandle) {
      await serverHandle.stop().catch(() => {});
      serverHandle = null;
    }
  });

  it('F14-T2-01: Rapidly switching Hangar -> Campaign -> Survival -> Duel/Co-op Lobby -> Hangar produces zero errors', async () => {
    const { baseUrl, browser: root } = await ensureLiveReady();
    const tab = await root.openTab(baseUrl);
    try {
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Game));
      await tab.clickSelector('#btn-open-campaign');
      await tab.waitFor(() => window.BTW.Game.state === 'levels');
      await tab.clickSelector('#btn-back-hangar');
      await tab.waitFor(() => window.BTW.Game.state === 'hangar');

      await tab.clickSelector('#btn-open-duel');
      await tab.waitFor(() => window.BTW.Game.state === 'duel');
      await tab.clickSelector('#tab-mp-coop');
      await tab.clickSelector('#btn-duel-back');
      await tab.waitFor(() => window.BTW.Game.state === 'hangar');

      await tab.clickSelector('#btn-start-survival');
      await tab.waitFor(() => window.BTW.Game.state === 'playing');
      tab.assertNoErrors('F14-T2-01');
    } finally {
      await tab.close();
    }
  });

  it('F14-T2-02: Resizing browser viewport (1280x720 -> 800x600) updates canvases without WebGL errors', async () => {
    const { baseUrl, browser: root } = await ensureLiveReady();
    const tab = await root.openTab(baseUrl);
    try {
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Renderer3D && window.BTW.Renderer3D.gl));
      await tab.send('Emulation.setDeviceMetricsOverride', {
        width: 800,
        height: 600,
        deviceScaleFactor: 1,
        mobile: false
      });
      await tab.evaluate(() => window.dispatchEvent(new Event('resize')));
      const fxSize = await tab.evaluate(() => ({
        w: document.getElementById('fx-canvas').width,
        h: document.getElementById('fx-canvas').height
      }));
      assert.equal(fxSize.w, 800);
      assert.equal(fxSize.h, 600);
      const glRes = await tab.verifyWebGLFrame();
      assert.equal(glRes.ok, true);
      tab.assertNoErrors('F14-T2-02');
    } finally {
      await tab.close();
    }
  });

  it('F14-T2-03: Pause (Escape) -> Resume -> Quit to Hangar restores clean state with zero errors', async () => {
    const { baseUrl, browser: root } = await ensureLiveReady();
    const tab = await root.openTab(baseUrl);
    try {
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Game));
      await tab.clickSelector('#btn-start-survival');
      await tab.waitFor(() => window.BTW.Game.state === 'playing');

      await tab.pressKey('Escape', 60);
      await tab.waitFor(() => window.BTW.Game.state === 'paused');

      await tab.clickSelector('#btn-resume');
      await tab.waitFor(() => window.BTW.Game.state === 'playing');

      await tab.pressKey('Escape', 60);
      await tab.waitFor(() => window.BTW.Game.state === 'paused');

      await tab.clickSelector('#btn-quit-pause');
      await tab.waitFor(() => window.BTW.Game.state === 'hangar');
      tab.assertNoErrors('F14-T2-03');
    } finally {
      await tab.close();
    }
  });

  it('F14-T2-04: Requesting a missing asset returns 404 cleanly without crashing server.js', async () => {
    const { baseUrl } = await ensureLiveReady();
    const res404 = await fetch(`${baseUrl}/nonexistent_asset_check_999.js`);
    assert.equal(res404.status, 404);
    await res404.text();

    const resOk = await fetch(`${baseUrl}/`);
    assert.equal(resOk.status, 200);
    await resOk.text();
  });

  it('F14-T2-05: Two-tab live browser Co-op squad launch & pickup check shows zero NaN coins and zero runtime errors', async () => {
    const { baseUrl, browser: root } = await ensureLiveReady();
    const hostTab = await root.openTab(baseUrl);
    const guestTab = await root.openTab(baseUrl);
    try {
      await hostTab.injectBroadcastChannelPeerMock({ persistOnReload: false });
      await guestTab.injectBroadcastChannelPeerMock({ persistOnReload: false });
      await hostTab.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Game.net));
      await guestTab.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Game.net));

      await hostTab.clickSelector('#btn-open-coop');
      await hostTab.clickSelector('#btn-host-room');
      await hostTab.waitFor(() => Boolean(window.BTW.Game.net.inParty && window.BTW.Game.net.myRoomCode));
      const roomCode = await hostTab.evaluate(() => window.BTW.Game.net.myRoomCode);

      await guestTab.clickSelector('#btn-open-coop');
      await guestTab.evaluate((code) => {
        const inp = document.getElementById('input-join-code');
        inp.value = code;
      }, roomCode);
      await guestTab.clickSelector('#btn-join-room');
      await guestTab.waitFor(() => Boolean(window.BTW.Game.net.inParty && window.BTW.Game.net.myId));
      await guestTab.clickSelector('#btn-party-ready');

      await hostTab.waitFor(() => {
        const btn = document.getElementById('btn-party-launch');
        return Boolean(btn && !btn.disabled);
      });
      await hostTab.clickSelector('#btn-party-launch');

      await hostTab.waitFor(() => Boolean(window.BTW.Game.state === 'playing' && window.BTW.Game.sim && window.BTW.Game.sim.player));
      await guestTab.waitFor(() => Boolean(window.BTW.Game.state === 'playing' && window.BTW.Game.sim && window.BTW.Game.sim.player));

      // Place Guest on an open lane away from Host & enemies, record coinsBefore, and spawn a coin (value: 10) on Host
      const guestSetup = await guestTab.evaluate(() => {
        const G = window.BTW.Game;
        const sim = G.sim;
        sim.enemies = [];
        let openPos = { x: 6.5, z: 1.5 };
        outer: for (let r = 1; r < sim.rows - 1; r++) {
          for (let c = 1; c < sim.cols - 1; c++) {
            const t = sim.getTile(c, r);
            if (t && t.type === 'empty') {
              openPos = { x: c + 0.5, z: r + 0.5 };
              break outer;
            }
          }
        }
        sim.player.x = openPos.x;
        sim.player.z = openPos.z;
        return {
          coinsBefore: G.saveData.coins,
          x: sim.player.x,
          z: sim.player.z
        };
      });

      await hostTab.evaluate((cx, cz) => {
        const sim = window.BTW.Game.sim;
        sim.enemies = [];
        sim.waveCooldown = 999;
        sim.pickups = [];
        // Keep Host clear of the spawned coin so Guest collects it
        if (Math.hypot(sim.player.x - cx, sim.player.z - cz) < 4.0) {
          for (let r = sim.rows - 2; r >= 1; r--) {
            let moved = false;
            for (let c = sim.cols - 2; c >= 1; c--) {
              const t = sim.getTile(c, r);
              if (t && t.type === 'empty' && Math.hypot(c + 0.5 - cx, r + 0.5 - cz) >= 5.0) {
                sim.player.x = c + 0.5;
                sim.player.z = r + 0.5;
                moved = true;
                break;
              }
            }
            if (moved) break;
          }
        }
        sim.spawnCoins(cx, cz, 10);
      }, guestSetup.x, guestSetup.z);

      // Bring Host tab to front so Chrome rAF runs Host's Game.loop() -> net.update() -> coop_world_sync
      await hostTab.send('Page.bringToFront');
      await guestTab.waitFor(
        () => window.BTW.Game.sim.pickups.some((p) => p.type === 'coin'),
        { timeoutMs: 4000 }
      );

      // Bring Guest tab to front so Chrome rAF runs Guest's simulation and collects the coin
      await guestTab.send('Page.bringToFront');
      await guestTab.waitFor(
        () => window.BTW.Game.sim.pickups.length === 0,
        { timeoutMs: 4000 }
      );

      const guestCoins = await guestTab.evaluate(() => ({
        hudCoins: document.getElementById('hud-coins').textContent,
        uiCoins: document.getElementById('ui-coins').textContent,
        saveCoins: window.BTW.Game.saveData.coins
      }));
      assert.equal(Number.isNaN(guestCoins.saveCoins), false, `Guest saveData.coins must not be NaN: ${guestCoins.saveCoins}`);
      assert.equal(guestCoins.saveCoins, guestSetup.coinsBefore + 10, `Guest must receive exact +10 coins from synced coin pickup`);
      assert.ok(!String(guestCoins.hudCoins).includes('NaN'), `HUD coins must not be NaN: ${guestCoins.hudCoins}`);
      assert.ok(!String(guestCoins.uiCoins).includes('NaN'), `UI coins must not be NaN: ${guestCoins.uiCoins}`);

      hostTab.assertNoErrors('F14-T2-05 host');
      guestTab.assertNoErrors('F14-T2-05 guest');
    } finally {
      await guestTab.close().catch(() => {});
      await hostTab.close().catch(() => {});
    }
  });
});
