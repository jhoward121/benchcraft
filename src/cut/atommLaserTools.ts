// ============================================================
// Atomm Laser & Craft Lab Engine
// 1. Photo-to-Laser Dithering Kernels (Atkinson, Floyd-Steinberg, Stucki, Bayer, Edge Sketch)
// 2. Real-Time Engraved Material Mockup Compositor (Birch, Walnut, Slate, Leather, Aluminum, Acrylic)
// 3. Craft Project Wizards (Keychain/Tag, Plaque/Cake Topper, Layered Coaster, Shop Bin Label)
// 4. Tested Laser Material Settings Library (Diode / CO2 / Fiber) + Toxic Materials Safety Table
// ============================================================

import {
  type BoxPanelSummary,
  type CraftWizardConfig,
  type DitherSettings,
  type LaserMaterialSetting,
  type MaterialMockupId,
  type VectorDrawing2D,
  type VectorEntity,
  type VectorPoint,
} from './types';
import { computeDrawingMetrics } from './boxesPyEngine';

// ============================================================
// 1. PHOTO-TO-LASER DITHERING ENGINE (Pure pixel math — works in Browser & Node tests!)
// ============================================================

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/**
 * Process source RGBA pixels into a 1-bit laser burn mask (0 = laser fires / dark mark, 255 = unburned white).
 * Returns Uint8Array of length width * height (0 = burned dot, 255 = blank).
 */
export function computeLaserDitherMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  settings: DitherSettings
): { mask: Uint8Array; burnCoveragePct: number } {
  const n = width * height;
  const gray = new Float32Array(n);

  const contrastFactor =
    (259 * (settings.contrast + 255)) / Math.max(1, 255 * (259 - settings.contrast));
  const invGamma = 1 / Math.max(0.2, settings.gamma);

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const alpha = rgba[o + 3] / 255;
    // Composite transparent pixels over pure white background
    const r = rgba[o] * alpha + 255 * (1 - alpha);
    const g = rgba[o + 1] * alpha + 255 * (1 - alpha);
    const b = rgba[o + 2] * alpha + 255 * (1 - alpha);
    let lum = 0.299 * r + 0.587 * g + 0.114 * b;

    // Brightness + Contrast + Gamma
    lum = contrastFactor * (lum - 128) + 128 + settings.brightness * 1.6;
    lum = clampByte(lum);
    lum = Math.pow(lum / 255, invGamma) * 255;
    if (settings.invert) lum = 255 - lum;
    gray[i] = clampByte(lum);
  }

  const mask = new Uint8Array(n);
  const thresh = clampByte(settings.threshold);

  if (settings.algorithm === 'edge-sketch') {
    // Sobel edge magnitude -> black line-art engraving sketch
    const edgeThreshold = Math.max(25, 255 - thresh * 0.85);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
          mask[idx] = 255;
          continue;
        }
        const tl = gray[(y - 1) * width + (x - 1)];
        const tc = gray[(y - 1) * width + x];
        const tr = gray[(y - 1) * width + (x + 1)];
        const ml = gray[y * width + (x - 1)];
        const mr = gray[y * width + (x + 1)];
        const bl = gray[(y + 1) * width + (x - 1)];
        const bc = gray[(y + 1) * width + x];
        const br = gray[(y + 1) * width + (x + 1)];
        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        const mag = Math.sqrt(gx * gx + gy * gy) * 0.4;
        mask[idx] = mag >= edgeThreshold ? 0 : 255;
      }
    }
  } else if (settings.algorithm === 'threshold') {
    for (let i = 0; i < n; i++) {
      mask[i] = gray[i] < thresh ? 0 : 255;
    }
  } else if (settings.algorithm === 'bayer') {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const bayerVal = ((BAYER_4X4[y & 3][x & 3] + 0.5) / 16) * 255;
        const adjusted = gray[idx] + (128 - thresh) * 0.7;
        mask[idx] = adjusted < bayerVal ? 0 : 255;
      }
    }
  } else {
    // Error diffusion (Atkinson, Floyd-Steinberg, Stucki)
    const buf = new Float32Array(gray);
    const diffuse = (x: number, y: number, delta: number) => {
      if (x >= 0 && x < width && y >= 0 && y < height) {
        buf[y * width + x] += delta;
      }
    };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const oldVal = buf[idx];
        const newVal = oldVal < thresh ? 0 : 255;
        mask[idx] = newVal;
        const err = oldVal - newVal;

        if (settings.algorithm === 'atkinson') {
          // Bill Atkinson 1/8 diffusion (6/8 total -> avoids dark wood over-charring!)
          const e = err / 8;
          diffuse(x + 1, y, e);
          diffuse(x + 2, y, e);
          diffuse(x - 1, y + 1, e);
          diffuse(x, y + 1, e);
          diffuse(x + 1, y + 1, e);
          diffuse(x, y + 2, e);
        } else if (settings.algorithm === 'floyd-steinberg') {
          diffuse(x + 1, y, (err * 7) / 16);
          diffuse(x - 1, y + 1, (err * 3) / 16);
          diffuse(x, y + 1, (err * 5) / 16);
          diffuse(x + 1, y + 1, (err * 1) / 16);
        } else {
          // Stucki 3-row kernel (divisor 42)
          const d = err / 42;
          diffuse(x + 1, y, d * 8);
          diffuse(x + 2, y, d * 4);
          diffuse(x - 2, y + 1, d * 2);
          diffuse(x - 1, y + 1, d * 4);
          diffuse(x, y + 1, d * 8);
          diffuse(x + 1, y + 1, d * 4);
          diffuse(x + 2, y + 1, d * 2);
          diffuse(x - 2, y + 2, d * 1);
          diffuse(x - 1, y + 2, d * 2);
          diffuse(x, y + 2, d * 4);
          diffuse(x + 1, y + 2, d * 2);
          diffuse(x + 2, y + 2, d * 1);
        }
      }
    }
  }

  let burnedCount = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i] === 0) burnedCount++;
  }
  const burnCoveragePct = n > 0 ? (burnedCount / n) * 100 : 0;
  return { mask, burnCoveragePct };
}

