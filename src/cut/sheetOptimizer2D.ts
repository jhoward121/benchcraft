// ============================================================
// 2D Guillotine Sheet Optimizer & Multi-Sheet Size Comparator
// Unites CutWize (Offcut Reuse), optiCutter (Best-Yield Nesting)
// & CutOptim (Guillotine Cut Sequences, Grain Locks, Size Compare)
// ============================================================

import {
  STANDARD_SHEET_COMPARE_SIZES,
  type GuillotineCutStep,
  type PlacedSheetPart,
  type ReusableOffcut2D,
  type SheetCutSettings,
  type SheetLayout,
  type SheetPart,
  type SheetPlanResult,
  type SheetShoppingLine,
  type SheetSizeComparisonRow,
  type ShopOffcut2D,
  type StockSheet,
  type UnplacedPart,
} from './types';

const EPS = 1e-4;

interface FreeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PartInstance {
  instanceId: string;
  part: SheetPart;
}

interface OpenSheet {
  stock: StockSheet;
  isOffcut: boolean;
  trim: number;
  freeRects: FreeRect[];
  placements: PlacedSheetPart[];
  cutSteps: GuillotineCutStep[];
}

type SortStrategy = 'area_desc' | 'max_side_desc' | 'width_desc' | 'length_desc' | 'perimeter_desc';
type FitRule = 'bssf' | 'baf';
type SplitRule = 'shorter_axis' | 'longer_axis' | 'rip_first' | 'crosscut_first';

function normalizeMaterial(m: string): string {
  return m.trim().toLowerCase() || 'default';
}

function canFit(
  part: SheetPart,
  rect: FreeRect
): Array<{ w: number; h: number; rotated: boolean }> {
  const options: Array<{ w: number; h: number; rotated: boolean }> = [];
  if (part.lengthMm <= rect.w + EPS && part.widthMm <= rect.h + EPS) {
    options.push({ w: part.lengthMm, h: part.widthMm, rotated: false });
  }
  if (!part.grainLocked && Math.abs(part.lengthMm - part.widthMm) > EPS) {
    if (part.widthMm <= rect.w + EPS && part.lengthMm <= rect.h + EPS) {
      options.push({ w: part.widthMm, h: part.lengthMm, rotated: true });
    }
  }
  return options;
}

function scorePlacement(
  rect: FreeRect,
  pw: number,
  ph: number,
  fitRule: FitRule
): number {
  const leftX = Math.max(0, rect.w - pw);
  const leftY = Math.max(0, rect.h - ph);
  if (fitRule === 'bssf') {
    const shortSide = Math.min(leftX, leftY);
    const longSide = Math.max(leftX, leftY);
    return shortSide * 1e6 + longSide;
  }
  const areaDiff = rect.w * rect.h - pw * ph;
  return areaDiff * 1e3 + Math.min(leftX, leftY);
}

function createOpenSheet(stock: StockSheet, trimMarginMm: number): OpenSheet {
  const isOffcut = Boolean(stock.isOffcut);
  const trim = isOffcut ? 0 : Math.max(0, trimMarginMm);
  const usableW = Math.max(0, stock.lengthMm - trim * 2);
  const usableH = Math.max(0, stock.widthMm - trim * 2);
  const cutSteps: GuillotineCutStep[] = [];
  if (trim > EPS && usableW > EPS && usableH > EPS) {
    // Emit crisp edge-squaring trim reference cuts
    cutSteps.push(
      {
        stepNumber: 1,
        axis: 'trim',
        x1: 0,
        y1: trim,
        x2: stock.lengthMm,
        y2: trim,
        cutLengthMm: stock.lengthMm,
        fenceSettingMm: trim,
        description: `Square bottom factory edge (${trim.toFixed(1)} mm trim)`,
      },
      {
        stepNumber: 2,
        axis: 'trim',
        x1: trim,
        y1: 0,
        x2: trim,
        y2: stock.widthMm,
        cutLengthMm: stock.widthMm,
        fenceSettingMm: trim,
        description: `Square left factory edge (${trim.toFixed(1)} mm trim)`,
      }
    );
  }
  return {
    stock,
    isOffcut,
    trim,
    freeRects: usableW > EPS && usableH > EPS ? [{ x: trim, y: trim, w: usableW, h: usableH }] : [],
    placements: [],
    cutSteps,
  };
}

