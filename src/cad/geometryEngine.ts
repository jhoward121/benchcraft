/**
 * BenchCraft CAD Studio — 3D Geometry, CSG Boolean Engine, Maker Generators & Printability Analyzer.
 * All geometries are built in millimeters with bottom resting cleanly on Y = 0 (the printer build plate).
 */

import * as THREE from 'three';
import { ADDITION, Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import { clampNum, evaluateNumericExpr } from './paramEval';
import { generateQrMatrix } from './qrMatrix';
import { layoutTextBlocks } from './vectorFont';
import {
  CAD_FILAMENTS,
  PRINTER_PROFILES,
  type CadFeature,
  type CadVariable,
  type PrintabilityAnalysis,
} from './types';

const csgEvaluator = new Evaluator();
csgEvaluator.attributes = ['position', 'normal'];
csgEvaluator.useGroups = false;

/**
 * Ensures clean non-indexed BufferGeometry with strictly position + normal attributes
 * so three-bvh-csg, merging, overhang analysis, and STL/3MF exports never fail.
 */
export function normalizeGeometry(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal') {
      g.deleteAttribute(attr);
    }
  }
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  g.computeBoundingBox();
  return g;
}

/**
 * Merges an array of normalized non-indexed BufferGeometries into one single BufferGeometry.
 */
export function mergeGeometriesClean(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = geoms.map(normalizeGeometry).filter((g) => (g.getAttribute('position')?.count || 0) > 0);
  if (clean.length === 0) {
    return normalizeGeometry(new THREE.BoxGeometry(10, 10, 10));
  }
  if (clean.length === 1) return clean[0];

  let totalVerts = 0;
  for (const g of clean) totalVerts += g.getAttribute('position').count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of clean) {
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const norm = g.getAttribute('normal') as THREE.BufferAttribute;
    positions.set(pos.array as Float32Array, offset * 3);
    normals.set(norm.array as Float32Array, offset * 3);
    offset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingBox();
  return merged;
}

function groundToZeroY(geom: THREE.BufferGeometry): THREE.BufferGeometry {
  geom.computeBoundingBox();
  if (geom.boundingBox) {
    geom.translate(0, -geom.boundingBox.min.y, 0);
    geom.computeBoundingBox();
  }
  return geom;
}

function createRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const w = Math.max(1, width);
  const d = Math.max(1, depth);
  const r = Math.max(0, Math.min(radius, w / 2 - 0.05, d / 2 - 0.05));
  const x = -w / 2;
  const y = -d / 2;
  const s = new THREE.Shape();
  if (r <= 0.05) {
    s.moveTo(x, y);
    s.lineTo(x + w, y);
    s.lineTo(x + w, y + d);
    s.lineTo(x, y + d);
    s.closePath();
    return s;
  }
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  s.closePath();
  return s;
}

function createCirclePath(cx: number, cy: number, radius: number): THREE.Path {
  const p = new THREE.Path();
  p.absarc(cx, cy, Math.max(0.2, radius), 0, Math.PI * 2, true);
  return p;
}

function extrudeFlatUp(
  shape: THREE.Shape,
  height: number,
  bevel = 0,
  bevelSegments = 2
): THREE.BufferGeometry {
  const b = clampNum(bevel, 0, Math.min(height / 3, 6));
  const depth = Math.max(0.2, height - b * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: b > 0.05,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments,
    curveSegments: 24,
  });
  // ExtrudeGeometry builds along +Z; rotate -90 deg on X so extrusion points +Y (upward from build plate)
  geom.rotateX(-Math.PI / 2);
  return groundToZeroY(normalizeGeometry(geom));
}

function csgOp(
  aGeom: THREE.BufferGeometry,
  bGeom: THREE.BufferGeometry,
  op: typeof ADDITION | typeof SUBTRACTION
): THREE.BufferGeometry {
  try {
    const aBrush = new Brush(normalizeGeometry(aGeom));
    const bBrush = new Brush(normalizeGeometry(bGeom));
    aBrush.updateMatrixWorld(true);
    bBrush.updateMatrixWorld(true);
    const res = csgEvaluator.evaluate(aBrush, bBrush, op);
    const out = normalizeGeometry(res.geometry);
    aBrush.geometry.dispose();
    bBrush.geometry.dispose();
    res.geometry.dispose();
    return out;
  } catch {
    return normalizeGeometry(aGeom);
  }
}

// ============================================================================
// INDIVIDUAL PRIMITIVE & GENERATOR BUILDERS (Local Space, grounded at Y = 0)
// ============================================================================

function buildEnclosureBox(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const width = clampNum(Number(p.width ?? 100), 20, 340);
  const depth = clampNum(Number(p.depth ?? 70), 20, 340);
  const height = clampNum(Number(p.height ?? 36), 8, 260);
  const wall = clampNum(Number(p.wall ?? 2.8), 1.2, Math.min(width, depth) / 4);
  const cornerRadius = clampNum(Number(p.cornerRadius ?? 6), 0, Math.min(width, depth) / 2 - wall - 1);
  const addBosses = Boolean(p.addBosses ?? true);
  const bossHoleDia = clampNum(Number(p.bossHoleDia ?? 4.0), 2.0, 8.0);

  const parts: THREE.BufferGeometry[] = [];

  // 1. Solid bottom floor
  const floorShape = createRoundedRectShape(width, depth, cornerRadius);
  parts.push(extrudeFlatUp(floorShape, wall, 0));

  // 2. Hollow perimeter walls from y = wall to y = height
  const outerShape = createRoundedRectShape(width, depth, cornerRadius);
  const innerShape = createRoundedRectShape(
    Math.max(4, width - wall * 2),
    Math.max(4, depth - wall * 2),
    Math.max(0, cornerRadius - wall)
  );
  outerShape.holes.push(innerShape);
  const wallGeom = extrudeFlatUp(outerShape, Math.max(1, height - wall), 0);
  wallGeom.translate(0, wall - 0.02, 0);
  parts.push(wallGeom);

  // 3. Four corner M3/M4 brass heat-set insert bosses
  if (addBosses) {
    const bossOD = bossHoleDia + 4.4;
    const bossR = bossOD / 2;
    const holeR = bossHoleDia / 2;
    const insetX = width / 2 - wall - bossR - 0.6;
    const insetZ = depth / 2 - wall - bossR - 0.6;
    if (insetX > 2 && insetZ > 2) {
      const bossH = Math.max(4, height - wall - 0.6);
      const ring = new THREE.Shape();
      ring.absarc(0, 0, bossR, 0, Math.PI * 2, false);
      ring.holes.push(createCirclePath(0, 0, holeR));
      const baseBoss = extrudeFlatUp(ring, bossH, 0);
      baseBoss.translate(0, wall - 0.02, 0);
      const corners: Array<[number, number]> = [
        [-insetX, -insetZ],
        [insetX, -insetZ],
        [-insetX, insetZ],
        [insetX, insetZ],
      ];
      for (const [cx, cz] of corners) {
        const clone = baseBoss.clone();
        clone.translate(cx, 0, cz);
        parts.push(clone);
      }
      baseBoss.dispose();
    }
  }

  return groundToZeroY(mergeGeometriesClean(parts));
}