export interface MaterialMockupPalette {
  id: MaterialMockupId;
  label: string;
  baseRgb: [number, number, number];
  burnRgb: [number, number, number];
  grainAmp: number;
  invertBurnLook?: boolean; // e.g., Slate & Anodized Aluminum engrave LIGHT on DARK!
  tip: string;
}

export const MATERIAL_MOCKUP_PALETTES: MaterialMockupPalette[] = [
  {
    id: 'birch',
    label: 'Baltic Birch Ply',
    baseRgb: [232, 206, 168],
    burnRgb: [72, 42, 22],
    grainAmp: 12,
    tip: 'Atkinson dithering at 254–318 DPI prevents dark shadows from over-charring on light birch.',
  },
  {
    id: 'walnut',
    label: 'Dark Walnut',
    baseRgb: [112, 74, 48],
    burnRgb: [32, 18, 10],
    grainAmp: 14,
    tip: 'Use slightly higher contrast (+20) so engraved shading pops against rich walnut grain.',
  },
  {
    id: 'slate',
    label: 'Black Slate Coaster',
    baseRgb: [46, 50, 56],
    burnRgb: [204, 208, 214],
    grainAmp: 7,
    invertBurnLook: true,
    tip: 'Slate turns light silver-gray where lased! Remember to enable "Invert Image" before exporting to LightBurn.',
  },
  {
    id: 'anodized_black',
    label: 'Anodized Aluminum',
    baseRgb: [28, 30, 34],
    burnRgb: [228, 232, 238],
    grainAmp: 3,
    invertBurnLook: true,
    tip: 'Laser vaporizes black dye to reveal crisp bright aluminum — invert photos for natural shading.',
  },
  {
    id: 'leather',
    label: 'Veg-Tan Leather',
    baseRgb: [198, 146, 102],
    burnRgb: [62, 32, 16],
    grainAmp: 8,
    tip: 'Always use vegetable-tanned leather (NEVER chrome-tanned). Wipe soot gently with a damp cloth.',
  },
  {
    id: 'acrylic_clear',
    label: 'Frosted Acrylic',
    baseRgb: [26, 36, 48],
    burnRgb: [225, 240, 255],
    grainAmp: 2,
    invertBurnLook: true,
    tip: 'Mirror image horizontally and engrave on the back of cast acrylic for glossy front LED edge-lit signs.',
  },
  {
    id: 'raw_bw',
    label: 'Pure 1-Bit Mask (Export View)',
    baseRgb: [255, 255, 255],
    burnRgb: [12, 12, 12],
    grainAmp: 0,
    tip: 'Exact 1-bit laser firing bitmap exported as PNG/SVG.',
  },
];

/**
 * Render the 1-bit laser burn mask onto a realistic procedural material texture RGBA buffer.
 */
