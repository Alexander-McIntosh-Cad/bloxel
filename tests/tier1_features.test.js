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
  const h = createVmHarness({ seed: 1337, ...opts });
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
  const sim = h.sim;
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
  const host = makeHarness({ networkHub: hub, seed: 101 });
  const guest = makeHarness({ networkHub: hub, seed: 202 });

  const hostTank = host.Data.TANKS[hostTankIndex] || host.Data.TANKS[0];
  const guestTank = guest.Data.TANKS[guestTankIndex] || guest.Data.TANKS[0];
  host.equipTank(hostTank, { coins: 0 });
  guest.equipTank(guestTank, { coins: 0 });

  let roomCode = null;
  host.net.hostSquad('coop', (code) => { roomCode = code; });
  hub.flush();
  assert.ok(roomCode, 'Host should generate a room code');

  if (mapId) {
    host.net.updatePartySettings('coop', mapId);
  }

  let joined = false;
  guest.net.joinSquad(roomCode, () => { joined = true; });
  hub.flush();
  assert.equal(joined, true, 'Guest should join host squad');

  guest.net.setReady(true);
  hub.flush();

  host.net.launchBattle();
  hub.flush();

  assert.equal(host.Game.state, 'playing');
  assert.equal(guest.Game.state, 'playing');

  return { hub, host, guest };
}

function setupDuelPair({ hostTankIndex = 0, guestTankIndex = 0, mapId = 'grand_plains' } = {}) {
  const hub = new MockNetworkHub({ autoFlush: false });
  activeHubs.push(hub);
  const host = makeHarness({ networkHub: hub, seed: 303 });
  const guest = makeHarness({ networkHub: hub, seed: 404 });

  const hostTank = host.Data.TANKS[hostTankIndex] || host.Data.TANKS[0];
  const guestTank = guest.Data.TANKS[guestTankIndex] || guest.Data.TANKS[0];
  host.equipTank(hostTank, { coins: 0 });
  guest.equipTank(guestTank, { coins: 0 });

  let roomCode = null;
  host.net.hostSquad('duel', (code) => { roomCode = code; });
  hub.flush();
  assert.ok(roomCode, 'Host should generate a room code');

  if (mapId) {
    host.net.updatePartySettings('duel', mapId);
  }

  let joined = false;
  guest.net.joinSquad(roomCode, () => { joined = true; });
  hub.flush();
  assert.equal(joined, true, 'Guest should join duel squad');

  guest.net.setReady(true);
  hub.flush();

  host.net.launchBattle();
  hub.flush();

  assert.equal(host.Game.state, 'playing');
  assert.equal(guest.Game.state, 'playing');

  return { hub, host, guest };
}

function validateMapGrid(mapLines, label) {
  assert.ok(Array.isArray(mapLines) && mapLines.length >= 7, `${label}: map must have >= 7 rows`);
  const cols = mapLines[0].length;
  assert.ok(cols >= 7, `${label}: map must have >= 7 cols`);
  for (let r = 0; r < mapLines.length; r++) {
    assert.equal(mapLines[r].length, cols, `${label}: row ${r} length mismatch`);
    if (r === 0 || r === mapLines.length - 1) {
      assert.equal(mapLines[r], '#'.repeat(cols), `${label}: row ${r} must be solid # border`);
    } else {
      assert.equal(mapLines[r][0], '#', `${label}: row ${r} left edge must be #`);
      assert.equal(mapLines[r][cols - 1], '#', `${label}: row ${r} right edge must be #`);
    }
  }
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
// F1: Tanks 5-9 Data & Progression
// ============================================================================
describe('Tier 1 — F1: Tanks 5-9 Data & Progression', () => {
  it('F1-T1-01: TANKS contains >= 9 tanks and preserves Tanks 1-4 baseline entries', () => {
    const h = makeHarness();
    const tanks = h.Data.TANKS;
    assert.ok(tanks.length >= 9, `Expected >= 9 tanks, got ${tanks.length}`);
    assert.equal(tanks[0].id, 'rookie');
    assert.equal(tanks[0].baseDamage, 28);
    assert.equal(tanks[0].cost, 0);
    assert.equal(tanks[1].id, 'artillery');
    assert.equal(tanks[2].id, 'tri_cannon');
    assert.equal(tanks[3].id, 'dreadnought');
  });

  it('F1-T1-02: Tanks 5-9 have unique ids, names, distinct colors, and positive cost/HP/speed extending Tanks 1-4', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const ids = new Set(h.Data.TANKS.map((t) => t.id));
    const names = new Set(h.Data.TANKS.map((t) => t.name));
    assert.equal(ids.size, h.Data.TANKS.length, 'Every tank must have a unique id');
    assert.equal(names.size, h.Data.TANKS.length, 'Every tank must have a unique name');

    const prevMaxCost = Math.max(...h.Data.TANKS.slice(0, 4).map((t) => t.cost));
    for (const t of all) {
      assert.ok(typeof t.id === 'string' && t.id.length > 0);
      assert.ok(typeof t.name === 'string' && t.name.length > 0);
      assert.ok(typeof t.hullColor === 'string' && t.hullColor.startsWith('#'));
      assert.ok(typeof t.turretColor === 'string' && t.turretColor.startsWith('#'));
      assert.ok(t.cost > prevMaxCost, `${t.id} cost (${t.cost}) should extend Tanks 1-4 (>${prevMaxCost})`);
      assert.ok(t.baseHp > 0, `${t.id} baseHp must be > 0`);
      assert.ok(t.baseSpeed > 0, `${t.id} baseSpeed must be > 0`);
    }
  });

  it('F1-T1-03: Tanks 5-9 base fire rates and damages match exact R1-R3 contract numbers', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8, t9 } = getTanks5to9(h);

    approxEq(t5.baseFireRate, 3.70, 0.02, 'Tank 5 primary MG fireRate (10/10)');
    approxEq(t5.baseDamage, 1.4, 1e-6, 'Tank 5 primary MG damage (5% of 28)');
    const t5SecRate = t5.secondaryFireRate != null ? t5.secondaryFireRate : t5.secondaryBaseFireRate;
    const t5SecDmg = t5.secondaryDamage != null ? t5.secondaryDamage : t5.secondaryBaseDamage;
    approxEq(t5SecRate, 0.74, 0.02, 'Tank 5 secondary missile fireRate (2/10)');
    approxEq(t5SecDmg, 112, 1e-6, 'Tank 5 secondary missile damage (400% of 28)');

    approxEq(t6.baseFireRate, 1.11, 0.02, 'Tank 6 fireRate (3/10)');
    approxEq(t6.baseDamage, 14, 1e-6, 'Tank 6 damage (50% of 28)');

    approxEq(t7.baseFireRate, 1.48, 0.02, 'Tank 7 fireRate (4/10)');
    approxEq(t7.baseDamage, 28, 1e-6, 'Tank 7 damage (100% of 28)');

    approxEq(t8.baseFireRate, 3.70, 0.02, 'Tank 8 fireRate (10/10)');
    approxEq(t8.baseDamage, 2.8, 1e-6, 'Tank 8 damage (10% of 28)');

    approxEq(t9.baseFireRate, 2.59, 0.02, 'Tank 9 fireRate (7/10)');
    assert.ok(t9.baseDamage > 28, `Tank 9 baseDamage (${t9.baseDamage}) must be balanced heavy (>28)`);
  });

  it('F1-T1-04: Unlocking and selecting each of Tanks 5-9 in Hangar deducts cost, updates saveData, and renders >= 9 roster cards', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const G = h.Game;

    const totalCost = all.reduce((s, t) => s + t.cost, 0);
    G.saveData.coins = totalCost + 500;
    G.renderHangarUI();

    const roster = h.document.getElementById('tank-roster');
    assert.ok(roster.children.length >= 9, `Expected >= 9 roster cards, got ${roster.children.length}`);

    for (const t of all) {
      const beforeCoins = G.saveData.coins;
      G.previewTankId = t.id;
      G.buyPreviewTank();
      assert.equal(G.saveData.coins, beforeCoins - t.cost, `${t.id} purchase must deduct exact cost`);
      assert.ok(G.saveData.unlockedTanks.includes(t.id), `${t.id} should be unlocked`);
      assert.equal(G.saveData.selectedTank, t.id, `${t.id} should be equipped after purchase`);
    }
  });

  it('F1-T1-05: Every Tank 5-9 spawns cleanly into Campaign, Survival, Duel, and Co-op with computed HP', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const G = h.Game;

    for (const t of all) {
      h.equipTank(t);
      const stats = G.getTankComputedStats(t.id);

      G.startCampaignLevel(1);
      assert.equal(h.sim.player.def.id, t.id);
      assert.equal(h.sim.player.hp, stats.hp);

      G.startSurvival();
      assert.equal(h.sim.player.def.id, t.id);
      assert.equal(h.sim.player.hp, stats.hp);

      G.startDuelMatch(true);
      assert.equal(h.sim.player.def.id, t.id);
      assert.equal(h.sim.player.hp, stats.hp);

      G.startCoopMatch(true);
      assert.equal(h.sim.player.def.id, t.id);
      assert.equal(h.sim.player.hp, stats.hp);
    }
  });
});