function buildGridfinityBin(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const ux = Math.round(clampNum(Number(p.unitsX ?? 2), 1, 6));
  const uy = Math.round(clampNum(Number(p.unitsY ?? 1), 1, 6));
  const hu = Math.round(clampNum(Number(p.heightUnits ?? 4), 2, 12));
  const wall = clampNum(Number(p.wall ?? 1.6), 1.0, 4.0);
  const magnetHoles = Boolean(p.magnetHoles ?? true);

  const pitch = 42;
  const totalW = ux * pitch - 0.5;
  const totalD = uy * pitch - 0.5;
  const totalH = hu * 7; // standard Gridfinity 7mm height unit
  const baseFootH = 4.75;
  const parts: THREE.BufferGeometry[] = [];

  // 1. Per-cell chamfered Gridfinity base feet (37.2mm -> 41.5mm tapered foot)
  for (let ix = 0; ix < ux; ix++) {
    for (let iy = 0; iy < uy; iy++) {
      const cx = (ix - (ux - 1) / 2) * pitch;
      const cz = (iy - (uy - 1) / 2) * pitch;
      const footShape = createRoundedRectShape(38.2, 38.2, 3.2);
      if (magnetHoles) {
        const mo = 13.0;
        for (const [mx, my] of [
          [-mo, -mo],
          [mo, -mo],
          [-mo, mo],
          [mo, mo],
        ]) {
          footShape.holes.push(createCirclePath(mx, my, 3.15));
        }
      }
      const foot = extrudeFlatUp(footShape, baseFootH, 0.8, 1);
      foot.translate(cx, 0, cz);
      parts.push(foot);
    }
  }

  // 2. Solid bin floor deck
  const deckShape = createRoundedRectShape(totalW, totalD, 3.75);
  const deck = extrudeFlatUp(deckShape, 2.2, 0);
  deck.translate(0, baseFootH - 0.05, 0);
  parts.push(deck);

  // 3. Hollow bin walls + top stacking lip
  const wallOuter = createRoundedRectShape(totalW, totalD, 3.75);
  const wallInner = createRoundedRectShape(
    Math.max(8, totalW - wall * 2),
    Math.max(8, totalD - wall * 2),
    Math.max(0.8, 3.75 - wall)
  );
  wallOuter.holes.push(wallInner);
  const bodyH = Math.max(4, totalH - baseFootH - 2.0);
  const body = extrudeFlatUp(wallOuter, bodyH, 0);
  body.translate(0, baseFootH + 2.0, 0);
  parts.push(body);

  return groundToZeroY(mergeGeometriesClean(parts));
}

function buildGridfinityBaseplate(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const ux = Math.round(clampNum(Number(p.unitsX ?? 3), 1, 8));
  const uy = Math.round(clampNum(Number(p.unitsY ?? 2), 1, 8));
  const pitch = 42;
  const frameShape = createRoundedRectShape(ux * pitch, uy * pitch, 4.0);
  for (let ix = 0; ix < ux; ix++) {
    for (let iy = 0; iy < uy; iy++) {
      const cx = (ix - (ux - 1) / 2) * pitch;
      const cy = (iy - (uy - 1) / 2) * pitch;
      const hole = createRoundedRectShape(36.4, 36.4, 2.4);
      const pts = hole.getPoints(16).map((pt) => new THREE.Vector2(pt.x + cx, pt.y + cy));
      const path = new THREE.Path(pts);
      frameShape.holes.push(path);
    }
  }
  return extrudeFlatUp(frameShape, 4.65, 0.5, 1);
}

function buildDustPortAdapter(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const bottomOD = clampNum(Number(p.bottomOD ?? 58), 16, 150);
  const topOD = clampNum(Number(p.topOD ?? 36), 14, 150);
  const wall = clampNum(Number(p.wall ?? 2.8), 1.2, 8);
  const bottomLen = clampNum(Number(p.bottomLen ?? 26), 8, 80);
  const transLen = clampNum(Number(p.transitionLen ?? 24), 6, 80);
  const topLen = clampNum(Number(p.topLen ?? 26), 8, 80);

  const bOuterR = bottomOD / 2;
  const bInnerR = Math.max(3, bOuterR - wall);
  const tOuterR = topOD / 2;
  const tInnerR = Math.max(3, tOuterR - wall);

  const y1 = bottomLen;
  const y2 = bottomLen + transLen;
  const y3 = y2 + topLen;

  // Closed hollow revolution profile in XY plane (X = radius, Y = height)
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(bInnerR, 0),
    new THREE.Vector2(bOuterR, 0),
    new THREE.Vector2(bOuterR, y1),
    new THREE.Vector2(tOuterR, y2),
    new THREE.Vector2(tOuterR, y3),
    new THREE.Vector2(tInnerR, y3),
    new THREE.Vector2(tInnerR, y2),
    new THREE.Vector2(bInnerR, y1),
    new THREE.Vector2(bInnerR, 0),
  ];

  const geom = new THREE.LatheGeometry(profile, 64);
  return groundToZeroY(normalizeGeometry(geom));
}

function buildSpurGear(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const teeth = Math.round(clampNum(Number(p.teeth ?? 20), 6, 64));
  const mod = clampNum(Number(p.module ?? 2.0), 0.8, 6.0);
  const thickness = clampNum(Number(p.thickness ?? 8), 2, 40);
  const boreDia = clampNum(Number(p.boreDia ?? 6), 0, teeth * mod * 0.65);

  const pitchR = (teeth * mod) / 2;
  const addendum = mod;
  const dedendum = 1.25 * mod;
  const outerR = pitchR + addendum;
  const rootR = Math.max(2, pitchR - dedendum);

  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.62;
    const a4 = a0 + step * 0.78;
    const pts: Array<[number, number]> = [
      [Math.cos(a0) * rootR, Math.sin(a0) * rootR],
      [Math.cos(a1) * rootR, Math.sin(a1) * rootR],
      [Math.cos(a2) * outerR, Math.sin(a2) * outerR],
      [Math.cos(a3) * outerR, Math.sin(a3) * outerR],
      [Math.cos(a4) * rootR, Math.sin(a4) * rootR],
    ];
    for (let j = 0; j < pts.length; j++) {
      if (i === 0 && j === 0) shape.moveTo(pts[j][0], pts[j][1]);
      else shape.lineTo(pts[j][0], pts[j][1]);
    }
  }
  shape.closePath();

  if (boreDia > 0.5) {
    shape.holes.push(createCirclePath(0, 0, boreDia / 2));
  }

  return extrudeFlatUp(shape, thickness, Math.min(0.4, thickness * 0.08), 1);
}

/**
 * Generates a helical thread shaft (closed solid mesh) using true spiral pitch rings.
 */
function buildHelicalThreadCylinder(
  majorRadius: number,
  pitch: number,
  length: number,
  radialSegs = 32
): THREE.BufferGeometry {
  const threadDepth = Math.min(pitch * 0.54, majorRadius * 0.35);
  const minorRadius = Math.max(1.0, majorRadius - threadDepth);
  const turns = Math.max(1, length / pitch);
  const heightSegs = Math.min(180, Math.max(16, Math.round(turns * 10)));

  const geom = new THREE.CylinderGeometry(majorRadius, majorRadius, length, radialSegs, heightSegs, false);
  const pos = geom.getAttribute('position') as THREE.BufferAttribute;
  const halfL = length / 2;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 0.001) continue; // center cap vertex

    // Taper thread lead-in smoothly at top and bottom caps
    const distFromEnds = Math.min(y + halfL, halfL - y);
    const fade = clampNum(distFromEnds / (pitch * 0.7), 0, 1);
    const angle = Math.atan2(z, x);
    const phase = (((y + halfL) / pitch + angle / (Math.PI * 2)) % 1 + 1) % 1;
    // Symmetric triangular 60° ISO thread profile
    const ridge = 1 - Math.abs(phase * 2 - 1);
    const targetR = minorRadius + (majorRadius - minorRadius) * (1 - fade + fade * ridge);
    const scale = targetR / r;
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return groundToZeroY(normalizeGeometry(geom));
}

