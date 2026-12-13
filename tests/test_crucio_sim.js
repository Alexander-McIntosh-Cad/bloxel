const { createVmHarness } = require('./helpers/vm_harness');
const h = createVmHarness();

console.log('=== TEST 1: CRUCIO SIEGE TANK AI IN SIMULATOR - DEPLOY & BOMBARD ===');

h.document.getElementById('btn-open-simulator').click();
const bSim = h.Game.simulator;

// Place Crucio on Red vs Heavy Tank on Blue at 14m distance
bSim.placeUnit(10.5, 10.5, 'red', 'player', 'siege_tank');
bSim.placeUnit(24.5, 10.5, 'blue', 'enemy', 'heavy');

bSim.startSimulation();
const simCrucio = bSim.simTanks.find(t => t.hullStyle === 'siege_tank');
const simTarget = bSim.simTanks.find(t => t.team === 'blue');

console.log('Crucio initial role:', simCrucio.role, 'isSieged:', simCrucio.isSieged, 'pos:', simCrucio.x, simCrucio.z);
if (simCrucio.role !== 'artillery') throw new Error('Expected artillery role for Crucio');

let artilleryShellsFired = 0;
let siegedFrames = 0;
let peakSiegeProgress = 0;

for (let frame = 0; frame < 180; frame++) {
  bSim.update(0.033);
  if (simCrucio.isSieged) {
    siegedFrames++;
    peakSiegeProgress = Math.max(peakSiegeProgress, simCrucio.siegeProgress || 0);
  }
  for (const b of bSim.activeSim.bullets) {
    if (b.kind === 'artillery_shell' && b.shooterTank === simCrucio && !b._counted) {
      b._counted = true;
      artilleryShellsFired++;
      console.log(`[Frame ${frame}] Crucio fired artillery shell! Dmg: ${b.damage}, Splash: ${b.splash}, isSieged: ${simCrucio.isSieged}, progress: ${simCrucio.siegeProgress.toFixed(2)}`);
    }
  }
  if (simTarget.dead) {
    console.log(`[Frame ${frame}] Target eliminated! Target HP: ${simTarget.hp}`);
    break;
  }
}

console.log('Total sieged frames:', siegedFrames);
console.log('Peak siege progress:', peakSiegeProgress.toFixed(2));
console.log('Artillery shells fired by Crucio:', artilleryShellsFired);
console.log('Target HP:', simTarget.hp, 'dead:', simTarget.dead);

if (siegedFrames === 0) throw new Error('Crucio never sieged in simulator');
if (peakSiegeProgress < 0.9) throw new Error('Crucio siege progress did not approach 1.0');
if (artilleryShellsFired === 0) throw new Error('Crucio never fired artillery shells in simulator');

console.log('\n=== TEST 2: REPOSITIONING & UNSIEGING WHEN OUT OF RANGE ===');
bSim.state = 'simulating';
const farEnemy = {
  id: 'far_target',
  name: 'Far Scout',
  team: 'blue',
  category: 'enemy',
  x: 36.5,
  z: 10.5,
  bodyAngle: 0,
  turretAngle: 0,
  vx: 0,
  vz: 0,
  hp: 80,
  maxHp: 80,
  damage: 20,
  fireRate: 1.0,
  fireCooldown: 1.0,
  speed: 2.0,
  radius: 0.36,
  dead: false,
  downed: false,
  role: 'standard',
  hullStyle: 'standard',
  def: { weaponType: 'cannon' }
};
bSim.simTanks.push(farEnemy);
bSim.activeSim.enemies = bSim.simTanks;
simCrucio.siegeDecisionTimer = 0; // Trigger immediate evaluation

let unsiegedAndMoved = false;
const siegedX = simCrucio.x;

for (let frame = 0; frame < 100; frame++) {
  bSim.update(0.033);
  if (!simCrucio.isSieged && (simCrucio.siegeProgress || 0) < 0.1 && simCrucio.x > siegedX + 0.5) {
    unsiegedAndMoved = true;
    console.log(`[Frame ${frame}] Crucio unsieged and mobilized! New X: ${simCrucio.x.toFixed(2)}, isSieged: ${simCrucio.isSieged}`);
    break;
  }
}

console.log('Unsieged and mobilized to pursue distant target:', unsiegedAndMoved);
if (!unsiegedAndMoved) throw new Error('Crucio did not unsiege and pursue distant target');

console.log('\n=== TEST 3: UNSIEGING WHEN RUSHED POINT-BLANK (< 3.0M) ===');
// Crucio approaches into range and sieges
for (let frame = 0; frame < 100; frame++) {
  bSim.update(0.033);
  if (simCrucio.isSieged) break;
}
console.log('Crucio re-sieged at distance ~14m! isSieged:', simCrucio.isSieged);
if (!simCrucio.isSieged) throw new Error('Expected Crucio to re-siege when in range');

// Teleport an enemy scout right into point-blank rush range (distance 1.8m)
farEnemy.x = simCrucio.x + 1.8;
farEnemy.z = simCrucio.z;
simCrucio.siegeDecisionTimer = 0;

for (let frame = 0; frame < 30; frame++) {
  bSim.update(0.033);
  if (!simCrucio.isSieged) {
    console.log(`[Frame ${frame}] Crucio detected point-blank rush and unsieged to mobile mode! isSieged: ${simCrucio.isSieged}`);
    break;
  }
}

console.log('Unsieged upon being rushed:', !simCrucio.isSieged);
if (simCrucio.isSieged) throw new Error('Crucio remained sieged while rushed point-blank');

console.log('\n>>> ALL 3 SIMULATOR AI CRUCIO SIEGE TESTS PASSED FLAWLESSLY! <<<');