// ============================================================================
// F2: Tanks 5-8 2x1 Blocky Hull & Mounts
// ============================================================================
describe('Tier 1 — F2: Tanks 5-8 2x1 Blocky Hull & Mounts', () => {
  it('F2-T1-01: Tanks 5-8 render >= 8 finite non-zero 3D boxes in Renderer3D.drawTank', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8 } = getTanks5to9(h);
    for (const t of [t5, t6, t7, t8]) {
      const geom = h.captureTankGeometry(t);
      assert.ok(geom.boxes.length >= 8, `${t.id} expected >= 8 boxes, got ${geom.boxes.length}`);
      for (const b of geom.boxes) {
        assert.ok(Number.isFinite(b.wx) && Number.isFinite(b.wy) && Number.isFinite(b.wz));
        assert.ok(b.sx > 0 && b.sy > 0 && b.sz > 0, `${t.id} box dims must be > 0`);
      }
    }
  });

  it('F2-T1-02: Tanks 5-8 exhibit 2x1 hull proportions with larger rear (-X) and smaller front (+X)', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8 } = getTanks5to9(h);

    for (const t of [t5, t6, t7, t8]) {
      const geom = h.captureTankGeometry(t, { bodyAngle: 0, turretAngle: 0 });
      const hullBoxes = geom.boxes.filter((b) =>
        b.texName !== 'tread' &&
        b.texName !== 'white' &&
        b.wy < 0.37 &&
        Math.abs(b.wz) < 0.25
      );
      assert.ok(hullBoxes.length >= 2, `${t.id} must have multiple hull boxes`);

      let frontVol = 0;
      let rearVol = 0;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const b of hullBoxes) {
        const vol = b.sx * b.sy * b.sz;
        if (b.wx > 0.05) frontVol += vol;
        if (b.wx < -0.05) rearVol += vol;
        minX = Math.min(minX, b.wx - b.sx / 2);
        maxX = Math.max(maxX, b.wx + b.sx / 2);
        minZ = Math.min(minZ, b.wz - b.sz / 2);
        maxZ = Math.max(maxZ, b.wz + b.sz / 2);
      }

      const xSpan = maxX - minX;
      const zSpan = maxZ - minZ;
      assert.ok(rearVol > frontVol, `${t.id} rear hull volume (${rearVol.toFixed(4)}) must exceed front (${frontVol.toFixed(4)})`);
      assert.ok(xSpan / zSpan >= 1.35, `${t.id} 2x1 hull xSpan/zSpan (${(xSpan / zSpan).toFixed(2)}) must be >= 1.35`);
    }
  });

  it('F2-T1-03: Tanks 5-8 geometry differs structurally from M1 Rookie baseline chassis', () => {
    const h = makeHarness();
    const rookie = h.Data.TANKS[0];
    const rookieGeom = h.captureTankGeometry(rookie, { bodyAngle: 0, turretAngle: 0 });
    const { t5, t6, t7, t8 } = getTanks5to9(h);

    const signature = (g) => g.boxes.map((b) => `${b.wx.toFixed(2)},${b.wy.toFixed(2)},${b.wz.toFixed(2)},${b.sx.toFixed(2)},${b.sz.toFixed(2)}`).join('|');
    const rookieSig = signature(rookieGeom);
    for (const t of [t5, t6, t7, t8]) {
      const g = h.captureTankGeometry(t, { bodyAngle: 0, turretAngle: 0 });
      assert.notEqual(signature(g), rookieSig, `${t.id} geometry must differ from rookie`);
    }
  });

  it('F2-T1-04: Tanks 5-8 weapon mount geometries match front MG + side missile (t5), side artillery/MG (t6/t8), and quad launchers (t7)', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8 } = getTanks5to9(h);

    const g5 = h.captureTankGeometry(t5, { bodyAngle: 0, turretAngle: 0 });
    const t5FrontMGs = g5.boxes.filter((b) => b.wx > 0.30 && b.wy >= 0.25 && Math.abs(b.wz) < 0.20 && b.sx >= 0.15);
    const t5SideMounts = g5.boxes.filter((b) => Math.abs(b.wz) > 0.22 && b.wy >= 0.30);
    assert.ok(t5FrontMGs.length >= 2, 'Tank 5 must render 2 front MG barrels');
    assert.ok(t5SideMounts.some((b) => b.wz > 0.22) && t5SideMounts.some((b) => b.wz < -0.22), 'Tank 5 must render left & right side mounts');

    for (const sideTank of [t6, t8]) {
      const g = h.captureTankGeometry(sideTank, { bodyAngle: 0, turretAngle: 0 });
      const leftSide = g.boxes.filter((b) => b.wz < -0.22 && b.wy >= 0.20);
      const rightSide = g.boxes.filter((b) => b.wz > 0.22 && b.wy >= 0.20);
      assert.ok(leftSide.length >= 2 && rightSide.length >= 2, `${sideTank.id} must render symmetric left & right side weapon mounts`);
    }

    const g7 = h.captureTankGeometry(t7, { bodyAngle: 0, turretAngle: 0 });
    const t7Tubes = g7.boxes.filter((b) => Math.abs(b.wz) > 0.22 && b.wy >= 0.44 && b.sx >= 0.20);
    assert.ok(t7Tubes.length >= 4, `Tank 7 must render 4 side missile launcher tubes, got ${t7Tubes.length}`);
  });

  it('F2-T1-05: Tanks 5-8 apply their configured hullColor, trimColor, turretColor, and useCamo texture', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8 } = getTanks5to9(h);
    for (const t of [t5, t6, t7, t8]) {
      const geom = h.captureTankGeometry(t);
      const colors = new Set(geom.boxes.map((b) => String(b.colorHex).toLowerCase()));
      assert.ok(colors.has(t.hullColor.toLowerCase()), `${t.id} hullColor missing from drawBox calls`);
      assert.ok(colors.has(t.trimColor.toLowerCase()), `${t.id} trimColor missing from drawBox calls`);
      assert.ok(colors.has(t.turretColor.toLowerCase()), `${t.id} turretColor missing from drawBox calls`);
      const expectedTex = t.useCamo ? 'camo' : 'armor';
      assert.ok(geom.boxes.some((b) => b.texName === expectedTex), `${t.id} must use ${expectedTex} texture`);
    }
  });
});

// ============================================================================
// F3: Tank 9 Large-Cannon Model
// ============================================================================
describe('Tier 1 — F3: Tank 9 Large-Cannon Model', () => {
  it('F3-T1-01: Tank 9 renders valid finite boxes distinct from M1 Rookie and Tanks 5-8', () => {
    const h = makeHarness();
    const { t5, t6, t7, t8, t9 } = getTanks5to9(h);
    const sig = (t) => h.captureTankGeometry(t).boxes.map((b) => `${b.wx.toFixed(2)},${b.wy.toFixed(2)},${b.sx.toFixed(2)},${b.sz.toFixed(2)}`).join('|');
    const g9 = h.captureTankGeometry(t9);
    assert.ok(g9.boxes.length >= 10, `Tank 9 should have >= 10 voxel boxes, got ${g9.boxes.length}`);
    for (const b of g9.boxes) {
      assert.ok(Number.isFinite(b.wx) && Number.isFinite(b.wy) && Number.isFinite(b.wz));
      assert.ok(b.sx > 0 && b.sy > 0 && b.sz > 0);
    }
    const sig9 = sig(t9);
    for (const other of [h.Data.TANKS[0], t5, t6, t7, t8]) {
      assert.notEqual(sig9, sig(other), `Tank 9 geometry must be distinct from ${other.id}`);
    }
  });

  it('F3-T1-02: Tank 9 includes a prominent large cannon barrel significantly thicker than M1 Rookie', () => {
    const h = makeHarness();
    const rookie = h.Data.TANKS[0];
    const { t9 } = getTanks5to9(h);

    const gRookie = h.captureTankGeometry(rookie, { bodyAngle: 0, turretAngle: 0 });
    const g9 = h.captureTankGeometry(t9, { bodyAngle: 0, turretAngle: 0 });

    const rookieBarrels = gRookie.boxes.filter((b) => b.wy > 0.38 && b.wx > 0.25 && b.sx >= 0.40);
    const rookieCross = Math.max(...rookieBarrels.map((b) => b.sy * b.sz));

    const t9Barrels = g9.boxes.filter((b) => b.wy > 0.38 && b.wx > 0.25 && b.sx >= 0.45);
    assert.ok(t9Barrels.length >= 1, 'Tank 9 must have a prominent forward cannon barrel (sx >= 0.45)');
    const t9Cross = Math.max(...t9Barrels.map((b) => b.sy * b.sz));
    assert.ok(t9Cross >= rookieCross * 1.8, `Tank 9 barrel cross-section (${t9Cross.toFixed(4)}) must be >= 1.8x Rookie (${rookieCross.toFixed(4)})`);
  });

  it('F3-T1-03: Tank 9 applies configured hullColor, trimColor, turretColor, and armor/camo texture', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    const g9 = h.captureTankGeometry(t9);
    const colors = new Set(g9.boxes.map((b) => String(b.colorHex).toLowerCase()));
    assert.ok(colors.has(t9.hullColor.toLowerCase()));
    assert.ok(colors.has(t9.trimColor.toLowerCase()));
    assert.ok(colors.has(t9.turretColor.toLowerCase()));
    const expectedTex = t9.useCamo ? 'camo' : 'armor';
    assert.ok(g9.boxes.some((b) => b.texName === expectedTex));
  });

  it('F3-T1-04: Tank 9 turret & large cannon rotate independently with turretAngle while hull stays at bodyAngle', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    const g9 = h.captureTankGeometry(t9, { bodyAngle: 0, turretAngle: Math.PI / 2 });

    const hullBoxes = g9.boxes.filter((b) => b.wy < 0.36);
    const turretBoxes = g9.boxes.filter((b) => b.wy >= 0.42);
    assert.ok(hullBoxes.length >= 4 && turretBoxes.length >= 4);
    assert.ok(hullBoxes.every((b) => Math.abs(normAngleDiff(b.angle, 0)) < 1e-4), 'Hull boxes must align to bodyAngle=0');
    assert.ok(turretBoxes.every((b) => Math.abs(normAngleDiff(b.angle, Math.PI / 2)) < 1e-4), 'Turret/cannon boxes must align to turretAngle=PI/2');
  });

  it('F3-T1-05: Tank 9 renders cleanly in renderBattlefield3D and renderHangar3D elevated on pedestal (+0.18)', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.equipTank(t9);

    const R = h.Renderer3D;
    const origDrawBox = R.drawBox;
    const hangarYs = [];
    R.drawBox = function (_wx, wy) {
      hangarYs.push(wy);
      return origDrawBox.apply(this, arguments);
    };
    try {
      h.Game.renderHangar3D(0.016);
    } finally {
      R.drawBox = origDrawBox;
    }
    assert.ok(hangarYs.some((y) => y > 0.35), 'Hangar pedestal should elevate Tank 9');

    h.spawnTestArena({ tank: t9 });
    assert.doesNotThrow(() => h.Game.renderBattlefield3D(1.0));
  });
});