function buildThreadedBolt(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const dia = clampNum(Number(p.diameter ?? 10), 4, 30);
  const pitch = clampNum(Number(p.pitch ?? 1.5), 0.7, 3.5);
  const length = clampNum(Number(p.length ?? 30), 8, 120);
  const headH = clampNum(Number(p.headHeight ?? 6.5), 3, 20);

  const headRadius = dia * 0.88;
  const head = normalizeGeometry(new THREE.CylinderGeometry(headRadius, headRadius, headH, 6));
  head.translate(0, headH / 2, 0);

  const shaft = buildHelicalThreadCylinder(dia / 2, pitch, length, 32);
  shaft.translate(0, headH - 0.1, 0);

  return groundToZeroY(mergeGeometriesClean([head, shaft]));
}

function buildThreadedNut(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const dia = clampNum(Number(p.diameter ?? 10), 4, 30);
  const pitch = clampNum(Number(p.pitch ?? 1.5), 0.7, 3.5);
  const height = clampNum(Number(p.height ?? 8), 3, 24);
  const clearance = clampNum(Number(p.clearance ?? 0.35), 0.1, 1.0);

  const outerR = dia * 0.9;
  const hexOuter = normalizeGeometry(new THREE.CylinderGeometry(outerR, outerR, height, 6));
  hexOuter.translate(0, height / 2, 0);

  const bore = buildHelicalThreadCylinder(dia / 2 + clearance, pitch, height + 2, 28);
  bore.translate(0, -1, 0);

  return groundToZeroY(csgOp(hexOuter, bore, SUBTRACTION));
}

function buildHeatSetBoss(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const screwSize = Math.round(clampNum(Number(p.screwSize ?? 3), 2, 6));
  const height = clampNum(Number(p.height ?? 12), 4, 40);
  const wallT = clampNum(Number(p.wallThickness ?? 2.2), 1.4, 6);

  // Verified standard brass heat-set insert hole IDs (mm)
  const holeDiaByScrew: Record<number, number> = {
    2: 3.2,
    3: 4.0,
    4: 5.6,
    5: 6.4,
    6: 8.0,
  };
  const holeR = (holeDiaByScrew[screwSize] || 4.0) / 2;
  const outerR = holeR + wallT;
  const leadR = holeR + 0.45;
  const leadDepth = Math.min(1.4, height * 0.2);

  // Closed hollow profile with chamfered top lead-in and subtle base fillet
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(holeR, 0),
    new THREE.Vector2(outerR + 1.2, 0),
    new THREE.Vector2(outerR, 1.4),
    new THREE.Vector2(outerR, height),
    new THREE.Vector2(leadR, height),
    new THREE.Vector2(holeR, height - leadDepth),
    new THREE.Vector2(holeR, 0),
  ];

  return groundToZeroY(normalizeGeometry(new THREE.LatheGeometry(profile, 40)));
}

function buildPrintInPlaceHinge(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const length = clampNum(Number(p.length ?? 54), 24, 160);
  const width = clampNum(Number(p.width ?? 34), 16, 100);
  const thickness = clampNum(Number(p.thickness ?? 5), 3.6, 12);
  const segments = Math.round(clampNum(Number(p.segments ?? 5), 3, 9));
  const clearance = clampNum(Number(p.clearance ?? 0.4), 0.25, 0.8);

  const knuckleR = thickness * 0.65;
  const pinR = knuckleR * 0.46;
  const leafW = Math.max(6, (width - knuckleR * 2) / 2);
  const segLen = length / segments;
  const parts: THREE.BufferGeometry[] = [];

  // Left and Right mounting leaves with screw holes
  const mkLeaf = (side: -1 | 1) => {
    const s = createRoundedRectShape(leafW, length, 2.5);
    const holeZ = length * 0.28;
    s.holes.push(createCirclePath(0, -holeZ, 2.1));
    s.holes.push(createCirclePath(0, holeZ, 2.1));
    const g = extrudeFlatUp(s, thickness, 0.3, 1);
    g.translate(side * (knuckleR + leafW / 2 - 0.8), 0, 0);
    return g;
  };
  parts.push(mkLeaf(-1), mkLeaf(1));

  // Alternating knuckles connected to left or right leaf
  for (let i = 0; i < segments; i++) {
    const zCenter = -length / 2 + (i + 0.5) * segLen;
    const actualLen = Math.max(2, segLen - clearance * 1.4);
    const isLeft = i % 2 === 0;
    const kn = normalizeGeometry(new THREE.CylinderGeometry(knuckleR, knuckleR, actualLen, 24));
    kn.rotateX(Math.PI / 2);
    kn.translate(0, knuckleR, zCenter);
    parts.push(kn);

    // Bridge bar linking knuckle to its leaf
    const bridge = normalizeGeometry(new THREE.BoxGeometry(knuckleR * 1.1, thickness, actualLen));
    bridge.translate((isLeft ? -1 : 1) * (knuckleR * 0.6), thickness / 2, zCenter);
    parts.push(bridge);
  }

  // Continuous central axle pin fused cleanly inside odd/even knuckles
  const pin = normalizeGeometry(new THREE.CylinderGeometry(pinR, pinR, length - 0.6, 20));
  pin.rotateX(Math.PI / 2);
  pin.translate(0, knuckleR, 0);
  parts.push(pin);

  return groundToZeroY(mergeGeometriesClean(parts));
}

function buildSkadisHook(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const armLen = clampNum(Number(p.armLength ?? 40), 15, 120);
  const tipH = clampNum(Number(p.hookTipHeight ?? 12), 4, 36);
  const width = clampNum(Number(p.width ?? 10), 4.6, 40);
  const t = clampNum(Number(p.thickness ?? 4.5), 3.0, 8.0);

  // Side profile of an IKEA Skådis hook lying flat on the print bed (strongest layer orientation!)
  // Backplate + upper slot stud (fits 5mm thick Skadis board) + arm + upward lip
  const boardT = 5.2;
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(armLen + t, 0);
  s.lineTo(armLen + t, tipH + t);
  s.lineTo(armLen, tipH + t);
  s.lineTo(armLen, t);
  s.lineTo(t, t);
  s.lineTo(t, 28);
  // Top Skådis hook tab going backward (-X) and dropping down behind pegboard
  s.lineTo(-boardT - 3.6, 28);
  s.lineTo(-boardT - 3.6, 17);
  s.lineTo(-boardT, 17);
  s.lineTo(-boardT, 23.5);
  s.lineTo(0, 23.5);
  // Lower stabilization nub
  s.lineTo(0, 8);
  s.lineTo(-boardT + 0.5, 8);
  s.lineTo(-boardT + 0.5, 4);
  s.lineTo(0, 4);
  s.closePath();

  const geom = extrudeFlatUp(s, width, 0.4, 1);
  // Center on build plate
  geom.computeBoundingBox();
  if (geom.boundingBox) {
    const cx = (geom.boundingBox.min.x + geom.boundingBox.max.x) / 2;
    const cz = (geom.boundingBox.min.z + geom.boundingBox.max.z) / 2;
    geom.translate(-cx, -geom.boundingBox.min.y, -cz);
  }
  return geom;
}