function placeIntoFreeRect(
  sheet: OpenSheet,
  rectIndex: number,
  inst: PartInstance,
  pw: number,
  ph: number,
  rotated: boolean,
  kerfMm: number,
  splitRule: SplitRule
): void {
  const rect = sheet.freeRects[rectIndex];
  // Remove chosen free rect
  sheet.freeRects.splice(rectIndex, 1);

  const px = rect.x;
  const py = rect.y;

  sheet.placements.push({
    instanceId: inst.instanceId,
    partId: inst.part.id,
    label: inst.part.label,
    material: inst.part.material,
    x: px,
    y: py,
    w: pw,
    h: ph,
    rotated,
    grainLocked: inst.part.grainLocked,
    edgeBanding: inst.part.edgeBanding,
    color: inst.part.color,
    nominalLengthMm: inst.part.lengthMm,
    nominalWidthMm: inst.part.widthMm,
  });

  const remRight = rect.w - pw;
  const remBottom = rect.h - ph;

  // Decide whether primary guillotine cut is horizontal (rip along X at y = py + ph)
  // or vertical (crosscut along Y at x = px + pw)
  let horizontalFirst: boolean;
  if (splitRule === 'rip_first') {
    horizontalFirst = true;
  } else if (splitRule === 'crosscut_first') {
    horizontalFirst = false;
  } else if (splitRule === 'shorter_axis') {
    // Split along the shorter leftover axis to keep the larger remainder intact (bigger reusable offcuts!)
    horizontalFirst = remRight >= remBottom;
  } else {
    horizontalFirst = remBottom >= remRight;
  }

  const k = Math.max(0, kerfMm);

  if (horizontalFirst) {
    // 1) Horizontal RIP across full rect width at y = py + ph
    if (remBottom > EPS) {
      const cutY = py + ph;
      sheet.cutSteps.push({
        stepNumber: sheet.cutSteps.length + 1,
        axis: 'rip',
        x1: rect.x,
        y1: cutY,
        x2: rect.x + rect.w,
        y2: cutY,
        cutLengthMm: rect.w,
        fenceSettingMm: ph,
        description: `Rip strip ${ph.toFixed(1)} mm wide for "${inst.part.label}"`,
      });
      const nextH = remBottom - k;
      if (nextH > EPS) {
        sheet.freeRects.push({
          x: rect.x,
          y: cutY + k,
          w: rect.w,
          h: nextH,
        });
      }
    }
    // 2) Vertical CROSSCUT across top strip height ph at x = px + pw
    if (remRight > EPS) {
      const cutX = px + pw;
      sheet.cutSteps.push({
        stepNumber: sheet.cutSteps.length + 1,
        axis: 'crosscut',
        x1: cutX,
        y1: rect.y,
        x2: cutX,
        y2: rect.y + ph,
        cutLengthMm: ph,
        fenceSettingMm: pw,
        description: `Crosscut "${inst.part.label}" to ${pw.toFixed(1)} mm length`,
      });
      const nextW = remRight - k;
      if (nextW > EPS) {
        sheet.freeRects.push({
          x: cutX + k,
          y: rect.y,
          w: nextW,
          h: ph,
        });
      }
    }
  } else {
    // 1) Vertical CROSSCUT across full rect height at x = px + pw
    if (remRight > EPS) {
      const cutX = px + pw;
      sheet.cutSteps.push({
        stepNumber: sheet.cutSteps.length + 1,
        axis: 'crosscut',
        x1: cutX,
        y1: rect.y,
        x2: cutX,
        y2: rect.y + rect.h,
        cutLengthMm: rect.h,
        fenceSettingMm: pw,
        description: `Crosscut column ${pw.toFixed(1)} mm wide for "${inst.part.label}"`,
      });
      const nextW = remRight - k;
      if (nextW > EPS) {
        sheet.freeRects.push({
          x: cutX + k,
          y: rect.y,
          w: nextW,
          h: rect.h,
        });
      }
    }
    // 2) Horizontal RIP across left column width pw at y = py + ph
    if (remBottom > EPS) {
      const cutY = py + ph;
      sheet.cutSteps.push({
        stepNumber: sheet.cutSteps.length + 1,
        axis: 'rip',
        x1: rect.x,
        y1: cutY,
        x2: rect.x + pw,
        y2: cutY,
        cutLengthMm: pw,
        fenceSettingMm: ph,
        description: `Rip "${inst.part.label}" to ${ph.toFixed(1)} mm width`,
      });
      const nextH = remBottom - k;
      if (nextH > EPS) {
        sheet.freeRects.push({
          x: rect.x,
          y: cutY + k,
          w: pw,
          h: nextH,
        });
      }
    }
  }
}

