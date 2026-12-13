const fs = require('fs');
const path = require('path');
const vm = require('vm');
const os = require('os');

const root = path.resolve(__dirname, '..');
const downloadsDir = path.join(os.homedir(), 'Downloads');

function loadScript(relPath, sandbox) {
  const code = fs.readFileSync(path.join(root, relPath), 'utf8');
  vm.runInContext(code, sandbox, { filename: relPath });
}

const sandbox = vm.createContext({
  window: { BTW: {} },
  document: {},
  console,
  Math,
  Number,
  String,
  Array,
  Object,
  Set,
  Map,
  Float32Array
});
sandbox.window.window = sandbox.window;

loadScript('js/data.js', sandbox);
loadScript('js/renderer3d.js', sandbox);

const Data = sandbox.window.BTW.Data;
const Renderer3D = sandbox.window.BTW.Renderer3D;
const tanks = Data.TANKS || [];

Renderer3D.gl = {
  depthMask: () => {},
  uniform2f: () => {},
  uniform4f: () => {},
  uniform1f: () => {},
  drawArrays: () => {}
};
Renderer3D.locs = { uUVOffset: 1, uColor: 2, uEmissive: 3, uModel: 4 };
Renderer3D.bindGeom = () => {};
Renderer3D.bindTex = () => {};
Renderer3D.rgb = () => [1, 1, 1];
Renderer3D.modelMat = new Float32Array(16);

let activeBoxes = [];
Renderer3D.drawQuad = () => {};
Renderer3D.drawBox = function (wx, wy, wz, sx, sy, sz, angle, _tex, _col, alpha = 1.0, _em = 0.0, pitch = 0) {
  if (alpha !== undefined && alpha < 0.5) return;
  if (!sx || !sy || !sz || Math.abs(sx) < 1e-6 || Math.abs(sy) < 1e-6 || Math.abs(sz) < 1e-6) return;
  activeBoxes.push({
    wx, wy, wz,
    sx: Math.abs(sx), sy: Math.abs(sy), sz: Math.abs(sz),
    angle: angle || 0,
    pitch: pitch || 0
  });
};

const SCALE_MM = 50.0; // 1 game unit = 50 mm
const TURRET_OFFSET_Y_MM = 75.0; // Place turret cleanly beside body on build plate

function boxKey(b) {
  return [b.wx, b.wy, b.wz, b.sx, b.sy, b.sz, b.angle, b.pitch].map((n) => n.toFixed(4)).join(',');
}

function boxVertices(b, offsetX = 0, offsetY = 0, offsetZ = 0) {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const cP = b.pitch ? Math.cos(b.pitch) : 1;
  const sP = b.pitch ? Math.sin(b.pitch) : 0;

  const transform = (lx, ly, lz) => {
    const vx = lx * b.sx;
    const vy = ly * b.sy;
    const vz = lz * b.sz;
    const rx = c * cP * vx + c * sP * vy - s * vz + b.wx;
    const ry = -sP * vx + cP * vy + b.wy;
    const rz = s * cP * vx + s * sP * vy + c * vz + b.wz;
    return [
      rx * SCALE_MM + offsetX,
      rz * SCALE_MM + offsetY,
      ry * SCALE_MM + offsetZ
    ];
  };

  return [
    transform(-0.5, -0.5, -0.5),
    transform( 0.5, -0.5, -0.5),
    transform( 0.5, -0.5,  0.5),
    transform(-0.5, -0.5,  0.5),
    transform(-0.5,  0.5, -0.5),
    transform( 0.5,  0.5, -0.5),
    transform( 0.5,  0.5,  0.5),
    transform(-0.5,  0.5,  0.5)
  ];
}

const FACES = [
  [0, 1, 2, 3],
  [4, 7, 6, 5],
  [0, 4, 5, 1],
  [1, 5, 6, 2],
  [2, 6, 7, 3],
  [3, 7, 4, 0]
];