function buildNameSign3D(p: Record<string, number | boolean | string>): THREE.BufferGeometry {
  const text = String(p.text ?? 'BENCHCRAFT');
  const letterH = clampNum(Number(p.letterHeight ?? 14), 6, 42);
  const baseT = clampNum(Number(p.baseThickness ?? 3), 1.4, 12);
  const textD = clampNum(Number(p.textDepth ?? 3.5), 0.8, 14);
  const pad = clampNum(Number(p.padding ?? 8), 3, 24);
  const keychainHole = Boolean(p.keychainHole ?? false);

  const { rects, totalWidthMm, totalHeightMm } = layoutTextBlocks(text, letterH);
  const extraLeft = keychainHole ? 9 : 0;
  const plateW = totalWidthMm + pad * 2 + extraLeft;
  const plateD = totalHeightMm + pad * 2;

  const baseShape = createRoundedRectShape(plateW, plateD, Math.min(6, plateD * 0.25));
  if (keychainHole) {
    baseShape.holes.push(createCirclePath(-plateW / 2 + 5.5, 0, 2.4));
  }
  const baseGeom = extrudeFlatUp(baseShape, baseT, Math.min(0.6, baseT * 0.2), 1);

  const parts: THREE.BufferGeometry[] = [baseGeom];
  const shiftX = extraLeft / 2;
  for (const r of rects) {
    const b = normalizeGeometry(new THREE.BoxGeometry(r.w, textD, r.h));
    // Note: in Three.js top-down view (+Z is toward front/bottom of text), invert glyph Y -> -Z
    b.translate(r.x + shiftX, baseT + textD / 2 - 0.05, -r.y);
    parts.push(b);
  }

  return groundToZeroY(mergeGeometriesClean(parts));
}

function buildQrPlaque(p: Record<string, number | boolean | string>): THREE.BufferGeometry {
  const content = String(p.content ?? 'https://benchcraft.cloud');
  const size = clampNum(Number(p.size ?? 66), 34, 180);
  const baseT = clampNum(Number(p.baseThickness ?? 2.6), 1.2, 10);
  const qrH = clampNum(Number(p.qrHeight ?? 1.4), 0.6, 5);
  const border = clampNum(Number(p.border ?? 4), 2, 14);

  const mat = generateQrMatrix(content);
  const n = mat.length;
  const innerSize = Math.max(16, size - border * 2);
  const modSize = innerSize / n;

  const baseShape = createRoundedRectShape(size, size, 4);
  const baseGeom = extrudeFlatUp(baseShape, baseT, 0.4, 1);

  const parts: THREE.BufferGeometry[] = [baseGeom];
  const start = -innerSize / 2;

  // Run-length merge dark modules per row for lightweight watertight geometry
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (mat[r][c]) {
        const startC = c;
        while (c < n && mat[r][c]) c++;
        const len = c - startC;
        const w = len * modSize + 0.03;
        const d = modSize + 0.03;
        const b = normalizeGeometry(new THREE.BoxGeometry(w, qrH, d));
        const cx = start + (startC + len / 2) * modSize;
        const cz = start + (r + 0.5) * modSize;
        b.translate(cx, baseT + qrH / 2 - 0.05, cz);
        parts.push(b);
      } else {
        c++;
      }
    }
  }

  // Raised perimeter rim for crisp 2-color filament swap
  const rimOuter = createRoundedRectShape(size, size, 4);
  const rimInner = createRoundedRectShape(size - 2.4, size - 2.4, 3);
  rimOuter.holes.push(rimInner);
  const rim = extrudeFlatUp(rimOuter, qrH, 0);
  rim.translate(0, baseT - 0.04, 0);
  parts.push(rim);

  return groundToZeroY(mergeGeometriesClean(parts));
}

function buildFlexiStrip(p: Record<string, number | boolean>): THREE.BufferGeometry {
  const count = Math.round(clampNum(Number(p.segments ?? 6), 2, 14));
  const segLen = clampNum(Number(p.segmentLen ?? 16), 10, 36);
  const width = clampNum(Number(p.width ?? 18), 10, 48);
  const height = clampNum(Number(p.height ?? 10), 6, 26);
  const clearance = clampNum(Number(p.clearance ?? 0.5), 0.3, 1.0);

  const pitch = segLen + clearance * 2;
  const totalLen = count * pitch;
  const parts: THREE.BufferGeometry[] = [];

  for (let i = 0; i < count; i++) {
    const cx = -totalLen / 2 + (i + 0.5) * pitch;
    // Rounded articulated body block with recessed slot
    const bodyShape = createRoundedRectShape(segLen - 0.4, width, Math.min(3.5, width * 0.25));
    const body = extrudeFlatUp(bodyShape, height, 0.8, 1);
    body.translate(cx, 0, 0);
    parts.push(body);

    // Interlocking print-in-place chain link loop bridging into next segment
    if (i < count - 1) {
      const linkX = cx + pitch / 2;
      const pin = normalizeGeometry(
        new THREE.CylinderGeometry(height * 0.24, height * 0.24, width * 0.44, 16)
      );
      pin.rotateX(Math.PI / 2);
      pin.translate(linkX, height * 0.5, 0);
      parts.push(pin);

      const bridge = normalizeGeometry(
        new THREE.BoxGeometry(pitch * 0.52, height * 0.36, width * 0.26)
      );
      bridge.translate(linkX, height * 0.5, 0);
      parts.push(bridge);
    }
  }

  return groundToZeroY(mergeGeometriesClean(parts));
}

// ============================================================================
// OPENGRID MODULAR CONTAINER SYSTEM
// ============================================================================

const OPENGRID_UNIT = 42; // Base unit in mm (OpenGrid standard)
const SCREW_HOLE_DIA = 5;
const MAGNET_DIA = 6;
const MAGNET_DEPTH = 3;