export function renderMaterialMockupRGBA(
  mask: Uint8Array,
  width: number,
  height: number,
  mockupId: MaterialMockupId
): Uint8ClampedArray {
  const palette =
    MATERIAL_MOCKUP_PALETTES.find((m) => m.id === mockupId) || MATERIAL_MOCKUP_PALETTES[0];
  const out = new Uint8ClampedArray(width * height * 4);
  const [br, bg, bb] = palette.baseRgb;
  const [er, eg, eb] = palette.burnRgb;
  const amp = palette.grainAmp;

  for (let y = 0; y < height; y++) {
    // Subtle procedural horizontal woodgrain / stone striation
    const wave =
      amp > 0
        ? Math.sin(y * 0.14 + Math.sin(y * 0.03) * 2.5) * amp * 0.65 +
          Math.sin(y * 0.43) * amp * 0.35
        : 0;
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const o = idx * 4;
      const micro = amp > 0 ? Math.sin(x * 0.025 + y * 0.08) * amp * 0.25 : 0;
      const delta = wave + micro;
      if (mask[idx] === 0) {
        // Burned laser dot
        out[o] = clampByte(er + delta * 0.3);
        out[o + 1] = clampByte(eg + delta * 0.3);
        out[o + 2] = clampByte(eb + delta * 0.3);
      } else {
        // Unburned base material
        out[o] = clampByte(br + delta);
        out[o + 1] = clampByte(bg + delta);
        out[o + 2] = clampByte(bb + delta);
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Generate a rich procedural maker sample artwork RGBA bitmap (Mountain & Pine Workshop Crest)
 * so makers can immediately test Atomm dithering & live wood/slate mockups with zero uploads!
 */
export function generateSampleArtworkRGBA(
  width: number,
  height: number,
  variant: 'mountain' | 'compass' | 'sawblade'
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.min(width, height) * 0.46;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const nx = (x - cx) / maxR;
      const ny = (y - cy) / maxR;
      const r = Math.hypot(nx, ny);
      const ang = Math.atan2(ny, nx);
      let lum = 250;

      if (variant === 'mountain') {
        if (r < 1.0) {
          // Soft sunlit sky gradient
          lum = 235 - Math.max(0, 1 - (ny + 1) * 0.65) * 75;
          // Sun disc
          const sunDist = Math.hypot(nx - 0.32, ny + 0.42);
          if (sunDist < 0.22) lum = 252;
          else if (sunDist < 0.36) lum = Math.min(250, lum + (0.36 - sunDist) * 180);

          // Back mountain ridge
          const ridge1 = 0.08 - Math.abs(nx + 0.15) * 0.85 + Math.sin(nx * 6) * 0.06;
          if (ny > -ridge1) {
            lum = 128 + (nx + 0.15 > 0 ? 22 : -22) + (ny + ridge1) * 40;
          }
          // Front dramatic peak
          const ridge2 = 0.32 - Math.abs(nx - 0.18) * 1.15;
          if (ny > -ridge2) {
            lum = nx > 0.18 ? 72 + (ny + ridge2) * 35 : 32 + (ny + ridge2) * 28;
          }
          // Reflective lake at bottom
          if (ny > 0.34) {
            const ripple = Math.sin(ny * 55 + nx * 12) * 24;
            lum = 110 + (ny - 0.34) * 140 + ripple;
          }
          // Outer badge ring
          if (r > 0.91 && r < 0.98) lum = 22;
          if (r > 0.85 && r < 0.88) lum = 55;
        }
      } else if (variant === 'compass') {
        if (r < 1.0) {
          lum = 232 - r * 35;
          // 8-point compass rose shading
          const sector = ((ang + Math.PI * 2) % (Math.PI / 2)) / (Math.PI / 2);
          const star = Math.abs(Math.cos(ang * 2)) + Math.abs(Math.sin(ang * 2));
          const starDist = r / Math.max(0.25, 1.35 - 0.55 * star);
          if (starDist < 0.85) {
            lum = sector < 0.5 ? 36 + r * 65 : 195 - r * 45;
          }
          if (r > 0.88 && r < 0.96) lum = 26;
          if (r > 0.78 && r < 0.81) lum = 60;
          if (r < 0.12) lum = 240;
          if (r < 0.07) lum = 28;
        }
      } else {
        // Sawblade / Workshop Gear Emblem
        const teeth = Math.sin(ang * 24);
        const outerEdge = 0.9 + teeth * 0.08;
        if (r < outerEdge) {
          lum = 195 - r * 85 + Math.sin(r * 28) * 18;
          // Gullet ring
          if (r > 0.72 && r < 0.8) lum = 48;
          // Spokes / relief holes
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3;
            const hx = Math.cos(a) * 0.48;
            const hy = Math.sin(a) * 0.48;
            if (Math.hypot(nx - hx, ny - hy) < 0.14) lum = 246;
          }
          if (r < 0.18) lum = 248;
          if (r >= 0.18 && r < 0.25) lum = 36;
        }
      }

      const v = clampByte(lum);
      rgba[o] = v;
      rgba[o + 1] = v;
      rgba[o + 2] = v;
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}

// ============================================================
// 2. ATOMM CRAFT PROJECT WIZARDS (Parametric 1:1 mm SVG/DXF)
// ============================================================

function regularPolygonPoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  sides: number,
  rotOffset = 0
): VectorPoint[] {
  const pts: VectorPoint[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rotOffset + (i * Math.PI * 2) / sides;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

function roundedBoxPoints(x: number, y: number, w: number, h: number, r: number): VectorPoint[] {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2 - 0.1));
  if (rad <= 0.1) {
    return [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
  }
  const pts: VectorPoint[] = [];
  const segs = 8;
  const corners = [
    { cx: x + w - rad, cy: y + rad, s: -Math.PI / 2, e: 0 },
    { cx: x + w - rad, cy: y + h - rad, s: 0, e: Math.PI / 2 },
    { cx: x + rad, cy: y + h - rad, s: Math.PI / 2, e: Math.PI },
    { cx: x + rad, cy: y + rad, s: Math.PI, e: 1.5 * Math.PI },
  ];
  for (const c of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = c.s + ((c.e - c.s) * i) / segs;
      pts.push({ x: c.cx + Math.cos(a) * rad, y: c.cy + Math.sin(a) * rad });
    }
  }
  return pts;
}

export function generateCraftWizardDrawing(cfg: CraftWizardConfig): VectorDrawing2D {
  const W = Math.max(25, Math.min(450, cfg.widthMm));
  const H = Math.max(18, Math.min(350, cfg.heightMm));
  const T = Math.max(1.5, Math.min(18, cfg.thicknessMm));
  const burn = Math.max(0, Math.min(0.5, cfg.burnMm));
  const entities: VectorEntity[] = [];
  const panels: BoxPanelSummary[] = [];
  const margin = 6;
  const gap = 6;
  const title = (cfg.titleText || 'BENCHCRAFT').trim().slice(0, 32);
  const sub = (cfg.subtitleText || '').trim().slice(0, 36);

  if (cfg.wizardType === 'keychain_tag') {
    const qty = Math.max(1, Math.min(12, Math.round(cfg.quantity)));
    const cols = Math.min(qty, 4);
    for (let i = 0; i < qty; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = margin + col * (W + gap);
      const y = margin + row * (H + gap);

      if (cfg.shapeStyle === 'hexagon') {
        entities.push({
          kind: 'polyline',
          layer: 'cut',
          closed: true,
          points: regularPolygonPoints(x + W / 2, y + H / 2, W / 2, H / 2, 6, 0),
        });
        entities.push({
          kind: 'polyline',
          layer: 'score',
          closed: true,
          points: regularPolygonPoints(x + W / 2, y + H / 2, W / 2 - 3, H / 2 - 3, 6, 0),
        });
      } else if (cfg.shapeStyle === 'circle') {
        const r = Math.min(W, H) / 2;
        entities.push({ kind: 'circle', layer: 'cut', cx: x + r, cy: y + r, r });
        entities.push({ kind: 'circle', layer: 'score', cx: x + r, cy: y + r, r: Math.max(3, r - 3) });
      } else {
        const rad = cfg.shapeStyle === 'capsule' ? Math.min(W, H) / 2 - 0.2 : Math.min(W, H) * 0.22;
        entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: roundedBoxPoints(x, y, W, H, rad) });
        entities.push({
          kind: 'polyline',
          layer: 'score',
          closed: true,
          points: roundedBoxPoints(x + 2.5, y + 2.5, W - 5, H - 5, Math.max(1, rad - 2.5)),
        });
      }

      // Keyring hole on left side
      const holeR = Math.max(1.2, cfg.holeDiameterMm / 2);
      const holeCx = cfg.shapeStyle === 'circle' ? x + Math.min(W, H) / 2 : x + Math.max(holeR + 4, H * 0.22);
      const holeCy = cfg.shapeStyle === 'circle' ? y + holeR + 4 : y + H / 2;
      entities.push({ kind: 'circle', layer: 'cut', cx: holeCx, cy: holeCy, r: holeR });

      const textCx = cfg.shapeStyle === 'circle' ? x + Math.min(W, H) / 2 : x + W * 0.56;
      const textCy = sub ? y + H * 0.44 : y + H * 0.54;
      entities.push({
        kind: 'text',
        layer: 'engrave',
        x: textCx,
        y: textCy,
        text: title,
        fontSizeMm: Math.min(H * 0.28, (W * 0.72) / Math.max(4, title.length * 0.68)),
        anchor: 'middle',
      });
      if (sub) {
        entities.push({
          kind: 'text',
          layer: 'engrave',
          x: textCx,
          y: y + H * 0.7,
          text: sub,
          fontSizeMm: Math.min(H * 0.16, (W * 0.68) / Math.max(5, sub.length * 0.65)),
          anchor: 'middle',
        });
      }
      panels.push({ id: `tag-${i + 1}`, name: `Keychain Tag #${i + 1}`, widthMm: W, heightMm: H, x, y, qty: 1 });
    }
  } else if (cfg.wizardType === 'name_plaque') {
    // Sign body + integrated stand base (with kerf-matched press-fit slot!) OR cake-topper stake stem
    const x = margin;
    const y = margin;
    const tabW = Math.min(W * 0.42, 60);
    const tabH = T + 0.5;

    if (cfg.mountStyle === 'cake_stem') {
      const stemW = 10;
      const stemH = 55;
      const stemX = x + W / 2 - stemW / 2;
      const pts: VectorPoint[] = [
        { x, y: y + 8 },
        { x: x + 8, y },
        { x: x + W - 8, y },
        { x: x + W, y: y + 8 },
        { x: x + W, y: y + H - 8 },
        { x: x + W - 8, y: y + H },
        { x: stemX + stemW, y: y + H },
        { x: stemX + stemW, y: y + H + stemH - 8 },
        { x: x + W / 2, y: y + H + stemH },
        { x: stemX, y: y + H + stemH - 8 },
        { x: stemX, y: y + H },
        { x: x + 8, y: y + H },
        { x, y: y + H - 8 },
      ];
      entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: pts });
      panels.push({ id: 'topper-body', name: 'Cake Topper Sign', widthMm: W, heightMm: H + stemH, x, y, qty: 1 });
    } else if (cfg.mountStyle === 'stand_base') {
      // Plaque with protruding bottom mounting tenon + separate slotted stand base below!
      const tenonX = x + (W - tabW) / 2;
      const halfBurn = burn / 2;
      const pts: VectorPoint[] = [
        { x, y: y + 7 },
        { x: x + 7, y },
        { x: x + W - 7, y },
        { x: x + W, y: y + 7 },
        { x: x + W, y: y + H },
        { x: tenonX + tabW + halfBurn, y: y + H },
        { x: tenonX + tabW + halfBurn, y: y + H + tabH },
        { x: tenonX - halfBurn, y: y + H + tabH },
        { x: tenonX - halfBurn, y: y + H },
        { x, y: y + H },
      ];
      entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: pts });
      panels.push({ id: 'plaque-face', name: 'Plaque Sign', widthMm: W, heightMm: H + tabH, x, y, qty: 1 });

      // Slotted stand base directly underneath
      const baseY = y + H + tabH + gap;
      const baseW = W + 14;
      const baseD = Math.max(32, H * 0.42);
      entities.push({
        kind: 'polyline',
        layer: 'cut',
        closed: true,
        points: roundedBoxPoints(x, baseY, baseW, baseD, 6),
      });
      const slotW = Math.max(4, tabW - burn);
      const slotH = Math.max(1.0, T - burn);
      entities.push({
        kind: 'polyline',
        layer: 'cut',
        closed: true,
        points: roundedBoxPoints(
          x + (baseW - slotW) / 2,
          baseY + (baseD - slotH) / 2,
          slotW,
          slotH,
          0
        ),
      });
      panels.push({ id: 'plaque-base', name: 'Slotted Stand Base', widthMm: baseW, heightMm: baseD, x, y: baseY, qty: 1 });
    } else {
      // Hanging wall plaque with 2 mounting holes
      entities.push({
        kind: 'polyline',
        layer: 'cut',
        closed: true,
        points: roundedBoxPoints(x, y, W, H, 8),
      });
      const hr = Math.max(1.5, cfg.holeDiameterMm / 2);
      entities.push({ kind: 'circle', layer: 'cut', cx: x + 11, cy: y + 11, r: hr });
      entities.push({ kind: 'circle', layer: 'cut', cx: x + W - 11, cy: y + 11, r: hr });
      panels.push({ id: 'wall-plaque', name: 'Wall Plaque', widthMm: W, heightMm: H, x, y, qty: 1 });
    }

    // Inner score frame + bold engraved typography
    entities.push({
      kind: 'polyline',
      layer: 'score',
      closed: true,
      points: roundedBoxPoints(x + 5, y + 5, W - 10, H - 10, 5),
    });
    entities.push({
      kind: 'text',
      layer: 'engrave',
      x: x + W / 2,
      y: sub ? y + H * 0.46 : y + H * 0.56,
      text: title,
      fontSizeMm: Math.min(H * 0.34, (W * 0.82) / Math.max(4, title.length * 0.65)),
      anchor: 'middle',
    });
    if (sub) {
      entities.push({
        kind: 'text',
        layer: 'engrave',
        x: x + W / 2,
        y: y + H * 0.74,
        text: sub,
        fontSizeMm: Math.min(H * 0.16, (W * 0.76) / Math.max(5, sub.length * 0.62)),
        anchor: 'middle',
      });
    }
  } else if (cfg.wizardType === 'layered_coaster') {
    // 2-Layer Geometric Mandala Coaster: Layer 1 (Solid Backer) + Layer 2 (Filigree Cutout Top Ring)
    const size = Math.min(W, H);
    const r = size / 2;
    const spokes = Math.max(6, Math.min(24, Math.round(cfg.patternSpokes)));
    const isHex = cfg.shapeStyle === 'hexagon';

    // Layer 1: Solid engraved backer
    const x1 = margin;
    const y1 = margin;
    const c1x = x1 + r;
    const c1y = y1 + r;
    if (isHex) {
      entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: regularPolygonPoints(c1x, c1y, r, r, 6, Math.PI / 6) });
    } else {
      entities.push({ kind: 'circle', layer: 'cut', cx: c1x, cy: c1y, r });
    }
    entities.push({ kind: 'circle', layer: 'score', cx: c1x, cy: c1y, r: r * 0.84 });
    entities.push({
      kind: 'text',
      layer: 'engrave',
      x: c1x,
      y: sub ? c1y - 2 : c1y + 3,
      text: title,
      fontSizeMm: Math.min(size * 0.12, (size * 0.62) / Math.max(4, title.length * 0.65)),
      anchor: 'middle',
    });
    if (sub) {
      entities.push({
        kind: 'text',
        layer: 'engrave',
        x: c1x,
        y: c1y + size * 0.14,
        text: sub,
        fontSizeMm: Math.min(size * 0.075, (size * 0.56) / Math.max(6, sub.length * 0.62)),
        anchor: 'middle',
      });
    }
    panels.push({ id: 'coaster-base', name: 'Coaster Base Layer (Solid)', widthMm: size, heightMm: size, x: x1, y: y1, qty: Math.max(1, Math.round(cfg.quantity)) });

    // Layer 2: Top Cutout Filigree Ring (glue on top of contrasting wood backer!)
    const x2 = x1 + size + gap;
    const y2 = margin;
    const c2x = x2 + r;
    const c2y = y2 + r;
    if (isHex) {
      entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: regularPolygonPoints(c2x, c2y, r, r, 6, Math.PI / 6) });
    } else {
      entities.push({ kind: 'circle', layer: 'cut', cx: c2x, cy: c2y, r });
    }
    // Center medallion cutout
    entities.push({ kind: 'circle', layer: 'cut', cx: c2x, cy: c2y, r: r * 0.36 });
    // Radial petal / diamond cutouts around the ring
    const innerR = r * 0.44;
    const midR = r * 0.63;
    const outerR = r * 0.82;
    const halfAng = (Math.PI / spokes) * 0.64;
    for (let i = 0; i < spokes; i++) {
      const a = (i * Math.PI * 2) / spokes;
      const petal: VectorPoint[] = [
        { x: c2x + Math.cos(a) * innerR, y: c2y + Math.sin(a) * innerR },
        { x: c2x + Math.cos(a + halfAng) * midR, y: c2y + Math.sin(a + halfAng) * midR },
        { x: c2x + Math.cos(a) * outerR, y: c2y + Math.sin(a) * outerR },
        { x: c2x + Math.cos(a - halfAng) * midR, y: c2y + Math.sin(a - halfAng) * midR },
      ];
      entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: petal });
    }
    panels.push({ id: 'coaster-top', name: 'Coaster Top Filigree Layer', widthMm: size, heightMm: size, x: x2, y: y2, qty: Math.max(1, Math.round(cfg.quantity)) });
  } else {
    // Workshop Drawer / Bin Label with mounting holes
    const qty = Math.max(1, Math.min(12, Math.round(cfg.quantity)));
    const cols = Math.min(qty, 3);
    for (let i = 0; i < qty; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = margin + col * (W + gap);
      const y = margin + row * (H + gap);
      entities.push({ kind: 'polyline', layer: 'cut', closed: true, points: roundedBoxPoints(x, y, W, H, 4) });
      entities.push({ kind: 'polyline', layer: 'score', closed: true, points: roundedBoxPoints(x + 2.5, y + 2.5, W - 5, H - 5, 2.5) });
      const hr = Math.max(1.3, cfg.holeDiameterMm / 2);
      entities.push({ kind: 'circle', layer: 'cut', cx: x + 7.5, cy: y + H / 2, r: hr });
      entities.push({ kind: 'circle', layer: 'cut', cx: x + W - 7.5, cy: y + H / 2, r: hr });
      entities.push({
        kind: 'text',
        layer: 'engrave',
        x: x + W / 2,
        y: sub ? y + H * 0.44 : y + H * 0.56,
        text: title,
        fontSizeMm: Math.min(H * 0.34, (W * 0.68) / Math.max(4, title.length * 0.65)),
        anchor: 'middle',
      });
      if (sub) {
        entities.push({
          kind: 'text',
          layer: 'engrave',
          x: x + W / 2,
          y: y + H * 0.74,
          text: sub,
          fontSizeMm: Math.min(H * 0.18, (W * 0.64) / Math.max(5, sub.length * 0.62)),
          anchor: 'middle',
        });
      }
      panels.push({ id: `label-${i + 1}`, name: `Shop Bin Label #${i + 1}`, widthMm: W, heightMm: H, x, y, qty: 1 });
    }
  }

  let maxX = 20;
  let maxY = 20;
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

  const metrics = computeDrawingMetrics(entities, T);
  const wizardTitles: Record<CraftWizardConfig['wizardType'], string> = {
    keychain_tag: `Custom Keychain / Luggage Tag Set (${W}×${H} mm)`,
    name_plaque: `Custom Laser Sign / Plaque (${W}×${H} mm)`,
    layered_coaster: `2-Layer Mandala Coaster Pair (${Math.min(W, H)} mm)`,
    shop_label: `Workshop Drawer / Bin Label Set (${W}×${H} mm)`,
  };

  return {
    title: wizardTitles[cfg.wizardType],
    subtitle: `1:1 mm laser-ready SVG & DXF • Red = Cut • Blue = Score • Teal = Engrave`,
    widthMm: Math.ceil(maxX + margin),
    heightMm: Math.ceil(maxY + margin),
    entities,
    panels,
    ...metrics,
    notes: [
      `Imports at exact physical 1:1 millimeter scale into LightBurn, xTool Creative Space / Atomm, and Glowforge.`,
      `Tip: In LightBurn, set Teal layer to "Fill" (Engrave), Blue to "Line" (Low-Power Score), and Red to "Line" (Through Cut) last.`,
    ],
  };
}

