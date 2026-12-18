// ============================================================
// BenchCraft Cut & Laser Studio — Core Types, Units & Presets
// Combines CutWize, optiCutter, CutOptim, Atomm & Boxes.py
// ============================================================

export type UnitMode = 'in' | 'mm';

export const MM_PER_INCH = 25.4;

export type StudioTab =
  | 'sheet2d'
  | 'linear1d'
  | 'boxespy'
  | 'atomm'
  | 'inventory';

// ---- Unit Conversion & Tape-Measure Formatting ----

export function mmToUnit(mm: number, unit: UnitMode): number {
  return unit === 'in' ? mm / MM_PER_INCH : mm;
}

export function unitToMm(val: number, unit: UnitMode): number {
  return unit === 'in' ? val * MM_PER_INCH : val;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/** Format millimeters as a clean shop tape-measure fractional inch string (nearest 1/16") */
export function mmToFractionInch(mm: number, precision = 16): string {
  const inches = mm / MM_PER_INCH;
  const sign = inches < 0 ? '-' : '';
  const absIn = Math.abs(inches);
  let whole = Math.floor(absIn);
  let num = Math.round((absIn - whole) * precision);
  if (num === precision) {
    whole += 1;
    num = 0;
  }
  if (num === 0) return `${sign}${whole}"`;
  const d = gcd(num, precision);
  const rn = num / d;
  const rd = precision / d;
  return whole > 0 ? `${sign}${whole} ${rn}/${rd}"` : `${sign}${rn}/${rd}"`;
}

/** Format millimeters in either fractional/decimal inches or clean mm */
export function formatDim(mm: number, unit: UnitMode, compact = false): string {
  if (!Number.isFinite(mm)) return '0';
  if (unit === 'mm') {
    const rounded = Math.round(mm * 10) / 10;
    return compact ? `${rounded}` : `${rounded} mm`;
  }
  // If value is very small (kerf like 0.12mm or 3.175mm), show decimal or 1/32"
  const inches = mm / MM_PER_INCH;
  if (Math.abs(inches) < 0.2 && Math.abs(inches) > 0.0001) {
    const dec = Number(inches.toFixed(3));
    return compact ? `${dec}"` : `${dec}"`;
  }
  return mmToFractionInch(mm, 16);
}

/** Format numeric value for editable text input */
export function formatInputDim(mm: number, unit: UnitMode): string {
  if (!Number.isFinite(mm)) return '0';
  if (unit === 'mm') return String(Math.round(mm * 100) / 100);
  const inches = mm / MM_PER_INCH;
  return String(Math.round(inches * 1000) / 1000);
}

/** Parse user length input supporting fractions like "24 3/4", "3/8", "18.5", or "600mm" */
export function parseLengthInput(raw: string, unit: UnitMode): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;

  let effectiveUnit = unit;
  let cleaned = s;
  if (cleaned.endsWith('mm')) {
    effectiveUnit = 'mm';
    cleaned = cleaned.slice(0, -2).trim();
  } else if (cleaned.endsWith('cm')) {
    const v = Number(cleaned.slice(0, -2).trim());
    return Number.isFinite(v) && v >= 0 ? v * 10 : null;
  } else if (cleaned.endsWith('ft') || cleaned.endsWith("'")) {
    const stripped = cleaned.replace(/(ft|')$/, '').trim();
    const v = Number(stripped);
    return Number.isFinite(v) && v >= 0 ? v * 12 * MM_PER_INCH : null;
  } else if (cleaned.endsWith('in') || cleaned.endsWith('"')) {
    effectiveUnit = 'in';
    cleaned = cleaned.replace(/(in|")$/, '').trim();
  }

  // Match mixed fraction: "24 3/4" or "24-3/4"
  const mixedMatch = cleaned.match(/^(\d+(?:\.\d+)?)\s*[\s-]\s*(\d+)\s*\/\s*(\d+)$/);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (den > 0) {
      return unitToMm(whole + num / den, effectiveUnit);
    }
    return null;
  }

  // Match pure fraction: "3/4"
  const fracMatch = cleaned.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (den > 0) {
      return unitToMm(num / den, effectiveUnit);
    }
    return null;
  }

  const val = Number(cleaned);
  if (!Number.isFinite(val) || val < 0) return null;
  return unitToMm(val, effectiveUnit);
}

export function formatArea(areaMm2: number, unit: UnitMode): string {
  if (unit === 'in') {
    const sqFt = areaMm2 / (MM_PER_INCH * MM_PER_INCH * 144);
    return `${sqFt.toFixed(2)} sq ft`;
  }
  const sqM = areaMm2 / 1_000_000;
  return `${sqM.toFixed(2)} m²`;
}

export function formatLinearTotal(mm: number, unit: UnitMode): string {
  if (unit === 'in') {
    const ft = mm / (MM_PER_INCH * 12);
    return `${ft.toFixed(1)} ft (${(mm / MM_PER_INCH).toFixed(0)}")`;
  }
  return `${(mm / 1000).toFixed(2)} m (${Math.round(mm)} mm)`;
}

// ============================================================
// 2D SHEET OPTIMIZER (CutWize + optiCutter + CutOptim)
// ============================================================

export interface EdgeBandingFlags {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

export interface SheetPart {
  id: string;
  label: string;
  lengthMm: number; // X axis (along grain when grainLocked = true)
  widthMm: number;  // Y axis (across grain)
  qty: number;
  material: string;
  grainLocked: boolean;
  edgeBanding: EdgeBandingFlags;
  color: string;
}

export interface StockSheet {
  id: string;
  name: string;
  lengthMm: number; // X axis (grain direction)
  widthMm: number;  // Y axis
  thicknessMm: number;
  material: string;
  qty: number; // 0 or >= 999 treated as unlimited when !isOffcut, or explicit stock count
  unlimited?: boolean;
  isOffcut?: boolean;
  costPerSheet: number;
}

export interface SheetCutSettings {
  kerfMm: number;
  trimMarginMm: number;
  guillotineOrientation: 'auto' | 'rip_first' | 'crosscut_first';
  useOffcutsFirst: boolean;
  minOffcutLengthMm: number;
  minOffcutWidthMm: number;
  edgeBandingOveragePct: number;
}

export interface PlacedSheetPart {
  instanceId: string;
  partId: string;
  label: string;
  material: string;
  x: number;
  y: number;
  w: number; // rendered width along sheet X (length)
  h: number; // rendered height along sheet Y (width)
  rotated: boolean;
  grainLocked: boolean;
  edgeBanding: EdgeBandingFlags;
  color: string;
  nominalLengthMm: number;
  nominalWidthMm: number;
}

export interface GuillotineCutStep {
  stepNumber: number;
  axis: 'rip' | 'crosscut' | 'trim';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cutLengthMm: number;
  fenceSettingMm: number;
  description: string;
}

export interface ReusableOffcut2D {
  id: string;
  sheetIndex: number;
  material: string;
  thicknessMm: number;
  x: number;
  y: number;
  lengthMm: number;
  widthMm: number;
  areaMm2: number;
}

export interface SheetLayout {
  sheetIndex: number;
  stockId: string;
  stockName: string;
  material: string;
  thicknessMm: number;
  lengthMm: number;
  widthMm: number;
  isOffcut: boolean;
  cost: number;
  placements: PlacedSheetPart[];
  cutSteps: GuillotineCutStep[];
  reusableOffcuts: ReusableOffcut2D[];
  usedAreaMm2: number;
  reusableOffcutAreaMm2: number;
  scrapAreaMm2: number;
  yieldPct: number;
  netWastePct: number; // excluding reusable offcuts
  grossWastePct: number; // everything not part
  totalCutLengthMm: number;
}

export interface UnplacedPart {
  partId: string;
  label: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  count: number;
  reason: string;
}

export interface SheetShoppingLine {
  stockId: string;
  stockName: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  isOffcut: boolean;
  qtyUsed: number;
  unitCost: number;
  subtotal: number;
}

export interface SheetPlanResult {
  layouts: SheetLayout[];
  unplaced: UnplacedPart[];
  shoppingList: SheetShoppingLine[];
  totalSheetsUsed: number;
  offcutsReusedCount: number;
  newSheetsToBuyCount: number;
  totalPartsRequested: number;
  totalPartsPlaced: number;
  totalPartAreaMm2: number;
  totalStockAreaMm2: number;
  totalReusableOffcutAreaMm2: number;
  overallYieldPct: number;
  overallWastePct: number;
  effectiveWasteExcludingOffcutsPct: number;
  totalCutLengthMm: number;
  totalEdgeBandingMm: number;
  totalEdgeBandingWithOverageMm: number;
  totalMaterialCost: number;
  reusableOffcuts: ReusableOffcut2D[];
  winningStrategy: string;
}

export interface SheetSizeComparisonRow {
  presetId: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  costPerSheet: number;
  sheetsNeeded: number;
  totalCost: number;
  yieldPct: number;
  wastePct: number;
  unplacedCount: number;
  reusableOffcutsCount: number;
  isBestCost: boolean;
  isBestYield: boolean;
}

// ============================================================
// 1D LINEAR OPTIMIZER (optiCutter + CutWize + CutOptim)
// ============================================================

export interface LinearPart {
  id: string;
  label: string;
  lengthMm: number;
  qty: number;
  material: string;
  color: string;
}

export interface LinearStock {
  id: string;
  name: string;
  lengthMm: number;
  material: string;
  qty: number;
  unlimited?: boolean;
  isOffcut?: boolean;
  costPerPiece: number;
}

export interface LinearCutSettings {
  kerfMm: number;
  endTrimMm: number;
  useOffcutsFirst: boolean;
  minOffcutLengthMm: number;
}

export interface PlacedLinearCut {
  instanceId: string;
  partId: string;
  label: string;
  startMm: number;
  lengthMm: number;
  color: string;
}

export interface LinearBarPlan {
  barIndex: number;
  stockId: string;
  stockName: string;
  material: string;
  stockLengthMm: number;
  isOffcut: boolean;
  cost: number;
  cuts: PlacedLinearCut[];
  usedLengthMm: number;
  kerfLossMm: number;
  remainderMm: number;
  isReusableDrop: boolean;
  yieldPct: number;
}

export interface LinearUnplacedPart {
  partId: string;
  label: string;
  material: string;
  lengthMm: number;
  count: number;
  reason: string;
}

export interface LinearShoppingLine {
  stockId: string;
  stockName: string;
  material: string;
  lengthMm: number;
  isOffcut: boolean;
  qtyUsed: number;
  unitCost: number;
  subtotal: number;
}

export interface LinearPlanResult {
  bars: LinearBarPlan[];
  unplaced: LinearUnplacedPart[];
  shoppingList: LinearShoppingLine[];
  totalBarsUsed: number;
  offcutsReusedCount: number;
  newBarsToBuyCount: number;
  totalPartsRequested: number;
  totalPartsPlaced: number;
  totalUsedLengthMm: number;
  totalStockLengthMm: number;
  overallYieldPct: number;
  overallWastePct: number;
  totalCost: number;
  reusableDrops: Array<{
    id: string;
    material: string;
    lengthMm: number;
    fromBarIndex: number;
  }>;
}

// ============================================================
// SHOP OFFCUT INVENTORY (CutWize Persistent Rack)
// ============================================================

export interface ShopOffcut2D {
  id: string;
  label: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  qty: number;
  active: boolean;
  addedAt: string;
}

export interface ShopOffcut1D {
  id: string;
  label: string;
  material: string;
  lengthMm: number;
  qty: number;
  active: boolean;
  addedAt: string;
}

// ============================================================
// BOXES.PY PARAMETRIC LASER BOX ENGINE
// ============================================================

export type BoxType =
  | 'closed_box'
  | 'open_box'
  | 'sliding_lid'
  | 'compartment_tray'
  | 'living_hinge_box'
  | 'burn_test_comb';

export interface BoxConfig {
  boxType: BoxType;
  innerWidthMm: number;
  innerDepthMm: number;
  innerHeightMm: number;
  thicknessMm: number;
  burnMm: number; // laser kerf width (typically 0.10 - 0.20mm)
  fingerWidthFactor: number; // multiple of thickness (default 2.5)
  dividersX: number; // compartments along X (1..6) for compartment_tray
  dividersY: number; // compartments along Y (1..6) for compartment_tray
  hingeRadiusMm: number; // corner bend radius for living_hinge_box
  hingeSpacingMm: number; // kerf slit column spacing for living hinge
  hingeBridgeMm: number; // uncut wood bridge width in living hinge
  panelGapMm: number; // spacing between laid-out flat panels
  includeLabels: boolean;
}

export type VectorLayer = 'cut' | 'score' | 'engrave';

export interface VectorPoint {
  x: number;
  y: number;
}

export interface VectorPolyline {
  kind: 'polyline';
  layer: VectorLayer;
  closed: boolean;
  points: VectorPoint[];
}

export interface VectorCircle {
  kind: 'circle';
  layer: VectorLayer;
  cx: number;
  cy: number;
  r: number;
}

export interface VectorText {
  kind: 'text';
  layer: VectorLayer;
  x: number;
  y: number;
  text: string;
  fontSizeMm: number;
  anchor?: 'start' | 'middle' | 'end';
}

export type VectorEntity = VectorPolyline | VectorCircle | VectorText;

export interface BoxPanelSummary {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  x: number;
  y: number;
  qty: number;
}

export interface VectorDrawing2D {
  title: string;
  subtitle: string;
  widthMm: number;
  heightMm: number;
  entities: VectorEntity[];
  panels: BoxPanelSummary[];
  totalCutLengthMm: number;
  totalScoreLengthMm: number;
  estimatedLaserMinutes: number;
  notes: string[];
}

// ============================================================
// ATOMM LASER & CRAFT LAB
// ============================================================

export type DitherAlgorithm =
  | 'atkinson'
  | 'floyd-steinberg'
  | 'stucki'
  | 'bayer'
  | 'threshold'
  | 'edge-sketch';

export type MaterialMockupId =
  | 'birch'
  | 'walnut'
  | 'slate'
  | 'anodized_black'
  | 'leather'
  | 'acrylic_clear'
  | 'raw_bw';

export interface DitherSettings {
  algorithm: DitherAlgorithm;
  brightness: number; // -100 to 100
  contrast: number;   // -100 to 100
  gamma: number;      // 0.4 to 2.5
  threshold: number;  // 0 to 255
  invert: boolean;
  outputWidthMm: number;
  dpi: number;
  mockup: MaterialMockupId;
}

export type CraftWizardType =
  | 'keychain_tag'
  | 'name_plaque'
  | 'layered_coaster'
  | 'shop_label';

export interface CraftWizardConfig {
  wizardType: CraftWizardType;
  titleText: string;
  subtitleText: string;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  burnMm: number;
  shapeStyle: 'rounded' | 'capsule' | 'hexagon' | 'circle';
  holeDiameterMm: number;
  mountStyle: 'stand_base' | 'cake_stem' | 'hanging_holes';
  patternSpokes: number;
  quantity: number;
}

export type LaserMachineClass =
  | '10W Diode'
  | '20W Diode'
  | '40W Diode'
  | '40W CO2'
  | '60W+ CO2'
  | '20W Fiber';

export interface LaserMaterialSetting {
  id: string;
  machineClass: LaserMachineClass;
  material: string;
  thicknessLabel: string;
  operation: 'Cut' | 'Score' | 'Engrave';
  speedMmMin: number;
  speedMmSec: number;
  powerPct: number;
  passes: number;
  airAssist: boolean;
  notes: string;
}

// ============================================================
// PERSISTED STUDIO DOCUMENT
// ============================================================

export interface CutStudioDocument {
  projectName: string;
  unit: UnitMode;
  sheetParts: SheetPart[];
  stockSheets: StockSheet[];
  sheetSettings: SheetCutSettings;
  linearParts: LinearPart[];
  linearStocks: LinearStock[];
  linearSettings: LinearCutSettings;
  offcuts2D: ShopOffcut2D[];
  offcuts1D: ShopOffcut1D[];
  boxConfig: BoxConfig;
  craftConfig: CraftWizardConfig;
}

// ============================================================
// PALETTE, STANDARD SHEETS & STARTER PRESETS
// ============================================================

export const PART_COLORS = [
  '#D97706', // amber
  '#0F766E', // teal
  '#2563EB', // blue
  '#7C3AED', // violet
  '#DC2626', // red
  '#059669', // emerald
  '#EA580C', // orange
  '#0284C7', // sky
  '#9333EA', // purple
  '#B45309', // walnut amber
  '#0D9488', // cyan-teal
  '#4F46E5', // indigo
];

export const SAW_KERF_PRESETS: Array<{ label: string; kerfMm: number; desc: string }> = [
  { label: 'Table Saw 1/8" (3.18 mm)', kerfMm: 3.175, desc: 'Standard 10" carbide blade' },
  { label: 'Thin-Kerf 3/32" (2.38 mm)', kerfMm: 2.38, desc: 'Thin-kerf plywood / combo blade' },
  { label: 'Track Saw (2.2 mm)', kerfMm: 2.2, desc: 'Plunge track saw blade' },
  { label: 'CNC 1/4" Endmill (6.35 mm)', kerfMm: 6.35, desc: '1/4" compression / spiral bit' },
  { label: 'CNC 1/8" Endmill (3.18 mm)', kerfMm: 3.175, desc: '1/8" downcut bit' },
  { label: 'Laser Kerf (0.2 mm)', kerfMm: 0.2, desc: 'Diode / CO2 laser kerf' },
];

export const STANDARD_SHEET_COMPARE_SIZES: Array<{
  presetId: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  defaultCost: number;
}> = [
  { presetId: '4x8', name: '4×8 ft Standard Plywood (96"×48")', lengthMm: 2438.4, widthMm: 1219.2, defaultCost: 68 },
  { presetId: '5x5', name: '5×5 ft Baltic Birch (60"×60")', lengthMm: 1524, widthMm: 1524, defaultCost: 56 },
  { presetId: '4x4', name: '4×4 ft Half Sheet (48"×48")', lengthMm: 1219.2, widthMm: 1219.2, defaultCost: 39 },
  { presetId: '2x4', name: '2×4 ft Project Panel (48"×24")', lengthMm: 1219.2, widthMm: 609.6, defaultCost: 24 },
  { presetId: 'laser24x12', name: '24"×12" Laser Bed Sheet (610×305 mm)', lengthMm: 609.6, widthMm: 304.8, defaultCost: 7.5 },
];

export function createCabinetSheetPreset(): {
  projectName: string;
  sheetParts: SheetPart[];
  stockSheets: StockSheet[];
} {
  return {
    projectName: 'Shop Plywood Base Cabinet (3/4" Baltic Birch)',
    stockSheets: [
      {
        id: 'stock-birch-4x8',
        name: '3/4" Baltic Birch 4×8 ft',
        lengthMm: 2438.4, // 96"
        widthMm: 1219.2,  // 48"
        thicknessMm: 18,
        material: '3/4" Baltic Birch',
        qty: 10,
        unlimited: true,
        costPerSheet: 72,
      },
      {
        id: 'stock-back-14',
        name: '1/4" Birch Backer 4×8 ft',
        lengthMm: 2438.4,
        widthMm: 1219.2,
        thicknessMm: 6,
        material: '1/4" Birch Ply',
        qty: 5,
        unlimited: true,
        costPerSheet: 32,
      },
    ],
    sheetParts: [
      {
        id: 'p-side',
        label: 'Cabinet Side Panel',
        lengthMm: 762, // 30"
        widthMm: 558.8, // 22"
        qty: 2,
        material: '3/4" Baltic Birch',
        grainLocked: true,
        edgeBanding: { top: false, bottom: false, left: true, right: false },
        color: PART_COLORS[0],
      },
      {
        id: 'p-bottom',
        label: 'Cabinet Bottom Deck',
        lengthMm: 876.3, // 34.5"
        widthMm: 558.8, // 22"
        qty: 1,
        material: '3/4" Baltic Birch',
        grainLocked: true,
        edgeBanding: { top: true, bottom: false, left: false, right: false },
        color: PART_COLORS[1],
      },
      {
        id: 'p-shelf',
        label: 'Adjustable Shelf',
        lengthMm: 873.1, // 34 3/8"
        widthMm: 508, // 20"
        qty: 2,
        material: '3/4" Baltic Birch',
        grainLocked: true,
        edgeBanding: { top: true, bottom: false, left: false, right: false },
        color: PART_COLORS[2],
      },
      {
        id: 'p-stretcher',
        label: 'Top Stretcher Rail',
        lengthMm: 876.3, // 34.5"
        widthMm: 101.6, // 4"
        qty: 2,
        material: '3/4" Baltic Birch',
        grainLocked: true,
        edgeBanding: { top: true, bottom: false, left: false, right: false },
        color: PART_COLORS[3],
      },
      {
        id: 'p-door',
        label: 'Cabinet Door Slab',
        lengthMm: 749.3, // 29.5"
        widthMm: 450.85, // 17.75"
        qty: 2,
        material: '3/4" Baltic Birch',
        grainLocked: true,
        edgeBanding: { top: true, bottom: true, left: true, right: true },
        color: PART_COLORS[4],
      },
      {
        id: 'p-toekick',
        label: 'Toe-Kick Plinth',
        lengthMm: 876.3, // 34.5"
        widthMm: 101.6, // 4"
        qty: 2,
        material: '3/4" Baltic Birch',
        grainLocked: false,
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        color: PART_COLORS[5],
      },
      {
        id: 'p-back',
        label: 'Cabinet Back Panel',
        lengthMm: 901.7, // 35.5"
        widthMm: 749.3, // 29.5"
        qty: 1,
        material: '1/4" Birch Ply',
        grainLocked: false,
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        color: PART_COLORS[7],
      },
    ],
  };
}

export function createWorkbenchLinearPreset(): {
  linearParts: LinearPart[];
  linearStocks: LinearStock[];
} {
  return {
    linearStocks: [
      {
        id: 'lin-2x4-8ft',
        name: '2×4 SPF Stud — 8 ft (96")',
        lengthMm: 2438.4,
        material: '2×4 SPF Lumber',
        qty: 20,
        unlimited: true,
        costPerPiece: 4.25,
      },
      {
        id: 'lin-2x4-10ft',
        name: '2×4 SPF Stud — 10 ft (120")',
        lengthMm: 3048,
        material: '2×4 SPF Lumber',
        qty: 20,
        unlimited: true,
        costPerPiece: 5.95,
      },
    ],
    linearParts: [
      { id: 'lp-leg', label: 'Bench Legs', lengthMm: 863.6, qty: 4, material: '2×4 SPF Lumber', color: PART_COLORS[0] }, // 34"
      { id: 'lp-long', label: 'Front/Back Aprons', lengthMm: 1473.2, qty: 4, material: '2×4 SPF Lumber', color: PART_COLORS[1] }, // 58"
      { id: 'lp-short', label: 'End Stretchers', lengthMm: 533.4, qty: 4, material: '2×4 SPF Lumber', color: PART_COLORS[2] }, // 21"
      { id: 'lp-joist', label: 'Top Cross Joists', lengthMm: 533.4, qty: 3, material: '2×4 SPF Lumber', color: PART_COLORS[3] }, // 21"
      { id: 'lp-shelf', label: 'Lower Shelf Cleats', lengthMm: 1422.4, qty: 2, material: '2×4 SPF Lumber', color: PART_COLORS[5] }, // 56"
    ],
  };
}

export function createStarterCutDocument(): CutStudioDocument {
  const cab = createCabinetSheetPreset();
  const bench = createWorkbenchLinearPreset();
  return {
    projectName: cab.projectName,
    unit: 'in',
    sheetParts: cab.sheetParts,
    stockSheets: cab.stockSheets,
    sheetSettings: {
      kerfMm: 3.175, // 1/8" table saw
      trimMarginMm: 6.35, // 1/4" factory edge trim
      guillotineOrientation: 'auto',
      useOffcutsFirst: true,
      minOffcutLengthMm: 304.8, // 12"
      minOffcutWidthMm: 203.2,  // 8"
      edgeBandingOveragePct: 10,
    },
    linearParts: bench.linearParts,
    linearStocks: bench.linearStocks,
    linearSettings: {
      kerfMm: 3.175,
      endTrimMm: 6.35,
      useOffcutsFirst: true,
      minOffcutLengthMm: 304.8, // 12" reusable drop
    },
    offcuts2D: [
      {
        id: 'offcut2d-starter-1',
        label: 'Shop Offcut — 3/4" Birch Drop',
        material: '3/4" Baltic Birch',
        lengthMm: 965.2, // 38"
        widthMm: 406.4,  // 16"
        thicknessMm: 18,
        qty: 1,
        active: true,
        addedAt: 'In Shop Rack',
      },
    ],
    offcuts1D: [
      {
        id: 'offcut1d-starter-1',
        label: 'Leftover 2×4 Drop (48")',
        material: '2×4 SPF Lumber',
        lengthMm: 1219.2, // 48"
        qty: 1,
        active: true,
        addedAt: 'In Lumber Rack',
      },
    ],
    boxConfig: {
      boxType: 'compartment_tray',
      innerWidthMm: 180,
      innerDepthMm: 120,
      innerHeightMm: 55,
      thicknessMm: 3.175, // 1/8" Baltic birch
      burnMm: 0.14,
      fingerWidthFactor: 2.5,
      dividersX: 3,
      dividersY: 2,
      hingeRadiusMm: 16,
      hingeSpacingMm: 2.0,
      hingeBridgeMm: 4.5,
      panelGapMm: 5,
      includeLabels: true,
    },
    craftConfig: {
      wizardType: 'layered_coaster',
      titleText: 'BENCHCRAFT',
      subtitleText: 'WORKSHOP EST. 2026',
      widthMm: 98,
      heightMm: 98,
      thicknessMm: 3.175,
      burnMm: 0.14,
      shapeStyle: 'hexagon',
      holeDiameterMm: 4.5,
      mountStyle: 'stand_base',
      patternSpokes: 12,
      quantity: 4,
    },
  };
}

// ============================================================
// BENCHCRAFT VERIFIED AFFILIATE WORKSHOP PARTNERS
// (Approved NorthSky Supply, Creality US, Qidi Tech & Amazon Associates — ZERO static $ prices on Amazon!)
// ============================================================

export interface WorkshopPartnerLink {
  id: string;
  title: string;
  partner: 'NorthSky Supply' | 'Creality US' | 'Qidi Tech' | 'Amazon';
  category: 'sheet' | 'laser' | 'lumber' | 'measure';
  url: string;
  badge: string;
  whyItFits: string;
}

export const WORKSHOP_PARTNER_LINKS: WorkshopPartnerLink[] = [
  {
    id: 'wp-ns-calipers',
    title: '6" Stainless Digital Calipers (Measure Exact Ply Thickness & Laser Burn)',
    partner: 'NorthSky Supply',
    category: 'measure',
    url: '/go/aff-northsky-digital-calipers-6in',
    badge: 'Essential for Boxes.py',
    whyItFits: 'Actual 1/8" birch varies from 2.9–3.3mm; measuring exact thickness guarantees press-fit finger joints.',
  },
  {
    id: 'wp-creality-laser',
    title: 'Creality Falcon Diode Lasers & Rotary Accessories',
    partner: 'Creality US',
    category: 'laser',
    url: '/go/aff-creality-us-printers-lasers-filament',
    badge: 'Laser Partner',
    whyItFits: 'Cut Boxes.py SVG/DXF finger-joint boxes and engrave Atomm dithered photos directly on wood & slate.',
  },
  {
    id: 'wp-ns-clamps',
    title: '12" Heavy-Duty 600 lb Bar Clamps for Cabinet & Box Glue-Ups',
    partner: 'NorthSky Supply',
    category: 'sheet',
    url: '/go/aff-northsky-12in-bar-clamp-600lb',
    badge: 'Shop Favorite',
    whyItFits: 'Keeps plywood carcasses and finger-joint panels dead-square while PVA glue sets.',
  },
  {
    id: 'wp-ns-tape',
    title: 'Painter’s Masking Tape (6-Pack) — Anti-Scorch Laser Mask & Splinter Guard',
    partner: 'NorthSky Supply',
    category: 'laser',
    url: '/go/aff-northsky-painters-tape-6pack',
    badge: 'Zero Charring Tip',
    whyItFits: 'Apply over plywood before laser cutting or crosscutting veneer ply to prevent tear-out and smoke staining.',
  },
  {
    id: 'wp-ns-levels',
    title: '9" & 24" Aluminum Box Levels for Straightedge & Cabinet Setup',
    partner: 'NorthSky Supply',
    category: 'lumber',
    url: '/go/aff-northsky-aluminum-levels-9-24',
    badge: 'Precision Layout',
    whyItFits: 'Check sheet goods flatness, table-saw fence alignment, and workbench frame squareness.',
  },
  {
    id: 'wp-ns-safety',
    title: 'Anti-Fog Workshop Safety Glasses',
    partner: 'NorthSky Supply',
    category: 'sheet',
    url: '/go/aff-northsky-safety-glasses-antifog',
    badge: 'Shop Safety',
    whyItFits: 'Clear eye protection for table-saw rips, miter cuts, and sanding.',
  },
  {
    id: 'wp-amz-birch',
    title: '3mm Baltic Birch Laser-Ready Plywood Sheets (Check Price on Amazon)',
    partner: 'Amazon',
    category: 'laser',
    url: 'https://www.amazon.com/s?k=3mm+baltic+birch+plywood+sheets+laser+cutting&tag=benchcraft20-20',
    badge: 'Check Price on Amazon',
    whyItFits: 'Void-free birch plies cut cleanly on 10W–40W diode and CO2 lasers for boxes and layered coasters.',
  },
  {
    id: 'wp-amz-blade',
    title: '10" Thin-Kerf Plywood & Melamine Table Saw Blade (Check Price on Amazon)',
    partner: 'Amazon',
    category: 'sheet',
    url: 'https://www.amazon.com/s?k=10+inch+thin+kerf+plywood+table+saw+blade&tag=benchcraft20-20',
    badge: 'Check Price on Amazon',
    whyItFits: 'Shrinks saw kerf from 1/8" to 3/32" and delivers chip-free veneer edges on cabinet cut lists.',
  },
  {
    id: 'wp-amz-edgeband',
    title: 'Iron-On Real Birch & Maple Edge Banding Rolls (Check Price on Amazon)',
    partner: 'Amazon',
    category: 'sheet',
    url: 'https://www.amazon.com/s?k=birch+wood+veneer+edge+banding+pre+glued&tag=benchcraft20-20',
    badge: 'Check Price on Amazon',
    whyItFits: 'Match your calculated edge-banding footage above to finish exposed plywood cabinet edges cleanly.',
  },
];
