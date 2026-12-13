// STEP-to-WebGL Triangle Mesh Converter for Block Tank Wars
// Converts ISO-10303-21 (.step) models directly into 1:1 triangulated WebGL vertex buffers.
// Scale: 1 inch (0.0254 m in STEP) = 1 pixel = 0.0625 game world units.

const fs = require('fs');
const path = require('path');

const METER_TO_GAME = 0.0625 / 0.0254; // 1 inch = 0.0625 units

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}
function len(a) { return Math.hypot(a[0], a[1], a[2]); }
function norm(a) {
  const l = len(a);
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}

// Convert CAD (x, y, z) in meters to Game (x, y, z) in world units:
// CAD -Y = Game +X (Forward), CAD +Z = Game +Y (Up), CAD +X = Game +Z (Right)
function cadPtToGame(p) {
  return [
    -p[1] * METER_TO_GAME,
     p[2] * METER_TO_GAME,
     p[0] * METER_TO_GAME
  ];
}
function cadDirToGame(d) {
  return norm([-d[1], d[2], d[0]]);
}

function parseStepEntities(content) {
  // Collapse multi-line statements in DATA section
  const dataIdx = content.indexOf('DATA;');
  const endIdx = content.indexOf('ENDSEC;', dataIdx);
  const dataStr = content.slice(dataIdx + 5, endIdx).replace(/\r?\n/g, ' ');

  const entities = {};
  const regex = /#(\d+)\s*=\s*([A-Z_0-9]+)\s*\(([^;]*)\)\s*;/g;
  let m;
  while ((m = regex.exec(dataStr)) !== null) {
    entities[m[1]] = { type: m[2], raw: m[3].trim() };
  }
  return entities;
}

