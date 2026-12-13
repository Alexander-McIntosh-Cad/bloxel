const { createVmHarness } = require('./helpers/vm_harness');
const h = createVmHarness();

console.log('=== TEST 1: CRUCIO SIEGE TANK CATALOG & STATS ===');
const tankDef = h.BTW.Data.TANKS.find(t => t.id === 'siege_tank');
console.log('Crucio Siege Tank found in TANKS:', !!tankDef);
console.log('Name:', tankDef.name);
console.log('Weapon:', tankDef.weaponLabel);
console.log('Hull Style:', tankDef.hullStyle);
console.log('Cost:', tankDef.cost, '(unlocked by default)');
console.log('Base HP:', tankDef.baseHp);
console.log('Base Damage:', tankDef.baseDamage);
console.log('Base Speed:', tankDef.baseSpeed);
console.log('Base Fire Rate:', tankDef.baseFireRate);

if (!tankDef) throw new Error('Crucio Siege Tank missing from TANKS');
if (tankDef.hullStyle !== 'siege_tank') throw new Error('Expected hullStyle siege_tank');

console.log('=== TEST 2: ENEMY CRUCIO ENTRY ===');
const enemyTank = h.BTW.Data.ENEMIES['S'];
console.log('Enemy Crucio found:', !!enemyTank);
console.log('Enemy Name:', enemyTank.name);
console.log('Enemy Hull Style:', enemyTank.hullStyle);
if (!enemyTank) throw new Error('Enemy Crucio missing from ENEMIES');

console.log('=== TEST 3: 3D MODEL RENDERING (CHASSIS, 4 CORNER PODS, 2 MID PODS WITH ACTUATORS, DUAL TURRET PODS) ===');
let boxesDrawn = [];
const origDrawBox = h.Renderer3D.drawBox;
h.Renderer3D.drawBox = function() {
  boxesDrawn.push(arguments);
  return origDrawBox.apply(this, arguments);
};

h.Renderer3D.drawTank({
  x: 0, z: 0,
  bodyAngle: 0, turretAngle: 0,
  weaponType: 'cannon',
  hullStyle: 'siege_tank'
});

console.log('Total 3D boxes drawn for Crucio Siege Tank model:', boxesDrawn.length);
if (boxesDrawn.length !== 239) throw new Error('Expected exactly 239 detailed boxes for Crucio model, got ' + boxesDrawn.length);

console.log('=== TEST 4: PLAYER EQUIPPING & FIRING ===');
h.Game.saveData.selectedTank = 'siege_tank';
const sim = new h.BTW.WorldSim(h.Game);
sim.loadMap(h.BTW.Data.MP_MAPS[0].map, 'city', false, false, false);
console.log('Player weaponType:', sim.player.def.weaponType);
console.log('Player hullStyle:', sim.player.def.hullStyle);
console.log('Player HP:', sim.player.hp, 'Max HP:', sim.player.maxHp);

sim.fireTankWeapon(sim.player, sim.player.x + 10.0, sim.player.z, { slot: 'primary' });
console.log('Bullets spawned on fire:', sim.bullets.length);
if (sim.bullets.length !== 1) throw new Error('Expected 1 cannon bullet');
const b = sim.bullets[0];
console.log('Bullet kind:', b.kind, 'damage:', b.damage, 'speed:', b.speed);
if (b.damage !== 42) throw new Error('Expected 42 damage, got ' + b.damage);

console.log('=== TEST 5: SIMULATOR INTEGRATION ===');
h.document.getElementById('btn-open-simulator').click();
const bSim = h.Game.simulator;
const stPlayer = bSim.playerUnits.find(u => u.key === 'siege_tank');
console.log('Crucio in simulator playerUnits:', !!stPlayer);
const stEnemy = bSim.enemyUnits.find(u => u.key === 'S');
console.log('Crucio in simulator enemyUnits:', !!stEnemy);
if (!stPlayer || !stEnemy) throw new Error('Missing simulator units');

bSim.placeUnit(10.5, 10.5, 'red', 'player', 'siege_tank');
bSim.placeUnit(14.5, 10.5, 'blue', 'enemy', 'S');
bSim.startSimulation();

