// ============================================================
// Boxes.py Parametric Laser-Cut Finger-Joint & Living-Hinge Engine
// Exact millimeter 2D vector geometry with laser `burn` (kerf) compensation
// ============================================================

import {
  PART_COLORS,
  type BoxConfig,
  type BoxPanelSummary,
  type SheetPart,
  type VectorDrawing2D,
  type VectorEntity,
  type VectorPoint,
  type VectorPolyline,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function oddFingerCount(lengthMm: number, thicknessMm: number, factor: number): number {
  const targetW = Math.max(thicknessMm * Math.max(1.2, factor), 4);
  let n = Math.max(3, Math.round(lengthMm / targetW));
  if (n % 2 === 0) n += 1;
  return n;
}

type EdgeProfile = 'straight' | 'tabs_out' | 'slots_in' | 'straight_extended';

/**
 * Generate a 1D finger-joint edge path from local (0, 0) to (length, 0),
 * with outward normal = (0, -1) (i.e. negative local Y is OUTWARD, positive local Y is INWARD).
 *
 * - 'straight': flat line at y = 0
 * - 'straight_extended': flat line shifted outward to y = -T (used when corner columns are already at y = -T)
 * - 'tabs_out': even segments at y = 0, odd segments protrude outward to y = -T (widened by +burn)
 * - 'slots_in': even segments sit outward at y = -T, odd segments notch inward to y = 0 (narrowed by -burn)
 */
function buildFingerEdgeLocal(
  length: number,
  T: number,
  burn: number,
  factor: number,
  profile: EdgeProfile,
  leadMargin = 0,
  trailMargin = 0
): VectorPoint[] {
  const pts: VectorPoint[] = [];
  const totalLen = leadMargin + length + trailMargin;

  if (profile === 'straight') {
    pts.push({ x: 0, y: 0 }, { x: totalLen, y: 0 });
    return pts;
  }

  if (profile === 'straight_extended') {
    pts.push({ x: 0, y: -T }, { x: totalLen, y: -T });
    return pts;
  }

  const n = oddFingerCount(length, T, factor);
  const segW = length / n;
  const halfBurn = clamp(burn / 2, 0, segW * 0.25);

  if (profile === 'tabs_out') {
    // Starts at (0, 0), optional leadMargin stays at y = 0, odd segments stick OUT to y = -T
    pts.push({ x: 0, y: 0 });
    for (let i = 1; i < n; i += 2) {
      const x0 = leadMargin + i * segW - halfBurn;
      const x1 = leadMargin + (i + 1) * segW + halfBurn;
      pts.push({ x: x0, y: 0 });
      pts.push({ x: x0, y: -T });
      pts.push({ x: x1, y: -T });
      pts.push({ x: x1, y: 0 });
    }
    pts.push({ x: totalLen, y: 0 });
    return pts;
  }

  // 'slots_in': outer face at y = -T, odd segments cut inward to y = 0 (narrowed by halfBurn on each side)
  pts.push({ x: 0, y: -T });
  for (let i = 1; i < n; i += 2) {
    const x0 = leadMargin + i * segW + halfBurn;
    const x1 = leadMargin + (i + 1) * segW - halfBurn;
    pts.push({ x: x0, y: -T });
    pts.push({ x: x0, y: 0 });
    pts.push({ x: x1, y: 0 });
    pts.push({ x: x1, y: -T });
  }
  pts.push({ x: totalLen, y: -T });
  return pts;
}

/**
 * Transform a local edge (x along edge [0..L], y inward) into world panel coordinates.
 * Edge runs from (startX, startY) along unit direction (dx, dy), with inward normal (nx, ny).
 * Outward direction is (-nx, -ny), so local y = -T moves outward by +T*(-nx, -ny).
 */
function transformEdge(
  localPts: VectorPoint[],
  startX: number,
  startY: number,
  dx: number,
  dy: number,
  inwardNx: number,
  inwardNy: number
): VectorPoint[] {
  return localPts.map((p) => ({
    x: startX + p.x * dx + p.y * inwardNx,
    y: startY + p.x * dy + p.y * inwardNy,
  }));
}

function appendUniquePoints(dest: VectorPoint[], src: VectorPoint[]): void {
  for (const p of src) {
    const last = dest[dest.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-4) {
      dest.push(p);
    }
  }
}

/**
 * Build a clean closed rectangular panel with independent finger-joint profiles on all 4 edges.
 * Inner reference cavity is `[0, innerW] × [0, innerH]`, then shifted so minX = originX, minY = originY.
 */
function buildFingerPanel(opts: {
  originX: number;
  originY: number;
  innerW: number;
  innerH: number;
  T: number;
  burn: number;
  factor: number;
  top: EdgeProfile;
  right: EdgeProfile;
  bottom: EdgeProfile;
  left: EdgeProfile;
  topLead?: number;
  topTrail?: number;
  bottomLead?: number;
  bottomTrail?: number;
}): { polyline: VectorPolyline; bboxW: number; bboxH: number; offsetX: number; offsetY: number } {
  const {
    originX,
    originY,
    innerW,
    innerH,
    T,
    burn,
    factor,
    top,
    right,
    bottom,
    left,
    topLead = 0,
    topTrail = 0,
    bottomLead = 0,
    bottomTrail = 0,
  } = opts;

  // Walk clockwise around inner rect [0, innerW] x [0, innerH] (SVG Y-down: top = y=0, bottom = y=innerH)
  // Top edge: (0 - topLead, 0) -> (innerW + topTrail, 0), dir = (+1, 0), inward normal = (0, +1)
  const topLocal = buildFingerEdgeLocal(innerW, T, burn, factor, top, topLead, topTrail);
  const topWorld = transformEdge(topLocal, -topLead, 0, 1, 0, 0, 1);

  // Right edge: (innerW, 0) -> (innerW, innerH), dir = (0, +1), inward normal = (-1, 0)
  const rightLocal = buildFingerEdgeLocal(innerH, T, burn, factor, right, 0, 0);
  const rightWorld = transformEdge(rightLocal, innerW, 0, 0, 1, -1, 0);

  // Bottom edge: (innerW + bottomTrail, innerH) -> (-bottomLead, innerH), dir = (-1, 0), inward normal = (0, -1)
  // Note: because it runs right-to-left, lead is bottomTrail and trail is bottomLead (symmetric odd fingers!)
  const bottomLocal = buildFingerEdgeLocal(innerW, T, burn, factor, bottom, bottomTrail, bottomLead);
  const bottomWorld = transformEdge(bottomLocal, innerW + bottomTrail, innerH, -1, 0, 0, -1);

  // Left edge: (0, innerH) -> (0, 0), dir = (0, -1), inward normal = (+1, 0)
  const leftLocal = buildFingerEdgeLocal(innerH, T, burn, factor, left, 0, 0);
  const leftWorld = transformEdge(leftLocal, 0, innerH, 0, -1, 1, 0);

  const pts: VectorPoint[] = [];
  appendUniquePoints(pts, topWorld);
  appendUniquePoints(pts, rightWorld);
  appendUniquePoints(pts, bottomWorld);
  appendUniquePoints(pts, leftWorld);

  // Remove closing duplicate if identical to first
  if (pts.length > 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-4) {
      pts.pop();
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const shiftX = originX - minX;
  const shiftY = originY - minY;
  const shifted = pts.map((p) => ({ x: p.x + shiftX, y: p.y + shiftY }));

  return {
    polyline: { kind: 'polyline', layer: 'cut', closed: true, points: shifted },
    bboxW: maxX - minX,
    bboxH: maxY - minY,
    offsetX: shiftX,
    offsetY: shiftY,
  };
}

function makeRectPolyline(
  x: number,
  y: number,
  w: number,
  h: number,
  layer: 'cut' | 'score' | 'engrave' = 'cut'
): VectorPolyline {
  return {
    kind: 'polyline',
    layer,
    closed: true,
    points: [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ],
  };
}

function makeRoundedRectPoints(x: number, y: number, w: number, h: number, r: number, segsPerCorner = 10): VectorPoint[] {
  const rad = clamp(r, 0, Math.min(w, h) / 2 - 0.1);
  if (rad <= 0.1) {
    return [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
  }
  const pts: VectorPoint[] = [];
  const corners = [
    { cx: x + w - rad, cy: y + rad, start: -Math.PI / 2, end: 0 },
    { cx: x + w - rad, cy: y + h - rad, start: 0, end: Math.PI / 2 },
    { cx: x + rad, cy: y + h - rad, start: Math.PI / 2, end: Math.PI },
    { cx: x + rad, cy: y + rad, start: Math.PI, end: (3 * Math.PI) / 2 },
  ];
  for (const c of corners) {
    for (let i = 0; i <= segsPerCorner; i++) {
      const a = c.start + ((c.end - c.start) * i) / segsPerCorner;
      pts.push({
        x: c.cx + Math.cos(a) * rad,
        y: c.cy + Math.sin(a) * rad,
      });
    }
  }
  return pts;
}

/** Build a slotted interlocking divider strip with cross-lap notches */
function buildDividerStrip(opts: {
  originX: number;
  originY: number;
  lengthMm: number;
  heightMm: number;
  slotCount: number;
  T: number;
  burn: number;
  notchesOnTop: boolean;
}): { polyline: VectorPolyline; bboxW: number; bboxH: number } {
  const { originX, originY, lengthMm, heightMm, slotCount, T, burn, notchesOnTop } = opts;
  const slotW = Math.max(0.5, T - burn);
  const slotDepth = heightMm / 2;
  const pts: VectorPoint[] = [];

  // Top edge (left to right)
  pts.push({ x: originX, y: originY });
  if (notchesOnTop && slotCount > 0) {
    const pitch = lengthMm / (slotCount + 1);
    for (let i = 1; i <= slotCount; i++) {
      const cx = originX + i * pitch;
      pts.push({ x: cx - slotW / 2, y: originY });
      pts.push({ x: cx - slotW / 2, y: originY + slotDepth });
      pts.push({ x: cx + slotW / 2, y: originY + slotDepth });
      pts.push({ x: cx + slotW / 2, y: originY });
    }
  }
  pts.push({ x: originX + lengthMm, y: originY });
  pts.push({ x: originX + lengthMm, y: originY + heightMm });

  // Bottom edge (right to left)
  if (!notchesOnTop && slotCount > 0) {
    const pitch = lengthMm / (slotCount + 1);
    for (let i = slotCount; i >= 1; i--) {
      const cx = originX + i * pitch;
      pts.push({ x: cx + slotW / 2, y: originY + heightMm });
      pts.push({ x: cx + slotW / 2, y: originY + heightMm - slotDepth });
      pts.push({ x: cx - slotW / 2, y: originY + heightMm - slotDepth });
      pts.push({ x: cx - slotW / 2, y: originY + heightMm });
    }
  }
  pts.push({ x: originX, y: originY + heightMm });

  return {
    polyline: { kind: 'polyline', layer: 'cut', closed: true, points: pts },
    bboxW: lengthMm,
    bboxH: heightMm,
  };
}

/** Measure total cut & score lengths and estimate laser time */
export function computeDrawingMetrics(
  entities: VectorEntity[],
  thicknessMm: number
): { totalCutLengthMm: number; totalScoreLengthMm: number; estimatedLaserMinutes: number } {
  let totalCutLengthMm = 0;
  let totalScoreLengthMm = 0;

  for (const e of entities) {
    let len = 0;
    if (e.kind === 'polyline' && e.points.length >= 2) {
      for (let i = 1; i < e.points.length; i++) {
        len += Math.hypot(e.points[i].x - e.points[i - 1].x, e.points[i].y - e.points[i - 1].y);
      }
      if (e.closed) {
        const first = e.points[0];
        const last = e.points[e.points.length - 1];
        len += Math.hypot(first.x - last.x, first.y - last.y);
      }
    } else if (e.kind === 'circle') {
      len = 2 * Math.PI * e.r;
    }

    if (e.layer === 'cut') totalCutLengthMm += len;
    else if (e.layer === 'score') totalScoreLengthMm += len;
  }

  // Approximate 20W Diode speed: ~360 mm/min for 3mm ply, ~180 mm/min for 6mm ply; score ~1500 mm/min
  const cutSpeedMmPerMin = thicknessMm <= 3.5 ? 360 : thicknessMm <= 6.5 ? 180 : 120;
  const scoreSpeedMmPerMin = 1400;
  const estimatedLaserMinutes =
    totalCutLengthMm / cutSpeedMmPerMin + totalScoreLengthMm / scoreSpeedMmPerMin + 0.3;

  return {
    totalCutLengthMm,
    totalScoreLengthMm,
    estimatedLaserMinutes,
  };
}

function finalizeDrawing(
  title: string,
  subtitle: string,
  entities: VectorEntity[],
  panels: BoxPanelSummary[],
  thicknessMm: number,
  notes: string[]
): VectorDrawing2D {
  let maxX = 10;
  let maxY = 10;
  for (const e of entities) {
    if (e.kind === 'polyline') {
      for (const p of e.points) {
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
    } else if (e.kind === 'circle') {
      if (e.cx + e.r > maxX) maxX = e.cx + e.r;
      if (e.cy + e.r > maxY) maxY = e.cy + e.r;
    }
  }
  const pad = 6;
  const metrics = computeDrawingMetrics(entities, thicknessMm);
  return {
    title,
    subtitle,
    widthMm: Math.ceil(maxX + pad),
    heightMm: Math.ceil(maxY + pad),
    entities,
    panels,
    ...metrics,
    notes,
  };
}

/**
 * Main Boxes.py Generator Entry Point
 */
export function generateBoxesPyDrawing(rawConfig: BoxConfig): VectorDrawing2D {
  const W = clamp(rawConfig.innerWidthMm, 25, 900);
  const D = clamp(rawConfig.innerDepthMm, 25, 900);
  const H = clamp(rawConfig.innerHeightMm, 18, 600);
  const T = clamp(rawConfig.thicknessMm, 1.5, 25);
  const burn = clamp(rawConfig.burnMm, 0, 0.6);
  const factor = clamp(rawConfig.fingerWidthFactor, 1.2, 6);
  const gap = clamp(rawConfig.panelGapMm, 2, 30);

  const entities: VectorEntity[] = [];
  const panels: BoxPanelSummary[] = [];
  const margin = 6;

  const pushLabel = (x: number, y: number, text: string, size = 4.2) => {
    if (!rawConfig.includeLabels) return;
    entities.push({
      kind: 'text',
      layer: 'engrave',
      x,
      y,
      text,
      fontSizeMm: size,
      anchor: 'middle',
    });
  };

  // ==========================================================
  // 1. CLOSED BOX (6 interlocking finger-joint panels)
  // ==========================================================
  if (rawConfig.boxType === 'closed_box') {
    let curX = margin;
    let curY = margin;

    // Row 1: Bottom, Top
    const bottom = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: D,
      T,
      burn,
      factor,
      top: 'tabs_out',
      right: 'tabs_out',
      bottom: 'tabs_out',
      left: 'tabs_out',
    });
    entities.push(bottom.polyline);
    pushLabel(curX + bottom.bboxW / 2, curY + bottom.bboxH / 2, `BOTTOM (${W.toFixed(0)}×${D.toFixed(0)})`);
    panels.push({ id: 'box-bottom', name: 'Box Bottom', widthMm: bottom.bboxW, heightMm: bottom.bboxH, x: curX, y: curY, qty: 1 });

    curX += bottom.bboxW + gap;
    const top = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: D,
      T,
      burn,
      factor,
      top: 'tabs_out',
      right: 'tabs_out',
      bottom: 'tabs_out',
      left: 'tabs_out',
    });
    entities.push(top.polyline);
    pushLabel(curX + top.bboxW / 2, curY + top.bboxH / 2, `TOP LID (${W.toFixed(0)}×${D.toFixed(0)})`);
    panels.push({ id: 'box-top', name: 'Box Top', widthMm: top.bboxW, heightMm: top.bboxH, x: curX, y: curY, qty: 1 });

    // Row 2: Front, Back
    curX = margin;
    curY += Math.max(bottom.bboxH, top.bboxH) + gap;

    const front = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: H,
      T,
      burn,
      factor,
      top: 'slots_in',
      right: 'slots_in',
      bottom: 'slots_in',
      left: 'slots_in',
      topLead: T,
      topTrail: T,
      bottomLead: T,
      bottomTrail: T,
    });
    entities.push(front.polyline);
    pushLabel(curX + front.bboxW / 2, curY + front.bboxH / 2, `FRONT (${(W + 2 * T).toFixed(0)}×${(H + 2 * T).toFixed(0)})`);
    panels.push({ id: 'box-front', name: 'Box Front Wall', widthMm: front.bboxW, heightMm: front.bboxH, x: curX, y: curY, qty: 1 });

    curX += front.bboxW + gap;
    const back = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: H,
      T,
      burn,
      factor,
      top: 'slots_in',
      right: 'slots_in',
      bottom: 'slots_in',
      left: 'slots_in',
      topLead: T,
      topTrail: T,
      bottomLead: T,
      bottomTrail: T,
    });
    entities.push(back.polyline);
    pushLabel(curX + back.bboxW / 2, curY + back.bboxH / 2, `BACK (${(W + 2 * T).toFixed(0)}×${(H + 2 * T).toFixed(0)})`);
    panels.push({ id: 'box-back', name: 'Box Back Wall', widthMm: back.bboxW, heightMm: back.bboxH, x: curX, y: curY, qty: 1 });

    // Row 3: Left, Right
    curX = margin;
    curY += Math.max(front.bboxH, back.bboxH) + gap;

    const left = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: D,
      innerH: H,
      T,
      burn,
      factor,
      top: 'slots_in',
      right: 'tabs_out',
      bottom: 'slots_in',
      left: 'tabs_out',
    });
    entities.push(left.polyline);
    pushLabel(curX + left.bboxW / 2, curY + left.bboxH / 2, `LEFT (${(D + 2 * T).toFixed(0)}×${(H + 2 * T).toFixed(0)})`);
    panels.push({ id: 'box-left', name: 'Box Left Wall', widthMm: left.bboxW, heightMm: left.bboxH, x: curX, y: curY, qty: 1 });

    curX += left.bboxW + gap;
    const right = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: D,
      innerH: H,
      T,
      burn,
      factor,
      top: 'slots_in',
      right: 'tabs_out',
      bottom: 'slots_in',
      left: 'tabs_out',
    });
    entities.push(right.polyline);
    pushLabel(curX + right.bboxW / 2, curY + right.bboxH / 2, `RIGHT (${(D + 2 * T).toFixed(0)}×${(H + 2 * T).toFixed(0)})`);
    panels.push({ id: 'box-right', name: 'Box Right Wall', widthMm: right.bboxW, heightMm: right.bboxH, x: curX, y: curY, qty: 1 });

    return finalizeDrawing(
      `Closed Finger-Joint Box (${W}×${D}×${H} mm inner)`,
      `6 interlocking panels • Material ${T} mm • Laser burn compensation ${burn.toFixed(2)} mm`,
      entities,
      panels,
      T,
      [
        `Outer dimensions: ${(W + 2 * T).toFixed(1)} × ${(D + 2 * T).toFixed(1)} × ${(H + 2 * T).toFixed(1)} mm`,
        `Tabs widened by +${burn.toFixed(2)} mm & slots narrowed by -${burn.toFixed(2)} mm for crisp press-fit joints.`,
        `Red = Through Cut • Teal = Optional Engrave Labels (disable or set low power in LightBurn).`,
      ]
    );
  }

  // ==========================================================
  // 2. OPEN BOX & 4. COMPARTMENT TRAY (5-face open top + optional interlocking grid)
  // ==========================================================
  if (rawConfig.boxType === 'open_box' || rawConfig.boxType === 'compartment_tray') {
    const isTray = rawConfig.boxType === 'compartment_tray';
    let curX = margin;
    let curY = margin;

    // Row 1: Bottom + Left + Right
    const bottom = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: D,
      T,
      burn,
      factor,
      top: 'tabs_out',
      right: 'tabs_out',
      bottom: 'tabs_out',
      left: 'tabs_out',
    });
    entities.push(bottom.polyline);
    pushLabel(curX + bottom.bboxW / 2, curY + bottom.bboxH / 2, `BOTTOM (${W.toFixed(0)}×${D.toFixed(0)})`);
    panels.push({ id: 'tray-bottom', name: 'Tray Bottom', widthMm: bottom.bboxW, heightMm: bottom.bboxH, x: curX, y: curY, qty: 1 });

    curX += bottom.bboxW + gap;
    const left = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: D,
      innerH: H,
      T,
      burn,
      factor,
      top: 'straight',
      right: 'tabs_out',
      bottom: 'slots_in',
      left: 'tabs_out',
    });
    entities.push(left.polyline);
    pushLabel(curX + left.bboxW / 2, curY + left.bboxH / 2, `LEFT WALL`);
    panels.push({ id: 'tray-left', name: 'Tray Left Wall', widthMm: left.bboxW, heightMm: left.bboxH, x: curX, y: curY, qty: 1 });

    curX += left.bboxW + gap;
    const right = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: D,
      innerH: H,
      T,
      burn,
      factor,
      top: 'straight',
      right: 'tabs_out',
      bottom: 'slots_in',
      left: 'tabs_out',
    });
    entities.push(right.polyline);
    pushLabel(curX + right.bboxW / 2, curY + right.bboxH / 2, `RIGHT WALL`);
    panels.push({ id: 'tray-right', name: 'Tray Right Wall', widthMm: right.bboxW, heightMm: right.bboxH, x: curX, y: curY, qty: 1 });

    // Row 2: Front + Back
    curX = margin;
    curY += Math.max(bottom.bboxH, left.bboxH, right.bboxH) + gap;

    const front = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: H,
      T,
      burn,
      factor,
      top: 'straight',
      right: 'slots_in',
      bottom: 'slots_in',
      left: 'slots_in',
      topLead: T,
      topTrail: T,
      bottomLead: T,
      bottomTrail: T,
    });
    entities.push(front.polyline);
    pushLabel(curX + front.bboxW / 2, curY + front.bboxH / 2, `FRONT WALL`);
    panels.push({ id: 'tray-front', name: 'Tray Front Wall', widthMm: front.bboxW, heightMm: front.bboxH, x: curX, y: curY, qty: 1 });

    curX += front.bboxW + gap;
    const back = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: H,
      T,
      burn,
      factor,
      top: 'straight',
      right: 'slots_in',
      bottom: 'slots_in',
      left: 'slots_in',
      topLead: T,
      topTrail: T,
      bottomLead: T,
      bottomTrail: T,
    });
    entities.push(back.polyline);
    pushLabel(curX + back.bboxW / 2, curY + back.bboxH / 2, `BACK WALL`);
    panels.push({ id: 'tray-back', name: 'Tray Back Wall', widthMm: back.bboxW, heightMm: back.bboxH, x: curX, y: curY, qty: 1 });

    const notes = [
      `Outer footprint: ${(W + 2 * T).toFixed(1)} × ${(D + 2 * T).toFixed(1)} × ${(H + T).toFixed(1)} mm (flush open top rim).`,
      `Laser kerf burn compensation: ${burn.toFixed(2)} mm applied to all interlocking tabs & slots.`,
    ];

    if (isTray) {
      const colsX = clamp(Math.round(rawConfig.dividersX), 1, 6);
      const rowsY = clamp(Math.round(rawConfig.dividersY), 1, 6);
      const countLongDiv = Math.max(0, colsX - 1); // runs along D, splits W into colsX
      const countWideDiv = Math.max(0, rowsY - 1); // runs along W, splits D into rowsY
      const divH = Math.max(12, H - 2);

      curX = margin;
      curY += Math.max(front.bboxH, back.bboxH) + gap;

      for (let i = 0; i < countWideDiv; i++) {
        const div = buildDividerStrip({
          originX: curX,
          originY: curY,
          lengthMm: W - 0.2,
          heightMm: divH,
          slotCount: countLongDiv,
          T,
          burn,
          notchesOnTop: true,
        });
        entities.push(div.polyline);
        pushLabel(curX + div.bboxW / 2, curY + div.bboxH * 0.72, `DIVIDER W-${i + 1}`, 3.5);
        panels.push({
          id: `tray-div-w-${i + 1}`,
          name: `Wide Divider #${i + 1}`,
          widthMm: div.bboxW,
          heightMm: div.bboxH,
          x: curX,
          y: curY,
          qty: 1,
        });
        curY += div.bboxH + gap;
      }

      curX = margin;
      for (let i = 0; i < countLongDiv; i++) {
        const div = buildDividerStrip({
          originX: curX,
          originY: curY,
          lengthMm: D - 0.2,
          heightMm: divH,
          slotCount: countWideDiv,
          T,
          burn,
          notchesOnTop: false,
        });
        entities.push(div.polyline);
        pushLabel(curX + div.bboxW / 2, curY + div.bboxH * 0.34, `DIVIDER D-${i + 1}`, 3.5);
        panels.push({
          id: `tray-div-d-${i + 1}`,
          name: `Depth Divider #${i + 1}`,
          widthMm: div.bboxW,
          heightMm: div.bboxH,
          x: curX,
          y: curY,
          qty: 1,
        });
        curX += div.bboxW + gap;
      }

      notes.push(
        `Includes ${colsX}×${rowsY} (${colsX * rowsY} compartments) interlocking half-lap grid dividers with ${(T - burn).toFixed(2)} mm kerf-adjusted cross slots.`
      );
    }

    return finalizeDrawing(
      isTray
        ? `Compartment Organizer Tray (${W}×${D}×${H} mm • ${clamp(Math.round(rawConfig.dividersX), 1, 6)}×${clamp(Math.round(rawConfig.dividersY), 1, 6)} grid)`
        : `Open-Top Finger-Joint Box (${W}×${D}×${H} mm inner)`,
      `${panels.length} cut panels • Material ${T} mm • Burn ${burn.toFixed(2)} mm`,
      entities,
      panels,
      T,
      notes
    );
  }

  // ==========================================================
  // 3. SLIDING LID BOX (Grooved side rails + thumb-notch sliding lid)
  // ==========================================================
  if (rawConfig.boxType === 'sliding_lid') {
    const lidClearance = 0.35;
    const grooveOffsetFromTop = T + 3; // top rail thickness above sliding lid
    const frontHeight = Math.max(12, H - grooveOffsetFromTop - T - lidClearance);
    let curX = margin;
    let curY = margin;

    // Row 1: Bottom + Sliding Lid (with semicircular thumb pull!)
    const bottom = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: D,
      T,
      burn,
      factor,
      top: 'tabs_out',
      right: 'tabs_out',
      bottom: 'tabs_out',
      left: 'tabs_out',
    });
    entities.push(bottom.polyline);
    pushLabel(curX + bottom.bboxW / 2, curY + bottom.bboxH / 2, `BOTTOM`);
    panels.push({ id: 'slide-bottom', name: 'Bottom Panel', widthMm: bottom.bboxW, heightMm: bottom.bboxH, x: curX, y: curY, qty: 1 });

    curX += bottom.bboxW + gap;
    const lidW = W + T - lidClearance * 2; // slides halfway into both side wall slots
    const lidD = D + T - lidClearance;
    const lidPts = makeRoundedRectPoints(curX, curY, lidW, lidD, 2, 4);
    entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: lidPts });
    // Finger pull hole near front edge of lid
    const pullR = clamp(Math.min(lidW, lidD) * 0.1, 5, 11);
    entities.push({
      kind: 'circle',
      layer: 'cut',
      cx: curX + lidW / 2,
      cy: curY + lidD - pullR - 6,
      r: pullR,
    });
    pushLabel(curX + lidW / 2, curY + lidD * 0.42, `SLIDING LID (${lidW.toFixed(1)}×${lidD.toFixed(1)})`);
    panels.push({ id: 'slide-lid', name: 'Sliding Lid', widthMm: lidW, heightMm: lidD, x: curX, y: curY, qty: 1 });

    // Row 2: Back (full height) + Front (lowered so lid slides over!)
    curX = margin;
    curY += Math.max(bottom.bboxH, lidD) + gap;

    const back = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: H,
      T,
      burn,
      factor,
      top: 'straight',
      right: 'slots_in',
      bottom: 'slots_in',
      left: 'slots_in',
      topLead: T,
      topTrail: T,
      bottomLead: T,
      bottomTrail: T,
    });
    entities.push(back.polyline);
    pushLabel(curX + back.bboxW / 2, curY + back.bboxH / 2, `BACK WALL (FULL H)`);
    panels.push({ id: 'slide-back', name: 'Back Wall', widthMm: back.bboxW, heightMm: back.bboxH, x: curX, y: curY, qty: 1 });

    curX += back.bboxW + gap;
    const front = buildFingerPanel({
      originX: curX,
      originY: curY,
      innerW: W,
      innerH: frontHeight,
      T,
      burn,
      factor,
      top: 'straight',
      right: 'slots_in',
      bottom: 'slots_in',
      left: 'slots_in',
      topLead: T,
      topTrail: T,
      bottomLead: T,
      bottomTrail: T,
    });
    entities.push(front.polyline);
    pushLabel(curX + front.bboxW / 2, curY + front.bboxH / 2, `FRONT (LID CLEAR)`);
    panels.push({ id: 'slide-front', name: 'Front Wall (Lowered)', widthMm: front.bboxW, heightMm: front.bboxH, x: curX, y: curY, qty: 1 });

    // Row 3: Left & Right Walls WITH engraved/cut internal guide slot rails
    curX = margin;
    curY += Math.max(back.bboxH, front.bboxH) + gap;

    const buildGroovedSide = (name: string, id: string, sx: number, sy: number) => {
      const side = buildFingerPanel({
        originX: sx,
        originY: sy,
        innerW: D,
        innerH: H,
        T,
        burn,
        factor,
        top: 'straight',
        right: 'tabs_out',
        bottom: 'slots_in',
        left: 'tabs_out',
      });
      entities.push(side.polyline);
      // Cut-through lid guide slot (or glue-on interior rail guide score) inside the side wall
      const slotY = sy + grooveOffsetFromTop;
      const slotH = T + lidClearance;
      entities.push(makeRectPolyline(sx + T + 3, slotY, D - 6, slotH, 'cut'));
      pushLabel(sx + side.bboxW / 2, sy + side.bboxH * 0.62, name);
      panels.push({ id, name, widthMm: side.bboxW, heightMm: side.bboxH, x: sx, y: sy, qty: 1 });
      return side;
    };

    const leftSide = buildGroovedSide('LEFT WALL (GROOVED)', 'slide-left', curX, curY);
    curX += leftSide.bboxW + gap;
    buildGroovedSide('RIGHT WALL (GROOVED)', 'slide-right', curX, curY);

    return finalizeDrawing(
      `Sliding-Lid Box (${W}×${D}×${H} mm inner)`,
      `6 cut panels with precision sliding-lid guide slots & thumb pull • Material ${T} mm`,
      entities,
      panels,
      T,
      [
        `Front wall is automatically lowered by ${(grooveOffsetFromTop + T + lidClearance).toFixed(1)} mm so the sliding lid passes smoothly over it.`,
        `Lid includes ${lidClearance.toFixed(2)} mm running clearance and a ${(pullR * 2).toFixed(0)} mm circular finger-pull cutout.`,
      ]
    );
  }

  // ==========================================================
  // 5. LIVING-HINGE FLEX BOX (Boxes.py FlexBox with Staggered Kerf Lattice!)
  // ==========================================================
  if (rawConfig.boxType === 'living_hinge_box') {
    const R = clamp(rawConfig.hingeRadiusMm, 8, Math.min(D, H) * 0.42);
    const pitch = clamp(rawConfig.hingeSpacingMm, 1.2, 4.5);
    const bridge = clamp(rawConfig.hingeBridgeMm, 2.5, 10);
    const arcLen = (Math.PI / 2) * (R + T * 0.5); // neutral axis bend length per 90° corner
    const flatD = Math.max(10, D - 2 * R);
    const flatH = Math.max(10, H - 2 * R);

    // Continuous wrap strip: Back(flatH) + Bend + Bottom(flatD) + Bend + Front(flatH) + Bend + Lid(flatD + R*0.4)
    const lidFlat = flatD + R * 0.45;
    const wrapSegments = [
      { kind: 'flat' as const, len: flatH, label: 'BACK' },
      { kind: 'hinge' as const, len: arcLen, label: 'HINGE 1' },
      { kind: 'flat' as const, len: flatD, label: 'BOTTOM' },
      { kind: 'hinge' as const, len: arcLen, label: 'HINGE 2' },
      { kind: 'flat' as const, len: flatH, label: 'FRONT' },
      { kind: 'hinge' as const, len: arcLen, label: 'HINGE 3' },
      { kind: 'flat' as const, len: lidFlat, label: 'FLEX LID' },
    ];
    const totalWrapLen = wrapSegments.reduce((s, seg) => s + seg.len, 0);
    const stripW = W + 2 * T;

    // Row 1: Two Rounded End Caps (Left & Right)
    let curX = margin;
    let curY = margin;
    const capW = D;
    const capH = H;
    for (let c = 0; c < 2; c++) {
      const capPts = makeRoundedRectPoints(curX, curY, capW, capH, R, 12);
      entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: capPts });
      // Decorative inner score accent
      const innerPts = makeRoundedRectPoints(curX + 4, curY + 4, capW - 8, capH - 8, Math.max(2, R - 4), 10);
      entities.push({ kind: 'polyline', layer: 'score', closed: true, points: innerPts });
      pushLabel(curX + capW / 2, curY + capH / 2, c === 0 ? 'LEFT END CAP' : 'RIGHT END CAP');
      panels.push({
        id: `flex-cap-${c + 1}`,
        name: c === 0 ? 'Flex Left End Cap' : 'Flex Right End Cap',
        widthMm: capW,
        heightMm: capH,
        x: curX,
        y: curY,
        qty: 1,
      });
      curX += capW + gap;
    }

    // Row 2: Continuous Living-Hinge Wrap Strip
    const wrapX = margin;
    const wrapY = curY + capH + gap;
    entities.push(makeRectPolyline(wrapX, wrapY, totalWrapLen, stripW, 'cut'));
    // Add registration score grooves along strip top & bottom edges where end-caps seat
    entities.push({
      kind: 'polyline',
      layer: 'score',
      closed: false,
      points: [
        { x: wrapX, y: wrapY + T },
        { x: wrapX + totalWrapLen, y: wrapY + T },
      ],
    });
    entities.push({
      kind: 'polyline',
      layer: 'score',
      closed: false,
      points: [
        { x: wrapX, y: wrapY + stripW - T },
        { x: wrapX + totalWrapLen, y: wrapY + stripW - T },
      ],
    });

    // Generate authentic staggered Boxes.py kerf-bending living hinge slits across all 3 bend zones!
    let cursorX = wrapX;
    let totalSlits = 0;
    const slitsPerCol = Math.max(2, Math.round(stripW / 24));
    for (const seg of wrapSegments) {
      if (seg.kind === 'hinge') {
        const cols = Math.max(4, Math.floor(seg.len / pitch));
        const actualPitch = seg.len / cols;
        for (let col = 0; col <= cols; col++) {
          const sx = cursorX + col * actualPitch;
          if (col % 2 === 0) {
            // Even column: slits start from edge (0) and leave solid bridges between them
            const segH = (stripW - slitsPerCol * bridge) / (slitsPerCol + 1);
            let yPos = wrapY;
            for (let k = 0; k <= slitsPerCol; k++) {
              const yEnd = Math.min(wrapY + stripW, yPos + segH);
              if (yEnd - yPos > 1.5) {
                entities.push({
                  kind: 'polyline',
                  layer: 'score', // rendered in vivid blue so maker sees flex lattice cleanly (cut-through in LightBurn!)
                  closed: false,
                  points: [
                    { x: sx, y: yPos },
                    { x: sx, y: yEnd },
                  ],
                });
                totalSlits++;
              }
              yPos = yEnd + bridge;
            }
          } else {
            // Odd column: interior slits centered opposite the bridges of even columns!
            const marginEdge = bridge * 0.85;
            const avail = stripW - 2 * marginEdge;
            const segH = (avail - Math.max(0, slitsPerCol - 1) * bridge) / slitsPerCol;
            let yPos = wrapY + marginEdge;
            for (let k = 0; k < slitsPerCol; k++) {
              const yEnd = Math.min(wrapY + stripW - marginEdge, yPos + segH);
              if (yEnd - yPos > 1.5) {
                entities.push({
                  kind: 'polyline',
                  layer: 'score',
                  closed: false,
                  points: [
                    { x: sx, y: yPos },
                    { x: sx, y: yEnd },
                  ],
                });
                totalSlits++;
              }
              yPos = yEnd + bridge;
            }
          }
        }
      } else {
        pushLabel(cursorX + seg.len / 2, wrapY + stripW / 2, seg.label, 3.8);
      }
      cursorX += seg.len;
    }

    panels.push({
      id: 'flex-wrap',
      name: 'Living-Hinge Wrap Strip',
      widthMm: totalWrapLen,
      heightMm: stripW,
      x: wrapX,
      y: wrapY,
      qty: 1,
    });

    return finalizeDrawing(
      `Living-Hinge Flex Box (${W}×${D}×${H} mm • R=${R} mm)`,
      `3 parts • ${totalSlits} staggered kerf-bend hinge slits (${pitch.toFixed(1)} mm pitch, ${bridge.toFixed(1)} mm wood bridges)`,
      entities,
      panels,
      T,
      [
        `Important for LightBurn / Atomm: set the BLUE living-hinge slit layer to THROUGH-CUT (same power/speed as red outer cut) and cut slits BEFORE the outer perimeter!`,
        `Grain direction tip: align plywood face grain PARALLEL to the hinge slits so the wood bends cleanly without snapping.`,
      ]
    );
  }

  // ==========================================================
  // 6. BURN TEST KERF CALIBRATION COMB (Boxes.py BurnTest)
  // ==========================================================
  const steps = 9;
  const startBurn = 0.04;
  const stepInc = 0.03; // 0.04, 0.07, 0.10, 0.13, 0.16, 0.19, 0.22, 0.25, 0.28 mm
  const toothPitch = Math.max(T + 10, 14);
  const combW = steps * toothPitch + 16;
  const combH = 42;
  const slotDepth = 15;
  const x0 = margin;
  const y0 = margin;

  // Build comb outline with 9 precision notches along the bottom edge
  const combPts: VectorPoint[] = [
    { x: x0, y: y0 },
    { x: x0 + combW, y: y0 },
    { x: x0 + combW, y: y0 + combH },
  ];
  for (let i = steps - 1; i >= 0; i--) {
    const testBurn = startBurn + i * stepInc;
    const slotW = Math.max(0.8, T - testBurn);
    const cx = x0 + 8 + i * toothPitch + toothPitch / 2;
    combPts.push({ x: cx + slotW / 2, y: y0 + combH });
    combPts.push({ x: cx + slotW / 2, y: y0 + combH - slotDepth });
    combPts.push({ x: cx - slotW / 2, y: y0 + combH - slotDepth });
    combPts.push({ x: cx - slotW / 2, y: y0 + combH });
    pushLabel(cx, y0 + combH - slotDepth - 4, `${testBurn.toFixed(2)}`, 3.0);
  }
  combPts.push({ x: x0, y: y0 + combH });
  entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: combPts });
  pushLabel(x0 + combW / 2, y0 + 8, `BENCHCRAFT LASER BURN GAUGE — MAT ${T.toFixed(2)} mm`, 4.0);
  panels.push({
    id: 'burn-comb',
    name: 'Kerf Burn Test Comb',
    widthMm: combW,
    heightMm: combH,
    x: x0,
    y: y0,
    qty: 1,
  });

  // Matching reference tab strip directly below
  const tabY = y0 + combH + gap;
  const tabW = 64;
  const tabH = 18;
  entities.push(makeRectPolyline(x0, tabY, tabW, tabH, 'cut'));
  pushLabel(x0 + tabW / 2, tabY + tabH / 2 + 1.2, `TEST TONGUE (${T.toFixed(2)}mm)`, 3.4);
  panels.push({
    id: 'burn-tongue',
    name: 'Reference Test Tongue',
    widthMm: tabW,
    heightMm: tabH,
    x: x0,
    y: tabY,
    qty: 1,
  });

  return finalizeDrawing(
    `Laser Kerf Burn Test Comb (Material ${T.toFixed(2)} mm)`,
    `9 precision kerf slots (${startBurn.toFixed(2)} → ${(startBurn + (steps - 1) * stepInc).toFixed(2)} mm) + snap-test tongue`,
    entities,
    panels,
    T,
    [
      `Cut both pieces from scrap ${T.toFixed(2)} mm material, then slide the Test Tongue into each numbered notch.`,
      `Whichever slot gives your ideal press-fit friction is the exact "Burn (mm)" value to type into Boxes.py!`,
    ]
  );
}

/**
 * Bridge: Convert every generated Boxes.py panel straight into 2D Sheet Optimizer parts!
 */
export function boxDrawingToSheetParts(
  drawing: VectorDrawing2D,
  materialName: string
): SheetPart[] {
  return drawing.panels.map((p, idx) => ({
    id: `boxpart-${p.id}-${Date.now().toString(36)}-${idx}`,
    label: p.name,
    lengthMm: Math.round(p.widthMm * 10) / 10,
    widthMm: Math.round(p.heightMm * 10) / 10,
    qty: p.qty,
    material: materialName,
    grainLocked: false,
    edgeBanding: { top: false, bottom: false, left: false, right: false },
    color: PART_COLORS[idx % PART_COLORS.length],
  }));
}