function sortPartInstances(instances: PartInstance[], strategy: SortStrategy): PartInstance[] {
  const copy = [...instances];
  copy.sort((a, b) => {
    const pa = a.part;
    const pb = b.part;
    switch (strategy) {
      case 'area_desc':
        return pb.lengthMm * pb.widthMm - pa.lengthMm * pa.widthMm;
      case 'max_side_desc':
        return Math.max(pb.lengthMm, pb.widthMm) - Math.max(pa.lengthMm, pa.widthMm) ||
          pb.lengthMm * pb.widthMm - pa.lengthMm * pa.widthMm;
      case 'width_desc':
        return pb.widthMm - pa.widthMm || pb.lengthMm - pa.lengthMm;
      case 'length_desc':
        return pb.lengthMm - pa.lengthMm || pb.widthMm - pa.widthMm;
      case 'perimeter_desc':
        return (pb.lengthMm + pb.widthMm) - (pa.lengthMm + pa.widthMm);
    }
  });
  return copy;
}

interface MaterialRunResult {
  openSheets: OpenSheet[];
  unplaced: UnplacedPart[];
  newSheetsCount: number;
  cost: number;
  reusableOffcutAreaMm2: number;
  totalCutLengthMm: number;
  strategyLabel: string;
}

function packMaterialWithStrategy(
  instances: PartInstance[],
  stocks: StockSheet[],
  settings: SheetCutSettings,
  sortStrategy: SortStrategy,
  fitRule: FitRule,
  splitRule: SplitRule
): MaterialRunResult {
  const sorted = sortPartInstances(instances, sortStrategy);

  // Track remaining qty per stock sheet
  const stockPool = stocks.map((s) => ({
    stock: s,
    remaining: s.unlimited ? 999999 : Math.max(0, Math.floor(s.qty)),
  }));

  // Order candidate stocks: offcuts first (if enabled, smallest area first so scraps get consumed cleanly), then full sheets (cost-per-area or largest first)
  stockPool.sort((a, b) => {
    const aOff = a.stock.isOffcut ? 0 : 1;
    const bOff = b.stock.isOffcut ? 0 : 1;
    if (settings.useOffcutsFirst && aOff !== bOff) return aOff - bOff;
    if (aOff === 0 && bOff === 0) {
      return a.stock.lengthMm * a.stock.widthMm - b.stock.lengthMm * b.stock.widthMm;
    }
    return b.stock.lengthMm * b.stock.widthMm - a.stock.lengthMm * a.stock.widthMm;
  });

  const openSheets: OpenSheet[] = [];
  const unplacedMap = new Map<string, UnplacedPart>();

  for (const inst of sorted) {
    // 1. Try existing open sheets (Best fit across all currently open sheets, favoring offcuts first)
    let bestSheetIdx = -1;
    let bestRectIdx = -1;
    let bestChoice: { w: number; h: number; rotated: boolean } | null = null;
    let bestScore = Infinity;

    for (let sIdx = 0; sIdx < openSheets.length; sIdx++) {
      const sheet = openSheets[sIdx];
      for (let rIdx = 0; rIdx < sheet.freeRects.length; rIdx++) {
        const rect = sheet.freeRects[rIdx];
        const choices = canFit(inst.part, rect);
        for (const ch of choices) {
          const score = scorePlacement(rect, ch.w, ch.h, fitRule) + (sheet.isOffcut ? 0 : 1e2);
          if (score < bestScore) {
            bestScore = score;
            bestSheetIdx = sIdx;
            bestRectIdx = rIdx;
            bestChoice = ch;
          }
        }
      }
    }

    if (bestSheetIdx !== -1 && bestRectIdx !== -1 && bestChoice) {
      placeIntoFreeRect(
        openSheets[bestSheetIdx],
        bestRectIdx,
        inst,
        bestChoice.w,
        bestChoice.h,
        bestChoice.rotated,
        settings.kerfMm,
        splitRule
      );
      continue;
    }

    // 2. Open a new sheet from stockPool that can accommodate this part
    let opened = false;
    for (const entry of stockPool) {
      if (entry.remaining <= 0) continue;
      const candidate = createOpenSheet(entry.stock, settings.trimMarginMm);
      if (candidate.freeRects.length === 0) continue;
      const choices = canFit(inst.part, candidate.freeRects[0]);
      if (choices.length === 0) continue;

      // Prefer non-rotated if both fit on a fresh sheet
      const chosen = choices[0];
      entry.remaining -= 1;
      placeIntoFreeRect(
        candidate,
        0,
        inst,
        chosen.w,
        chosen.h,
        chosen.rotated,
        settings.kerfMm,
        splitRule
      );
      openSheets.push(candidate);
      opened = true;
      break;
    }

    if (!opened) {
      const prev = unplacedMap.get(inst.part.id);
      if (prev) {
        prev.count += 1;
      } else {
        unplacedMap.set(inst.part.id, {
          partId: inst.part.id,
          label: inst.part.label,
          material: inst.part.material,
          lengthMm: inst.part.lengthMm,
          widthMm: inst.part.widthMm,
          count: 1,
          reason:
            stocks.length === 0
              ? `No stock sheet defined for material "${inst.part.material}"`
              : inst.part.grainLocked
                ? `Exceeds usable sheet size (or grain lock prevents rotating ${inst.part.lengthMm.toFixed(0)}×${inst.part.widthMm.toFixed(0)} mm)`
                : `Exceeds usable stock sheet dimensions or stock quantity exhausted`,
        });
      }
    }
  }

  let newSheetsCount = 0;
  let cost = 0;
  let reusableOffcutAreaMm2 = 0;
  let totalCutLengthMm = 0;

  for (const sheet of openSheets) {
    if (!sheet.isOffcut) {
      newSheetsCount += 1;
      cost += sheet.stock.costPerSheet;
    }
    for (const step of sheet.cutSteps) {
      totalCutLengthMm += step.cutLengthMm;
    }
    for (const fr of sheet.freeRects) {
      const longSide = Math.max(fr.w, fr.h);
      const shortSide = Math.min(fr.w, fr.h);
      const minLong = Math.max(settings.minOffcutLengthMm, settings.minOffcutWidthMm);
      const minShort = Math.min(settings.minOffcutLengthMm, settings.minOffcutWidthMm);
      if (longSide >= minLong - EPS && shortSide >= minShort - EPS) {
        reusableOffcutAreaMm2 += fr.w * fr.h;
      }
    }
  }

  return {
    openSheets,
    unplaced: Array.from(unplacedMap.values()),
    newSheetsCount,
    cost,
    reusableOffcutAreaMm2,
    totalCutLengthMm,
    strategyLabel: `${sortStrategy} + ${fitRule.toUpperCase()} + ${splitRule}`,
  };
}