function buildOpenGridContainer(p: Record<string, number | boolean | string>): THREE.BufferGeometry {
  const gridX = Math.round(clampNum(Number(p.gridX ?? 2), 1, 10));
  const gridY = Math.round(clampNum(Number(p.gridY ?? 2), 1, 10));
  const gridZ = Math.round(clampNum(Number(p.gridZ ?? 3), 1, 6));
  const wallThickness = clampNum(Number(p.wallThickness ?? 3), 2, 6);
  const baseHeight = clampNum(Number(p.baseHeight ?? 25), 15, 50);
  const mountType = String(p.mountType ?? 'desktop');
  const expandable = Boolean(p.expandable ?? true);
  const expandSides = String(p.expandSides ?? 'all');
  const hasLid = Boolean(p.hasLid ?? false);
  const hasDividers = Boolean(p.hasDividers ?? false);
  const dividerGrid = Math.round(clampNum(Number(p.dividerGrid ?? 1), 1, 3));
  const useMagnets = Boolean(p.useMagnets ?? false);
  const magnetCount = Math.round(clampNum(Number(p.magnetCount ?? 4), 0, 8));
  const useScrewHoles = Boolean(p.useScrewHoles ?? true);
  const addLabel = Boolean(p.addLabel ?? true);
  const labelText = String(p.labelText ?? 'OPENGRID');

  const width = gridX * OPENGRID_UNIT;
  const depth = gridY * OPENGRID_UNIT;
  const height = gridZ * OPENGRID_UNIT;
  const innerWidth = width - 2 * wallThickness;
  const innerDepth = depth - 2 * wallThickness;
  const innerHeight = height - baseHeight;

  const parts: THREE.BufferGeometry[] = [];

  // ===========================================
  // BASE CONTAINER BODY
  // ===========================================

  // Outer shell
  const outerShape = createRoundedRectShape(width, depth, 4);
  const outerShell = extrudeFlatUp(outerShape, height, 0);

  // Inner cavity
  const innerShape = createRoundedRectShape(
    Math.max(4, innerWidth),
    Math.max(4, innerDepth),
    Math.max(0, 4 - wallThickness)
  );
  outerShape.holes.push(innerShape);
  const body = extrudeFlatUp(outerShape, height, 0);
  parts.push(body);

  // Base plate (solid floor)
  const baseShape = createRoundedRectShape(width, depth, 4);
  const basePlate = extrudeFlatUp(baseShape, baseHeight, 0);
  parts.push(basePlate);

  // ===========================================
  // MOUNTING SYSTEM
  // ===========================================

  if (mountType === 'wall') {
    // Keyhole slots on back wall
    const slotWidth = 8;
    const slotHeight = 12;
    const slotDepth = wallThickness + 2;
    
    const keyholeShape = new THREE.Shape();
    keyholeShape.absarc(0, 0, slotWidth / 2, 0, Math.PI * 2, false);
    const keyhole = extrudeFlatUp(keyholeShape, slotDepth, 0);
    
    const spacing = Math.min(width * 0.6, 200);
    const keyhole1 = keyhole.clone().translateX(width/2 - spacing/2).translateY(height - slotHeight - 10).translateZ(depth/2);
    const keyhole2 = keyhole.clone().translateX(width/2 + spacing/2).translateY(height - slotHeight - 10).translateZ(depth/2);
    
    parts.push(keyhole1, keyhole2);
  }

  if (mountType === 'under_desk') {
    // Flange on back for under-desk mounting
    const flangeHeight = 20;
    const flangeDepth = wallThickness + 10;
    const flange = new THREE.BoxGeometry(width, flangeHeight, flangeDepth);
    flange.translate(0, flangeHeight/2, depth + flangeDepth/2);
    parts.push(normalizeGeometry(flange));
    
    if (useScrewHoles) {
      const holeSpacing = Math.min(width * 0.7, 150);
      for (let i = 0; i < 3; i++) {
        const x = width/2 - holeSpacing + i * holeSpacing;
        const hole = new THREE.CylinderGeometry(SCREW_HOLE_DIA/2, SCREW_HOLE_DIA/2, flangeHeight + 5, 12);
        hole.rotateX(Math.PI / 2);
        hole.translate(x, flangeHeight/2, depth + flangeDepth + 2);
        parts.push(normalizeGeometry(hole));
      }
    }
  }

  if (mountType === 'standalone') {
    // Corner feet for stability
    const footSize = 30;
    const footHeight = 8;
    const inset = 15;
    
    const foot = new THREE.BoxGeometry(footSize, footHeight, footSize);
    const positions = [
      [inset, -footHeight/2, inset],
      [width - inset - footSize, -footHeight/2, inset],
      [inset, -footHeight/2, depth - inset - footSize],
      [width - inset - footSize, -footHeight/2, depth - inset - footSize],
    ];
    for (const [x, y, z] of positions) {
      const f = foot.clone();
      f.translate(x, y, z);
      parts.push(normalizeGeometry(f));
    }
  }

  if (mountType === 'drawer') {
    // Front pull handle
    const handleWidth = width * 0.6;
    const handleHeight = 20;
    const handleDepth = 15;
    const handle = new THREE.BoxGeometry(handleWidth, handleHeight, handleDepth);
    handle.translate((width - handleWidth)/2, height - handleHeight - 5, -handleDepth);
    parts.push(normalizeGeometry(handle));
    
    // Bottom rails for drawer slides
    const railHeight = 12;
    const railWidth = 18;
    const rail = new THREE.BoxGeometry(depth - 20, railWidth, railHeight);
    rail.translate(10, -railHeight/2, (depth - railWidth)/2);
    parts.push(normalizeGeometry(rail));
    
    const rail2 = rail.clone();
    rail2.translate(0, 0, 0);
    parts.push(normalizeGeometry(rail2));
  }

  if (mountType === 'desktop' && useScrewHoles) {
    // Screw holes in base
    const holeInset = 20;
    for (let ix = 0; ix < 2; ix++) {
      for (let iy = 0; iy < 2; iy++) {
        const x = holeInset + ix * (width - 2*holeInset);
        const y = holeInset + iy * (depth - 2*holeInset);
        const hole = new THREE.CylinderGeometry(SCREW_HOLE_DIA/2, SCREW_HOLE_DIA/2, baseHeight + 5, 12);
        hole.translate(x, baseHeight/2, y);
        parts.push(normalizeGeometry(hole));
      }
    }
  }

  // ===========================================
  // MAGNET POCKETS
  // ===========================================

  if (useMagnets) {
    const pocketDepth = MAGNET_DEPTH + 0.5;
    
    const positions = [];
    if (magnetCount >= 4) {
      positions.push(
        { x: wallThickness + MAGNET_DIA, y: wallThickness + MAGNET_DIA },
        { x: width - wallThickness - MAGNET_DIA, y: wallThickness + MAGNET_DIA },
        { x: wallThickness + MAGNET_DIA, y: depth - wallThickness - MAGNET_DIA },
        { x: width - wallThickness - MAGNET_DIA, y: depth - wallThickness - MAGNET_DIA }
      );
    }
    if (magnetCount >= 6) {
      positions.push(
        { x: width/2, y: wallThickness + MAGNET_DIA },
        { x: width/2, y: depth - wallThickness - MAGNET_DIA }
      );
    }
    if (magnetCount >= 8) {
      positions.push(
        { x: wallThickness + MAGNET_DIA, y: depth/2 },
        { x: width - wallThickness - MAGNET_DIA, y: depth/2 }
      );
    }
    
    for (const pos of positions) {
      const pocket = new THREE.CylinderGeometry((MAGNET_DIA + 0.4)/2, (MAGNET_DIA + 0.4)/2, pocketDepth, 16);
      pocket.translate(pos.x, height/2, pos.y);
      parts.push(normalizeGeometry(pocket));
    }
  }

  // ===========================================
  // EXPANSION CONNECTORS
  // ===========================================

  if (expandable && expandSides !== 'none') {
    const connectorSize = 8;
    const connectorHeight = 6;
    
    // Male connectors (on this container)
    const maleConnector = new THREE.CylinderGeometry(connectorSize/2, connectorSize/2, connectorHeight, 8);
    maleConnector.translate(0, baseHeight + connectorHeight/2, 0);
    
    // Female receivers (holes in wall)
    const femaleReceiver = new THREE.CylinderGeometry((connectorSize + 0.4)/2, (connectorSize + 0.4)/2, wallThickness + 2, 8);
    femaleReceiver.translate(0, baseHeight + wallThickness/2, 0);
    
    const spacing = OPENGRID_UNIT;
    
    if (expandSides === 'all' || expandSides === 'x') {
      // X-axis connectors (left/right sides)
      const countY = Math.floor(gridY / dividerGrid);
      for (let i = 0; i < countY; i++) {
        const y = (i + 0.5) * OPENGRID_UNIT * dividerGrid;
        
        // Right side male
        const maleR = maleConnector.clone();
        maleR.translate(width, y, 0);
        parts.push(normalizeGeometry(maleR));
        
        // Left side female
        const femaleL = femaleReceiver.clone();
        femaleL.translate(0, y, 0);
        parts.push(normalizeGeometry(femaleL));
      }
    }
    
    if (expandSides === 'all' || expandSides === 'y') {
      // Y-axis connectors (front/back sides)
      const countX = Math.floor(gridX / dividerGrid);
      for (let i = 0; i < countX; i++) {
        const x = (i + 0.5) * OPENGRID_UNIT * dividerGrid;
        
        // Back side male
        const maleB = maleConnector.clone();
        maleB.translate(x, depth, 0);
        parts.push(normalizeGeometry(maleB));
        
        // Front side female
        const femaleF = femaleReceiver.clone();
        femaleF.translate(x, 0, 0);
        parts.push(normalizeGeometry(femaleF));
      }
    }
  }

  // ===========================================
  // INTERNAL DIVIDERS
  // ===========================================

  if (hasDividers && gridX > 1 && gridY > 1) {
    const dividerThickness = 2;
    const dividerHeight = Math.max(2, innerHeight - 2);
    
    // X dividers
    for (let i = 1; i < gridX; i += dividerGrid) {
      const x = i * OPENGRID_UNIT;
      const divider = new THREE.BoxGeometry(dividerThickness, dividerHeight, innerDepth);
      divider.translate(x - dividerThickness/2, baseHeight + 1 + dividerHeight/2, wallThickness + innerDepth/2);
      parts.push(normalizeGeometry(divider));
    }
    
    // Y dividers
    for (let i = 1; i < gridY; i += dividerGrid) {
      const y = i * OPENGRID_UNIT;
      const divider = new THREE.BoxGeometry(innerWidth, dividerThickness, dividerHeight);
      divider.translate(wallThickness + innerWidth/2, baseHeight + 1 + dividerHeight/2, y - dividerThickness/2);
      parts.push(normalizeGeometry(divider));
    }
  }

  // ===========================================
  // LID (positioned above for export visibility)
  // ===========================================

  if (hasLid) {
    const lidThickness = 3;
    const lidOverlap = 2;
    const lipHeight = 4;
    
    // Lid base
    const lidBaseShape = createRoundedRectShape(width + 2*lidOverlap, depth + 2*lidOverlap, 4 + lidOverlap);
    const lidBase = extrudeFlatUp(lidBaseShape, lidThickness, 0);
    lidBase.translate(0, height + 10 + lidThickness/2, 0);
    parts.push(lidBase);
    
    // Lip for snap fit
    const lipShape = createRoundedRectShape(width, depth, 4);
    const lipInner = createRoundedRectShape(innerWidth + 2, innerDepth + 2, Math.max(0, 4 - wallThickness + 1));
    lipShape.holes.push(lipInner);
    const lip = extrudeFlatUp(lipShape, lipHeight, 0);
    lip.translate(lidOverlap, height + 10 + lidThickness + lipHeight/2, lidOverlap);
    parts.push(lip);
    
    // Handle on lid
    const handleWidth = width * 0.4;
    const handleHeight = 12;
    const handleDepth = 10;
    const lidHandle = new THREE.BoxGeometry(handleWidth, handleHeight, handleDepth);
    lidHandle.translate((width + 2*lidOverlap)/2 - handleWidth/2, height + 10 + lidThickness + lipHeight + handleHeight/2, -handleDepth/2);
    parts.push(normalizeGeometry(lidHandle));
  }

  // ===========================================
  // LABEL
  // ===========================================

  if (addLabel) {
    const labelHeight = 8;
    const labelDepth = 1.5;
    const fontSize = Math.min(width, depth) * 0.15;
    const textWidth = labelText.length * fontSize * 0.6;
    const textBlock = new THREE.BoxGeometry(textWidth, labelHeight, labelDepth);
    textBlock.translate((width - textWidth)/2, height - labelHeight - 2, depth/2);
    parts.push(normalizeGeometry(textBlock));
  }

  // Merge all parts
  const merged = mergeGeometriesClean(parts);
  
  // Ground to Y=0
  return groundToZeroY(merged);
}