for (let i = 0; i < 60; i++) {
  bSim.update(0.033);
  bSim.render3D(h.Renderer3D);
}
console.log('Simulation updated cleanly for 60 frames. simTime:', bSim.simTime.toFixed(1));

console.log('=== TEST 6: SIEGE MODE TOGGLE & MOVEMENT LOCK ===');
const initialX = sim.player.x;
const initialZ = sim.player.z;
console.log('Initial player position:', initialX, initialZ, 'isSieged:', sim.player.isSieged);

// 1. Move when unsieged
sim.moveTank(sim.player, 2.0, 0, 0.1);
console.log('Unsieged moved position:', sim.player.x, sim.player.z);
if (sim.player.x === initialX) throw new Error('Tank failed to move when unsieged');
const movedX = sim.player.x;
const movedZ = sim.player.z;

// 2. Toggle Siege Mode ON
const toggleResult = sim.toggleSiegeMode(sim.player);
console.log('toggleSiegeMode returned:', toggleResult, 'isSieged:', sim.player.isSieged);
if (!sim.player.isSieged) throw new Error('Expected player.isSieged to be true');

// 3. Attempt to move while sieged
sim.moveTank(sim.player, 5.0, 5.0, 0.1);
console.log('Sieged position after move attempt:', sim.player.x, sim.player.z);
if (sim.player.x !== movedX || sim.player.z !== movedZ) {
  throw new Error('Tank moved while sieged! Should be locked in place.');
}

// 4. Update simulation and verify siege progress smoothly advances to 1.0
for (let i = 0; i < 35; i++) {
  sim.update(0.033, { moveX: 1.0, moveZ: 0, firing: false, fireJustPressed: false, aimActive: false });
}
console.log('Siege progress after animation frames:', sim.player.siegeProgress.toFixed(2));
if (sim.player.siegeProgress < 0.99) throw new Error('Expected siegeProgress to approach 1.0');
if (sim.player.x !== movedX || sim.player.z !== movedZ) {
  throw new Error('Tank moved during siege mode animation!');
}

// 5. Toggle Siege Mode OFF
sim.toggleSiegeMode(sim.player);
console.log('After toggle off: isSieged =', sim.player.isSieged);
if (sim.player.isSieged) throw new Error('Expected player.isSieged to be false');

// Step simulation until siegeProgress retracts to 0
for (let i = 0; i < 35; i++) {
  sim.update(0.033, { moveX: 0, moveZ: 0, firing: false, fireJustPressed: false, aimActive: false });
}
console.log('Siege progress after retract:', sim.player.siegeProgress.toFixed(2));
if (sim.player.siegeProgress > 0.01) throw new Error('Expected siegeProgress to retract to 0');

// Movement should now be unlocked
sim.moveTank(sim.player, 2.0, 0, 0.1);
console.log('Position after unsieged unlock move:', sim.player.x, sim.player.z);
if (sim.player.x === movedX) throw new Error('Tank failed to move after unsieging');

console.log('=== TEST 7: 5-PHASE SEQUENTIAL TRANSFORMATION ===');
function getBoxes(p) {
  let bList = [];
  h.Renderer3D.drawBox = function(wx, wy, wz, sx, sy, sz, angle, texName, colorHex, alpha, emissive, pitch) {
    bList.push({ wx, wy, wz, sx, sy, sz, angle, pitch: pitch || 0 });
  };
  h.Renderer3D.drawTank({
    x: 0, z: 0, bodyAngle: 0, turretAngle: 0,
    hullStyle: 'siege_tank',
    siegeProgress: p
  });
  return bList;
}

const b0 = getBoxes(0.0);
const bP1 = getBoxes(0.20);
const bP2 = getBoxes(0.40);
const bP3 = getBoxes(0.60);
const bP4 = getBoxes(0.80);
const b1 = getBoxes(1.0);

console.log('Unsieged boxes count:', b0.length, 'Sieged boxes count:', b1.length);
if (b0.length !== 239) throw new Error(`Expected exactly 239 boxes, got ${b0.length}`);
if (b0.length !== b1.length) throw new Error('Box count mismatch between unsieged and sieged');