function summarizeRun(
  openSheets: OpenSheet[],
  unplaced: UnplacedPart[],
  settings: SheetCutSettings,
  strategyLabel: string
): MaterialRunResult {
  let newSheetsCount = 0;
  let cost = 0;
  let reusableOffcutAreaMm2 = 0;
  let totalCutLengthMm = 0;

  for (const sheet of openSheets) {
    if (!sheet.isOffcut) {
      newSheetsCount += 1;
      cost += sheet.stock.costPerSheet;
    }
    for (const step of sheet.cutSteps) {
      totalCutLengthMm += step.cutLengthMm;
    }
    for (const fr of sheet.freeRects) {
      const longSide = Math.max(fr.w, fr.h);
      const shortSide = Math.min(fr.w, fr.h);
      const minLong = Math.max(settings.minOffcutLengthMm, settings.minOffcutWidthMm);
      const minShort = Math.min(settings.minOffcutLengthMm, settings.minOffcutWidthMm);
      if (longSide >= minLong - EPS && shortSide >= minShort - EPS) {
        reusableOffcutAreaMm2 += fr.w * fr.h;
      }
    }
  }

  return {
    openSheets,
    unplaced,
    newSheetsCount,
    cost,
    reusableOffcutAreaMm2,
    totalCutLengthMm,
    strategyLabel,
  };
}

/**
 * CutWize Offcut-Pre-Pack Pass:
 * Greedily fills matching shop offcuts FIRST with any parts that fit,
 * then packs remaining parts onto fresh full stock sheets — often eliminating an entire full sheet!
 */
