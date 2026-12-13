'use strict';

const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { ensureServer } = require('./helpers/server_manager');
const { launchBrowser } = require('./helpers/cdp_harness');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForGameReady(session, timeoutMs = 15000) {
  await session.waitFor(() => {
    const G = window.BTW && window.BTW.Game;
    const R = window.BTW && window.BTW.Renderer3D;
    const D = window.BTW && window.BTW.Data;
    return Boolean(G && G.saveData && R && R.gl && D && Array.isArray(D.TANKS) && D.TANKS.length >= 4);
  }, { timeoutMs });
}

async function scrollAndClick(session, selector) {
  await session.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`scrollAndClick: missing element "${sel}"`);
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, selector);
  await sleep(30);
  await session.clickSelector(selector);
}

async function humanClickAt(session, x, y, holdMs = 80, button = 'left') {
  await session.mouseMove(x, y);
  await session.mouseDown(x, y, button);
  await sleep(holdMs);
  await session.mouseUp(x, y, button);
}

async function fundGameSave(session, coins = 50000, unlockNewTanks = false) {
  await session.evaluate((amt, shouldUnlockNew) => {
    const G = window.BTW.Game;
    const tanks = (window.BTW && window.BTW.Data && window.BTW.Data.TANKS) || [];
    G.saveData.coins = amt;
    if (shouldUnlockNew) {
      for (const nt of tanks.slice(4)) {
        if (!G.saveData.unlockedTanks.includes(nt.id)) {
          G.saveData.unlockedTanks.push(nt.id);
        }
      }
    }
    G.save();
    G.renderHangarUI();
  }, coins, unlockNewTanks);
}