const expectedDelta = 0.0762 * 2.0; // 3 inches * 2.0 scale = 0.1524 m
const expectedShift = 0.04572 * 2.0; // 1.8 inches * 2.0 scale = 0.09144 m
const expectedPivotRad = 30 * Math.PI / 180; // 30 degrees = 0.5235987756 rad
const expectedPitchRad = 30 * Math.PI / 180; // 30 degrees ground pitch = 0.5235987756 rad
const expectedLift = 0.054 * 2.0; // 0.108 m
const expectedGunElevRad = 25 * Math.PI / 180; // 25 degrees = 0.436332313 rad

// Phase 1 (p = 0.20): Corner pods extend 3 inches, mid tracks wait, zero pivot, zero turret shift, zero gun extension
let cornerMovedP1 = 0;
let midMovedP1 = 0;
let cornerRotP1 = 0;
for (let i = 0; i < b0.length; i++) {
  const dx = bP1[i].wx - b0[i].wx;
  const dz = bP1[i].wz - b0[i].wz;
  const dAngle = Math.abs((bP1[i].angle || 0) - (b0[i].angle || 0));
  if (Math.abs(Math.abs(dx) - expectedDelta) < 1e-4) cornerMovedP1++;
  if (Math.abs(dz) > 1e-4) midMovedP1++;
  if (dAngle > 1e-4) cornerRotP1++;
}
console.log('Corner pods extended at p=0.20:', cornerMovedP1, '(expected 72)');
console.log('Mid tracks pushed at p=0.20:   ', midMovedP1, '(expected 0)');
console.log('Corner pods rotated at p=0.20: ', cornerRotP1, '(expected 0)');
if (cornerMovedP1 !== 72) throw new Error('Corner pods did not extend in Phase 1');
if (midMovedP1 !== 0) throw new Error('Mid tracks moved before Phase 2');
if (cornerRotP1 !== 0) throw new Error('Corner pods rotated before Phase 3');

// Phase 2 (p = 0.40): Mid tracks push in flush with body (3 inches)
let midPushedP2 = 0;
let cornerRotP2 = 0;
for (let i = 0; i < b0.length; i++) {
  const dz = Math.abs(b0[i].wz) - Math.abs(bP2[i].wz);
  const dAngle = Math.abs((bP2[i].angle || 0) - (b0[i].angle || 0));
  if (Math.abs(dz - expectedDelta) < 1e-4) midPushedP2++;
  if (dAngle > 1e-4) cornerRotP2++;
}
console.log('Mid track boxes pushed inward at p=0.40:', midPushedP2, '(expected 52)');
console.log('Corner pods rotated at p=0.40:         ', cornerRotP2, '(expected 0)');
if (midPushedP2 !== 52) throw new Error(`Expected exactly 52 mid track boxes pushed, got ${midPushedP2}`);
if (cornerRotP2 !== 0) throw new Error('Corner pods rotated before Phase 3');

// Phase 3 (p = 0.60): Corner pods pivot 30 degrees outward, turret side pods translate out 1.8 inches
let cornerPivotedP3 = 0;
let turretSideShiftedP3 = 0;
let gunExtendedP3 = 0;

for (let i = 0; i < b0.length; i++) {
  const dAngle = Math.abs((bP3[i].angle || 0) - (b0[i].angle || 0));
  if (Math.abs(dAngle - expectedPivotRad) < 1e-3) cornerPivotedP3++;
}
for (let i = 164; i < b0.length; i++) {
  const dz = Math.abs(bP3[i].wz) - Math.abs(b0[i].wz);
  if (Math.abs(dz - expectedShift) < 1e-4) turretSideShiftedP3++;
  const dx = bP3[i].wx - b0[i].wx;
  if (Math.abs(dx - expectedDelta) < 1e-4) gunExtendedP3++;
}

console.log('Corner pod boxes rotated by 30 degrees at p=0.60:', cornerPivotedP3, '(expected 72)');
console.log('Turret side boxes translated by 1.8 in at p=0.60:', turretSideShiftedP3, '(expected 24)');
console.log('Gun extended at p=0.60:                          ', gunExtendedP3, '(expected 0)');

if (cornerPivotedP3 !== 72) throw new Error(`Expected exactly 72 corner pod boxes to pivot 30 deg, got ${cornerPivotedP3}`);
if (turretSideShiftedP3 !== 24) throw new Error(`Expected exactly 24 turret side pod boxes to translate 1.8 in, got ${turretSideShiftedP3}`);
if (gunExtendedP3 !== 0) throw new Error('Gun extended before Phase 4');