// ============================================================================
// F4: Hangar 3D Preview & Dual-Weapon UI
// ============================================================================
describe('Tier 1 — F4: Hangar 3D Preview & Dual-Weapon UI', () => {
  it('F4-T1-01: renderHangarUI updates #hangar-roster-title with tank count (>=9) and renders cards for Tanks 5-9', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const G = h.Game;
    G.renderHangarUI();

    const title = h.document.getElementById('hangar-roster-title').textContent;
    assert.ok(title.includes(String(h.Data.TANKS.length)), `Roster title "${title}" should show ${h.Data.TANKS.length} tanks`);

    const roster = h.document.getElementById('tank-roster');
    assert.equal(roster.children.length, h.Data.TANKS.length);
    const rosterText = roster.children.map((c) => c.textContent).join(' | ');
    for (const t of all) {
      assert.ok(rosterText.includes(t.name), `Roster must display ${t.name}`);
    }
  });

  it('F4-T1-02: Previewing each of Tanks 5-9 updates preview name, sub, desc, and unlock cost button', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const G = h.Game;

    for (const t of all) {
      G.previewTankId = t.id;
      G.renderHangarUI();
      assert.equal(h.document.getElementById('preview-tank-name').textContent, t.name);
      assert.ok(h.document.getElementById('preview-tank-sub').textContent.includes(t.weaponLabel.toUpperCase()));
      assert.equal(h.document.getElementById('preview-tank-desc').textContent, t.desc);
      assert.ok(h.document.getElementById('btn-buy-tank').textContent.includes(String(t.cost)));
    }
  });

  it('F4-T1-03: Tank 5 Hangar UI displays BOTH primary MG and secondary missile weapon stats', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.equipTank(t5, { coins: 1000 });
    h.Game.previewTankId = t5.id;
    h.Game.renderHangarUI();

    const upText = h.document.getElementById('upgrade-list').textContent;
    const specsEl = h.document.getElementById('preview-tank-specs');
    const combinedText = `${upText} ${specsEl ? specsEl.textContent : ''}`;
    assert.ok(combinedText.includes('1.4'), `Tank 5 UI must display primary damage 1.4, got "${combinedText}"`);
    assert.ok(combinedText.includes('112'), `Tank 5 UI must display secondary damage 112, got "${combinedText}"`);
    assert.ok(combinedText.includes('10/10'), 'Tank 5 UI must display primary 10/10 rate');
    assert.ok(combinedText.includes('2/10'), 'Tank 5 UI must display secondary 2/10 rate');
  });

  it('F4-T1-04: Clicking upgrade buttons on unlocked Tanks 5-9 deducts coins, increments tiers, and updates displayed stats', () => {
    const h = makeHarness();
    const { t5, t9 } = getTanks5to9(h);
    const G = h.Game;

    for (const t of [t5, t9]) {
      h.equipTank(t, { coins: 500 });
      const beforeHp = G.getTankComputedStats(t.id).hp;
      const upList = h.document.getElementById('upgrade-list');
      const hpBtn = upList.children[0].querySelector('button');
      assert.ok(hpBtn, 'HP upgrade button must exist');
      hpBtn.click();

      assert.equal(G.saveData.upgrades[t.id].hp, 1);
      assert.equal(G.saveData.coins, 500 - h.Data.UPGRADE_CONFIG.baseCosts[0]);
      const afterHp = G.getTankComputedStats(t.id).hp;
      assert.ok(afterHp > beforeHp, `${t.id} HP must increase after upgrade`);
      assert.ok(upList.children[0].textContent.includes(String(afterHp)));
    }
  });

  it('F4-T1-05: renderHangar3D invokes Renderer3D.drawTank for each previewed Tank 5-9', () => {
    const h = makeHarness();
    const { all } = getTanks5to9(h);
    const R = h.Renderer3D;

    for (const t of all) {
      h.Game.previewTankId = t.id;
      const calls = [];
      const orig = R.drawTank;
      R.drawTank = function (opts) {
        calls.push(opts);
        return orig.apply(this, arguments);
      };
      try {
        h.Game.renderHangar3D(0.016);
      } finally {
        R.drawTank = orig;
      }
      assert.equal(calls.length, 1, `renderHangar3D should draw ${t.id} once`);
      assert.equal(calls[0].weaponType, t.weaponType);
      assert.equal(calls[0].hullColor, t.hullColor);
    }
  });
});

// ============================================================================
// F5: Tank 5 Dual Weapon Mechanics
// ============================================================================
describe('Tier 1 — F5: Tank 5 Dual Weapon Mechanics', () => {
  it('F5-T1-01: Holding fire with Tank 5 fires 2 front MG bullets per cycle at 10/10 (3.70/s)', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t5, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 2.0, 1 / 60, (_t, idx) => ({
      moveX: 0, moveZ: 0, aimWorldX: 20, aimWorldZ: 8.5, aimActive: true,
      firing: true, fireJustPressed: idx === 0
    }));

    const mgs = spawned.filter((s) => Math.abs(s.bullet.damage - 1.4) < 0.05);
    assert.ok(mgs.length >= 14 && mgs.length <= 16, `Expected 14-16 MG bullets over 2.0s at 3.70/s (2/cycle), got ${mgs.length}`);
  });

  it('F5-T1-02: Each Tank 5 MG bullet deals exact 5% of 28 = 1.4 damage to an enemy', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t5,
      cols: 25,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      enemies: [{ code: '1', x: 7.0, z: 7.5, hp: 100, stationary: true }]
    });

    const spawned = stepAndTrackBullets(h, 0.05, 1 / 60, (_t, idx) => ({
      moveX: 0, moveZ: 0, aimWorldX: 7.0, aimWorldZ: 7.5, aimActive: true,
      firing: true, fireJustPressed: idx === 0
    }));
    const mgs = spawned.filter((s) => s.bullet.damage < 10);
    assert.equal(mgs.length, 2, 'Initial MG burst must emit 2 bullets');
    approxEq(mgs[0].bullet.damage, 1.4, 1e-6, 'MG bullet damage');

    // Step until MG bullets (not missile) hit enemy, or isolate MG bullets
    h.sim.bullets = h.sim.bullets.filter((b) => b.damage < 10);
    if (h.sim.pendingShots) h.sim.pendingShots.length = 0;
    h.stepSim(0.4, 1 / 60, { firing: false });

    const enemy = h.sim.enemies[0];
    const hpLost = 100 - enemy.hp;
    assert.ok(hpLost > 0, 'Enemy must take MG damage');
    approxEq(hpLost, 2.8, 1e-4, 'Two 1.4-dmg MG bullets should reduce 100 HP enemy by 2.8');
  });

  it('F5-T1-03: Tank 5 side turreted missiles fire at 2/10 (0.74/s) and deal 400% of 28 = 112 damage each', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t5,
      cols: 31,
      rows: 17,
      playerPos: { x: 4.5, z: 8.5 },
      enemies: [{ code: '1', x: 10.5, z: 8.5, hp: 400, stationary: true }]
    });

    const spawned = stepAndTrackBullets(h, 1.5, 1 / 60, (_t, idx) => ({
      moveX: 0, moveZ: 0, aimWorldX: 10.5, aimWorldZ: 8.5, aimActive: true,
      firing: true, fireJustPressed: idx === 0
    }));
    const missiles = spawned.filter((s) => s.bullet.damage >= 100);
    assert.ok(missiles.length >= 3, `Expected >= 3 missiles across 1.5s at 0.74/s (2 cycles), got ${missiles.length}`);
    approxEq(missiles[0].bullet.damage, 112, 1e-6, 'Side missile damage must be 112');
    assert.ok(h.sim.enemies[0], '400 HP stationary enemy must remain alive after 2 missile hits');
    assert.ok(h.sim.enemies[0].hp <= 400 - 112 * 2, 'Enemy should take at least 2x112=224 damage from missile impacts');
  });

  it('F5-T1-04: Tank 5 two side missiles per cycle are staggered by 0.25s', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t5, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    const s0 = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    const m0 = s0.filter((s) => s.bullet.damage >= 100);
    assert.equal(m0.length, 1, 'First side missile should spawn immediately on fire');

    const sMid = stepAndTrackBullets(h, 0.20, 1 / 60, {
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: false
    });
    const mMid = sMid.filter((s) => s.bullet.damage >= 100);
    assert.equal(mMid.length, 0, 'Second missile must NOT spawn before 0.25s stagger elapses');

    const sEnd = stepAndTrackBullets(h, 0.08, 1 / 60, {
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: false
    });
    const mEnd = sEnd.filter((s) => s.bullet.damage >= 100);
    assert.equal(mEnd.length, 1, 'Second side missile must spawn by 0.28s');
  });

  it('F5-T1-05: Tank 5 independent aim axes: MGs travel along bodyAngle (0) while missiles travel along turretAngle (PI/2)', () => {
    const h = makeHarness();
    const { t5 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t5, cols: 31, rows: 17, playerPos: { x: 10.5, z: 4.5 } });
    h.sim.player.bodyAngle = 0;
    h.sim.player.turretAngle = Math.PI / 2;

    const spawned = stepAndTrackBullets(h, 0.30, 1 / 60, (_t, idx) => ({
      moveX: 0, moveZ: 0, aimWorldX: 10.5, aimWorldZ: 14.5, aimActive: true,
      firing: true, fireJustPressed: idx === 0
    }));

    const mgs = spawned.filter((s) => s.bullet.damage < 10);
    const missiles = spawned.filter((s) => s.bullet.damage >= 100);
    assert.ok(mgs.length >= 2 && missiles.length >= 2);
    for (const m of mgs) {
      assert.ok(m.bullet.vx > 1 && Math.abs(m.bullet.vz) < 0.5, 'Front MG must fire along bodyAngle=0 (+X)');
    }
    for (const msl of missiles) {
      assert.ok(msl.bullet.vz > 1 && Math.abs(msl.bullet.vx) < 0.8, 'Side missile must fire along turretAngle=PI/2 (+Z)');
    }
  });
});