describe('Tier 4: Real-World Chrome CDP End-to-End Scenarios (T4-S1 .. T4-S7)', () => {
  let serverHandle = null;
  let baseUrl = process.env.BTW_BASE_URL || 'http://localhost:8080';
  let activeBrowser = null;

  const launchOpts = () => ({
    headless: process.env.BTW_HEADLESS !== 'false',
    noSandbox: process.env.BTW_NO_SANDBOX === '1',
    viewport: { width: 1280, height: 720 }
  });

  before(async () => {
    serverHandle = await ensureServer({
      allowFallbackPort: process.env.BTW_ALLOW_FALLBACK === '1'
    });
    baseUrl = serverHandle.baseUrl;
  });

  afterEach(async () => {
    if (activeBrowser) {
      await activeBrowser.close().catch(() => {});
      activeBrowser = null;
    }
  });

  after(async () => {
    if (serverHandle) {
      await serverHandle.stop().catch(() => {});
      serverHandle = null;
    }
  });

  it('T4-S1: Legacy player save wipe (v1 + v2 + stale v3) & fresh v3 reload persistence', async () => {
    activeBrowser = await launchBrowser(launchOpts());
    await activeBrowser.navigate(baseUrl);
    await waitForGameReady(activeBrowser);
    activeBrowser.clearErrors();

    // Seed legacy v1, v2, and stale v3 saves, then reload
    await activeBrowser.evaluate(() => {
      localStorage.setItem('block_tank_wars_save_v1', JSON.stringify({
        coins: 4321,
        unlockedTanks: ['rookie', 'artillery']
      }));
      localStorage.setItem('block_tank_wars_save_v2', JSON.stringify({
        coins: 9999,
        selectedTank: 'dreadnought',
        unlockedTanks: ['rookie', 'artillery', 'tri_cannon', 'dreadnought'],
        upgrades: { rookie: { hp: 5, damage: 5, fireRate: 5, speed: 5 } },
        supplies: { mine: 9, shield: 9, repair: 9 },
        levelStars: { 1: 3, 2: 3 },
        unlockedLevel: 12,
        bestWave: 20
      }));
      localStorage.setItem('block_tank_wars_save_v3', JSON.stringify({
        coins: 555,
        selectedTank: 'dreadnought',
        unlockedTanks: ['rookie', 'dreadnought']
      }));
    });

    await activeBrowser.reload({ ignoreCache: true });
    await waitForGameReady(activeBrowser);

    const resetState = await activeBrowser.evaluate(() => {
      const G = window.BTW.Game;
      const D = window.BTW.Data;
      const cards = Array.from(document.querySelectorAll('#tank-roster .tank-card'));
      const unlockedCards = cards.filter((c) => !c.classList.contains('locked'));
      return {
        v1: localStorage.getItem('block_tank_wars_save_v1'),
        v2: localStorage.getItem('block_tank_wars_save_v2'),
        v3Raw: localStorage.getItem('block_tank_wars_save_v3'),
        uiCoins: document.getElementById('ui-coins').textContent,
        uiStars: document.getElementById('ui-stars').textContent,
        expectedStarsTotal: `0 / ${D.LEVELS.length * 3}`,
        unlockedCardCount: unlockedCards.length,
        equippedTag: unlockedCards[0] ? unlockedCards[0].querySelector('.tank-card-tag').textContent : '',
        saveData: G.saveData
      };
    });

    assert.equal(resetState.v1, null, 'v1 save must be wiped from localStorage');
    assert.equal(resetState.v2, null, 'v2 save must be wiped from localStorage');
    assert.ok(resetState.v3Raw, 'Fresh v3 save must be persisted');
    const v3 = JSON.parse(resetState.v3Raw);
    assert.equal(v3.coins, 0, 'Coins must reset to 0');
    assert.equal(v3.selectedTank, 'rookie', 'Selected tank must reset to rookie');
    assert.deepEqual(v3.unlockedTanks, ['rookie'], 'Only rookie must be unlocked');
    assert.deepEqual(v3.supplies, { mine: 0, shield: 0, repair: 0 }, 'Supplies must reset to 0');
    assert.equal(v3.unlockedLevel, 1, 'Unlocked level must reset to 1');
    assert.equal(v3.bestWave, 0, 'Best wave must reset to 0');
    assert.equal(resetState.uiCoins, '0');
    assert.equal(resetState.uiStars, resetState.expectedStarsTotal);
    assert.equal(resetState.unlockedCardCount, 1);
    assert.equal(resetState.equippedTag, 'EQUIPPED');

    // Verify Campaign Mission 2 is locked in UI
    await scrollAndClick(activeBrowser, '#btn-open-campaign');
    const level2Locked = await activeBrowser.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('#levels-grid .level-card'));
      return Boolean(cards[1] && cards[1].classList.contains('locked'));
    });
    assert.equal(level2Locked, true, 'Campaign Mission 2 must be locked after save reset');
    await scrollAndClick(activeBrowser, '#btn-back-hangar');

    // Seed coins in v3 (no v1/v2), unlock Tank 5 via real UI click, reload and verify persistence
    await activeBrowser.evaluate(() => {
      window.BTW.Game.addCoins(2500);
      window.BTW.Game.renderHangarUI();
    });
    await scrollAndClick(activeBrowser, '#tank-roster .tank-card:nth-child(5)');
    await scrollAndClick(activeBrowser, '#btn-buy-tank');

    await activeBrowser.reload({ ignoreCache: true });
    await waitForGameReady(activeBrowser);

    const afterReload = await activeBrowser.evaluate(() => {
      const G = window.BTW.Game;
      const t5 = window.BTW.Data.TANKS[4];
      return {
        coins: G.saveData.coins,
        unlocked: G.saveData.unlockedTanks,
        selected: G.saveData.selectedTank,
        t5Id: t5 ? t5.id : null,
        t5Cost: t5 ? t5.cost : 0
      };
    });
    assert.ok(afterReload.t5Id, 'Tank 5 must exist in TANKS.slice(4)');
    assert.equal(afterReload.coins, 2500 - afterReload.t5Cost, 'v3 coins must persist across reload');
    assert.ok(afterReload.unlocked.includes(afterReload.t5Id), 'v3 unlocked Tank 5 must persist across reload');
    assert.equal(afterReload.selected, afterReload.t5Id);

    await activeBrowser.verifyWebGLFrame();
    activeBrowser.assertNoErrors('T4-S1');
  });

  it('T4-S2: Hangar 3D inspection (rAF WebGL), unlocking & upgrading dynamically discovered Tanks 5-9', async () => {
    activeBrowser = await launchBrowser(launchOpts());
    await activeBrowser.navigate(baseUrl);
    await waitForGameReady(activeBrowser);
    await fundGameSave(activeBrowser, 50000, false);
    activeBrowser.clearErrors();

    const meta = await activeBrowser.evaluate(() => {
      const tanks = window.BTW.Data.TANKS;
      return {
        totalCount: tanks.length,
        newTanks: tanks.slice(4, 9).map((t, idx) => ({ idx: idx + 4, id: t.id, name: t.name, cost: t.cost })),
        rosterTitle: document.getElementById('hangar-roster-title').textContent
      };
    });

    assert.equal(meta.newTanks.length, 5, 'Expected 5 new tanks in TANKS.slice(4)');
    assert.ok(meta.rosterTitle.includes(String(meta.totalCount)), `Roster title "${meta.rosterTitle}" should reflect ${meta.totalCount} tanks`);

    let expectedCoins = 50000;
    for (const nt of meta.newTanks) {
      const cardSel = `#tank-roster .tank-card:nth-child(${nt.idx + 1})`;
      await scrollAndClick(activeBrowser, cardSel);

      const previewName = await activeBrowser.evaluate(() => document.getElementById('preview-tank-name').textContent);
      assert.equal(previewName, nt.name, `Preview title should match ${nt.name}`);

      // Verify live 3D WebGL turntable frame for this tank
      const glRes = await activeBrowser.verifyWebGLFrame({ minNonBgPixels: 40, minUniqueColors: 4 });
      assert.equal(glRes.ok, true);

      // Unlock tank via UI
      await scrollAndClick(activeBrowser, '#btn-buy-tank');
      expectedCoins -= nt.cost;

      const postBuy = await activeBrowser.evaluate(() => ({
        coins: window.BTW.Game.saveData.coins,
        uiCoins: document.getElementById('ui-coins').textContent,
        playDisplay: getComputedStyle(document.getElementById('play-buttons-row')).display,
        specsText: document.getElementById('preview-tank-specs').textContent
      }));
      assert.equal(postBuy.coins, expectedCoins);
      assert.equal(postBuy.uiCoins, String(expectedCoins));
      assert.notEqual(postBuy.playDisplay, 'none', `Play buttons should be visible after unlocking ${nt.id}`);
      assert.ok(postBuy.specsText.trim().length > 0, `Specs box should describe ${nt.id}`);
    }

    // Purchase a Firepower upgrade and a Supply item on Tank 9 via UI
    await scrollAndClick(activeBrowser, '#upgrade-list .upgrade-row:nth-child(2) button');
    await scrollAndClick(activeBrowser, '#supply-grid .supply-card:nth-child(1) button');

    const postUp = await activeBrowser.evaluate(() => {
      const G = window.BTW.Game;
      const t9Id = window.BTW.Data.TANKS[8].id;
      const rawSave = localStorage.getItem('block_tank_wars_save_v3') || localStorage.getItem('block_tank_wars_save_v2');
      const saved = JSON.parse(rawSave);
      return {
        damageTier: G.saveData.upgrades[t9Id].damage,
        mineCount: G.saveData.supplies.mine,
        savedCoins: saved.coins,
        memCoins: G.saveData.coins
      };
    });
    assert.equal(postUp.damageTier, 1, 'Firepower upgrade tier should increment to 1');
    assert.equal(postUp.mineCount, 1, 'Landmine supply should increment to 1');
    assert.equal(postUp.savedCoins, postUp.memCoins);

    const png = await activeBrowser.captureScreenshot();
    assert.ok(png.length > 5000, `Expected non-empty Hangar screenshot PNG, got ${png.length} bytes`);
    activeBrowser.assertNoErrors('T4-S2');
  });

  it('T4-S3: Tank 5 dual weapons & Tank 8 fixed-hull large MGs live battle input', async () => {
    activeBrowser = await launchBrowser(launchOpts());
    await activeBrowser.navigate(baseUrl);
    await waitForGameReady(activeBrowser);
    await fundGameSave(activeBrowser, 50000, true);
    activeBrowser.clearErrors();

    // Select Tank 5 (index 4) and launch Solo Survival
    await scrollAndClick(activeBrowser, '#tank-roster .tank-card:nth-child(5)');
    await scrollAndClick(activeBrowser, '#btn-start-survival');
    await activeBrowser.waitFor(() => {
      const hud = document.getElementById('screen-hud');
      return Boolean(hud && hud.classList.contains('active') && window.BTW.Game.sim && window.BTW.Game.sim.player);
    });
    await activeBrowser.verifyWebGLFrame();

    // Dynamically pick an unobstructed open lane (>= 3 empty tiles ahead) around player so Tank 5 front MGs have clear flight space
    const lane = await activeBrowser.evaluate(() => {
      const sim = window.BTW.Game.sim;
      const c0 = Math.floor(sim.player.x);
      const r0 = Math.floor(sim.player.z);
      const isOpen = (c, r) => {
        const t = sim.getTile(c, r);
        return Boolean(t && t.type === 'empty');
      };
      const candidates = [
        { key: 'KeyW', dir: 'North', dc: 0, dr: -1, aimX: 960, aimY: 360, aimDir: 'East', mgAxis: 'north', mslAxis: 'east' },
        { key: 'KeyS', dir: 'South', dc: 0, dr: 1, aimX: 960, aimY: 360, aimDir: 'East', mgAxis: 'south', mslAxis: 'east' },
        { key: 'KeyD', dir: 'East', dc: 1, dr: 0, aimX: 640, aimY: 620, aimDir: 'South', mgAxis: 'east', mslAxis: 'south' },
        { key: 'KeyA', dir: 'West', dc: -1, dr: 0, aimX: 640, aimY: 620, aimDir: 'South', mgAxis: 'west', mslAxis: 'south' }
      ];
      for (const cand of candidates) {
        if (isOpen(c0 + cand.dc, r0 + cand.dr) && isOpen(c0 + cand.dc * 2, r0 + cand.dr * 2) && isOpen(c0 + cand.dc * 3, r0 + cand.dr * 3)) {
          return cand;
        }
      }
      return candidates[2];
    });

    // Drive along the open hull lane while aiming cursor orthogonally and holding left mouse button
    await activeBrowser.keyDown(lane.key);
    await sleep(220);
    await activeBrowser.mouseMove(lane.aimX, lane.aimY);
    await activeBrowser.mouseDown(lane.aimX, lane.aimY, 'left');

    const t5Samples = [];
    for (let i = 0; i < 14; i++) {
      await sleep(45);
      const snap = await activeBrowser.evaluate(() => {
        const sim = window.BTW.Game.sim;
        return {
          bodyAngle: sim.player.bodyAngle,
          turretAngle: sim.player.turretAngle,
          bullets: sim.bullets.map((b) => ({ kind: b.kind, damage: b.damage, vx: b.vx, vz: b.vz }))
        };
      });
      t5Samples.push(snap);
    }

    await activeBrowser.mouseUp(lane.aimX, lane.aimY, 'left');
    await activeBrowser.keyUp(lane.key);

    const allT5Bullets = t5Samples.flatMap((s) => s.bullets);
    const mgBullets = allT5Bullets.filter((b) => b.damage < 10);
    const sideMissiles = allT5Bullets.filter((b) => b.damage >= 100);
    const matchesAxis = (b, axis) => {
      if (axis === 'north') return b.vz < -Math.abs(b.vx);
      if (axis === 'south') return b.vz > Math.abs(b.vx);
      if (axis === 'east') return b.vx > Math.abs(b.vz);
      return b.vx < -Math.abs(b.vz);
    };
    assert.ok(mgBullets.length >= 2, `Tank 5 must fire rapid front MG bullets while held, got ${mgBullets.length}`);
    assert.ok(sideMissiles.length >= 1, `Tank 5 must fire high-damage side missiles toward cursor, got ${sideMissiles.length}`);
    assert.ok(mgBullets.some((b) => matchesAxis(b, lane.mgAxis)), `Tank 5 front MGs must travel ${lane.dir} with hull`);
    assert.ok(sideMissiles.some((b) => matchesAxis(b, lane.mslAxis)), `Tank 5 side missiles must travel ${lane.aimDir} toward cursor`);

    // Pause -> Hangar -> Equip Tank 8 (index 7)
    await scrollAndClick(activeBrowser, '#btn-pause');
    await activeBrowser.waitFor(() => document.getElementById('modal-pause').classList.contains('active'));
    await scrollAndClick(activeBrowser, '#btn-quit-pause');
    await activeBrowser.waitFor(() => document.getElementById('screen-hangar').classList.contains('active'));

    await scrollAndClick(activeBrowser, '#tank-roster .tank-card:nth-child(8)');
    await scrollAndClick(activeBrowser, '#btn-start-survival');
    await activeBrowser.waitFor(() => {
      const hud = document.getElementById('screen-hud');
      return Boolean(hud && hud.classList.contains('active') && window.BTW.Game.sim && window.BTW.Game.sim.player);
    });

    // Aim cursor South (640, 620) while hull faces East (default bodyAngle 0) and hold Space
    await activeBrowser.mouseMove(640, 620);
    await activeBrowser.keyDown('Space');

    const t8Bullets = [];
    for (let i = 0; i < 8; i++) {
      await sleep(45);
      const list = await activeBrowser.evaluate(() =>
        window.BTW.Game.sim.bullets.map((b) => ({ damage: b.damage, vx: b.vx, vz: b.vz }))
      );
      t8Bullets.push(...list);
    }
    await activeBrowser.keyUp('Space');

    assert.ok(t8Bullets.length >= 2, `Tank 8 must fire rapid large MGs while Space is held, got ${t8Bullets.length}`);
    assert.ok(
      t8Bullets.some((b) => Math.abs(b.damage - 2.8) < 0.05),
      `Tank 8 MG damage must be 2.8 (10% of 28), saw: ${JSON.stringify(t8Bullets.slice(0, 4))}`
    );
    assert.ok(
      t8Bullets.every((b) => b.vx > Math.abs(b.vz)),
      'Tank 8 fixed-forward MGs must fire East along hull, ignoring South cursor'
    );

    activeBrowser.assertNoErrors('T4-S3');
  });

  it('T4-S4: Tank 6 side artillery spread & Tank 7 staggered homing live battle input', async () => {
    activeBrowser = await launchBrowser(launchOpts());
    await activeBrowser.navigate(baseUrl);
    await waitForGameReady(activeBrowser);
    await fundGameSave(activeBrowser, 50000, true);
    activeBrowser.clearErrors();

    // Equip Tank 6 (index 5) and start Solo Survival
    await scrollAndClick(activeBrowser, '#tank-roster .tank-card:nth-child(6)');
    await scrollAndClick(activeBrowser, '#btn-start-survival');
    await activeBrowser.waitFor(() => {
      const hud = document.getElementById('screen-hud');
      return Boolean(hud && hud.classList.contains('active') && window.BTW.Game.sim && window.BTW.Game.sim.player);
    });
    await activeBrowser.verifyWebGLFrame();

    // Fire once while polling sim.bullets during the click so fast/short-range shots are captured in flight
    await activeBrowser.mouseMove(900, 420);
    await activeBrowser.mouseDown(900, 420, 'left');
    let maxSpreadSeen = 0;
    let spreadDamages = [];
    for (let i = 0; i < 8; i++) {
      await sleep(45);
      const list = await activeBrowser.evaluate(() =>
        window.BTW.Game.sim.bullets.map((b) => ({ damage: b.damage, vx: b.vx, vz: b.vz }))
      );
      if (list.length > maxSpreadSeen) {
        maxSpreadSeen = list.length;
        spreadDamages = list.map((b) => b.damage);
      }
    }
    await activeBrowser.mouseUp(900, 420, 'left');
    assert.ok(maxSpreadSeen >= 8, `Tank 6 must emit 2x5 spread artillery projectiles (observed max ${maxSpreadSeen} in flight)`);
    assert.ok(spreadDamages.every((d) => d === 14), `Each Tank 6 projectile must deal 14 dmg (50% of 28), got ${JSON.stringify(spreadDamages)}`);

    // Return to Hangar, equip Tank 7 (index 6), enter Solo Survival and wait for live enemies
    await scrollAndClick(activeBrowser, '#btn-pause');
    await activeBrowser.waitFor(() => document.getElementById('modal-pause').classList.contains('active'));
    await scrollAndClick(activeBrowser, '#btn-quit-pause');
    await activeBrowser.waitFor(() => document.getElementById('screen-hangar').classList.contains('active'));

    await scrollAndClick(activeBrowser, '#tank-roster .tank-card:nth-child(7)');
    await scrollAndClick(activeBrowser, '#btn-start-survival');
    await activeBrowser.waitFor(() => {
      const sim = window.BTW.Game && window.BTW.Game.sim;
      return Boolean(sim && sim.player && sim.enemies.length > 0);
    }, { timeoutMs: 8000 });

    // Place/move an enemy onto a verified empty off-axis tile near (player.x + 5, player.z - 2)
    await activeBrowser.evaluate(() => {
      const sim = window.BTW.Game.sim;
      window.__t4s4NextId = 1;
      if (sim.enemies.length > 0) {
        const targetC = Math.floor(sim.player.x + 5.0);
        const targetR = Math.floor(sim.player.z - 2.0);
        const isValidOffAxis = (c, r) => {
          if (c < 1 || c >= sim.cols - 1 || r < 1 || r >= sim.rows - 1) return false;
          const tile = sim.getTile(c, r);
          if (!tile || tile.type !== 'empty') return false;
          const dx = (c + 0.5) - sim.player.x;
          const dz = (r + 0.5) - sim.player.z;
          return dx >= 2.5 && Math.abs(dz) >= 1.5;
        };
        let chosen = null;
        if (isValidOffAxis(targetC, targetR)) {
          chosen = { x: targetC + 0.5, z: targetR + 0.5 };
        } else {
          for (let rad = 1; rad <= 4 && !chosen; rad++) {
            for (let dr = -rad; dr <= rad && !chosen; dr++) {
              for (let dc = -rad; dc <= rad && !chosen; dc++) {
                if (isValidOffAxis(targetC + dc, targetR + dr)) {
                  chosen = { x: targetC + dc + 0.5, z: targetR + dr + 0.5 };
                }
              }
            }
          }
        }
        if (chosen) {
          sim.enemies[0].x = chosen.x;
          sim.enemies[0].z = chosen.z;
        } else {
          sim.enemies[0].x = sim.player.x + 5.0;
          sim.enemies[0].z = sim.player.z - 2.0;
        }
      }
    });

    await humanClickAt(activeBrowser, 920, 360, 80, 'left');
    const seen = new Map();
    for (let i = 0; i < 16; i++) {
      await sleep(30);
      const snap = await activeBrowser.evaluate(() => {
        const sim = window.BTW.Game.sim;
        return sim.bullets
          .filter((b) => b.owner === 'player')
          .map((b) => {
            if (!b._t4Id) b._t4Id = window.__t4s4NextId++;
            return {
              id: b._t4Id,
              x: b.x,
              z: b.z,
              damage: b.damage,
              ang: Math.atan2(b.vz, b.vx)
            };
          });
      });
      for (const b of snap) {
        if (!seen.has(b.id)) seen.set(b.id, [b]);
        else seen.get(b.id).push(b);
      }
    }

    assert.ok(seen.size >= 3, `Expected quad staggered tracking missiles (>=3 seen), got ${seen.size}`);
    const allDmgs = Array.from(seen.values()).flat().map((b) => b.damage);
    assert.ok(allDmgs.every((d) => d === 28), 'Each Tank 7 homing missile must deal 28 dmg (100% of 28)');
    const anyCurved = Array.from(seen.values()).some((pts) => {
      if (pts.length < 2) return false;
      const ang0 = pts[0].ang;
      const ang1 = pts[pts.length - 1].ang;
      const dAng = Math.abs(Math.atan2(Math.sin(ang1 - ang0), Math.cos(ang1 - ang0)));
      return dAng > 0.05;
    });
    assert.equal(anyCurved, true, 'At least one Tank 7 missile must curve toward nearby enemy target');

    activeBrowser.assertNoErrors('T4-S4');
  });

  it('T4-S5: Tank 9 slow detonator cannon, active-shot gate & second-click AoE in live browser', async () => {
    activeBrowser = await launchBrowser(launchOpts());
    await activeBrowser.navigate(baseUrl);
    await waitForGameReady(activeBrowser);
    await fundGameSave(activeBrowser, 50000, true);
    activeBrowser.clearErrors();

    // Equip Tank 9 (index 8) and enter Solo Survival
    await scrollAndClick(activeBrowser, '#tank-roster .tank-card:nth-child(9)');
    await scrollAndClick(activeBrowser, '#btn-start-survival');
    await activeBrowser.waitFor(() => {
      const hud = document.getElementById('screen-hud');
      return Boolean(hud && hud.classList.contains('active') && window.BTW.Game.sim && window.BTW.Game.sim.player);
    });
    await activeBrowser.verifyWebGLFrame();

    // Aim East down the open central row of SURVIVAL_MAP, press and hold left mouse button
    await activeBrowser.mouseMove(920, 360);
    await activeBrowser.mouseDown(920, 360, 'left');
    await activeBrowser.waitFor(() => window.BTW.Game.sim.bullets.length === 1, { timeoutMs: 2000 });
    // Continue holding mouseDown for 160ms before releasing: held fire must NOT self-detonate or spawn a second projectile
    await sleep(160);
    const stillInFlight = await activeBrowser.evaluate(() => window.BTW.Game.sim.bullets.length);
    assert.equal(stillInFlight, 1, 'Holding fire while active shot is in flight must remain gated and un-detonated');
    await activeBrowser.mouseUp(920, 360, 'left');

    const preDetonate = await activeBrowser.evaluate(() => {
      const sim = window.BTW.Game.sim;
      return {
        count: sim.bullets.length,
        speed: sim.bullets[0].speed,
        scorchCount: sim.scorchMarks.length
      };
    });
    assert.equal(preDetonate.count, 1, 'First click must spawn exactly 1 Tank 9 projectile');
    assert.ok(preDetonate.speed <= 7.0, `Tank 9 projectile must be ~2x slower than ~11.8, got ${preDetonate.speed}`);

    // Dispatch 2nd left click while projectile is mid-flight -> immediate AoE detonation!
    await humanClickAt(activeBrowser, 920, 360, 80, 'left');
    await activeBrowser.waitFor(() => window.BTW.Game.sim.bullets.length === 0, { timeoutMs: 1500 });

    const postDetonate = await activeBrowser.evaluate(() => {
      const sim = window.BTW.Game.sim;
      return {
        bulletsLeft: sim.bullets.length,
        scorchCount: sim.scorchMarks.length,
        particleCount: sim.particles.length
      };
    });
    assert.equal(postDetonate.bulletsLeft, 0, 'Second click must immediately detonate active projectile');
    assert.ok(postDetonate.scorchCount > preDetonate.scorchCount, 'Detonation must leave an AoE scorch mark');
    assert.ok(postDetonate.particleCount > 0, 'Detonation must emit explosion particles');

    activeBrowser.assertNoErrors('T4-S5');
  });

  it('T4-S6: Bigger open maps playthrough across Campaign, Survival, Duel/Co-op & WebGL viewport', async () => {
    activeBrowser = await launchBrowser(launchOpts());
    await activeBrowser.navigate(baseUrl);
    await waitForGameReady(activeBrowser);
    activeBrowser.clearErrors();

    // 1. Solo Survival playthrough & camera tracking + WebGL check
    await scrollAndClick(activeBrowser, '#btn-start-survival');
    await activeBrowser.waitFor(() => {
      const sim = window.BTW.Game && window.BTW.Game.sim;
      return Boolean(sim && sim.player && sim.enemies.length > 0);
    }, { timeoutMs: 8000 });

    const camBefore = await activeBrowser.evaluate(() => ({
      camX: window.BTW.Game.camX,
      cols: window.BTW.Game.sim.cols,
      rows: window.BTW.Game.sim.rows,
      enemiesOob: window.BTW.Game.sim.enemies.filter(
        (e) => e.x <= 1 || e.x >= window.BTW.Game.sim.cols - 1 || e.z <= 1 || e.z >= window.BTW.Game.sim.rows - 1
      ).length
    }));
    assert.equal(camBefore.enemiesOob, 0, 'All Survival Wave 1 enemies must spawn inside map bounds');

    await activeBrowser.keyDown('KeyD');
    await sleep(300);
    await activeBrowser.keyUp('KeyD');
    const camAfter = await activeBrowser.evaluate(() => window.BTW.Game.camX);
    assert.ok(camAfter > camBefore.camX, 'Camera must track WASD movement');
    await activeBrowser.verifyWebGLFrame();

    // Return to Hangar
    await scrollAndClick(activeBrowser, '#btn-pause');
    await activeBrowser.waitFor(() => document.getElementById('modal-pause').classList.contains('active'));
    await scrollAndClick(activeBrowser, '#btn-quit-pause');
    await activeBrowser.waitFor(() => document.getElementById('screen-hangar').classList.contains('active'));

    // 2. Campaign City & Ice Sector tabs
    await scrollAndClick(activeBrowser, '#btn-open-campaign');
    await scrollAndClick(activeBrowser, '#tab-world-ice');
    const iceCount = await activeBrowser.evaluate(() => document.querySelectorAll('#levels-grid .level-card').length);
    assert.ok(iceCount >= 6, `Ice Sector should list >=6 missions, found ${iceCount}`);
    await scrollAndClick(activeBrowser, '#tab-world-city');
    await scrollAndClick(activeBrowser, '#levels-grid .level-card:not(.locked)');
    await activeBrowser.waitFor(() => document.getElementById('screen-hud').classList.contains('active'));
    const campaignInfo = await activeBrowser.evaluate(() => ({
      state: window.BTW.Game.state,
      enemies: window.BTW.Game.sim.enemies.length
    }));
    assert.equal(campaignInfo.state, 'playing', 'Campaign Mission 1 must remain in playing state');
    assert.ok(campaignInfo.enemies > 0, `Campaign Mission 1 must spawn enemies, got ${campaignInfo.enemies}`);
    await activeBrowser.verifyWebGLFrame();

    await scrollAndClick(activeBrowser, '#btn-pause');
    await activeBrowser.waitFor(() => document.getElementById('modal-pause').classList.contains('active'));
    await scrollAndClick(activeBrowser, '#btn-quit-pause');
    await activeBrowser.waitFor(() => document.getElementById('screen-hangar').classList.contains('active'));

    // 3. Multiplayer open map selection (arctic_expanse) & launch
    await activeBrowser.injectBroadcastChannelPeerMock({ persistOnReload: false });
    await scrollAndClick(activeBrowser, '#btn-open-coop');
    await scrollAndClick(activeBrowser, '#btn-host-room');
    await activeBrowser.waitFor(() => document.getElementById('screen-party').classList.contains('active'));
    await scrollAndClick(activeBrowser, '#btn-open-map-select');
    await activeBrowser.waitFor(() => document.getElementById('modal-map-select').classList.contains('active'));

    // Click the open ice map (arctic_expanse, 2nd card)
    const iceCardIdx = await activeBrowser.evaluate(() => {
      const maps = window.BTW.Data.MP_MAPS;
      return maps.findIndex((m) => m.biome === 'ice' && m.map[0].length >= 25);
    });
    assert.ok(iceCardIdx >= 0, 'Expected a big open ice map in MP_MAPS');
    await scrollAndClick(activeBrowser, `#maps-grid .map-card:nth-child(${iceCardIdx + 1})`);
    await scrollAndClick(activeBrowser, '#btn-party-launch');
    await activeBrowser.waitFor(() => document.getElementById('screen-hud').classList.contains('active'));

    const openArenaInfo = await activeBrowser.evaluate(() => ({
      cols: window.BTW.Game.sim.cols,
      rows: window.BTW.Game.sim.rows,
      biome: window.BTW.Game.sim.biome
    }));
    assert.ok(openArenaInfo.cols >= 25 && openArenaInfo.rows >= 15, `Expected big open arena >=25x15, got ${openArenaInfo.cols}x${openArenaInfo.rows}`);
    assert.equal(openArenaInfo.biome, 'ice');
    await activeBrowser.verifyWebGLFrame();

    activeBrowser.assertNoErrors('T4-S6');
  });

  it('T4-S7: Two-tab live browser co-op pickup sync (coin & medkit Host/Guest)', async () => {
    activeBrowser = await launchBrowser(launchOpts());
    await activeBrowser.injectBroadcastChannelPeerMock({ persistOnReload: true });
    await activeBrowser.navigate(baseUrl);
    await waitForGameReady(activeBrowser);

    const guestTab = await activeBrowser.openTab('about:blank');
    await guestTab.injectBroadcastChannelPeerMock({ persistOnReload: true });
    await guestTab.navigate(baseUrl);
    await waitForGameReady(guestTab);

    activeBrowser.clearErrors();
    guestTab.clearErrors();

    // Host creates a Co-op room
    await scrollAndClick(activeBrowser, '#btn-open-coop');
    await scrollAndClick(activeBrowser, '#btn-host-room');
    await activeBrowser.waitFor(() => document.getElementById('screen-party').classList.contains('active'));
    const roomCode = await activeBrowser.evaluate(() => document.getElementById('party-code-badge').textContent.trim());
    assert.equal(roomCode.length, 4, `Expected 4-letter squad code, got "${roomCode}"`);

    // Guest joins room and clicks Ready
    await scrollAndClick(guestTab, '#btn-open-coop');
    await guestTab.evaluate((code) => {
      const inp = document.getElementById('input-join-code');
      inp.value = code;
    }, roomCode);
    await scrollAndClick(guestTab, '#btn-join-room');
    await guestTab.waitFor(() => document.getElementById('screen-party').classList.contains('active'));
    await scrollAndClick(guestTab, '#btn-party-ready');

    // Host waits for Guest ready, selects Grand Plains (open floor), and launches
    await activeBrowser.waitFor(() => {
      const btn = document.getElementById('btn-party-launch');
      return Boolean(btn && !btn.disabled && window.BTW.Game.net.partyMembers.length >= 2);
    });
    await scrollAndClick(activeBrowser, '#btn-party-launch');

    await activeBrowser.waitFor(() => document.getElementById('screen-hud').classList.contains('active'));
    await guestTab.waitFor(() => document.getElementById('screen-hud').classList.contains('active'));

    // Place Guest and Host on clear open lane in Grand Plains (row 1, z=1.5) & spawn coin (value:15) + medkit on Host
    const setupInfo = await guestTab.evaluate(() => {
      const G = window.BTW.Game;
      const sim = G.sim;
      sim.enemies = [];
      sim.player.x = 6.5;
      sim.player.z = 1.5;
      sim.player.hp = Math.max(10, sim.player.maxHp - 35);
      return {
        coinsBefore: G.saveData.coins,
        hpBefore: sim.player.hp,
        x: sim.player.x,
        z: sim.player.z
      };
    });

    await activeBrowser.evaluate((gx, gz) => {
      const sim = window.BTW.Game.sim;
      sim.enemies = [];
      sim.waveCooldown = 999; // Keep wave spawner quiet during pickup test
      sim.pickups.push(
        { id: 88001, type: 'coin', value: 15, x: gx + 1.0, z: gz, bob: 0 },
        { id: 88002, type: 'medkit', x: gx + 1.6, z: gz, bob: 0 }
      );
    }, setupInfo.x, setupInfo.z);

    // Bring Host tab to front so Chrome rAF runs Host's Game.loop() -> net.update() -> coop_world_sync
    await activeBrowser.send('Page.bringToFront');
    // Wait for 15Hz coop_world_sync to replicate both pickups to Guest
    await guestTab.waitFor(() => {
      const pks = window.BTW.Game.sim.pickups;
      return pks.some((p) => p.id === 88001) && pks.some((p) => p.id === 88002);
    }, { timeoutMs: 3000 });

    const guestSyncedCoin = await guestTab.evaluate(() =>
      window.BTW.Game.sim.pickups.find((p) => p.id === 88001)
    );
    assert.equal(guestSyncedCoin.value, 15, 'Guest synced coin must preserve value=15');

    // Bring Guest tab to front so Chrome rAF drives Guest's simulation + KeyD movement
    await guestTab.send('Page.bringToFront');
    await guestTab.keyDown('KeyD');
    await sleep(600);
    await guestTab.keyUp('KeyD');

    // Bring Host tab back to front for >= 450ms (6+ 15Hz Host sync cycles) to confirm pickups stay gone and never double-credit
    await activeBrowser.send('Page.bringToFront');
    await sleep(450);

    const guestAfter = await guestTab.evaluate(() => {
      const G = window.BTW.Game;
      const sim = G.sim;
      return {
        coinsAfter: G.saveData.coins,
        hpAfter: sim.player.hp,
        remainingTargetPickups: sim.pickups.filter((p) => p.id === 88001 || p.id === 88002).length
      };
    });
    const hostAfter = await activeBrowser.evaluate(() => ({
      remainingTargetPickups: window.BTW.Game.sim.pickups.filter((p) => p.id === 88001 || p.id === 88002).length
    }));

    assert.equal(Number.isNaN(guestAfter.coinsAfter), false, 'Guest coins must never be NaN');
    assert.equal(guestAfter.coinsAfter, setupInfo.coinsBefore + 15, 'Guest must receive +15 coins exactly once');
    assert.ok(guestAfter.hpAfter > setupInfo.hpBefore, 'Guest must heal from medkit');
    assert.equal(guestAfter.remainingTargetPickups, 0, 'Collected pickups must disappear on Guest');
    assert.equal(hostAfter.remainingTargetPickups, 0, 'Collected pickups must disappear on Host');

    await activeBrowser.send('Page.bringToFront');
    await activeBrowser.verifyWebGLFrame();
    await guestTab.send('Page.bringToFront');
    await guestTab.verifyWebGLFrame();
    activeBrowser.assertNoErrors('T4-S7 Host');
    guestTab.assertNoErrors('T4-S7 Guest');
  });
});