// Phase 4 (p = 0.80): Gun inner recoil slide extends 3 inches, corner tracks rotate 30 deg to ground, tank lifts
let gunExtendedP4 = 0;
let cornerPitchedP4 = 0;
let tankLiftedBoxesP4 = 0;
let gunPitchedP4 = 0;

for (let i = 0; i < b0.length; i++) {
  const dx = bP4[i].wx - bP3[i].wx;
  if (Math.abs(dx - expectedDelta) < 1e-4) gunExtendedP4++;
  if (Math.abs(Math.abs(bP4[i].pitch || 0) - expectedPitchRad) < 1e-3) cornerPitchedP4++;
  const dy = bP4[i].wy - bP3[i].wy;
  if (Math.abs(dy - expectedLift) < 1e-4) tankLiftedBoxesP4++;
  if (Math.abs(bP4[i].pitch || 0) > 1e-4 && i >= 215) gunPitchedP4++;
}

console.log('Gun recoil carriage boxes extended 3 inches at p=0.80:', gunExtendedP4, '(expected 8)');
console.log('Corner pod boxes tilted 30 deg pitch at p=0.80:      ', cornerPitchedP4, '(expected 72)');
console.log('Chassis/mid-track/turret boxes lifted by 0.108m:     ', tankLiftedBoxesP4, '(expected 167)');
console.log('Gun pitched up before Phase 5:                       ', gunPitchedP4, '(expected 0)');

if (gunExtendedP4 !== 8) throw new Error(`Expected exactly 8 gun recoil boxes to extend, got ${gunExtendedP4}`);
if (cornerPitchedP4 !== 72) throw new Error(`Expected exactly 72 corner pod boxes to pitch tilt 30 deg, got ${cornerPitchedP4}`);
if (tankLiftedBoxesP4 !== 167) throw new Error(`Expected exactly 167 boxes lifted by 0.108m, got ${tankLiftedBoxesP4}`);
if (gunPitchedP4 !== 0) throw new Error('Gun pitched up before Phase 5');

// Phase 5 (p = 1.00): Whole gun angles 25 degrees up around the turret pivot
let gunPitchedP5 = 0;
let gunElevatedP5 = 0;

for (let i = 215; i < b1.length; i++) {
  if (Math.abs(b1[i].pitch - (-expectedGunElevRad)) < 1e-4) gunPitchedP5++;
  if (b1[i].wy > bP4[i].wy) gunElevatedP5++;
}

const groundMinY = Math.min(...b1.map(b => b.wy - b.sy / 2));

console.log('Gun boxes (mantlet + recoil) pitched -25 deg at p=1.00:', gunPitchedP5, '(expected 24)');
console.log('Gun boxes elevated in Y above Phase 4 height:          ', gunElevatedP5, '(expected 24)');
console.log('Ground contact min Y (resting on ground Y=0):          ', groundMinY.toFixed(4), '(expected 0.0000)');

if (gunPitchedP5 !== 24) throw new Error(`Expected exactly 24 gun boxes pitched -25 deg, got ${gunPitchedP5}`);
if (gunElevatedP5 !== 24) throw new Error(`Expected all 24 gun boxes elevated into +Y, got ${gunElevatedP5}`);
if (Math.abs(groundMinY) > 1e-4) throw new Error(`Expected ground contact min Y = 0.0000, got ${groundMinY}`);

console.log('=== TEST 8: SIEGE MODE ARTILLERY FIRING & 300% DAMAGE & LARGE SPLASH & 3/10 SHOOTING SPEED ===');
// 8A. Mobile Mode firing: 42 damage, 4/10 rate (1.5), standard shell
sim.player.fireCooldown = 0;
sim.player.isSieged = false;
sim.player.siegeProgress = 0;
sim.bullets = [];

sim.update(0.016, { moveX: 0, moveZ: 0, firing: true, fireJustPressed: true, aimActive: false, aimWorldX: sim.player.x + 6.0, aimWorldZ: sim.player.z });
console.log('Mobile mode bullet spawned count:', sim.bullets.length);
if (sim.bullets.length !== 1) throw new Error('Expected 1 bullet in mobile mode');
const bMob = sim.bullets[0];
console.log('Mobile bullet kind: ', bMob.kind, '(expected shell)');
console.log('Mobile bullet damage:', bMob.damage, '(expected 42)');
console.log('Mobile fire cooldown:', sim.player.fireCooldown.toFixed(3), `(expected ${(1.0 / 1.5).toFixed(3)} for 4/10 rate)`);