function packOffcutsFirstThenFull(
  instances: PartInstance[],
  offcuts: StockSheet[],
  fullStocks: StockSheet[],
  settings: SheetCutSettings,
  sortStrategy: SortStrategy,
  fitRule: FitRule,
  splitRule: SplitRule
): MaterialRunResult {
  const sorted = sortPartInstances(instances, sortStrategy);
  const offcutPool = [...offcuts]
    .sort((a, b) => a.lengthMm * a.widthMm - b.lengthMm * b.widthMm)
    .map((s) => ({
      stock: s,
      remaining: Math.max(0, Math.floor(s.qty)),
    }));

  const usedOffcutSheets: OpenSheet[] = [];
  const remainingForFull: PartInstance[] = [];

  for (const inst of sorted) {
    // Try currently open offcut sheets first
    let bestSheetIdx = -1;
    let bestRectIdx = -1;
    let bestChoice: { w: number; h: number; rotated: boolean } | null = null;
    let bestScore = Infinity;

    for (let sIdx = 0; sIdx < usedOffcutSheets.length; sIdx++) {
      const sheet = usedOffcutSheets[sIdx];
      for (let rIdx = 0; rIdx < sheet.freeRects.length; rIdx++) {
        const rect = sheet.freeRects[rIdx];
        for (const ch of canFit(inst.part, rect)) {
          const score = scorePlacement(rect, ch.w, ch.h, fitRule);
          if (score < bestScore) {
            bestScore = score;
            bestSheetIdx = sIdx;
            bestRectIdx = rIdx;
            bestChoice = ch;
          }
        }
      }
    }

    if (bestSheetIdx !== -1 && bestRectIdx !== -1 && bestChoice) {
      placeIntoFreeRect(
        usedOffcutSheets[bestSheetIdx],
        bestRectIdx,
        inst,
        bestChoice.w,
        bestChoice.h,
        bestChoice.rotated,
        settings.kerfMm,
        splitRule
      );
      continue;
    }

    // Try opening an unused offcut sheet
    let placedOnNewOffcut = false;
    for (const entry of offcutPool) {
      if (entry.remaining <= 0) continue;
      const cand = createOpenSheet(entry.stock, 0);
      if (cand.freeRects.length === 0) continue;
      const choices = canFit(inst.part, cand.freeRects[0]);
      if (choices.length === 0) continue;
      entry.remaining -= 1;
      placeIntoFreeRect(
        cand,
        0,
        inst,
        choices[0].w,
        choices[0].h,
        choices[0].rotated,
        settings.kerfMm,
        splitRule
      );
      usedOffcutSheets.push(cand);
      placedOnNewOffcut = true;
      break;
    }

    if (!placedOnNewOffcut) {
      remainingForFull.push(inst);
    }
  }

  // Pack whatever didn't fit on offcuts onto fresh full stock sheets
  const fullRun =
    remainingForFull.length > 0
      ? packMaterialWithStrategy(remainingForFull, fullStocks, settings, sortStrategy, fitRule, splitRule)
      : summarizeRun([], [], settings, 'offcuts-only');

  return summarizeRun(
    [...usedOffcutSheets, ...fullRun.openSheets],
    fullRun.unplaced,
    settings,
    `offcut-first + ${sortStrategy} + ${fitRule.toUpperCase()} + ${splitRule}`
  );
}

function isBetterRun(a: MaterialRunResult, b: MaterialRunResult, preferOffcuts: boolean): boolean {
  const unplacedA = a.unplaced.reduce((acc, u) => acc + u.count, 0);
  const unplacedB = b.unplaced.reduce((acc, u) => acc + u.count, 0);
  if (unplacedA !== unplacedB) return unplacedA < unplacedB;
  if (a.newSheetsCount !== b.newSheetsCount) return a.newSheetsCount < b.newSheetsCount;
  if (Math.abs(a.cost - b.cost) > 0.01) return a.cost < b.cost;
  if (preferOffcuts) {
    const offA = a.openSheets.filter((s) => s.isOffcut).reduce((acc, s) => acc + s.placements.length, 0);
    const offB = b.openSheets.filter((s) => s.isOffcut).reduce((acc, s) => acc + s.placements.length, 0);
    if (offA !== offB) return offA > offB;
  }
  // Prefer bigger reusable offcuts (CutWize!)
  if (Math.abs(a.reusableOffcutAreaMm2 - b.reusableOffcutAreaMm2) > 500) {
    return a.reusableOffcutAreaMm2 > b.reusableOffcutAreaMm2;
  }
  if (a.openSheets.length !== b.openSheets.length) return a.openSheets.length < b.openSheets.length;
  return a.totalCutLengthMm < b.totalCutLengthMm;
}