// ============================================================================
// F6: Tank 6 Side Artillery Mechanics
// ============================================================================
describe('Tier 1 — F6: Tank 6 Side Artillery Mechanics', () => {
  it('F6-T1-01: Single trigger cycle with Tank 6 emits 10 small projectiles (5 per side)', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t6, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.equal(spawned.length, 10, `Expected 10 spread projectiles per volley (5x2), got ${spawned.length}`);
  });

  it('F6-T1-02: Tank 6 fires at 3/10 rate (1.11/s, ~0.901s cooldown)', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t6, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });

    const first = stepAndTrackBullets(h, 0.85, 1 / 60, (_t, idx) => ({
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: idx === 0
    }));
    assert.equal(first.length, 10, 'Only 1 volley should fire before 0.901s cooldown');

    const second = stepAndTrackBullets(h, 0.12, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: false
    });
    assert.equal(second.length, 10, 'Second volley must fire after ~0.901s');
  });

  it('F6-T1-03: Each Tank 6 projectile deals exact 50% of 28 = 14 damage', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t6,
      cols: 25,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      enemies: [{ code: '1', x: 6.2, z: 7.5, hp: 200, stationary: true }]
    });

    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 10, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true
    });
    for (const s of spawned) {
      approxEq(s.bullet.damage, 14, 1e-6, 'Each Tank 6 small projectile must deal 14 damage');
    }
    h.stepSim(0.3, 1 / 60, { firing: false });
    const lost = 200 - h.sim.enemies[0].hp;
    assert.ok(lost >= 14 && lost % 14 === 0, `Damage taken (${lost}) must be a positive multiple of 14`);
  });

  it('F6-T1-04: Tank 6 projectiles spawn from left & right side offsets with small angular spread', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t6, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });
    h.sim.player.bodyAngle = 0;

    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    const leftSide = spawned.filter((s) => s.bullet.z < h.sim.player.z);
    const rightSide = spawned.filter((s) => s.bullet.z > h.sim.player.z);
    assert.equal(leftSide.length, 5, 'Expected 5 projectiles from left (-Z) side mount');
    assert.equal(rightSide.length, 5, 'Expected 5 projectiles from right (+Z) side mount');

    const angles = new Set(spawned.map((s) => s.bullet.angle.toFixed(3)));
    assert.ok(angles.size >= 3, 'Projectiles must exhibit spread rather than identical angles');
    for (const s of spawned) {
      assert.ok(Math.abs(normAngleDiff(s.bullet.angle, 0)) < 0.35, 'Spread must stay in a tight forward cone');
    }
  });

  it('F6-T1-05: Tank 6 fires fixed forward along bodyAngle regardless of cursor turret aim', () => {
    const h = makeHarness();
    const { t6 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t6, cols: 31, rows: 17, playerPos: { x: 10.5, z: 4.5 } });
    h.sim.player.bodyAngle = 0;
    h.sim.player.turretAngle = Math.PI / 2;

    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 10.5, aimWorldZ: 14.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.equal(spawned.length, 10);
    for (const s of spawned) {
      assert.ok(s.bullet.vx > 1 && Math.abs(s.bullet.vz) < Math.abs(s.bullet.vx), 'Tank 6 must ignore cursor and fire along bodyAngle=0');
    }
  });
});

// ============================================================================
// F7: Tank 7 Quad Tracking Missiles
// ============================================================================
describe('Tier 1 — F7: Tank 7 Quad Tracking Missiles', () => {
  it('F7-T1-01: Single trigger cycle with Tank 7 launches 4 staggered tracking missiles (2 per side)', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t7, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });

    const initial = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.ok(initial.length >= 1 && initial.length < 4, `Expected staggered launch (<4 on first frame), got ${initial.length}`);

    const rest = stepAndTrackBullets(h, 0.50, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false
    });
    const all4 = [...initial, ...rest];
    assert.equal(all4.length, 4, `Expected 4 total missiles in one cycle, got ${all4.length}`);
  });

  it('F7-T1-02: Tank 7 fires at 4/10 rate (1.48/s, ~0.676s cooldown)', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t7, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });

    const beforeCd = stepAndTrackBullets(h, 0.62, 1 / 60, (_t, idx) => ({
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: idx === 0
    }));
    assert.equal(beforeCd.length, 4, 'Only 1 salvo of 4 missiles should start before 0.676s cooldown');

    const afterCd = stepAndTrackBullets(h, 0.55, 1 / 60, {
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: false
    });
    assert.equal(afterCd.length, 4, 'Second salvo of 4 missiles should fire after 0.676s cooldown');
  });

  it('F7-T1-03: Each Tank 7 tracking missile deals 100% of 28 = 28 damage', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t7,
      cols: 25,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      enemies: [{ code: '4', x: 9.5, z: 7.5, hp: 160, stationary: true }]
    });

    const spawned = stepAndTrackBullets(h, 0.45, 1 / 60, (_t, idx) => ({
      aimWorldX: 9.5, aimWorldZ: 7.5, aimActive: true, firing: idx === 0, fireJustPressed: idx === 0
    }));
    assert.equal(spawned.length, 4);
    for (const s of spawned) {
      approxEq(s.bullet.damage, 28, 1e-6, 'Each Tank 7 missile must deal 28 damage');
    }
    h.stepSim(1.0, 1 / 60, { firing: false });
    assert.equal(h.sim.enemies[0].hp, 160 - 112, 'All 4 missiles (4x28=112) should hit stationary enemy');
  });

  it('F7-T1-04: Tank 7 missiles launch toward aim direction and curve/home onto nearby off-axis target', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t7,
      cols: 31,
      rows: 17,
      playerPos: { x: 4.5, z: 8.5 },
      enemies: [{ code: '1', x: 11.5, z: 12.0, hp: 200, stationary: true }]
    });
    h.sim.player.turretAngle = 0;

    // Capture first missile launch velocity/angle on its spawn frame before multi-frame homing steering
    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 18, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.ok(spawned.length >= 1, 'First Tank 7 missile must spawn on launch frame');
    const firstMissile = spawned[0].bullet;
    const launchVx = firstMissile.vx;
    const launchVz = firstMissile.vz;
    const launchAng = Math.atan2(launchVz, launchVx);
    assert.ok(launchVx > 0 && Math.abs(launchVz) < 1.0, 'Missile should initially launch toward aim (+X)');

    // Track curving over subsequent 0.25s before impact
    stepInput(h, 0.25, 1 / 60, { aimWorldX: 18, aimWorldZ: 8.5, aimActive: true, firing: false });
    const midAng = Math.atan2(firstMissile.vz, firstMissile.vx);
    assert.ok(
      firstMissile.vz > launchVz && Math.abs(normAngleDiff(midAng, launchAng)) > 0.05,
      `Missile must curve toward off-axis +Z enemy (launchVz=${launchVz}, curVz=${firstMissile.vz})`
    );

    stepInput(h, 1.3, 1 / 60, { aimWorldX: 18, aimWorldZ: 8.5, aimActive: true, firing: false });
    assert.ok(h.sim.enemies[0].hp < 200, 'Off-axis enemy must be hit by homing missiles curving toward +Z');
  });

  it('F7-T1-05: Tank 7 missiles skip dead enemies and home onto nearby living valid targets', () => {
    const h = makeHarness();
    const { t7 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t7,
      cols: 31,
      rows: 17,
      playerPos: { x: 4.5, z: 8.5 },
      enemies: [
        { code: '1', x: 8.5, z: 6.0, hp: 50, stationary: true },
        { code: '4', x: 11.5, z: 11.5, hp: 160, stationary: true }
      ]
    });
    h.sim.enemies[0].dead = true;
    h.sim.enemies[0].hp = 0;

    stepInput(h, 1.6, 1 / 60, (_t, idx) => ({
      aimWorldX: 18, aimWorldZ: 8.5, aimActive: true, firing: idx === 0, fireJustPressed: idx === 0
    }));
    const living = h.sim.enemies.find((e) => e.hp > 0);
    assert.ok(living && living.hp < 160, 'Missiles must ignore dead enemy and curve onto living enemy');
  });
});