function parseStepToMesh(filePath, opts = {}) {
  const { offset = [0, 0, 0], mirrorZ = false, arcSteps = 12 } = opts;
  const content = fs.readFileSync(filePath, 'utf8');
  const ent = parseStepEntities(content);

  const points = {};
  const dirs = {};
  const placements = {};
  const vertices = {};
  const circles = {};
  const lines = {};
  const edgeCurves = {};
  const orientedEdges = {};
  const edgeLoops = {};
  const faceBounds = {};
  const planes = {};
  const cylSurfaces = {};

  for (const [id, e] of Object.entries(ent)) {
    if (e.type === 'CARTESIAN_POINT') {
      const m = e.raw.match(/\(\s*([^)]+)\s*\)/);
      if (m) {
        const coords = m[1].split(',').map(s => parseFloat(s.trim()));
        let gp = cadPtToGame(coords);
        if (mirrorZ) gp[2] = -gp[2];
        gp = add(gp, offset);
        points[id] = gp;
      }
    } else if (e.type === 'DIRECTION') {
      const m = e.raw.match(/\(\s*([^)]+)\s*\)/);
      if (m) {
        const coords = m[1].split(',').map(s => parseFloat(s.trim()));
        let gd = cadDirToGame(coords);
        if (mirrorZ) gd[2] = -gd[2];
        dirs[id] = norm(gd);
      }
    }
  }

  for (const [id, e] of Object.entries(ent)) {
    if (e.type === 'AXIS2_PLACEMENT_3D') {
      const refs = [...e.raw.matchAll(/#(\d+)/g)].map(r => r[1]);
      const origin = points[refs[0]] || [0, 0, 0];
      const axis = dirs[refs[1]] || [0, 1, 0];
      let refDir = dirs[refs[2]] || [1, 0, 0];
      // Ensure orthonormal basis
      refDir = norm(sub(refDir, mul(axis, dot(refDir, axis))));
      const binorm = norm(cross(axis, refDir));
      placements[id] = { origin, axis, refDir, binorm };
    } else if (e.type === 'VERTEX_POINT') {
      const pm = e.raw.match(/#(\d+)/);
      if (pm) vertices[id] = points[pm[1]];
    }
  }

  for (const [id, e] of Object.entries(ent)) {
    if (e.type === 'CIRCLE') {
      const refs = [...e.raw.matchAll(/#(\d+)/g)].map(r => r[1]);
      const parts = e.raw.split(',');
      const radius = parseFloat(parts[parts.length - 1].trim()) * METER_TO_GAME;
      circles[id] = { placement: placements[refs[0]], radius };
    } else if (e.type === 'LINE') {
      lines[id] = true;
    } else if (e.type === 'PLANE') {
      const pm = e.raw.match(/#(\d+)/);
      if (pm) planes[id] = placements[pm[1]];
    } else if (e.type === 'CYLINDRICAL_SURFACE') {
      const refs = [...e.raw.matchAll(/#(\d+)/g)].map(r => r[1]);
      const parts = e.raw.split(',');
      const radius = parseFloat(parts[parts.length - 1].trim()) * METER_TO_GAME;
      cylSurfaces[id] = { placement: placements[refs[0]], radius };
    }
  }

  for (const [id, e] of Object.entries(ent)) {
    if (e.type === 'EDGE_CURVE') {
      const refs = [...e.raw.matchAll(/#(\d+)/g)].map(r => r[1]);
      const sameSense = !e.raw.trim().endsWith('.F.');
      edgeCurves[id] = { v1: refs[0], v2: refs[1], geom: refs[2], sameSense };
    } else if (e.type === 'ORIENTED_EDGE') {
      const refs = [...e.raw.matchAll(/#(\d+)/g)].map(r => r[1]);
      const forward = !e.raw.trim().endsWith('.F.');
      orientedEdges[id] = { edgeId: refs[0], forward };
    } else if (e.type === 'EDGE_LOOP') {
      edgeLoops[id] = [...e.raw.matchAll(/#(\d+)/g)].map(r => r[1]);
    } else if (e.type === 'FACE_BOUND' || e.type === 'FACE_OUTER_BOUND') {
      const lm = e.raw.match(/#(\d+)/);
      const orient = !e.raw.trim().endsWith('.F.');
      if (lm) faceBounds[id] = { loopId: lm[1], orient, isOuter: e.type === 'FACE_OUTER_BOUND' };
    }
  }

  function tessellateEdge(ec, forward) {
    const pStart = vertices[forward ? ec.v1 : ec.v2];
    const pEnd = vertices[forward ? ec.v2 : ec.v1];
    if (!pStart || !pEnd) return [];

    const circ = circles[ec.geom];
    if (!circ || !circ.placement) {
      return [pStart];
    }

    const { origin, axis, refDir, binorm } = circ.placement;
    const r = circ.radius;
    const vA = sub(pStart, origin);
    const vB = sub(pEnd, origin);
    let a1 = Math.atan2(dot(vA, binorm), dot(vA, refDir));
    let a2 = Math.atan2(dot(vB, binorm), dot(vB, refDir));

    // Direction of parametrization along circle:
    // In STEP, increasing angle around `axis` (right-hand rule) is `.T.` (sameSense).
    // Mirroring Z flips handedness!
    let ccw = ec.sameSense === forward;
    if (mirrorZ) ccw = !ccw;

    let dAngle = a2 - a1;
    if (ccw) {
      while (dAngle <= 1e-6) dAngle += Math.PI * 2;
      if (dAngle > Math.PI * 2 - 1e-5 && len(sub(pStart, pEnd)) < 1e-5) dAngle = Math.PI * 2;
    } else {
      while (dAngle >= -1e-6) dAngle -= Math.PI * 2;
      if (dAngle < -Math.PI * 2 + 1e-5 && len(sub(pStart, pEnd)) < 1e-5) dAngle = -Math.PI * 2;
    }

    const steps = Math.max(2, Math.round(Math.abs(dAngle) / (Math.PI * 2) * arcSteps));
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const a = a1 + dAngle * (i / steps);
      const pt = add(origin, add(mul(refDir, Math.cos(a) * r), mul(binorm, Math.sin(a) * r)));
      pts.push(pt);
    }
    return pts;
  }

  function extractLoop(loopId) {
    const oeIds = edgeLoops[loopId] || [];
    const pts = [];
    for (const oeId of oeIds) {
      const oe = orientedEdges[oeId];
      if (!oe) continue;
      const ec = edgeCurves[oe.edgeId];
      if (!ec) continue;
      const segPts = tessellateEdge(ec, oe.forward);
      for (const p of segPts) {
        if (pts.length === 0 || len(sub(p, pts[pts.length - 1])) > 1e-6) {
          pts.push(p);
        }
      }
    }
    if (pts.length > 1 && len(sub(pts[0], pts[pts.length - 1])) < 1e-6) {
      pts.pop();
    }
    return pts;
  }

  // 2D Polygon Helpers
  function area2D(poly) {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length;
      a += poly[i][0] * poly[j][1] - poly[j][0] * poly[i][1];
    }
    return a * 0.5;
  }

  function pointInTri2D(p, a, b, c) {
    const s1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const s2 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[1]);
    const s3 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0]);
    return (s1 >= -1e-9 && s2 >= -1e-9 && s3 >= -1e-9);
  }

  function bridgeHole(outer, hole) {
    // Ensure outer is CCW and hole is CW
    let o = area2D(outer) >= 0 ? outer.slice() : outer.slice().reverse();
    let h = area2D(hole) <= 0 ? hole.slice() : hole.slice().reverse();

    // Find rightmost vertex of hole
    let hIdx = 0;
    for (let i = 1; i < h.length; i++) {
      if (h[i][0] > h[hIdx][0]) hIdx = i;
    }
    const hp = h[hIdx];

    // Find closest visible vertex on outer (simplest: closest vertex to hp with x >= hp[0] or min dist)
    let oIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < o.length; i++) {
      const dx = o[i][0] - hp[0];
      const dy = o[i][1] - hp[1];
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        oIdx = i;
      }
    }

    const merged = [];
    for (let i = 0; i <= oIdx; i++) merged.push(o[i]);
    for (let i = 0; i <= h.length; i++) merged.push(h[(hIdx + i) % h.length]);
    for (let i = oIdx; i < o.length; i++) merged.push(o[i]);
    return merged;
  }

  function earClip2D(pts3D, pts2D) {
    // Work with indices into pts3D/pts2D
    let indices = pts2D.map((_, i) => i);
    if (area2D(pts2D) < 0) indices.reverse();

    const tris = [];
    let guard = 0;
    while (indices.length > 3 && guard < indices.length * 4) {
      guard++;
      let clipped = false;
      for (let i = 0; i < indices.length; i++) {
        const i0 = indices[(i + indices.length - 1) % indices.length];
        const i1 = indices[i];
        const i2 = indices[(i + 1) % indices.length];
        const a = pts2D[i0], b = pts2D[i1], c = pts2D[i2];
        const crossVal = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (crossVal <= 1e-9) continue;

        let hasInside = false;
        for (let j = 0; j < indices.length; j++) {
          const idx = indices[j];
          if (idx === i0 || idx === i1 || idx === i2) continue;
          if (pointInTri2D(pts2D[idx], a, b, c)) {
            hasInside = true;
            break;
          }
        }
        if (!hasInside) {
          tris.push([pts3D[i0], pts3D[i1], pts3D[i2]]);
          indices.splice(i, 1);
          clipped = true;
          guard = 0;
          break;
        }
      }
      if (!clipped) break;
    }
    if (indices.length === 3) {
      tris.push([pts3D[indices[0]], pts3D[indices[1]], pts3D[indices[2]]]);
    }
    return tris;
  }

  const outVerts = []; // flat [x, y, z, nx, ny, nz, u, v, ...]

  function pushTri(p0, p1, p2, normal) {
    // Ensure triangle winding matches normal
    const e1 = sub(p1, p0);
    const e2 = sub(p2, p0);
    const triN = cross(e1, e2);
    if (len(triN) < 1e-12) return;
    if (dot(triN, normal) < 0) {
      [p1, p2] = [p2, p1];
    }

    // Box-projected UV coordinates (scaled so 1.0 unit = 1 texture tile)
    const ax = Math.abs(normal[0]), ay = Math.abs(normal[1]), az = Math.abs(normal[2]);
    for (const p of [p0, p1, p2]) {
      let u, v;
      if (ay >= ax && ay >= az) {
        u = p[0]; v = p[2];
      } else if (ax >= az) {
        u = p[2]; v = p[1];
      } else {
        u = p[0]; v = p[1];
      }
      outVerts.push(
        +p[0].toFixed(4), +p[1].toFixed(4), +p[2].toFixed(4),
        +normal[0].toFixed(4), +normal[1].toFixed(4), +normal[2].toFixed(4),
        +u.toFixed(4), +v.toFixed(4)
      );
    }
  }

  for (const [id, e] of Object.entries(ent)) {
    if (e.type !== 'ADVANCED_FACE') continue;
    const refs = [...e.raw.matchAll(/#(\d+)/g)].map(r => r[1]);
    const surfId = refs[refs.length - 1];
    const boundIds = refs.slice(0, refs.length - 1);
    const sameSense = !e.raw.trim().endsWith('.F.');

    if (planes[surfId]) {
      const pl = planes[surfId];
      let n = pl.axis;
      if (!sameSense) n = mul(n, -1);
      if (mirrorZ) n = mul(n, -1);

      const uAxis = pl.refDir;
      const vAxis = norm(cross(n, uAxis));

      const loops = [];
      for (const bId of boundIds) {
        const fb = faceBounds[bId];
        if (!fb) continue;
        const pts3D = extractLoop(fb.loopId);
        if (pts3D.length < 3) continue;
        const pts2D = pts3D.map(p => [dot(sub(p, pl.origin), uAxis), dot(sub(p, pl.origin), vAxis)]);
        loops.push({ pts3D, pts2D, area: Math.abs(area2D(pts2D)), isOuter: fb.isOuter });
      }
      if (loops.length === 0) continue;

      // Sort largest area first as outer boundary
      loops.sort((a, b) => b.area - a.area);
      let combined2D = loops[0].pts2D;
      let combined3D = loops[0].pts3D;

      if (loops.length > 1) {
        // Combine holes using bridging with paired 2D+3D records
        let combined = combined3D.map((p3, idx) => ({ p3, p2: combined2D[idx] }));
        for (let h = 1; h < loops.length; h++) {
          const hole = loops[h].pts3D.map((p3, idx) => ({ p3, p2: loops[h].pts2D[idx] }));
          // Bridge hole into combined
          let o = area2D(combined.map(x => x.p2)) >= 0 ? combined.slice() : combined.slice().reverse();
          let hl = area2D(hole.map(x => x.p2)) <= 0 ? hole.slice() : hole.slice().reverse();

          let hIdx = 0;
          for (let i = 1; i < hl.length; i++) if (hl[i].p2[0] > hl[hIdx].p2[0]) hIdx = i;
          const hp = hl[hIdx].p2;
          let oIdx = 0, bestD = Infinity;
          for (let i = 0; i < o.length; i++) {
            const dx = o[i].p2[0] - hp[0], dy = o[i].p2[1] - hp[1];
            if (dx * dx + dy * dy < bestD) { bestD = dx * dx + dy * dy; oIdx = i; }
          }
          const next = [];
          for (let i = 0; i <= oIdx; i++) next.push(o[i]);
          for (let i = 0; i <= hl.length; i++) next.push(hl[(hIdx + i) % hl.length]);
          for (let i = oIdx; i < o.length; i++) next.push(o[i]);
          combined = next;
        }
        combined3D = combined.map(x => x.p3);
        combined2D = combined.map(x => x.p2);
      }

      const tris = earClip2D(combined3D, combined2D);
      for (const t of tris) {
        pushTri(t[0], t[1], t[2], n);
      }
    } else if (cylSurfaces[surfId]) {
      const cyl = cylSurfaces[surfId];
      const { origin, axis, refDir, binorm } = cyl.placement;
      for (const bId of boundIds) {
        const fb = faceBounds[bId];
        if (!fb) continue;
        const pts = extractLoop(fb.loopId);
        if (pts.length < 4) continue;
        // Split loop into two axial height levels (h0, h1) and stitch quads
        const hs = pts.map(p => dot(sub(p, origin), axis));
        const minH = Math.min(...hs), maxH = Math.max(...hs);
        const midH = (minH + maxH) * 0.5;
        const bot = pts.filter((_, i) => hs[i] <= midH);
        const top = pts.filter((_, i) => hs[i] > midH);
        if (bot.length >= 2 && top.length >= 2) {
          // Sort each ring by angle
          const ang = p => {
            const v = sub(p, origin);
            return Math.atan2(dot(v, binorm), dot(v, refDir));
          };
          bot.sort((a, b) => ang(a) - ang(b));
          top.sort((a, b) => ang(a) - ang(b));
          const nSeg = Math.min(bot.length, top.length);
          for (let i = 0; i < nSeg - 1; i++) {
            const p0 = bot[i], p1 = bot[i + 1], p2 = top[i + 1], p3 = top[i];
            const mid = mul(add(add(p0, p1), add(p2, p3)), 0.25);
            const radial = sub(mid, add(origin, mul(axis, dot(sub(mid, origin), axis))));
            const n = norm(sameSense ? radial : mul(radial, -1));
            pushTri(p0, p1, p2, n);
            pushTri(p0, p2, p3, n);
          }
        }
      }
    }
  }

  return outVerts;
}

// Convert all 13 M1 STEP files into js/cad_meshes.js
const modelsDir = path.join(__dirname, '..', 'models');
const outPath = path.join(__dirname, '..', 'js', 'cad_meshes.js');

const specs = {
  // Guns (CAD front mount at Y=0 -> Game X=0; offset applied at draw time)
  m1_gun_1: { file: 'M1_1.step' },
  m1_gun_2: { file: 'M1_2.step' },
  m1_gun_3: { file: 'M1_3.step' },
  m1_gun_4: { file: 'M1_4.step' },

  // Turrets (CAD Y in [0..6] -> center Y=3.0 in -> shift Game X by +3.0 in = +0.1875)
  m1_turret_1: { file: 'M1_turret_1.step', offset: [3.0 * 0.0625, 0, 0] },
  m1_turret_2: { file: 'M1_turret_2.step', offset: [3.0 * 0.0625, 0, 0] },
  m1_turret_3: { file: 'M1_turret_3.step', offset: [3.0 * 0.0625, 0, 0] },
  m1_turret_4: { file: 'M1_turret_4.step', offset: [3.0 * 0.0625, 0, 0] },

  // Engines (CAD center at (0,0,0) in X,Y)
  m1_engine_1: { file: 'M1_engine_1.step' },
  m1_engine_2: { file: 'M1_engine_2.step' },

  // Treads (CAD X in [0..3 or 4] -> right tread + mirrored left tread)
  m1_tread_1_r: { file: 'M1_tread_1.step', mirrorZ: false },
  m1_tread_1_l: { file: 'M1_tread_1.step', mirrorZ: true },
  m1_tread_3_r: { file: 'M1_tread_3.step', mirrorZ: false },
  m1_tread_3_l: { file: 'M1_tread_3.step', mirrorZ: true },
  m1_tread_4_r: { file: 'M1_tread_4.step', mirrorZ: false },
  m1_tread_4_l: { file: 'M1_tread_4.step', mirrorZ: true }
};

const result = {};
for (const [key, spec] of Object.entries(specs)) {
  const verts = parseStepToMesh(path.join(modelsDir, spec.file), spec);
  result[key] = verts;
  console.log(key + ': ' + (verts.length / 8 / 3) + ' triangles (' + verts.length + ' floats)');
}

const jsOutput = '// Auto-generated 1:1 from Onshape STEP CAD models via scripts/convert_step_meshes.js\n' +
  'window.BTW = window.BTW || {};\n' +
  'window.BTW.CAD_MESHES = ' + JSON.stringify(result) + ';\n';

fs.writeFileSync(outPath, jsOutput);
console.log('Wrote ' + outPath + ' (' + (jsOutput.length / 1024).toFixed(1) + ' KB)');