function buildSketchExtrude(
  points: Array<[number, number]>,
  p: Record<string, number | boolean>
): THREE.BufferGeometry {
  const height = clampNum(Number(p.height ?? 14), 1, 200);
  const bevel = clampNum(Number(p.bevel ?? 1.0), 0, 5);
  const pts =
    points && points.length >= 3
      ? points
      : [
          [-20, -20],
          [20, -20],
          [20, 20],
          [-20, 20],
        ];
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  return extrudeFlatUp(shape, height, bevel, 2);
}

function buildSketchRevolve(
  points: Array<[number, number]>,
  p: Record<string, number | boolean>
): THREE.BufferGeometry {
  const segs = Math.round(clampNum(Number(p.segments ?? 48), 12, 96));
  const angleDeg = clampNum(Number(p.angleDeg ?? 360), 30, 360);
  const pts =
    points && points.length >= 2
      ? points
      : [
          [0, 0],
          [16, 0],
          [16, 20],
          [0, 20],
        ];
  const vecs = pts.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  const geom = new THREE.LatheGeometry(vecs, segs, 0, (angleDeg * Math.PI) / 180);
  return groundToZeroY(normalizeGeometry(geom));
}

/**
 * Evaluates a single CadFeature's parameters (resolving Onshape #variables) into a Three.js BufferGeometry
 * positioned in world coordinates.
 */