// ============================================================================
// F8: Tank 8 Side Large Machine Guns
// ============================================================================
describe('Tier 1 — F8: Tank 8 Side Large Machine Guns', () => {
  it('F8-T1-01: Tank 8 fires 2 bullets per cycle from left and right side mounts while held', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t8, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });
    h.sim.player.bodyAngle = 0;

    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.equal(spawned.length, 2, 'Expected 2 bullets per cycle from side mounts');
    assert.ok(spawned.some((s) => s.bullet.z < h.sim.player.z), 'Left side mount must fire bullet');
    assert.ok(spawned.some((s) => s.bullet.z > h.sim.player.z), 'Right side mount must fire bullet');
  });

  it('F8-T1-02: Tank 8 fires automatically at 10/10 rate (3.70/s) while held', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t8, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    const spawned = stepAndTrackBullets(h, 2.75, 1 / 60, (_t, idx) => ({
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: idx === 0
    }));
    assert.ok(spawned.length >= 20 && spawned.length <= 24, `Expected 20-24 bullets over 2.75s at 3.70/s (2/cycle), got ${spawned.length}`);
  });

  it('F8-T1-03: Each Tank 8 MG bullet deals exact 10% of 28 = 2.8 damage', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t8,
      cols: 25,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      enemies: [{ code: '4', x: 7.5, z: 7.5, hp: 100, stationary: true }]
    });

    const spawned = stepAndTrackBullets(h, 1.2, 1 / 60, (_t, idx) => ({
      aimWorldX: 12, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: idx === 0
    }));
    const playerBullets = spawned.filter((s) => s.bullet.owner === 'player');
    assert.ok(playerBullets.length >= 6, `Expected >= 6 player Tank 8 bullets, got ${playerBullets.length}`);
    for (const s of playerBullets) {
      approxEq(s.bullet.damage, 2.8, 1e-6, 'Tank 8 bullet damage must be 2.8');
    }
    h.stepSim(0.4, 1 / 60, { firing: false });
    const lost = 100 - h.sim.enemies[0].hp;
    assert.ok(lost >= 14, `Expected multiple 2.8 hits, lost=${lost}`);
    const hits = Math.round(lost / 2.8);
    approxEq(lost, hits * 2.8, 1e-4, 'Total HP lost must be an exact multiple of 2.8');
  });

  it('F8-T1-04: Tank 8 fires fixed-forward along bodyAngle regardless of cursor aim', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t8, cols: 31, rows: 17, playerPos: { x: 10.5, z: 4.5 } });
    h.sim.player.bodyAngle = 0;
    h.sim.player.turretAngle = Math.PI / 2;

    const spawned = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 10.5, aimWorldZ: 14.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.equal(spawned.length, 2);
    for (const s of spawned) {
      assert.ok(s.bullet.vx > 1 && Math.abs(s.bullet.vz) < 0.5, 'Tank 8 bullets must travel along bodyAngle=0 (+X)');
    }
  });

  it('F8-T1-05: Tank 8 stops firing immediately when firing input becomes false', () => {
    const h = makeHarness();
    const { t8 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t8, cols: 31, rows: 17, playerPos: { x: 4.5, z: 8.5 } });

    const burst = stepAndTrackBullets(h, 0.30, 1 / 60, (_t, idx) => ({
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: idx === 0
    }));
    assert.equal(burst.length, 4);

    const afterRelease = stepAndTrackBullets(h, 1.0, 1 / 60, {
      aimWorldX: 20, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false
    });
    assert.equal(afterRelease.length, 0, 'No bullets should spawn once fire is released');
  });
});

// ============================================================================
// F9: Tank 9 Detonator Cannon
// ============================================================================
describe('Tier 1 — F9: Tank 9 Detonator Cannon', () => {
  it('F9-T1-01: Tank 9 fires a very slow projectile (~2x slower than M1 Rookie)', () => {
    const h = makeHarness();
    const rookie = h.Data.TANKS[0];
    const { t9 } = getTanks5to9(h);

    h.spawnTestArena({ tank: rookie, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });
    const rBullets = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    const rSpeed = Math.hypot(rBullets[0].bullet.vx, rBullets[0].bullet.vz);

    h.spawnTestArena({ tank: t9, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });
    const t9Bullets = stepAndTrackBullets(h, 1 / 60, 1 / 60, {
      aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true
    });
    assert.equal(t9Bullets.length, 1);
    const t9Speed = Math.hypot(t9Bullets[0].bullet.vx, t9Bullets[0].bullet.vz);
    assert.ok(t9Speed >= 4.5 && t9Speed <= 7.2, `Tank 9 projectile speed (${t9Speed}) must be slow (~5.8)`);
    assert.ok(rSpeed / t9Speed >= 1.6 && rSpeed / t9Speed <= 2.6, `Speed ratio (${(rSpeed / t9Speed).toFixed(2)}) must be ~2x slower`);
  });

  it('F9-T1-02: Second fire press while in flight immediately detonates Tank 9 projectile in AoE', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t9, cols: 31, rows: 17, playerPos: { x: 5.5, z: 8.5 } });

    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1, 'Shot should be spawned on frame 1');

    // Holding without rising edge must NOT detonate
    h.stepSim(0.25, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: false });
    assert.equal(h.sim.bullets.length, 1, 'Shot must stay in flight while held');

    // Second rising-edge press detonates immediately
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 0, 'Active shot must explode immediately on 2nd press');
    assert.ok(h.sim.scorchMarks.length >= 1, 'Explosion scorch mark should be created');
  });

  it('F9-T1-03: Tank 9 firing is gated until active shot explodes and obeys 7/10 (2.59/s) cooldown', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.spawnTestArena({ tank: t9, cols: 31, rows: 17, playerPos: { x: 3.5, z: 8.5 } });

    // Shot 1: fire on 1 frame, then verify 7/10 (0.386s) cooldown holds after quick detonation
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1);

    h.stepSim(0.05, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false });
    assert.equal(h.sim.bullets.length, 1, 'Shot should still be in flight at t=0.067s');

    // Detonate at t~0.067s (well inside 0.386s cooldown from shot launch)
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 0);

    // At t~0.18s (< 0.386s from both launch and explosion), rising-edge fire must still be blocked by cooldown
    h.stepSim(0.10, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false });
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 0, 'Must wait 7/10 (0.386s) cooldown before firing next shot');

    // Step past 0.386s (total elapsed > 0.50s from launch and > 0.43s from explosion), then press fire on 1 frame
    h.stepSim(0.32, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false });
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1, 'New shot should fire once gate cleared and 7/10 cooldown elapsed');

    // Even after 0.50s (> 0.386s cooldown), active shot gate must block a 2nd shot while Shot 2 is flying
    h.stepSim(0.50, 1 / 60, { aimWorldX: 25, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: false });
    assert.equal(h.sim.bullets.length, 1, 'Gate must block second shot while active shot is in flight');
  });

  it('F9-T1-04: Wall impact auto-explodes Tank 9 shot in AoE and unlocks the firing gate', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t9,
      cols: 21,
      rows: 15,
      playerPos: { x: 4.5, z: 7.5 },
      walls: [{ c: 7, r: 7, type: 'brick' }]
    });

    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 12, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1);

    h.stepSim(0.65, 1 / 60, { aimWorldX: 12, aimWorldZ: 7.5, aimActive: true, firing: false, fireJustPressed: false });
    assert.equal(h.sim.bullets.length, 0, 'Shot should auto-explode on wall impact');
    assert.ok(h.sim.scorchMarks.length >= 1, 'Wall impact should leave AoE explosion scorch');

    h.stepSim(0.45, 1 / 60, { aimWorldX: 12, aimWorldZ: 7.5, aimActive: true, firing: false, fireJustPressed: false });
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 12, aimWorldZ: 7.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1, 'Gate must unlock after wall impact explosion');
  });

  it('F9-T1-05: Tank 9 AoE damage scales by proximity (closer to bullet center = higher damage)', () => {
    const h = makeHarness();
    const { t9 } = getTanks5to9(h);
    h.spawnTestArena({
      tank: t9,
      cols: 31,
      rows: 17,
      playerPos: { x: 4.5, z: 8.5 },
      enemies: [
        { code: '4', x: 8.5, z: 9.1, hp: 300, stationary: true }, // near center (off-axis enough to avoid direct impact)
        { code: '4', x: 8.5, z: 10.3, hp: 300, stationary: true } // edge of blast
      ]
    });

    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 1);
    const b = h.sim.bullets[0];
    // Step until bullet x reaches ~8.5 while still in flight
    for (let i = 0; i < 120 && h.sim.bullets.length > 0 && b.x < 8.4; i++) {
      h.stepSim(1 / 60, 1 / 60, { aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: false, fireJustPressed: false });
    }
    assert.equal(h.sim.bullets.length, 1, 'Projectile must remain in flight until command detonation');
    h.stepSim(1 / 60, 1 / 60, { aimWorldX: 15, aimWorldZ: 8.5, aimActive: true, firing: true, fireJustPressed: true });
    assert.equal(h.sim.bullets.length, 0, 'Detonation must destroy projectile');

    const nearEnemy = h.sim.enemies[0];
    const farEnemy = h.sim.enemies[1];
    const nearDmg = 300 - nearEnemy.hp;
    const farDmg = 300 - farEnemy.hp;
    assert.ok(nearDmg > 0 && farDmg > 0, `Both enemies within blast should take damage (near=${nearDmg}, far=${farDmg})`);
    assert.ok(nearDmg > farDmg, `Closer enemy (${nearDmg} dmg) must take strictly more damage than farther enemy (${farDmg} dmg)`);
  });
});

