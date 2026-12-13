const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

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

// Stub WebGL state so Renderer3D.drawTank executes cleanly without a canvas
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
Renderer3D.drawQuad = () => {}; // Skip ground shadows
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
const COLS = 5;
const SPACING = 2.6; // game units between tank centers

const tankModels = [];
for (let i = 0; i < tanks.length; i++) {
  const t = tanks[i];
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const gx = col * SPACING;
  const gz = row * SPACING;

  activeBoxes = [];
  Renderer3D.drawTank({
    x: gx,
    z: gz,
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

  tankModels.push({
    id: t.id,
    name: t.name || t.id,
    boxes: activeBoxes
  });
}

// --- Minimal ISO-10303-21 AP214 STEP Writer for Oriented Boxes ---
class StepWriter {
  constructor() {
    this.lines = [];
    this.nextId = 1;
  }
  add(stmt) {
    const id = this.nextId++;
    this.lines.push(`#${id}=${stmt};`);
    return id;
  }
  fmt(n) {
    const v = Math.abs(n) < 1e-7 ? 0 : n;
    return Number(v.toFixed(5)).toString();
  }
  pt(p) {
    return `(${this.fmt(p[0])},${this.fmt(p[1])},${this.fmt(p[2])})`;
  }
  // Transform local box corner (lx, ly, lz) in [-0.5, 0.5]^3 using Renderer3D.setModel math,
  // then map WebGL (x, y_up, z) -> CAD Z-up (x_mm, z_mm, y_up_mm)
  boxVertices(b) {
    const c = Math.cos(b.angle);
    const s = Math.sin(b.angle);
    const cP = b.pitch ? Math.cos(b.pitch) : 1;
    const sP = b.pitch ? Math.sin(b.pitch) : 0;

    const transform = (lx, ly, lz) => {
      const vx = lx * b.sx;
      const vy = ly * b.sy;
      const vz = lz * b.sz;
      // Rotate by pitch around Z (same as setModel), then yaw by angle around Y
      const rx = c * cP * vx + c * sP * vy - s * vz + b.wx;
      const ry = -sP * vx + cP * vy + b.wy;
      const rz = s * cP * vx + s * sP * vy + c * vz + b.wz;
      return [rx * SCALE_MM, rz * SCALE_MM, ry * SCALE_MM];
    };

    // 8 vertices of unit cube:
    // bottom (ly=-0.5): 0:(-,-,-), 1:(+,-,-), 2:(+,-,+), 3:(-,-,+)
    // top    (ly=+0.5): 4:(-,+,-), 5:(+,+,-), 6:(+,+,+), 7:(-,+,+)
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
  addBoxSolid(b, name) {
    const v = this.boxVertices(b);
    const vpIds = v.map((p) => {
      const cp = this.add(`CARTESIAN_POINT('',${this.pt(p)})`);
      return this.add(`VERTEX_POINT('',#${cp})`);
    });

    const norm = (a, bVec) => [
      a[1] * bVec[2] - a[2] * bVec[1],
      a[2] * bVec[0] - a[0] * bVec[2],
      a[0] * bVec[1] - a[1] * bVec[0]
    ];
    const sub = (p1, p2) => [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
    const unit = (vec) => {
      const l = Math.hypot(vec[0], vec[1], vec[2]) || 1;
      return [vec[0] / l, vec[1] / l, vec[2] / l];
    };

    // 6 outward-facing quad faces (CCW when viewed from outside)
    const facesDef = [
      [0, 1, 2, 3], // bottom (ly=-0.5)
      [4, 7, 6, 5], // top    (ly=+0.5)
      [0, 4, 5, 1], // back   (lz=-0.5)
      [1, 5, 6, 2], // right  (lx=+0.5)
      [2, 6, 7, 3], // front  (lz=+0.5)
      [3, 7, 4, 0]  // left   (lx=-0.5)
    ];

    const faceIds = facesDef.map((q) => {
      const p0 = v[q[0]];
      const p1 = v[q[1]];
      const p3 = v[q[3]];
      const d1 = unit(sub(p1, p0));
      const d2 = unit(sub(p3, p0));
      const nVec = unit(norm(d1, d2));

      const oriPt = this.add(`CARTESIAN_POINT('',${this.pt(p0)})`);
      const dirZ = this.add(`DIRECTION('',${this.pt(nVec)})`);
      const dirX = this.add(`DIRECTION('',${this.pt(d1)})`);
      const ax = this.add(`AXIS2_PLACEMENT_3D('',#${oriPt},#${dirZ},#${dirX})`);
      const pl = this.add(`PLANE('',#${ax})`);

      const orientedEdges = [];
      for (let k = 0; k < 4; k++) {
        const iA = q[k];
        const iB = q[(k + 1) % 4];
        const pa = v[iA];
        const pb = v[iB];
        const edgeDir = unit(sub(pb, pa));
        const eCp = this.add(`CARTESIAN_POINT('',${this.pt(pa)})`);
        const eDir = this.add(`DIRECTION('',${this.pt(edgeDir)})`);
        const eVec = this.add(`VECTOR('',#${eDir},1.)`);
        const line = this.add(`LINE('',#${eCp},#${eVec})`);
        const ec = this.add(`EDGE_CURVE('',#${vpIds[iA]},#${vpIds[iB]},#${line},.T.)`);
        orientedEdges.push(this.add(`ORIENTED_EDGE('',*,*,#${ec},.T.)`));
      }
      const loop = this.add(`EDGE_LOOP('',(${orientedEdges.map((id) => `#${id}`).join(',')}))`);
      const bound = this.add(`FACE_OUTER_BOUND('',#${loop},.T.)`);
      return this.add(`ADVANCED_FACE('',(#${bound}),#${pl},.T.)`);
    });

    const shell = this.add(`CLOSED_SHELL('',(${faceIds.map((id) => `#${id}`).join(',')}))`);
    return this.add(`MANIFOLD_SOLID_BREP('${name}',#${shell})`);
  }
}

const sw = new StepWriter();

// Shared AP214 geometric context & units (millimetre)
const lenUnit = sw.add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))`);
const angUnit = sw.add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))`);
const solUnit = sw.add(`(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())`);
const unc = sw.add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(0.01),#${lenUnit},'DISTANCE_ACCURACY_VALUE','Max tolerance')`);
const geomCtx = sw.add(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${unc}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#${lenUnit},#${angUnit},#${solUnit}))REPRESENTATION_CONTEXT('Context3D','3D'))`);

const appCtx = sw.add(`APPLICATION_CONTEXT('automotive design')`);
sw.add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#${appCtx})`);
const prodCtx = sw.add(`PRODUCT_CONTEXT('',#${appCtx},'mechanical')`);

function makeProductDef(name, id) {
  const safe = name.replace(/'/g, '');
  const prod = sw.add(`PRODUCT('${id}','${safe}','',(#${prodCtx}))`);
  const pdf = sw.add(`PRODUCT_DEFINITION_FORMATION('','',#${prod})`);
  const pdc = sw.add(`PRODUCT_DEFINITION_CONTEXT('part definition',#${appCtx},'design')`);
  const pd = sw.add(`PRODUCT_DEFINITION('design','',#${pdf},#${pdc})`);
  const pds = sw.add(`PRODUCT_DEFINITION_SHAPE('','',#${pd})`);
  return { pd, pds };
}

const asmOrigin = sw.add(`CARTESIAN_POINT('',(0.,0.,0.))`);
const asmZ = sw.add(`DIRECTION('',(0.,0.,1.))`);
const asmX = sw.add(`DIRECTION('',(1.,0.,0.))`);
const asmAx = sw.add(`AXIS2_PLACEMENT_3D('',#${asmOrigin},#${asmZ},#${asmX})`);

const asmDef = makeProductDef('Block_Tank_Wars_Player_Tanks', 'player_tanks_assembly');
const asmShapeRep = sw.add(`SHAPE_REPRESENTATION('',(#${asmAx}),#${geomCtx})`);
sw.add(`SHAPE_DEFINITION_REPRESENTATION(#${asmDef.pds},#${asmShapeRep})`);

let totalSolids = 0;
for (const tm of tankModels) {
  const safeName = tm.name.replace(/'/g, '');
  const solids = tm.boxes.map((b, idx) => sw.addBoxSolid(b, `${tm.id}_${idx}`));
  totalSolids += solids.length;

  const partDef = makeProductDef(safeName, tm.id);
  const partAxPt = sw.add(`CARTESIAN_POINT('',(0.,0.,0.))`);
  const partAxZ = sw.add(`DIRECTION('',(0.,0.,1.))`);
  const partAxX = sw.add(`DIRECTION('',(1.,0.,0.))`);
  const partAx = sw.add(`AXIS2_PLACEMENT_3D('',#${partAxPt},#${partAxZ},#${partAxX})`);

  const brepRep = sw.add(`ADVANCED_BREP_SHAPE_REPRESENTATION('${safeName}',(${solids.map((s) => `#${s}`).join(',')},#${partAx}),#${geomCtx})`);
  sw.add(`SHAPE_DEFINITION_REPRESENTATION(#${partDef.pds},#${brepRep})`);

  const nauo = sw.add(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${tm.id}_inst','${safeName}','',#${asmDef.pd},#${partDef.pd},$)`);
  const prodDefShapeRel = sw.add(`PRODUCT_DEFINITION_SHAPE('','',#${nauo})`);
  const itemTrans = sw.add(`ITEM_DEFINED_TRANSFORMATION('','',#${partAx},#${asmAx})`);
  const repRel = sw.add(`(REPRESENTATION_RELATIONSHIP('','',#${brepRep},#${asmShapeRep})REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${itemTrans})SHAPE_REPRESENTATION_RELATIONSHIP())`);
  sw.add(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#${repRel},#${prodDefShapeRel})`);
}

const outPath = path.join(root, 'models', 'player_tanks.step');
const stepText = [
  'ISO-10303-21;',
  'HEADER;',
  "FILE_DESCRIPTION(('Block Tank Wars - All 20 Playable Tanks Assembly'),'2;1');",
  `FILE_NAME('player_tanks.step','${new Date().toISOString()}',('Block Tank Wars'),(''), 'Node STEP Exporter', 'Block Tank Wars', '');`,
  "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
  'ENDSEC;',
  'DATA;',
  ...sw.lines,
  'ENDSEC;',
  'END-ISO-10303-21;',
  ''
].join('\n');

fs.writeFileSync(outPath, stepText, 'utf8');
console.log(`Exported ${tankModels.length} player tanks (${totalSolids} solids) to ${outPath} (${(stepText.length / 1024 / 1024).toFixed(2)} MB)`);