function computeNormal(a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

function writeBinaryStl(filePath, headerLabel, bodyBoxes, turretBoxes) {
  const allGroups = [
    { boxes: bodyBoxes, ox: 0, oy: 0, oz: 0 },
    { boxes: turretBoxes, ox: 0, oy: 0, oz: 500.0 }
  ];

  const triCount = (bodyBoxes.length + turretBoxes.length) * 12;
  const buf = Buffer.alloc(84 + triCount * 50);
  buf.write(headerLabel.slice(0, 79), 0, 'ascii');
  buf.writeUInt32LE(triCount, 80);

  let offset = 84;
  for (const grp of allGroups) {
    for (const b of grp.boxes) {
      const v = boxVertices(b, grp.ox, grp.oy, grp.oz);
      for (const q of FACES) {
        const tris = [
          [v[q[0]], v[q[1]], v[q[2]]],
          [v[q[0]], v[q[2]], v[q[3]]]
        ];
        for (const [p0, p1, p2] of tris) {
          const n = computeNormal(p0, p1, p2);
          buf.writeFloatLE(n[0], offset); offset += 4;
          buf.writeFloatLE(n[1], offset); offset += 4;
          buf.writeFloatLE(n[2], offset); offset += 4;
          for (const p of [p0, p1, p2]) {
            buf.writeFloatLE(p[0], offset); offset += 4;
            buf.writeFloatLE(p[1], offset); offset += 4;
            buf.writeFloatLE(p[2], offset); offset += 4;
          }
          buf.writeUInt16LE(0, offset); offset += 2;
        }
      }
    }
  }
  fs.writeFileSync(filePath, buf);
}

const exported = [];
function exportTankModel(fileName, label, drawOpts) {
  activeBoxes = [];
  Renderer3D.drawTank({ ...drawOpts, turretAngle: 0 });
  const boxes0 = activeBoxes;

  activeBoxes = [];
  Renderer3D.drawTank({ ...drawOpts, turretAngle: 1.2345 });
  const boxes1 = activeBoxes;

  const bodyBoxes = [];
  const turretBoxes = [];
  for (let i = 0; i < boxes0.length; i++) {
    if (boxes1[i] && boxKey(boxes0[i]) === boxKey(boxes1[i])) {
      bodyBoxes.push(boxes0[i]);
    } else {
      turretBoxes.push(boxes0[i]);
    }
  }

  const outFile = path.join(downloadsDir, fileName);
  writeBinaryStl(outFile, label, bodyBoxes, turretBoxes);
  exported.push(`${fileName} (body: ${bodyBoxes.length * 12} tris, turret: ${turretBoxes.length * 12} tris)`);
}

for (const t of tanks) {
  exportTankModel(`${t.id}.stl`, `Block Tank Wars - ${t.name || t.id} (Body + Turret)`, {
    x: 0,
    z: 0,
    bodyAngle: 0,
    turretAngle: 0,
    recoil: 0,
    trackScroll: 0,
    hullColor: t.hullColor || '#4e8c45',
    trimColor: t.trimColor || '#34612e',
    turretColor: t.turretColor || '#5fa654',
    weaponType: t.weaponType || 'cannon',
    hullStyle: t.hullStyle || 'standard',
    fixedHull: !!t.fixedHull,
    fixedHullPrimary: !!t.fixedHullPrimary,
    bladeRaised: false,
    scale: t.scale || 1.0,
    tankId: t.id,
    gunPart: 'gun_standard',
    turretPart: 'turret_standard',
    enginePart: 'engine_standard'
  });
}

// Export main bot models & bosses from Data.ENEMIES (excluding player-tank duplicates)
const playerDupKeys = new Set(['34', 'B', 'C', 'N', 'T', 'S']);
const enemies = Data.ENEMIES || {};
for (const [k, e] of Object.entries(enemies)) {
  if (playerDupKeys.has(k)) continue;
  const slug = (e.name || k)
    .toLowerCase()
    .replace(/^(epic|ultimate)\s+boss:\s*/i, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const prefix = e.isBoss ? 'boss' : 'bot';
  exportTankModel(`${prefix}_${slug}.stl`, `Block Tank Wars - ${e.name || k} (Body + Turret)`, {
    x: 0,
    z: 0,
    bodyAngle: 0,
    turretAngle: 0,
    recoil: 0,
    trackScroll: 0,
    hullColor: e.hullColor || '#ba3c3c',
    trimColor: e.trimColor || '#5c1b1b',
    turretColor: e.turretColor || '#ba3c3c',
    weaponType: e.weaponType || 'cannon',
    hullStyle: e.hullStyle || 'standard',
    fixedHull: !!e.fixedHull,
    fixedHullPrimary: !!e.fixedHullPrimary,
    isStationary: !!e.isStationary,
    bladeRaised: false,
    scale: e.scale || 1.0,
    gunPart: null,
    turretPart: null,
    enginePart: null
  });
}

// Export arena obstacles (from game.js tile rendering, scaled at SCALE_MM = 50.0)
const obstacles = [
  {
    file: 'obstacle_steel.stl',
    label: 'Block Tank Wars - Steel Wall',
    boxes: [{ wx: 0, wy: 0.52, wz: 0, sx: 1.0, sy: 1.04, sz: 1.0, angle: 0, pitch: 0 }]
  },
  {
    file: 'obstacle_brick.stl',
    label: 'Block Tank Wars - Brick Wall',
    boxes: [{ wx: 0, wy: 0.48, wz: 0, sx: 1.0, sy: 0.96, sz: 1.0, angle: 0, pitch: 0 }]
  },
  {
    file: 'obstacle_crate.stl',
    label: 'Block Tank Wars - Wooden Crate',
    boxes: [{ wx: 0, wy: 0.42, wz: 0, sx: 0.86, sy: 0.84, sz: 0.86, angle: 0, pitch: 0 }]
  },
  {
    file: 'obstacle_tnt.stl',
    label: 'Block Tank Wars - TNT Explosive Barrel',
    boxes: [{ wx: 0, wy: 0.40, wz: 0, sx: 0.64, sy: 0.80, sz: 0.64, angle: 0, pitch: 0 }]
  },
  {
    file: 'obstacle_gate.stl',
    label: 'Block Tank Wars - Laser Gate',
    boxes: [{ wx: 0, wy: 0.48, wz: 0, sx: 0.98, sy: 0.92, sz: 0.28, angle: 0, pitch: 0 }]
  },
  {
    file: 'obstacle_mine.stl',
    label: 'Block Tank Wars - Proximity Mine',
    boxes: [
      { wx: 0, wy: 0.05, wz: 0, sx: 0.38, sy: 0.10, sz: 0.38, angle: 0, pitch: 0 },
      { wx: 0, wy: 0.12, wz: 0, sx: 0.14, sy: 0.06, sz: 0.14, angle: 0, pitch: 0 }
    ]
  }
];

for (const obs of obstacles) {
  const outFile = path.join(downloadsDir, obs.file);
  writeBinaryStl(outFile, obs.label, obs.boxes, []);
  exported.push(`${obs.file} (${obs.boxes.length * 12} tris)`);
}

console.log(`Exported ${exported.length} STL files in ${downloadsDir}:`);
console.log(exported.join('\n'));