export function buildFeatureGeometry(
  feature: CadFeature,
  variables: CadVariable[],
  applyWorldTransform = true
): THREE.BufferGeometry {
  const num = (key: string, fallback: number) =>
    evaluateNumericExpr(feature.params[key], variables, fallback);
  const resolvedParams: Record<string, number | boolean | string> = {};
  for (const [k, v] of Object.entries(feature.params)) {
    if (typeof v === 'boolean') resolvedParams[k] = v;
    else if (k === 'text' || k === 'content') resolvedParams[k] = String(v);
    else resolvedParams[k] = evaluateNumericExpr(v, variables, 0);
  }

  let geom: THREE.BufferGeometry;

  switch (feature.kind) {
    case 'box': {
      const w = clampNum(num('width', 40), 1, 350);
      const d = clampNum(num('depth', 30), 1, 350);
      const h = clampNum(num('height', 20), 1, 350);
      const bevel = clampNum(num('bevel', 2), 0, Math.min(w, d, h) / 3);
      if (bevel <= 0.05) {
        geom = groundToZeroY(normalizeGeometry(new THREE.BoxGeometry(w, h, d)));
      } else {
        const s = createRoundedRectShape(Math.max(1, w - bevel * 2), Math.max(1, d - bevel * 2), bevel);
        geom = extrudeFlatUp(s, h, bevel, 2);
      }
      break;
    }
    case 'cylinder': {
      const r = clampNum(num('radius', 15), 0.5, 180);
      const h = clampNum(num('height', 25), 0.5, 350);
      const segs = Math.round(clampNum(num('segments', 48), 8, 96));
      geom = groundToZeroY(normalizeGeometry(new THREE.CylinderGeometry(r, r, h, segs)));
      break;
    }
    case 'tube': {
      const or = clampNum(num('outerRadius', 20), 2, 180);
      const ir = clampNum(num('innerRadius', 12), 0.5, or - 0.5);
      const h = clampNum(num('height', 15), 0.5, 300);
      const s = new THREE.Shape();
      s.absarc(0, 0, or, 0, Math.PI * 2, false);
      s.holes.push(createCirclePath(0, 0, ir));
      geom = extrudeFlatUp(s, h, 0);
      break;
    }
    case 'sphere': {
      const r = clampNum(num('radius', 15), 1, 160);
      const segs = Math.round(clampNum(num('segments', 32), 12, 64));
      geom = groundToZeroY(normalizeGeometry(new THREE.SphereGeometry(r, segs, Math.round(segs * 0.75))));
      break;
    }
    case 'cone': {
      const br = clampNum(num('bottomRadius', 18), 0.5, 180);
      const tr = clampNum(num('topRadius', 6), 0, 180);
      const h = clampNum(num('height', 24), 1, 350);
      const segs = Math.round(clampNum(num('segments', 40), 8, 96));
      geom = groundToZeroY(normalizeGeometry(new THREE.CylinderGeometry(tr, br, h, segs)));
      break;
    }
    case 'torus': {
      const r = clampNum(num('radius', 18), 2, 150);
      const tr = clampNum(num('tubeRadius', 4.5), 0.5, r - 0.5);
      const segs = Math.round(clampNum(num('segments', 40), 12, 72));
      const g = new THREE.TorusGeometry(r, tr, 20, segs);
      g.rotateX(Math.PI / 2);
      geom = groundToZeroY(normalizeGeometry(g));
      break;
    }
    case 'prism': {
      const r = clampNum(num('radius', 15), 1, 180);
      const h = clampNum(num('height', 18), 0.5, 350);
      const sides = Math.round(clampNum(num('sides', 6), 3, 24));
      geom = groundToZeroY(normalizeGeometry(new THREE.CylinderGeometry(r, r, h, sides)));
      break;
    }
    case 'wedge': {
      const w = clampNum(num('width', 30), 2, 300);
      const d = clampNum(num('depth', 24), 2, 300);
      const h = clampNum(num('height', 20), 2, 300);
      const tri = new THREE.Shape();
      tri.moveTo(-w / 2, 0);
      tri.lineTo(w / 2, 0);
      tri.lineTo(-w / 2, h);
      tri.closePath();
      const g = new THREE.ExtrudeGeometry(tri, { depth: d, bevelEnabled: false });
      g.translate(0, 0, -d / 2);
      geom = groundToZeroY(normalizeGeometry(g));
      break;
    }
    case 'enclosure_box':
      geom = buildEnclosureBox(resolvedParams as Record<string, number | boolean>);
      break;
    case 'gridfinity_bin':
      geom = buildGridfinityBin(resolvedParams as Record<string, number | boolean>);
      break;
    case 'gridfinity_baseplate':
      geom = buildGridfinityBaseplate(resolvedParams as Record<string, number | boolean>);
      break;
    case 'dust_port_adapter':
      geom = buildDustPortAdapter(resolvedParams as Record<string, number | boolean>);
      break;
    case 'spur_gear':
      geom = buildSpurGear(resolvedParams as Record<string, number | boolean>);
      break;
    case 'threaded_bolt':
      geom = buildThreadedBolt(resolvedParams as Record<string, number | boolean>);
      break;
    case 'threaded_nut':
      geom = buildThreadedNut(resolvedParams as Record<string, number | boolean>);
      break;
    case 'heat_set_boss':
      geom = buildHeatSetBoss(resolvedParams as Record<string, number | boolean>);
      break;
    case 'print_in_place_hinge':
      geom = buildPrintInPlaceHinge(resolvedParams as Record<string, number | boolean>);
      break;
    case 'skadis_hook':
      geom = buildSkadisHook(resolvedParams as Record<string, number | boolean>);
      break;
    case 'opengrid_container':
      geom = buildOpenGridContainer(resolvedParams as Record<string, number | boolean | string>);
      break;
    case 'name_sign_3d':
      geom = buildNameSign3D(resolvedParams);
      break;
    case 'qr_plaque':
      geom = buildQrPlaque(resolvedParams);
      break;
    case 'flexi_strip':
      geom = buildFlexiStrip(resolvedParams as Record<string, number | boolean>);
      break;
    case 'sketch_extrude':
      geom = buildSketchExtrude(
        feature.sketchPoints || [],
        resolvedParams as Record<string, number | boolean>
      );
      break;
    case 'sketch_revolve':
      geom = buildSketchRevolve(
        feature.sketchPoints || [],
        resolvedParams as Record<string, number | boolean>
      );
      break;
    case 'imported_stl': {
      const g = new THREE.BufferGeometry();
      if (feature.importedPositions && feature.importedPositions.length >= 9) {
        g.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array(feature.importedPositions), 3)
        );
        g.computeVertexNormals();
        geom = groundToZeroY(normalizeGeometry(g));
      } else {
        geom = groundToZeroY(normalizeGeometry(new THREE.BoxGeometry(20, 20, 20)));
      }
      break;
    }
    default:
      geom = groundToZeroY(normalizeGeometry(new THREE.BoxGeometry(20, 20, 20)));
  }

  if (applyWorldTransform) {
    const tx = evaluateNumericExpr(feature.transform.x, variables, 0);
    const ty = evaluateNumericExpr(feature.transform.y, variables, 0);
    const tz = evaluateNumericExpr(feature.transform.z, variables, 0);
    const rx = (evaluateNumericExpr(feature.transform.rx, variables, 0) * Math.PI) / 180;
    const ry = (evaluateNumericExpr(feature.transform.ry, variables, 0) * Math.PI) / 180;
    const rz = (evaluateNumericExpr(feature.transform.rz, variables, 0) * Math.PI) / 180;

    // Rotate around feature center so rotations feel intuitive like Tinkercad
    geom.computeBoundingBox();
    const center = new THREE.Vector3();
    if (geom.boundingBox) geom.boundingBox.getCenter(center);

    const m = new THREE.Matrix4();
    const toOrigin = new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z);
    const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
    const backAndPlace = new THREE.Matrix4().makeTranslation(
      center.x + tx,
      center.y + ty,
      center.z + tz
    );
    m.multiply(backAndPlace).multiply(rot).multiply(toOrigin);
    geom.applyMatrix4(m);
    geom.computeVertexNormals();
    geom.computeBoundingBox();
  }

  return geom;
}

export interface EvaluatedRenderItem {
  id: string;
  featureIds: string[];
  label: string;
  color: string;
  isHolePreview: boolean;
  geometry: THREE.BufferGeometry;
}

/**
 * Evaluates the entire Feature Tree into renderable + exportable geometries:
 * - Features sharing a `groupId` execute real three-bvh-csg Solid Union + Hole Subtraction!
 * - Ungrouped Solids render directly; ungrouped Holes render as translucent Tinkercad-style cutters
 *   (and also subtract from solids automatically during export if desired, or when grouped!).
 */
export function evaluateCadDocument(
  features: CadFeature[],
  variables: CadVariable[]
): {
  renderItems: EvaluatedRenderItem[];
  exportGeometry: THREE.BufferGeometry | null;
} {
  const active = features.filter((f) => !f.suppressed && f.visible);
  const renderItems: EvaluatedRenderItem[] = [];
  const solidExportGeoms: THREE.BufferGeometry[] = [];

  // Partition into CSG groups vs ungrouped standalone features
  const groups = new Map<string, CadFeature[]>();
  const standalone: CadFeature[] = [];
  for (const f of active) {
    if (f.groupId) {
      const list = groups.get(f.groupId) || [];
      list.push(f);
      groups.set(f.groupId, list);
    } else {
      standalone.push(f);
    }
  }

  // 1. Evaluate each CSG Group (Solid Unions + Hole Subtractions via three-bvh-csg)
  for (const [groupId, members] of groups.entries()) {
    const solids = members.filter((m) => m.operation === 'solid');
    const holes = members.filter((m) => m.operation === 'hole');
    if (solids.length === 0) {
      for (const h of holes) {
        const g = buildFeatureGeometry(h, variables, true);
        renderItems.push({
          id: h.id,
          featureIds: [h.id],
          label: h.name,
          color: '#EF4444',
          isHolePreview: true,
          geometry: g,
        });
      }
      continue;
    }

    let accGeom = buildFeatureGeometry(solids[0], variables, true);
    for (let i = 1; i < solids.length; i++) {
      const nextGeom = buildFeatureGeometry(solids[i], variables, true);
      accGeom = csgOp(accGeom, nextGeom, ADDITION);
    }
    for (const hole of holes) {
      const holeGeom = buildFeatureGeometry(hole, variables, true);
      accGeom = csgOp(accGeom, holeGeom, SUBTRACTION);
    }

    renderItems.push({
      id: `group:${groupId}`,
      featureIds: members.map((m) => m.id),
      label: solids[0].name,
      color: solids[0].color,
      isHolePreview: false,
      geometry: accGeom,
    });
    solidExportGeoms.push(accGeom.clone());
  }

  // 2. Evaluate standalone ungrouped features
  for (const f of standalone) {
    const g = buildFeatureGeometry(f, variables, true);
    renderItems.push({
      id: f.id,
      featureIds: [f.id],
      label: f.name,
      color: f.operation === 'hole' ? '#EF4444' : f.color,
      isHolePreview: f.operation === 'hole',
      geometry: g,
    });
    if (f.operation === 'solid') {
      solidExportGeoms.push(g.clone());
    }
  }

  const exportGeometry =
    solidExportGeoms.length > 0 ? mergeGeometriesClean(solidExportGeoms) : null;

  return { renderItems, exportGeometry };
}