export function optimizeSheets2D(
  parts: SheetPart[],
  stockSheets: StockSheet[],
  offcuts2D: ShopOffcut2D[],
  settings: SheetCutSettings
): SheetPlanResult {
  // Group valid parts by material
  const materialGroups = new Map<string, { displayMaterial: string; instances: PartInstance[] }>();
  let totalPartsRequested = 0;

  for (const part of parts) {
    if (part.lengthMm <= EPS || part.widthMm <= EPS || part.qty <= 0) continue;
    const key = normalizeMaterial(part.material);
    let grp = materialGroups.get(key);
    if (!grp) {
      grp = { displayMaterial: part.material.trim() || 'Default Sheet', instances: [] };
      materialGroups.set(key, grp);
    }
    const count = Math.floor(part.qty);
    totalPartsRequested += count;
    for (let i = 0; i < count; i++) {
      grp.instances.push({
        instanceId: `${part.id}#${i + 1}`,
        part,
      });
    }
  }

  // Convert active offcuts to StockSheet entries when useOffcutsFirst is enabled
  const offcutStocks: StockSheet[] = settings.useOffcutsFirst
    ? offcuts2D
        .filter((o) => o.active && o.qty > 0 && o.lengthMm > EPS && o.widthMm > EPS)
        .map((o) => ({
          id: o.id,
          name: `${o.label} (Offcut)`,
          lengthMm: o.lengthMm,
          widthMm: o.widthMm,
          thicknessMm: o.thicknessMm,
          material: o.material,
          qty: o.qty,
          unlimited: false,
          isOffcut: true,
          costPerSheet: 0,
        }))
    : [];

  const allLayouts: SheetLayout[] = [];
  const allUnplaced: UnplacedPart[] = [];
  const allReusableOffcuts: ReusableOffcut2D[] = [];
  const shoppingMap = new Map<string, SheetShoppingLine>();
  const winningStrategies: string[] = [];

  const sortStrategies: SortStrategy[] = [
    'area_desc',
    'max_side_desc',
    'width_desc',
    'length_desc',
    'perimeter_desc',
  ];
  const fitRules: FitRule[] = ['bssf', 'baf'];
  const splitRules: SplitRule[] =
    settings.guillotineOrientation === 'rip_first'
      ? ['rip_first']
      : settings.guillotineOrientation === 'crosscut_first'
        ? ['crosscut_first']
        : ['shorter_axis', 'longer_axis', 'rip_first', 'crosscut_first'];

  for (const [matKey, grp] of materialGroups.entries()) {
    const matchingFull = stockSheets.filter((s) => normalizeMaterial(s.material) === matKey);
    const matchingOffcuts = offcutStocks.filter((o) => normalizeMaterial(o.material) === matKey);
    const candidateStocks = [...matchingOffcuts, ...matchingFull];

    let bestRun: MaterialRunResult | null = null;
    for (const sStrat of sortStrategies) {
      for (const fRule of fitRules) {
        for (const spRule of splitRules) {
          const run = packMaterialWithStrategy(
            grp.instances,
            candidateStocks,
            settings,
            sStrat,
            fRule,
            spRule
          );
          if (!bestRun || isBetterRun(run, bestRun, settings.useOffcutsFirst)) {
            bestRun = run;
          }
          if (settings.useOffcutsFirst && matchingOffcuts.length > 0) {
            const offFirstRun = packOffcutsFirstThenFull(
              grp.instances,
              matchingOffcuts,
              matchingFull,
              settings,
              sStrat,
              fRule,
              spRule
            );
            if (!bestRun || isBetterRun(offFirstRun, bestRun, true)) {
              bestRun = offFirstRun;
            }
          }
        }
      }
    }

    if (!bestRun) continue;
    winningStrategies.push(`${grp.displayMaterial}: ${bestRun.strategyLabel}`);
    allUnplaced.push(...bestRun.unplaced);

    const minLong = Math.max(settings.minOffcutLengthMm, settings.minOffcutWidthMm);
    const minShort = Math.min(settings.minOffcutLengthMm, settings.minOffcutWidthMm);

    for (const open of bestRun.openSheets) {
      const sheetIndex = allLayouts.length + 1;
      const sheetArea = open.stock.lengthMm * open.stock.widthMm;
      const usedArea = open.placements.reduce((sum, p) => sum + p.w * p.h, 0);

      const reusable: ReusableOffcut2D[] = [];
      let reusableArea = 0;
      open.freeRects.forEach((fr, idx) => {
        const longSide = Math.max(fr.w, fr.h);
        const shortSide = Math.min(fr.w, fr.h);
        if (longSide >= minLong - EPS && shortSide >= minShort - EPS) {
          const area = fr.w * fr.h;
          reusableArea += area;
          const offObj: ReusableOffcut2D = {
            id: `offcut-s${sheetIndex}-${idx + 1}`,
            sheetIndex,
            material: open.stock.material,
            thicknessMm: open.stock.thicknessMm,
            x: fr.x,
            y: fr.y,
            lengthMm: fr.w,
            widthMm: fr.h,
            areaMm2: area,
          };
          reusable.push(offObj);
          allReusableOffcuts.push(offObj);
        }
      });

      const scrapArea = Math.max(0, sheetArea - usedArea - reusableArea);
      const yieldPct = sheetArea > 0 ? (usedArea / sheetArea) * 100 : 0;
      const grossWastePct = Math.max(0, 100 - yieldPct);
      const netWastePct = sheetArea > 0 ? (scrapArea / sheetArea) * 100 : 0;
      const totalCutLengthMm = open.cutSteps.reduce((sum, c) => sum + c.cutLengthMm, 0);

      // Re-index cut step numbers cleanly 1..N
      const numberedSteps = open.cutSteps.map((s, idx) => ({
        ...s,
        stepNumber: idx + 1,
      }));

      allLayouts.push({
        sheetIndex,
        stockId: open.stock.id,
        stockName: open.stock.name,
        material: open.stock.material,
        thicknessMm: open.stock.thicknessMm,
        lengthMm: open.stock.lengthMm,
        widthMm: open.stock.widthMm,
        isOffcut: open.isOffcut,
        cost: open.isOffcut ? 0 : open.stock.costPerSheet,
        placements: open.placements,
        cutSteps: numberedSteps,
        reusableOffcuts: reusable,
        usedAreaMm2: usedArea,
        reusableOffcutAreaMm2: reusableArea,
        scrapAreaMm2: scrapArea,
        yieldPct,
        netWastePct,
        grossWastePct,
        totalCutLengthMm,
      });

      const shopKey = `${open.stock.id}|${open.isOffcut ? 'offcut' : 'new'}`;
      const existingLine = shoppingMap.get(shopKey);
      if (existingLine) {
        existingLine.qtyUsed += 1;
        existingLine.subtotal = existingLine.qtyUsed * existingLine.unitCost;
      } else {
        const unitCost = open.isOffcut ? 0 : open.stock.costPerSheet;
        shoppingMap.set(shopKey, {
          stockId: open.stock.id,
          stockName: open.stock.name,
          material: open.stock.material,
          lengthMm: open.stock.lengthMm,
          widthMm: open.stock.widthMm,
          isOffcut: open.isOffcut,
          qtyUsed: 1,
          unitCost,
          subtotal: unitCost,
        });
      }
    }
  }

  let totalPartsPlaced = 0;
  let totalPartAreaMm2 = 0;
  let totalStockAreaMm2 = 0;
  let totalReusableOffcutAreaMm2 = 0;
  let totalCutLengthMm = 0;
  let totalEdgeBandingMm = 0;
  let totalMaterialCost = 0;
  let offcutsReusedCount = 0;
  let newSheetsToBuyCount = 0;

  for (const layout of allLayouts) {
    totalPartsPlaced += layout.placements.length;
    totalPartAreaMm2 += layout.usedAreaMm2;
    totalStockAreaMm2 += layout.lengthMm * layout.widthMm;
    totalReusableOffcutAreaMm2 += layout.reusableOffcutAreaMm2;
    totalCutLengthMm += layout.totalCutLengthMm;
    totalMaterialCost += layout.cost;
    if (layout.isOffcut) offcutsReusedCount += 1;
    else newSheetsToBuyCount += 1;

    for (const p of layout.placements) {
      if (p.edgeBanding.top) totalEdgeBandingMm += p.nominalLengthMm;
      if (p.edgeBanding.bottom) totalEdgeBandingMm += p.nominalLengthMm;
      if (p.edgeBanding.left) totalEdgeBandingMm += p.nominalWidthMm;
      if (p.edgeBanding.right) totalEdgeBandingMm += p.nominalWidthMm;
    }
  }

  const overallYieldPct =
    totalStockAreaMm2 > 0 ? (totalPartAreaMm2 / totalStockAreaMm2) * 100 : 0;
  const overallWastePct = Math.max(0, 100 - overallYieldPct);
  const effectiveWasteExcludingOffcutsPct =
    totalStockAreaMm2 > 0
      ? Math.max(0, ((totalStockAreaMm2 - totalPartAreaMm2 - totalReusableOffcutAreaMm2) / totalStockAreaMm2) * 100)
      : 0;

  const totalEdgeBandingWithOverageMm =
    totalEdgeBandingMm * (1 + Math.max(0, settings.edgeBandingOveragePct) / 100);

  return {
    layouts: allLayouts,
    unplaced: allUnplaced,
    shoppingList: Array.from(shoppingMap.values()),
    totalSheetsUsed: allLayouts.length,
    offcutsReusedCount,
    newSheetsToBuyCount,
    totalPartsRequested,
    totalPartsPlaced,
    totalPartAreaMm2,
    totalStockAreaMm2,
    totalReusableOffcutAreaMm2,
    overallYieldPct,
    overallWastePct,
    effectiveWasteExcludingOffcutsPct,
    totalCutLengthMm,
    totalEdgeBandingMm,
    totalEdgeBandingWithOverageMm,
    totalMaterialCost,
    reusableOffcuts: allReusableOffcuts,
    winningStrategy: winningStrategies[0] || 'Guillotine Best-Yield',
  };
}

