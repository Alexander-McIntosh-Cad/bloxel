const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT, 'js');
const noop = () => {};
const makeEl = () => new Proxy({
  style: {},
  classList: new Proxy({}, { get: () => noop }),
  innerHTML: '',
  textContent: '',
  value: '',
  addEventListener: noop,
  querySelector: () => makeEl(),
  querySelectorAll: () => [],
  appendChild: noop,
  removeChild: noop
}, { get: (t, p) => (p in t ? t[p] : '') });

const ctx = {
  window: {}, console, Math, Set, Array, Object, Map, Int32Array, Uint8Array, Float64Array, Date,
  performance: { now: () => Date.now() },
  requestAnimationFrame: noop, addEventListener: noop, removeEventListener: noop,
  localStorage: { getItem: () => null, setItem: noop },
  document: {
    getElementById: () => makeEl(),
    querySelector: () => makeEl(),
    querySelectorAll: () => [],
    createElement: () => makeEl(),
    addEventListener: noop,
    body: makeEl()
  }
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'data.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'tech_trees.js'), 'utf8'), ctx);
ctx.BTW.Audio = new Proxy({}, { get: () => noop });
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'entities.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(JS_DIR, 'simulator.js'), 'utf8'), ctx);

const IN_DIM = 16;
const HID_DIM = 16;
const OUT_DIM = 5;
const TOTAL_PARAMS = HID_DIM * IN_DIM + HID_DIM + OUT_DIM * HID_DIM + OUT_DIM;

function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function initParams() {
  const p = new Float64Array(TOTAL_PARAMS);
  const w1End = HID_DIM * IN_DIM;
  for (let i = 0; i < w1End; i++) p[i] = randn() * 0.22;
  // b1, w2, b2 start near zero so residual policy starts at the strong ES-tuned baseline
  return p;
}

function paramsToNet(p) {
  let idx = 0;
  const w1 = Array.from(p.subarray(idx, idx + HID_DIM * IN_DIM), x => +x.toFixed(4)); idx += HID_DIM * IN_DIM;
  const b1 = Array.from(p.subarray(idx, idx + HID_DIM), x => +x.toFixed(4)); idx += HID_DIM;
  const w2 = Array.from(p.subarray(idx, idx + OUT_DIM * HID_DIM), x => +x.toFixed(4)); idx += OUT_DIM * HID_DIM;
  const b2 = Array.from(p.subarray(idx, idx + OUT_DIM), x => +x.toFixed(4));
  return { h: HID_DIM, w1, b1, w2, b2 };
}

function createSimHeadless() {
  const gameMock = {
    state: 'simulator',
    saveData: { playerName: 'RL_NN', xp: 0 },
    getSelectedTankComputedStats: () => ({ maxHp: 120, speed: 3.8, fireRate: 1.5, damage: 28, shotSpeed: 1, range: 10, defense: 0, effects: [] }),
    playSfx: noop
  };
  const simInst = new ctx.BTW.BattleSimulator(gameMock);
  simInst.simMode = 'tactical';
  return simInst;
}

const ARENAS = ['grand_plains', 'shadow_labyrinth', 'pillar_courtyard'];

function runMatch(redNet, blueNet, mapId, dt = 0.06, maxTime = 24.0) {
  const simInst = createSimHeadless();
  const mapDef = ctx.BTW.Data.MP_MAPS.find((m) => m.id === mapId) || ctx.BTW.Data.MP_MAPS[2];
  simInst.currentMapDef = mapDef;
  simInst.teamEliteNets = { red: redNet, blue: blueNet };

  const spawnsR = (mapDef.spawns || [[2.5, 2.5], [2.5, 8.5], [2.5, 14.5], [4.5, 5.5]]).slice(0, 4);
  const spawnsB = (mapDef.enemySpawns || [[26.5, 2.5], [26.5, 8.5], [26.5, 14.5], [24.5, 5.5]]).slice(0, 4);
  const scoutDef = simInst.enemyUnits.find((u) => u.key === 'Q');
  const uPool = [simInst.playerUnits[0], simInst.playerUnits[1], simInst.playerUnits[2], scoutDef || simInst.playerUnits[0]];

  simInst.placedUnits = [];
  spawnsR.forEach((sp, i) => {
    const u = uPool[i % uPool.length];
    simInst.placedUnits.push({ id: `r_${i}`, category: u.category, key: u.key, def: u, team: 'red', x: sp[0], z: sp[1], bodyAngle: 0, turretAngle: 0 });
  });
  spawnsB.forEach((sp, i) => {
    const u = uPool[i % uPool.length];
    simInst.placedUnits.push({ id: `b_${i}`, category: u.category, key: u.key, def: u, team: 'blue', x: sp[0], z: sp[1], bodyAngle: Math.PI, turretAngle: Math.PI });
  });

  simInst.initBattleSimInstance();
  simInst.state = 'simulating';
  simInst.simTime = 0;

  const steps = Math.floor(maxTime / dt);
  for (let s = 0; s < steps; s++) {
    simInst.simTime += dt;
    simInst.updateCombatAI(dt);
    simInst.activeSim.update(dt, { moveX: 0, moveZ: 0, firing: false, aimActive: false });
    const redAlive = simInst.simTanks.filter((t) => t.team === 'red' && !t.dead && t.role !== 'scout').length;
    const blueAlive = simInst.simTanks.filter((t) => t.team === 'blue' && !t.dead && t.role !== 'scout').length;
    if (redAlive === 0 || blueAlive === 0) break;
  }

  const redTanks = simInst.simTanks.filter((t) => t.team === 'red' && t.role !== 'scout');
  const blueTanks = simInst.simTanks.filter((t) => t.team === 'blue' && t.role !== 'scout');
  const redMax = redTanks.reduce((s, t) => s + t.maxHp, 0) || 1;
  const blueMax = blueTanks.reduce((s, t) => s + t.maxHp, 0) || 1;
  const redHp = redTanks.reduce((s, t) => s + (t.dead ? 0 : Math.max(0, t.hp)), 0);
  const blueHp = blueTanks.reduce((s, t) => s + (t.dead ? 0 : Math.max(0, t.hp)), 0);

  const redAlive = redTanks.filter((t) => !t.dead).length;
  const blueAlive = blueTanks.filter((t) => !t.dead).length;
  const win = redAlive > 0 && blueAlive === 0 ? 1 : (blueAlive > 0 && redAlive === 0 ? -1 : 0);
  const dmgDealt = (blueMax - blueHp) / blueMax;
  const dmgTaken = (redMax - redHp) / redMax;
  return { score: win * 1.0 + dmgDealt * 0.45 - dmgTaken * 0.80, win, dmgDealt, dmgTaken };
}

function evalAgainst(candNet, oppNet) {
  let score = 0, wins = 0, losses = 0, dmgTaken = 0, n = 0;
  for (const mapId of ARENAS) {
    const m1 = runMatch(candNet, oppNet, mapId);
    score += m1.score;
    if (m1.win === 1) wins++;
    if (m1.win === -1) losses++;
    dmgTaken += m1.dmgTaken;
    n++;

    const m2 = runMatch(oppNet, candNet, mapId);
    score += -m2.score;
    if (m2.win === -1) wins++;
    if (m2.win === 1) losses++;
    dmgTaken += (1 - m2.dmgDealt);
    n++;
  }
  return { avgScore: score / n, wins, losses, games: n, avgDmgTaken: dmgTaken / n };
}

let theta = initParams();
let championParams = new Float64Array(theta);
let championScoreVsBase = 0;

const GENERATIONS = 10;
const PAIRS = 5; // 5 antithetic pairs = 10 evals/gen
const SIGMA = 0.08;
const LR = 0.04;

console.log(`Starting OpenAI-ES Residual Neural Policy Training (${TOTAL_PARAMS} params, 4v4 w/ Scouts)...`);
for (let gen = 1; gen <= GENERATIONS; gen++) {
  const noises = [];
  const rawRewards = [];

  for (let i = 0; i < PAIRS; i++) {
    const eps = new Float64Array(TOTAL_PARAMS);
    for (let k = 0; k < TOTAL_PARAMS; k++) eps[k] = randn();
    noises.push(eps);

    const pPlus = new Float64Array(TOTAL_PARAMS);
    const pMinus = new Float64Array(TOTAL_PARAMS);
    for (let k = 0; k < TOTAL_PARAMS; k++) {
      pPlus[k] = theta[k] + SIGMA * eps[k];
      pMinus[k] = theta[k] - SIGMA * eps[k];
    }
    const rPlus = evalAgainst(paramsToNet(pPlus), null).avgScore;
    const rMinus = evalAgainst(paramsToNet(pMinus), null).avgScore;
    rawRewards.push(rPlus, rMinus);
  }

  // Centered rank normalization for stable OpenAI-ES updates
  const ranked = rawRewards.map((r, idx) => ({ r, idx })).sort((a, b) => a.r - b.r);
  const shaped = new Float64Array(rawRewards.length);
  for (let rank = 0; rank < ranked.length; rank++) {
    shaped[ranked[rank].idx] = (rank / (ranked.length - 1)) - 0.5;
  }

  for (let k = 0; k < TOTAL_PARAMS; k++) {
    let grad = 0;
    for (let i = 0; i < PAIRS; i++) {
      grad += (shaped[2 * i] - shaped[2 * i + 1]) * noises[i][k];
    }
    theta[k] += (LR / (2 * PAIRS * SIGMA)) * grad;
    theta[k] *= 0.995; // gentle L2 weight decay
  }

  const evalCurr = evalAgainst(paramsToNet(theta), null);
  if (evalCurr.avgScore > championScoreVsBase) {
    championScoreVsBase = evalCurr.avgScore;
    championParams = new Float64Array(theta);
    console.log(`Gen ${gen}: NEW BEST NN! vsBase=${evalCurr.avgScore.toFixed(3)} W=${evalCurr.wins}/${evalCurr.games} L=${evalCurr.losses} dmgTaken=${(evalCurr.avgDmgTaken * 100).toFixed(1)}%`);
  } else {
    console.log(`Gen ${gen}: vsBase=${evalCurr.avgScore.toFixed(3)} (best=${championScoreVsBase.toFixed(3)})`);
  }
}

const bestNet = paramsToNet(championParams);
const finalCheck = evalAgainst(bestNet, null);
console.log('\nFinal Neural Policy vs ES-Tuned Baseline:', {
  avgScore: +finalCheck.avgScore.toFixed(3),
  wins: `${finalCheck.wins}/${finalCheck.games}`,
  losses: finalCheck.losses,
  avgDmgTaken: `${(finalCheck.avgDmgTaken * 100).toFixed(1)}%`
});

const outPath = path.join(__dirname, 'elite_net.json');
fs.writeFileSync(outPath, JSON.stringify(bestNet));
console.log('Saved trained residual neural net to', outPath, `(${fs.statSync(outPath).size} bytes)`);