/**
 * Layerling + PrintPal Live Mesh Printability, Overhang Heatmap & Cost/Pricing Analyzer.
 */
export function analyzePrintability(
  exportGeometry: THREE.BufferGeometry | null,
  printerId: string,
  materialId: string,
  infillPct: number,
  overhangThresholdDeg: number
): {
  analysis: PrintabilityAnalysis;
  overhangGeometry: THREE.BufferGeometry | null;
} {
  const printer = PRINTER_PROFILES.find((p) => p.id === printerId) || PRINTER_PROFILES[0];
  const mat = CAD_FILAMENTS.find((m) => m.id === materialId) || CAD_FILAMENTS[0];

  if (!exportGeometry || (exportGeometry.getAttribute('position')?.count || 0) < 3) {
    return {
      analysis: {
        volumeCm3: 0,
        surfaceAreaCm2: 0,
        triangleCount: 0,
        boundsMin: [0, 0, 0],
        boundsMax: [0, 0, 0],
        sizeMm: [0, 0, 0],
        fitsBed: true,
        bedOverflowAxes: [],
        overhangAreaPct: 0,
        overhangTriangleCount: 0,
        estimatedWeightG: 0,
        estimatedPrintMinutes: 0,
        materialCostUsd: 0,
        electricityCostUsd: 0,
        totalUnitCostUsd: 0,
        suggestedRetailUsd: 0,
      },
      overhangGeometry: null,
    };
  }

  const pos = exportGeometry.getAttribute('position') as THREE.BufferAttribute;
  const triCount = Math.floor(pos.count / 3);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  let signedVolMm3 = 0;
  let totalAreaMm2 = 0;
  let overhangAreaMm2 = 0;
  let overhangTris = 0;
  const overhangPositions: number[] = [];

  // Overhang occurs when downward-facing normal angle from horizontal < (90 - threshold), i.e., ny < -sin(threshold)
  // Wait: vertical wall has ny = 0 (0° overhang). Horizontal ceiling has ny = -1 (90° overhang).
  // A 45° overhang threshold means faces steeper than 45° from vertical -> ny < -sin(45°) = -0.7071!
  const nyLimit = -Math.sin((clampNum(overhangThresholdDeg, 20, 80) * Math.PI) / 180);

  exportGeometry.computeBoundingBox();
  const bb = exportGeometry.boundingBox || new THREE.Box3();
  const minY = bb.min.y;

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    vA.fromBufferAttribute(pos, i0);
    vB.fromBufferAttribute(pos, i0 + 1);
    vC.fromBufferAttribute(pos, i0 + 2);

    // Signed tetrahedron volume: vA . (vB x vC) / 6
    cross.crossVectors(vB, vC);
    signedVolMm3 += vA.dot(cross) / 6;

    // Face normal & area
    ab.subVectors(vB, vA);
    ac.subVectors(vC, vA);
    cross.crossVectors(ab, ac);
    const area = cross.length() * 0.5;
    if (area <= 1e-7) continue;
    totalAreaMm2 += area;

    const ny = cross.y / (area * 2);
    const avgY = (vA.y + vB.y + vC.y) / 3;
    // Ignore triangles flat on the build plate (within 0.45 mm of minY)
    if (ny < nyLimit && avgY > minY + 0.45) {
      overhangAreaMm2 += area;
      overhangTris++;
      // Slightly offset downward along normal to avoid z-fighting in viewport overlay
      const eps = 0.08;
      const nx = (cross.x / (area * 2)) * eps;
      const nyo = ny * eps;
      const nz = (cross.z / (area * 2)) * eps;
      overhangPositions.push(
        vA.x + nx, vA.y + nyo, vA.z + nz,
        vB.x + nx, vB.y + nyo, vB.z + nz,
        vC.x + nx, vC.y + nyo, vC.z + nz
      );
    }
  }

  const volumeCm3 = Math.abs(signedVolMm3) / 1000;
  const surfaceAreaCm2 = totalAreaMm2 / 100;

  // Approximate real FDM filament usage: shell walls (1.2mm effective shell) + infill % of interior
  const shellVolCm3 = Math.min(volumeCm3, surfaceAreaCm2 * 0.12);
  const interiorVolCm3 = Math.max(0, volumeCm3 - shellVolCm3);
  const effectiveExtrudedCm3 = shellVolCm3 + interiorVolCm3 * (clampNum(infillPct, 5, 100) / 100);
  const estimatedWeightG = effectiveExtrudedCm3 * mat.densityGcm3;

  // Print time estimate (accounting for travel/retractions/cooling overhead factor 1.55x)
  const extrudedMm3 = effectiveExtrudedCm3 * 1000;
  const estimatedPrintMinutes = Math.max(
    4,
    Math.round((extrudedMm3 / Math.max(3, mat.volumetricMm3s) / 60) * 1.55 + 4)
  );

  // PrintPal cost & Etsy retail pricing calculation
  const materialCostUsd = (estimatedWeightG / 1000) * mat.defaultPricePerKg;
  const electricityCostUsd = (estimatedPrintMinutes / 60) * 0.16 * 0.16; // ~160W avg @ $0.16/kWh
  const totalUnitCostUsd = (materialCostUsd + electricityCostUsd) * 1.12; // +12% failure/wear buffer
  const suggestedRetailUsd = Math.max(4.99, Math.ceil(totalUnitCostUsd * 4.2 + 3.5) - 0.01);

  const sizeX = Math.max(0, bb.max.x - bb.min.x);
  const sizeZHeight = Math.max(0, bb.max.y - bb.min.y);
  const sizeYDepth = Math.max(0, bb.max.z - bb.min.z);

  const overflow: string[] = [];
  if (bb.min.x < -printer.bedX / 2 - 0.1 || bb.max.x > printer.bedX / 2 + 0.1 || sizeX > printer.bedX) {
    overflow.push(`X (${sizeX.toFixed(1)} / ${printer.bedX} mm)`);
  }
  if (bb.min.z < -printer.bedY / 2 - 0.1 || bb.max.z > printer.bedY / 2 + 0.1 || sizeYDepth > printer.bedY) {
    overflow.push(`Y (${sizeYDepth.toFixed(1)} / ${printer.bedY} mm)`);
  }
  if (bb.max.y > printer.buildZ + 0.1 || sizeZHeight > printer.buildZ) {
    overflow.push(`Z (${sizeZHeight.toFixed(1)} / ${printer.buildZ} mm)`);
  }

  let overhangGeometry: THREE.BufferGeometry | null = null;
  if (overhangPositions.length >= 9) {
    overhangGeometry = new THREE.BufferGeometry();
    overhangGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(overhangPositions), 3)
    );
    overhangGeometry.computeVertexNormals();
  }

  return {
    analysis: {
      volumeCm3,
      surfaceAreaCm2,
      triangleCount: triCount,
      boundsMin: [bb.min.x, bb.min.z, bb.min.y],
      boundsMax: [bb.max.x, bb.max.z, bb.max.y],
      sizeMm: [sizeX, sizeYDepth, sizeZHeight],
      fitsBed: overflow.length === 0,
      bedOverflowAxes: overflow,
      overhangAreaPct: totalAreaMm2 > 0 ? (overhangAreaMm2 / totalAreaMm2) * 100 : 0,
      overhangTriangleCount: overhangTris,
      estimatedWeightG,
      estimatedPrintMinutes,
      materialCostUsd,
      electricityCostUsd,
      totalUnitCostUsd,
      suggestedRetailUsd,
    },
    overhangGeometry,
  };
}