/**
 * CutOptim Multi-Sheet Size Comparator:
 * Runs the selected material's cut list across 4x8, 5x5 Baltic Birch, 4x4, 2x4, and 24x12 laser sheets
 * side-by-side so makers see exact cost & waste winners instantly!
 */
export function compareSheetSizes(
  parts: SheetPart[],
  materialFilter: string,
  settings: SheetCutSettings,
  customCosts?: Record<string, number>
): SheetSizeComparisonRow[] {
  const matNorm = normalizeMaterial(materialFilter);
  const filteredParts = parts
    .filter((p) => !materialFilter || normalizeMaterial(p.material) === matNorm)
    .map((p) => ({ ...p, material: 'CompareMaterial' }));

  if (filteredParts.length === 0) return [];

  const rows: SheetSizeComparisonRow[] = STANDARD_SHEET_COMPARE_SIZES.map((preset) => {
    const costPerSheet =
      customCosts && Number.isFinite(customCosts[preset.presetId])
        ? customCosts[preset.presetId]
        : preset.defaultCost;
    const stock: StockSheet = {
      id: `cmp-${preset.presetId}`,
      name: preset.name,
      lengthMm: preset.lengthMm,
      widthMm: preset.widthMm,
      thicknessMm: 18,
      material: 'CompareMaterial',
      qty: 999,
      unlimited: true,
      costPerSheet,
    };
    const res = optimizeSheets2D(filteredParts, [stock], [], {
      ...settings,
      useOffcutsFirst: false,
    });
    const unplacedCount = res.unplaced.reduce((acc, u) => acc + u.count, 0);
    return {
      presetId: preset.presetId,
      name: preset.name,
      lengthMm: preset.lengthMm,
      widthMm: preset.widthMm,
      costPerSheet,
      sheetsNeeded: res.totalSheetsUsed,
      totalCost: res.totalMaterialCost,
      yieldPct: res.overallYieldPct,
      wastePct: res.overallWastePct,
      unplacedCount,
      reusableOffcutsCount: res.reusableOffcuts.length,
      isBestCost: false,
      isBestYield: false,
    };
  });

  // Mark winners among valid complete solutions (unplacedCount === 0)
  const complete = rows.filter((r) => r.unplacedCount === 0 && r.sheetsNeeded > 0);
  if (complete.length > 0) {
    const bestCost = Math.min(...complete.map((r) => r.totalCost));
    const bestYield = Math.max(...complete.map((r) => r.yieldPct));
    for (const r of complete) {
      if (Math.abs(r.totalCost - bestCost) < 0.01) r.isBestCost = true;
      if (Math.abs(r.yieldPct - bestYield) < 0.05) r.isBestYield = true;
    }
  }

  return rows;
}