// ============================================================================
// F10: Fractional Damage & Net Weapon Sync
// ============================================================================
describe('Tier 1 — F10: Fractional Damage & Net Weapon Sync', () => {
  it('F10-T1-01: getTankComputedStats preserves exact fractional damage (1.4 and 2.8)', () => {
    const h = makeHarness();
    const { t5, t8 } = getTanks5to9(h);
    const s5 = h.Game.getTankComputedStats(t5.id);
    const s8 = h.Game.getTankComputedStats(t8.id);
    approxEq(s5.damage, 1.4, 1e-6, 'Tank 5 damage must not round to integer 1');
    approxEq(s8.damage, 2.8, 1e-6, 'Tank 8 damage must not round to integer 3');
  });

  it('F10-T1-02: Upgrade tiers 1-5 on Tanks 5 and 8 produce strictly increasing fractional damages', () => {
    const h = makeHarness();
    const { t5, t8 } = getTanks5to9(h);
    for (const [tank, base] of [[t5, 1.4], [t8, 2.8]]) {
      let prev = base;
      for (let tier = 1; tier <= 5; tier++) {
        h.equipTank(tank, { upgrades: { damage: tier } });
        const d = h.Game.getTankComputedStats(tank.id).damage;
        assert.ok(d > prev, `${tank.id} tier ${tier} damage (${d}) must exceed tier ${tier - 1} (${prev})`);
        approxEq(d, +(base * (1 + tier * 0.14)).toFixed(2), 0.02, `${tank.id} tier ${tier}`);
        prev = d;
      }
    }
  });

  it('F10-T1-03: WorldSim.damageTank applies exact fractional damage without rounding (10 x 1.4 = 14)', () => {
    const h = makeHarness();
    h.spawnTestArena({
      enemies: [{ code: '1', x: 10.5, z: 7.5, hp: 100, stationary: true }]
    });
    const e = h.sim.enemies[0];
    for (let i = 0; i < 10; i++) {
      h.sim.damageTank(e, 1.4);
    }
    approxEq(e.hp, 86, 1e-5, '10 hits of 1.4 must reduce 100 HP to exact 86');
  });

  it('F10-T1-04: Co-op/Duel fire packet transmits bodyAngle and remote peer spawns fixed-hull shots along packet.bodyAngle', () => {
    const { hub, host, guest } = setupCoopPair({ hostTankIndex: 5, guestTankIndex: 0 }); // Tank 6 on Host
    host.sim.player.bodyAngle = 0;
    host.sim.player.turretAngle = Math.PI / 2;

    const guestRemote = guest.sim.remotePlayers.get('host');
    assert.ok(guestRemote, 'Guest must track host in remotePlayers');
    guestRemote.bodyAngle = Math.PI; // stale angle to verify packet.bodyAngle overrides it

    host.stepSim(1 / 60, 1 / 60, {
      aimWorldX: host.sim.player.x,
      aimWorldZ: host.sim.player.z + 6,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    const firePkts = hub.packetLog.filter((p) => p.type === 'fire');
    assert.ok(firePkts.length >= 1, 'Host must emit fire packet');
    assert.ok(typeof firePkts[0].data.bodyAngle === 'number', 'fire packet must include bodyAngle');

    hub.flush();
    assert.equal(guest.sim.bullets.length, 10, 'Guest must spawn 10 remote Tank 6 projectiles');
    for (const b of guest.sim.bullets) {
      assert.ok(b.vx > 1 && Math.abs(b.vz) < Math.abs(b.vx), 'Remote Tank 6 bullets must follow packet.bodyAngle (0)');
    }
  });

  it('F10-T1-05: Tank 9 command detonation transmits detonate packet and explodes remote Tank 9 projectile on peer', () => {
    const { hub, host, guest } = setupDuelPair({ hostTankIndex: 8, guestTankIndex: 0 }); // Tank 9 on Host

    host.stepSim(1 / 60, 1 / 60, {
      aimWorldX: host.sim.player.x + 10,
      aimWorldZ: host.sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });
    hub.flush();
    assert.equal(guest.sim.bullets.length, 1, 'Guest must have Host Tank 9 shot in flight');

    host.stepSim(0.10, 1 / 60, {
      aimWorldX: host.sim.player.x + 10,
      aimWorldZ: host.sim.player.z,
      aimActive: true,
      firing: false,
      fireJustPressed: false
    });
    host.stepSim(1 / 60, 1 / 60, {
      aimWorldX: host.sim.player.x + 10,
      aimWorldZ: host.sim.player.z,
      aimActive: true,
      firing: true,
      fireJustPressed: true
    });

    const detPkts = hub.packetLog.filter((p) => p.type === 'detonate');
    assert.ok(detPkts.length >= 1, 'Host command detonation must transmit detonate packet');
    hub.flush();

    assert.equal(guest.sim.bullets.length, 0, 'Guest must explode remote Tank 9 projectile on detonate packet');
    assert.ok(guest.sim.scorchMarks.length >= 1, 'Guest must trigger AoE explosion scorch');
  });
});

// ============================================================================
// F11: Bigger, More Open Maps Across Modes
// ============================================================================
describe('Tier 1 — F11: Bigger, More Open Maps Across Modes', () => {
  it('F11-T1-01: Every map in LEVELS, SURVIVAL_MAP, DUEL_MAP, COOP_MAP, and MP_MAPS has valid borders and spawns', () => {
    const h = makeHarness();
    const D = h.Data;

    validateMapGrid(D.SURVIVAL_MAP, 'SURVIVAL_MAP');
    assert.ok(D.SURVIVAL_MAP.some((r) => r.includes('P')), 'SURVIVAL_MAP needs player spawn P');

    validateMapGrid(D.DUEL_MAP, 'DUEL_MAP');
    assert.ok(D.DUEL_MAP.some((r) => r.includes('1')) && D.DUEL_MAP.some((r) => r.includes('2')), 'DUEL_MAP needs spawns 1 & 2');

    validateMapGrid(D.COOP_MAP, 'COOP_MAP');
    assert.ok(D.COOP_MAP.some((r) => r.includes('1')) && D.COOP_MAP.some((r) => r.includes('2')), 'COOP_MAP needs spawns 1 & 2');

    for (const lvl of D.LEVELS) {
      validateMapGrid(lvl.map, `Level ${lvl.id}`);
      assert.ok(lvl.map.some((r) => r.includes('P')), `Level ${lvl.id} needs P spawn`);
    }

    for (const m of D.MP_MAPS) {
      validateMapGrid(m.map, `MP ${m.id}`);
      assert.ok(Array.isArray(m.spawns) && m.spawns.length >= 2, `MP ${m.id} needs spawns`);
      for (const [sx, sz] of m.spawns) {
        const ch = m.map[Math.floor(sz)][Math.floor(sx)];
        assert.ok(ch !== '#' && ch !== '~', `MP ${m.id} spawn (${sx},${sz}) cannot be inside wall/water`);
      }
    }
  });

  it('F11-T1-02: Expanded bigger, more open maps exist across Campaign, Survival, Duel, Co-op, and MP_MAPS', () => {
    const h = makeHarness();
    const D = h.Data;

    assert.ok(D.SURVIVAL_MAP[0].length >= 25 && D.SURVIVAL_MAP.length >= 15, `SURVIVAL_MAP must be expanded (${D.SURVIVAL_MAP[0].length}x${D.SURVIVAL_MAP.length})`);
    assert.ok(D.DUEL_MAP[0].length >= 25 && D.DUEL_MAP.length >= 15, `DUEL_MAP must be expanded (${D.DUEL_MAP[0].length}x${D.DUEL_MAP.length})`);
    assert.ok(D.COOP_MAP[0].length >= 25 && D.COOP_MAP.length >= 15, `COOP_MAP must be expanded (${D.COOP_MAP[0].length}x${D.COOP_MAP.length})`);
    assert.ok(
      D.LEVELS.some((l) => l.map[0].length >= 25 && l.map.length >= 15),
      'Campaign LEVELS must include expanded larger open maps (>=25x15)'
    );
    const bigMp = D.MP_MAPS.filter((m) => m.map[0].length >= 29 && m.map.length >= 15);
    assert.ok(bigMp.length >= 3, `Expected >= 3 big open MP_MAPS, found ${bigMp.length}`);
  });

  it('F11-T1-03: All campaign keys/enemies and MP_MAPS enemySpawns are BFS-reachable from player spawn', () => {
    const h = makeHarness();
    const D = h.Data;

    for (const lvl of D.LEVELS) {
      h.Game.startCampaignLevel(lvl.id);
      const sim = h.sim;
      const vis = bfsReachable(sim.grid, Math.floor(sim.player.x), Math.floor(sim.player.z));
      assert.ok(sim.enemies.length > 0, `Level ${lvl.id} must have enemies`);
      for (const pk of sim.pickups) {
        if (pk.type === 'key') {
          assert.equal(vis[Math.floor(pk.z)][Math.floor(pk.x)], 1, `Level ${lvl.id} key unreachable`);
        }
      }
      for (const e of sim.enemies) {
        if (!e.isStationary) {
          assert.equal(vis[Math.floor(e.z)][Math.floor(e.x)], 1, `Level ${lvl.id} enemy unreachable`);
        }
      }
    }

    for (const m of D.MP_MAPS) {
      h.sim.loadMap(m.map, m.biome, true, false, true, m);
      const vis = bfsReachable(h.sim.grid, Math.floor(h.sim.player.x), Math.floor(h.sim.player.z));
      for (const [ex, ez] of m.enemySpawns || []) {
        assert.equal(vis[Math.floor(ez)][Math.floor(ex)], 1, `MP ${m.id} enemySpawn (${ex},${ez}) unreachable`);
      }
    }
  });

  it('F11-T1-04: spawnSurvivalWave on a 31x17 map uses mapDef.enemySpawns including outer coordinates (x > 21 or z > 11)', () => {
    const h = makeHarness();
    const bigMap = h.Data.MP_MAPS.find((m) => m.map[0].length >= 31 && m.enemySpawns && m.enemySpawns.some(([x, z]) => x > 21 || z > 11));
    assert.ok(bigMap, 'Need a 31x17 MP_MAPS entry with outer enemySpawns');

    h.sim.loadMap(bigMap.map, bigMap.biome, true, false, false, bigMap);
    h.sim.wave = 1;
    h.sim.enemies = [];
    h.sim.spawnSurvivalWave();

    assert.ok(h.sim.enemies.length >= 2);
    const hasOuterSpawn = h.sim.enemies.some((e) => e.x > 21 || e.z > 11);
    assert.ok(hasOuterSpawn, 'spawnSurvivalWave must use mapDef.enemySpawns beyond legacy 21x11 bounds');
  });

  it('F11-T1-05: Wave 5 boss and wave crate in spawnSurvivalWave land on valid open tiles within dynamic bounds', () => {
    const h = makeHarness();
    const bigMap = h.Data.MP_MAPS.find((m) => m.map[0].length >= 31);
    assert.ok(bigMap);

    h.sim.loadMap(bigMap.map, bigMap.biome, true, false, false, bigMap);
    h.sim.wave = 5;
    h.sim.enemies = [];
    h.sim.spawnSurvivalWave();

    const boss = h.sim.enemies.find((e) => e.isBoss);
    assert.ok(boss, 'Wave 5 must spawn a boss');
    assert.ok(boss.x > 1 && boss.x < h.sim.cols - 1 && boss.z > 1 && boss.z < h.sim.rows - 1);
    const tile = h.sim.getTile(Math.floor(boss.x), Math.floor(boss.z));
    assert.equal(tile.type, 'empty', `Boss must spawn on empty tile, got ${tile.type}`);
  });
});

// ============================================================================
// F12: Full Saved Progress Reset (incl. v2)
// ============================================================================
describe('Tier 1 — F12: Full Saved Progress Reset (incl. v2)', () => {
  it('F12-T1-01: Game persists save data under block_tank_wars_save_v3', () => {
    const h = makeHarness();
    assert.ok(h.localStorage.getItem('block_tank_wars_save_v3') !== null, 'SAVE_KEY must be block_tank_wars_save_v3');
  });

  it('F12-T1-02: Booting with pre-seeded v2 save wipes coins, tanks, upgrades, supplies, stars, wave, and removes v2', () => {
    const h = makeHarness({
      localStorageSeed: {
        block_tank_wars_save_v2: {
          coins: 9999,
          selectedTank: 'dreadnought',
          unlockedTanks: ['rookie', 'artillery', 'tri_cannon', 'dreadnought'],
          upgrades: { rookie: { hp: 5, damage: 5, fireRate: 5, speed: 5 } },
          supplies: { mine: 10, shield: 10, repair: 10 },
          levelStars: { 1: 3, 2: 3 },
          unlockedLevel: 12,
          bestWave: 25
        }
      }
    });

    assert.equal(h.localStorage.getItem('block_tank_wars_save_v2'), null, 'v2 key must be deleted');
    assert.equal(h.Game.saveData.coins, 0);
    assert.equal(h.Game.saveData.selectedTank, 'rookie');
    assert.deepEqual(plain(h.Game.saveData.unlockedTanks), ['rookie']);
    assert.deepEqual(plain(h.Game.saveData.supplies), { mine: 0, shield: 0, repair: 0 });
    assert.deepEqual(plain(h.Game.saveData.levelStars), {});
    assert.equal(h.Game.saveData.unlockedLevel, 1);
    assert.equal(h.Game.saveData.bestWave, 0);
    assert.deepEqual(plain(h.Game.saveData.upgrades.rookie), { hp: 0, damage: 0, fireRate: 0, speed: 0 });
  });

  it('F12-T1-03: Booting with pre-seeded v1 save wipes all progress and removes v1', () => {
    const h = makeHarness({
      localStorageSeed: {
        block_tank_wars_save_v1: {
          coins: 5000,
          selectedTank: 'artillery',
          unlockedTanks: ['rookie', 'artillery'],
          unlockedLevel: 8
        }
      }
    });

    assert.equal(h.localStorage.getItem('block_tank_wars_save_v1'), null, 'v1 key must be deleted');
    assert.equal(h.Game.saveData.coins, 0);
    assert.equal(h.Game.saveData.selectedTank, 'rookie');
    assert.deepEqual(plain(h.Game.saveData.unlockedTanks), ['rookie']);
    assert.equal(h.Game.saveData.unlockedLevel, 1);
  });

  it('F12-T1-04: Fresh boot initializes zeroed v3 upgrades for all >= 9 tanks', () => {
    const h = makeHarness();
    assert.ok(h.Data.TANKS.length >= 9);
    for (const t of h.Data.TANKS) {
      assert.deepEqual(plain(h.Game.saveData.upgrades[t.id]), { hp: 0, damage: 0, fireRate: 0, speed: 0 });
    }
  });

  it('F12-T1-05: Subsequent v3 progress after wipe is preserved across reload()', () => {
    const h = makeHarness({
      localStorageSeed: {
        block_tank_wars_save_v2: { coins: 7777, unlockedLevel: 10 }
      }
    });
    assert.equal(h.Game.saveData.coins, 0);

    const { t5 } = getTanks5to9(h);
    h.Game.addCoins(t5.cost + 300);
    h.Game.previewTankId = t5.id;
    h.Game.buyPreviewTank();
    h.Game.saveData.upgrades[t5.id].hp = 1;
    h.Game.saveData.supplies.mine = 2;
    h.Game.saveData.levelStars[1] = 3;
    h.Game.saveData.unlockedLevel = 2;
    h.Game.save();

    h.reload();
    assert.equal(h.Game.saveData.coins, 300);
    assert.equal(h.Game.saveData.selectedTank, t5.id);
    assert.ok(h.Game.saveData.unlockedTanks.includes(t5.id));
    assert.equal(h.Game.saveData.upgrades[t5.id].hp, 1);
    assert.equal(h.Game.saveData.supplies.mine, 2);
    assert.equal(h.Game.saveData.unlockedLevel, 2);
  });
});

// ============================================================================
// F13: Co-op Pickup Synchronization Fix
// ============================================================================
describe('Tier 1 — F13: Co-op Pickup Synchronization Fix', () => {
  it('F13-T1-01: All spawned pickups receive unique numeric ids', () => {
    const h = makeHarness();
    h.spawnTestArena({
      enemies: [{ code: '1', x: 8.5, z: 7.5, hp: 10, stationary: true }]
    });
    h.sim.spawnCoins(5.5, 5.5, 48);
    h.sim.spawnCrateLoot(6.5, 5.5);
    h.sim.damageTank(h.sim.enemies[0], 50);

    assert.ok(h.sim.pickups.length >= 2, 'Should have multiple spawned pickups');
    const ids = new Set();
    for (const pk of h.sim.pickups) {
      assert.equal(typeof pk.id, 'number', `Pickup ${pk.type} missing numeric id`);
      assert.ok(Number.isFinite(pk.id));
      assert.ok(!ids.has(pk.id), `Duplicate pickup id ${pk.id}`);
      ids.add(pk.id);
    }
  });

  it('F13-T1-02: Host coop_world_sync includes id and value for coins and Guest syncPickupsFromHost preserves both', () => {
    const { hub, host, guest } = setupCoopPair();
    host.sim.pickups = [];
    host.sim.spawnCoins(2.5, 2.5, 15);
    assert.ok(host.sim.pickups.length >= 1);
    const coinPk = host.sim.pickups[0];

    host.stepSim(0.10, 1 / 60, {});
    const syncPkt = hub.packetLog.filter((p) => p.type === 'coop_world_sync').pop();
    assert.ok(syncPkt, 'Host must send coop_world_sync');
    const wirePk = syncPkt.data.pickups.find((p) => p.id === coinPk.id);
    assert.ok(wirePk, 'coop_world_sync must carry pickup id');
    assert.equal(wirePk.value, coinPk.value, 'coop_world_sync must carry coin value');

    hub.flush();
    const guestPk = guest.sim.pickups.find((p) => p.id === coinPk.id);
    assert.ok(guestPk, 'Guest must receive pickup');
    assert.equal(guestPk.value, coinPk.value, 'Guest pickup must preserve value');
  });

  it('F13-T1-03: Guest collecting a coin adds exact value once, sends pickup_collect, and removes it on Host and Guest', () => {
    const { hub, host, guest } = setupCoopPair();
    host.sim.pickups = [];
    host.sim.spawnCoins(guest.sim.player.x, guest.sim.player.z, 12);
    const coinPk = host.sim.pickups[0];

    host.stepSim(0.10, 1 / 60, {});
    hub.flush();
    assert.equal(guest.sim.pickups.length, 1);

    const coinsBefore = guest.Game.saveData.coins;
    guest.stepSim(0.05, 1 / 60, {});
    assert.equal(guest.sim.coinsEarned, coinPk.value, 'Guest coinsEarned must equal coin value (not NaN)');
    assert.equal(guest.Game.saveData.coins, coinsBefore + coinPk.value);
    assert.equal(guest.sim.pickups.length, 0, 'Guest must remove collected coin locally');

    const collectPkts = hub.packetLog.filter((p) => p.type === 'pickup_collect');
    assert.equal(collectPkts.length, 1, 'Guest must send pickup_collect to Host');
    assert.equal(collectPkts[0].data.pickupId, coinPk.id);

    hub.flush();
    assert.equal(host.sim.pickups.length, 0, 'Host must remove pickup upon receiving pickup_collect');

    // Subsequent sync cycle must keep 0 pickups on both
    host.stepSim(0.10, 1 / 60, {});
    hub.flush();
    assert.equal(host.sim.pickups.length, 0);
    assert.equal(guest.sim.pickups.length, 0);
  });

  it('F13-T1-04: Guest collecting medkit/shield/mine_pack applies effect once and does not respawn after sync', () => {
    const { hub, host, guest } = setupCoopPair();
    host.sim.pickups = [];
    const gx = guest.sim.player.x;
    const gz = guest.sim.player.z;
    host.sim.pickups.push({ id: 9001, type: 'medkit', x: gx, z: gz, bob: 0 });
    guest.sim.player.hp = 40;

    host.stepSim(0.10, 1 / 60, {});
    hub.flush();

    guest.stepSim(0.05, 1 / 60, {});
    assert.ok(guest.sim.player.hp > 40, 'Guest medkit must heal player');
    const hpAfterHeal = guest.sim.player.hp;
    assert.equal(guest.sim.pickups.length, 0);

    hub.flush();
    assert.equal(host.sim.pickups.length, 0);

    host.stepSim(0.10, 1 / 60, {});
    hub.flush();
    assert.equal(guest.sim.pickups.length, 0, 'Medkit must NOT respawn on Guest');
    assert.equal(guest.sim.player.hp, hpAfterHeal, 'Guest must not heal twice');
  });

  it('F13-T1-05: Guest breaking a crate locally in Co-op does NOT spawn local un-synced ghost pickups', () => {
    const { guest } = setupCoopPair();
    guest.sim.pickups = [];
    guest.sim.spawnCrateLoot(5.5, 5.5);
    assert.equal(guest.sim.pickups.length, 0, 'Guest must suppress local crate loot drops in Co-op');
  });
});

// ============================================================================
// F14: Live Server & Browser WebGL Verification
// ============================================================================
describe('Tier 1 — F14: Live Server & Browser WebGL Verification', () => {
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

  it('F14-T1-01: HTTP server responds 200 OK for index.html, CSS, and all JS assets', async () => {
    const { baseUrl } = await ensureLiveReady();
    const assets = [
      '/',
      '/css/style.css',
      '/js/audio.js',
      '/js/textures.js',
      '/js/renderer3d.js',
      '/js/data.js',
      '/js/entities.js',
      '/js/network.js',
      '/js/game.js'
    ];
    for (const p of assets) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 200, `Expected 200 OK for ${p}`);
      await res.text();
    }
  });

  it('F14-T1-02: Live Chrome page initializes WebGL, renders #tank-roster >= 9 tanks, with zero runtime errors', async () => {
    const { baseUrl, browser: root } = await ensureLiveReady();
    const tab = await root.openTab(baseUrl);
    try {
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Renderer3D && window.BTW.Renderer3D.gl));
      const glResult = await tab.verifyWebGLFrame();
      assert.equal(glResult.ok, true, 'WebGL frame check must succeed');

      const tankCount = await tab.evaluate(() => document.querySelectorAll('#tank-roster .tank-card').length);
      assert.ok(tankCount >= 9, `Expected >= 9 tank cards in live DOM, got ${tankCount}`);
      tab.assertNoErrors('F14-T1-02');
    } finally {
      await tab.close();
    }
  });

  it('F14-T1-03: Live Hangar preview clicking through Tanks 5-9 updates preview title and renders WebGL with zero errors', async () => {
    const { baseUrl, browser: root } = await ensureLiveReady();
    const tab = await root.openTab(baseUrl);
    try {
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Data && window.BTW.Data.TANKS.length >= 9));
      const newNames = await tab.evaluate(() => window.BTW.Data.TANKS.slice(4).map((t) => t.name));
      for (let i = 0; i < newNames.length; i++) {
        const cardIdx = 4 + i;
        await tab.evaluate((idx) => {
          const cards = document.querySelectorAll('#tank-roster .tank-card');
          cards[idx].click();
        }, cardIdx);
        const shownName = await tab.evaluate(() => document.getElementById('preview-tank-name').textContent);
        assert.equal(shownName, newNames[i], `Preview should show ${newNames[i]}`);
        await tab.verifyWebGLFrame();
      }
      tab.assertNoErrors('F14-T1-03');
    } finally {
      await tab.close();
    }
  });

  it('F14-T1-04: Live Survival gameplay smoke with movement and firing runs cleanly with zero errors', async () => {
    const { baseUrl, browser: root } = await ensureLiveReady();
    const tab = await root.openTab(baseUrl);
    try {
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Game));
      await tab.clickSelector('#btn-start-survival');
      await tab.waitFor(() => Boolean(window.BTW.Game.state === 'playing' && window.BTW.Game.sim && window.BTW.Game.sim.player));

      await tab.mouseMove(760, 360);
      await tab.keyDown('KeyD');
      await tab.mouseDown(760, 360, 'left');
      await new Promise((r) => setTimeout(r, 250));
      await tab.mouseUp(760, 360, 'left');
      await tab.keyUp('KeyD');

      const glRes = await tab.verifyWebGLFrame();
      assert.equal(glRes.ok, true);
      tab.assertNoErrors('F14-T1-04');
    } finally {
      await tab.close();
    }
  });

  it('F14-T1-05: Live browser save reset wipes block_tank_wars_save_v2 and preserves subsequent v3 progress across reload', async () => {
    const { baseUrl, browser: root } = await ensureLiveReady();
    const tab = await root.openTab(baseUrl);
    try {
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Game));
      await tab.evaluate(() => {
        localStorage.clear();
        localStorage.setItem('block_tank_wars_save_v2', JSON.stringify({
          coins: 8888,
          selectedTank: 'dreadnought',
          unlockedTanks: ['rookie', 'dreadnought'],
          unlockedLevel: 9
        }));
      });
      await tab.reload({ ignoreCache: true });
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Game.saveData));

      const afterWipe = await tab.evaluate(() => ({
        v2: localStorage.getItem('block_tank_wars_save_v2'),
        v3: localStorage.getItem('block_tank_wars_save_v3'),
        coins: window.BTW.Game.saveData.coins,
        selected: window.BTW.Game.saveData.selectedTank,
        unlocked: window.BTW.Game.saveData.unlockedTanks
      }));
      assert.equal(afterWipe.v2, null);
      assert.ok(afterWipe.v3 !== null);
      assert.equal(afterWipe.coins, 0);
      assert.equal(afterWipe.selected, 'rookie');
      assert.deepEqual(afterWipe.unlocked, ['rookie']);

      await tab.evaluate(() => {
        window.BTW.Game.addCoins(420);
      });
      await tab.reload({ ignoreCache: true });
      await tab.waitFor(() => Boolean(window.BTW && window.BTW.Game && window.BTW.Game.saveData));
      const coinsAfterReload = await tab.evaluate(() => window.BTW.Game.saveData.coins);
      assert.equal(coinsAfterReload, 420);

      await tab.evaluate(() => localStorage.clear());
      tab.assertNoErrors('F14-T1-05');
    } finally {
      await tab.close();
    }
  });
});