// ============================================================
// 3. TESTED LASER MATERIAL SETTINGS DATABASE (Diode / CO2 / Fiber)
// ============================================================

export const LASER_MATERIAL_SETTINGS: LaserMaterialSetting[] = [
  // 10W Diode (e.g. Creality Falcon 10W, xTool D1 10W)
  { id: 'd10-birch3-cut', machineClass: '10W Diode', material: 'Baltic Birch Plywood', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 220, speedMmSec: 3.7, powerPct: 90, passes: 2, airAssist: true, notes: 'Keep air assist on high; mask top with painter’s tape for clean edges.' },
  { id: 'd10-birch3-eng', machineClass: '10W Diode', material: 'Baltic Birch Plywood', thicknessLabel: '3 mm (1/8")', operation: 'Engrave', speedMmMin: 3600, speedMmSec: 60, powerPct: 35, passes: 1, airAssist: false, notes: 'Atkinson dithering at 254 DPI for clean photo engraving without soot.' },
  { id: 'd10-bass3-cut', machineClass: '10W Diode', material: 'Basswood Sheet', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 300, speedMmSec: 5.0, powerPct: 85, passes: 1, airAssist: true, notes: 'Cuts cleaner and faster than birch; ideal for layered craft coasters.' },
  { id: 'd10-slate-eng', machineClass: '10W Diode', material: 'Black Slate Coaster', thicknessLabel: '5 mm', operation: 'Engrave', speedMmMin: 3000, speedMmSec: 50, powerPct: 40, passes: 1, airAssist: false, notes: 'Invert image first! Optional thin clear matte acrylic spray before lasing boosts contrast.' },
  { id: 'd10-leather-cut', machineClass: '10W Diode', material: 'Veg-Tan Leather', thicknessLabel: '2.5 mm', operation: 'Cut', speedMmMin: 360, speedMmSec: 6.0, powerPct: 80, passes: 2, airAssist: true, notes: 'Vegetable-tanned ONLY (never chrome-tanned). Use strong exhaust.' },
  { id: 'd10-anod-eng', machineClass: '10W Diode', material: 'Black Anodized Aluminum', thicknessLabel: '1–2 mm', operation: 'Engrave', speedMmMin: 2400, speedMmSec: 40, powerPct: 85, passes: 1, airAssist: false, notes: 'Vaporizes anodized coating to reveal crisp bright silver metal.' },

  // 20W Diode (e.g. Creality Falcon2 22W, xTool S1 20W)
  { id: 'd20-birch3-cut', machineClass: '20W Diode', material: 'Baltic Birch Plywood', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 420, speedMmSec: 7.0, powerPct: 90, passes: 1, airAssist: true, notes: 'Single-pass clean cut; typical burn kerf ~0.12–0.15 mm.' },
  { id: 'd20-birch6-cut', machineClass: '20W Diode', material: 'Baltic Birch Plywood', thicknessLabel: '6 mm (1/4")', operation: 'Cut', speedMmMin: 240, speedMmSec: 4.0, powerPct: 95, passes: 2, airAssist: true, notes: 'Drop focus Z by 2mm on pass 2 for crisp vertical finger joints.' },
  { id: 'd20-walnut3-cut', machineClass: '20W Diode', material: 'Solid Black Walnut', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 360, speedMmSec: 6.0, powerPct: 90, passes: 1, airAssist: true, notes: 'Dense hardwood; wipe cut edges with mineral spirits to remove dark char.' },
  { id: 'd20-acrylic3-cut', machineClass: '20W Diode', material: 'Opaque Black Cast Acrylic', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 240, speedMmSec: 4.0, powerPct: 90, passes: 1, airAssist: true, notes: 'Blue 455nm diodes cut dark opaque acrylics only — clear acrylic passes blue light straight through.' },
  { id: 'd20-slate-eng', machineClass: '20W Diode', material: 'Black Slate Coaster', thicknessLabel: '5 mm', operation: 'Engrave', speedMmMin: 4800, speedMmSec: 80, powerPct: 30, passes: 1, airAssist: false, notes: 'Lower power prevents melting slate into glass; sharp silver-white contrast.' },
  { id: 'd20-birch-score', machineClass: '20W Diode', material: 'Baltic Birch Plywood', thicknessLabel: '3 mm (1/8")', operation: 'Score', speedMmMin: 2400, speedMmSec: 40, powerPct: 25, passes: 1, airAssist: true, notes: 'Crisp decorative border lines and alignment marks.' },

  // 40W Diode (e.g. Creality Falcon2 40W, xTool S1 40W)
  { id: 'd40-birch3-cut', machineClass: '40W Diode', material: 'Baltic Birch Plywood', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 780, speedMmSec: 13.0, powerPct: 85, passes: 1, airAssist: true, notes: 'Fast production cutting; check burn comb (~0.16–0.20 mm wider beam spot).' },
  { id: 'd40-birch6-cut', machineClass: '40W Diode', material: 'Baltic Birch Plywood', thicknessLabel: '6 mm (1/4")', operation: 'Cut', speedMmMin: 360, speedMmSec: 6.0, powerPct: 95, passes: 1, airAssist: true, notes: 'Single-pass 1/4" birch boxes and cabinet organizer dividers.' },
  { id: 'd40-maple6-cut', machineClass: '40W Diode', material: 'Hard Maple Hardwood', thicknessLabel: '6 mm (1/4")', operation: 'Cut', speedMmMin: 300, speedMmSec: 5.0, powerPct: 95, passes: 2, airAssist: true, notes: 'High air assist prevents resin scorching on dense maple.' },
  { id: 'd40-cardboard-cut', machineClass: '40W Diode', material: 'Corrugated Cardboard (Prototyping)', thicknessLabel: '4 mm', operation: 'Cut', speedMmMin: 1800, speedMmSec: 30.0, powerPct: 28, passes: 1, airAssist: true, notes: 'NEVER leave unattended! Great for rapid fit-checking Boxes.py assemblies.' },

  // 40W CO2 (e.g. K40 / Glowforge Basic / xTool P2 low)
  { id: 'c40-birch3-cut', machineClass: '40W CO2', material: 'Baltic Birch Plywood', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 900, speedMmSec: 15.0, powerPct: 75, passes: 1, airAssist: true, notes: 'Clean straw-gold edges; typical kerf burn ~0.12 mm.' },
  { id: 'c40-acrylic-clear-cut', machineClass: '40W CO2', material: 'Clear Cast Acrylic', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 720, speedMmSec: 12.0, powerPct: 80, passes: 1, airAssist: true, notes: '10.6µm CO2 produces flame-polished crystal clear edges on cast acrylic!' },
  { id: 'c40-acrylic-clear-eng', machineClass: '40W CO2', material: 'Clear Cast Acrylic', thicknessLabel: '3 mm (1/8")', operation: 'Engrave', speedMmMin: 15000, speedMmSec: 250, powerPct: 24, passes: 1, airAssist: false, notes: 'Cast acrylic engraves frosty white (extruded turns clear/melty).' },

  // 60W+ CO2 (e.g. OMTech 60W/80W, xTool P2 55W)
  { id: 'c60-birch6-cut', machineClass: '60W+ CO2', material: 'Baltic Birch Plywood', thicknessLabel: '6 mm (1/4")', operation: 'Cut', speedMmMin: 660, speedMmSec: 11.0, powerPct: 80, passes: 1, airAssist: true, notes: 'Single-pass 1/4" structural boxes and shop fixtures.' },
  { id: 'c60-acrylic6-cut', machineClass: '60W+ CO2', material: 'Clear / Colored Cast Acrylic', thicknessLabel: '6 mm (1/4")', operation: 'Cut', speedMmMin: 480, speedMmSec: 8.0, powerPct: 85, passes: 1, airAssist: true, notes: 'Reduce air assist slightly on acrylic for ultra-gloss edges.' },
  { id: 'c60-mdf3-cut', machineClass: '60W+ CO2', material: 'Draftboard / MDF', thicknessLabel: '3 mm (1/8")', operation: 'Cut', speedMmMin: 1080, speedMmSec: 18.0, powerPct: 75, passes: 1, airAssist: true, notes: 'Glue-heavy material — clean laser lens frequently after MDF batches.' },

  // 20W Fiber / IR (Metal & Plastics Marking)
  { id: 'f20-brass-eng', machineClass: '20W Fiber', material: 'Solid Brass Coin / Tag', thicknessLabel: '2 mm', operation: 'Engrave', speedMmMin: 36000, speedMmSec: 600, powerPct: 85, passes: 15, airAssist: false, notes: '35 kHz, 0.03mm line interval + 1 clean pass at 1200 mm/s for bright gold relief.' },
  { id: 'f20-steel-mark', machineClass: '20W Fiber', material: 'Stainless Steel Tool Tag', thicknessLabel: '1.5 mm', operation: 'Engrave', speedMmMin: 24000, speedMmSec: 400, powerPct: 75, passes: 1, airAssist: false, notes: 'Crisp dark annealed permanent mark; no marking spray needed.' },
];

export const NEVER_LASER_MATERIALS: Array<{ material: string; hazard: string }> = [
  { material: 'PVC / Vinyl / Pleather / Faux Leather', hazard: 'Releases lethal chlorine gas + hydrochloric acid that destroys optics and lungs.' },
  { material: 'Polycarbonate (Lexan)', hazard: 'Catches fire easily, absorbs IR poorly, discolors brown, emits toxic fumes.' },
  { material: 'ABS Plastic', hazard: 'Releases hydrogen cyanide gas and melts into flaming goo.' },
  { material: 'Fiberglass / FR4 PCB / Carbon Fiber', hazard: 'Vaporizes toxic epoxy resin and airborne glass/carbon shards.' },
  { material: 'Chrome-Tanned Leather', hazard: 'Emits toxic hexavalent chromium fumes — use Veg-Tan Leather only.' },
];