if (bMob.kind !== 'shell') throw new Error('Expected shell in mobile mode');
if (bMob.damage !== 42) throw new Error('Expected base 42 damage in mobile mode');
if (Math.abs(sim.player.fireCooldown - (1.0 / 1.5)) > 0.01) throw new Error('Expected 1.5 fire rate in mobile mode');

// 8B. Siege Mode firing: 126 damage (300%), 3/10 rate (1.11), large splash radius (2.85), high ballistic arc
sim.player.fireCooldown = 0;
sim.player.isSieged = true;
sim.player.siegeProgress = 1.0;
sim.bullets = [];

sim.update(0.016, { moveX: 0, moveZ: 0, firing: true, fireJustPressed: true, aimActive: false, aimWorldX: sim.player.x + 8.0, aimWorldZ: sim.player.z });
console.log('Siege mode bullet spawned count:', sim.bullets.length);
if (sim.bullets.length !== 1) throw new Error('Expected 1 bullet in siege mode');
const bSg = sim.bullets[0];
console.log('Siege bullet kind:   ', bSg.kind, '(expected artillery_shell)');
console.log('Siege bullet damage: ', bSg.damage, '(expected 126 = 300% of 42)');
console.log('Siege splash radius: ', bSg.splash, '(expected >= 2.5 large splash)');
console.log('Siege start Y:       ', bSg.startY, '(elevated barrel muzzle)');
console.log('Siege apex height:   ', bSg.apexHeight.toFixed(2), '(high ballistic arc)');
console.log('Siege fire cooldown: ', sim.player.fireCooldown.toFixed(3), `(expected ${(1.0 / 1.11).toFixed(3)} for 3/10 rate)`);

if (bSg.kind !== 'artillery_shell') throw new Error('Expected artillery_shell in siege mode');
if (bSg.damage !== 126) throw new Error('Expected exactly 126 damage (300% of 42) in siege mode');
if (bSg.splash < 2.5) throw new Error('Expected large splash radius >= 2.5');
if (Math.abs(sim.player.fireCooldown - (1.0 / 1.11)) > 0.01) throw new Error('Expected 1.11 fire rate (3/10 rate) in siege mode');

// 8C. Ballistic arc trajectory and large splash damage verification
const dummyTargetNear = {
  id: 'dummy_artillery_near',
  x: bSg.destX + 0.6,
  z: bSg.destZ + 0.6,
  radius: 0.36,
  hp: 200,
  maxHp: 200,
  dead: false
};
const dummyTargetFar = {
  id: 'dummy_artillery_far',
  x: bSg.destX + 9.0,
  z: bSg.destZ + 9.0,
  radius: 0.36,
  hp: 200,
  maxHp: 200,
  dead: false
};
sim.enemies.push(dummyTargetNear, dummyTargetFar);

let highestArcY = bSg.y;
for (let i = 0; i < 70; i++) {
  sim.updateBullets(0.016);
  if (sim.bullets[0]) highestArcY = Math.max(highestArcY, sim.bullets[0].y);
  if (dummyTargetNear.hp < 200) break;
}

console.log('Ballistic apex Y attained in flight:', highestArcY.toFixed(2), '(arc confirmed)');
console.log('Dummy near HP after splash explosion:', dummyTargetNear.hp.toFixed(1), `(took ${(200 - dummyTargetNear.hp).toFixed(1)} splash damage)`);
console.log('Dummy far HP outside splash radius:  ', dummyTargetFar.hp, '(untouched)');

if (highestArcY <= 1.8) throw new Error('Expected shell to arc high into the air');
if (dummyTargetNear.hp >= 200) throw new Error('Dummy near was not damaged by large splash explosion');
if (dummyTargetFar.hp !== 200) throw new Error('Dummy far was damaged outside splash radius');

console.log('\n>>> ALL 8 CRUCIO SIEGE TANK TRANSFORMATION & SIEGE ARTILLERY TESTS PASSED FLAWLESSLY! <<<');
