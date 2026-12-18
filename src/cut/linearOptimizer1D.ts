// ============================================================
// 1D Linear Stock Cutting Optimizer (optiCutter + CutWize)
// Dimensional Lumber, Moldings, Pipes, Aluminum Extrusions
// ============================================================

import type {
  LinearBarPlan,
  LinearCutSettings,
  LinearPart,
  LinearPlanResult,
  LinearShoppingLine,
  LinearStock,
  LinearUnplacedPart,
  PlacedLinearCut,
  ShopOffcut1D,
} from './types';

const EPS = 1e-4;

interface LinearInstance {
  instanceId: string;
  part: LinearPart;
}

interface OpenBar {
  stock: LinearStock;
  isOffcut: boolean;
  cursorMm: number; // current cut end position
  usableEndMm: number;
  cuts: PlacedLinearCut[];
  kerfLossMm: number;
}

function normMat(m: string): string {
  return m.trim().toLowerCase() || 'default';
}

function createOpenBar(stock: LinearStock, endTrimMm: number): OpenBar {
  const isOffcut = Boolean(stock.isOffcut);
  const trim = isOffcut ? 0 : Math.max(0, endTrimMm);
  return {
    stock,
    isOffcut,
    cursorMm: trim,
    usableEndMm: Math.max(trim, stock.lengthMm - trim),
    cuts: [],
    kerfLossMm: trim * 2,
  };
}

function remainingOnBar(bar: OpenBar, kerfMm: number): number {
  const nextKerf = bar.cuts.length > 0 ? kerfMm : 0;
  return Math.max(0, bar.usableEndMm - bar.cursorMm - nextKerf);
}

function addCutToBar(bar: OpenBar, inst: LinearInstance, kerfMm: number): void {
  const k = bar.cuts.length > 0 ? Math.max(0, kerfMm) : 0;
  const startMm = bar.cursorMm + k;
  bar.cuts.push({
    instanceId: inst.instanceId,
    partId: inst.part.id,
    label: inst.part.label,
    startMm,
    lengthMm: inst.part.lengthMm,
    color: inst.part.color,
  });
  bar.cursorMm = startMm + inst.part.lengthMm;
  bar.kerfLossMm += k;
}

/**
 * Simulate packing remaining instances onto one candidate stock length
 * to choose the best full-stock length (e.g. 8 ft vs 10 ft vs 12 ft) by cost & yield.
 */
function evaluateStockCandidate(
  stock: LinearStock,
  firstInst: LinearInstance,
  remainingQueue: LinearInstance[],
  settings: LinearCutSettings
): { fits: boolean; costPerUsedMm: number; wastePct: number; placedCount: number } {
  const sim = createOpenBar(stock, settings.endTrimMm);
  if (firstInst.part.lengthMm > remainingOnBar(sim, settings.kerfMm) + EPS) {
    return { fits: false, costPerUsedMm: Infinity, wastePct: 100, placedCount: 0 };
  }
  addCutToBar(sim, firstInst, settings.kerfMm);

  for (const next of remainingQueue) {
    if (next.part.lengthMm <= remainingOnBar(sim, settings.kerfMm) + EPS) {
      addCutToBar(sim, next, settings.kerfMm);
    }
  }

  const usedMm = sim.cuts.reduce((sum, c) => sum + c.lengthMm, 0);
  const wastePct = stock.lengthMm > 0 ? Math.max(0, 100 - (usedMm / stock.lengthMm) * 100) : 100;
  const cost = stock.isOffcut ? 0 : stock.costPerPiece;
  const costPerUsedMm = usedMm > 0 ? cost / usedMm : Infinity;
  return { fits: true, costPerUsedMm, wastePct, placedCount: sim.cuts.length };
}

export function optimizeLinear1D(
  parts: LinearPart[],
  stocks: LinearStock[],
  offcuts1D: ShopOffcut1D[],
  settings: LinearCutSettings
): LinearPlanResult {
  const matGroups = new Map<string, { displayMaterial: string; instances: LinearInstance[] }>();
  let totalPartsRequested = 0;

  for (const part of parts) {
    if (part.lengthMm <= EPS || part.qty <= 0) continue;
    const key = normMat(part.material);
    let grp = matGroups.get(key);
    if (!grp) {
      grp = { displayMaterial: part.material.trim() || 'Default Stock', instances: [] };
      matGroups.set(key, grp);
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

  const offcutStocks: LinearStock[] = settings.useOffcutsFirst
    ? offcuts1D
        .filter((o) => o.active && o.qty > 0 && o.lengthMm > EPS)
        .map((o) => ({
          id: o.id,
          name: `${o.label} (Offcut)`,
          lengthMm: o.lengthMm,
          material: o.material,
          qty: o.qty,
          unlimited: false,
          isOffcut: true,
          costPerPiece: 0,
        }))
    : [];

  const allBars: LinearBarPlan[] = [];
  const allUnplaced: LinearUnplacedPart[] = [];
  const shoppingMap = new Map<string, LinearShoppingLine>();
  const reusableDrops: LinearPlanResult['reusableDrops'] = [];

  for (const [matKey, grp] of matGroups.entries()) {
    // Best-Fit Decreasing order
    const queue = [...grp.instances].sort((a, b) => b.part.lengthMm - a.part.lengthMm);

    const pool = [
      ...offcutStocks.filter((o) => normMat(o.material) === matKey),
      ...stocks.filter((s) => normMat(s.material) === matKey),
    ].map((s) => ({
      stock: s,
      remaining: s.unlimited ? 999999 : Math.max(0, Math.floor(s.qty)),
    }));

    const openBars: OpenBar[] = [];
    const unplacedMap = new Map<string, LinearUnplacedPart>();

    for (let idx = 0; idx < queue.length; idx++) {
      const inst = queue[idx];

      // 1. Best-Fit on existing open bars (smallest leftover slack after placing)
      let bestBarIdx = -1;
      let bestSlack = Infinity;
      for (let bIdx = 0; bIdx < openBars.length; bIdx++) {
        const rem = remainingOnBar(openBars[bIdx], settings.kerfMm);
        if (inst.part.lengthMm <= rem + EPS) {
          const slack = rem - inst.part.lengthMm;
          if (slack < bestSlack) {
            bestSlack = slack;
            bestBarIdx = bIdx;
          }
        }
      }

      if (bestBarIdx !== -1) {
        addCutToBar(openBars[bestBarIdx], inst, settings.kerfMm);
        continue;
      }

      // 2. Open a new bar: prefer matching offcut first (smallest fitting offcut!), then best full stock length
      const futureQueue = queue.slice(idx + 1);
      let chosenEntryIdx = -1;
      let bestIsOffcut = false;
      let bestCostMetric = Infinity;
      let bestWasteMetric = Infinity;

      for (let pIdx = 0; pIdx < pool.length; pIdx++) {
        const entry = pool[pIdx];
        if (entry.remaining <= 0) continue;
        const evalRes = evaluateStockCandidate(entry.stock, inst, futureQueue, settings);
        if (!evalRes.fits) continue;

        const isOff = Boolean(entry.stock.isOffcut);
        if (settings.useOffcutsFirst && isOff && !bestIsOffcut) {
          chosenEntryIdx = pIdx;
          bestIsOffcut = true;
          bestCostMetric = evalRes.costPerUsedMm;
          bestWasteMetric = evalRes.wastePct;
          continue;
        }
        if (settings.useOffcutsFirst && !isOff && bestIsOffcut) {
          continue;
        }

        // Compare by lowest waste % and lowest cost per mm
        const scoreA = evalRes.costPerUsedMm * 1000 + evalRes.wastePct * 0.08;
        const scoreB = bestCostMetric * 1000 + bestWasteMetric * 0.08;
        if (scoreA < scoreB - 1e-6 || (Math.abs(scoreA - scoreB) <= 1e-6 && evalRes.wastePct < bestWasteMetric)) {
          chosenEntryIdx = pIdx;
          bestIsOffcut = isOff;
          bestCostMetric = evalRes.costPerUsedMm;
          bestWasteMetric = evalRes.wastePct;
        }
      }

      if (chosenEntryIdx !== -1) {
        const entry = pool[chosenEntryIdx];
        entry.remaining -= 1;
        const newBar = createOpenBar(entry.stock, settings.endTrimMm);
        addCutToBar(newBar, inst, settings.kerfMm);
        openBars.push(newBar);
      } else {
        const prev = unplacedMap.get(inst.part.id);
        if (prev) {
          prev.count += 1;
        } else {
          unplacedMap.set(inst.part.id, {
            partId: inst.part.id,
            label: inst.part.label,
            material: inst.part.material,
            lengthMm: inst.part.lengthMm,
            count: 1,
            reason:
              pool.length === 0
                ? `No stock length defined for material "${inst.part.material}"`
                : `Part length (${inst.part.lengthMm.toFixed(0)} mm) exceeds longest available stock minus end trim`,
          });
        }
      }
    }

    allUnplaced.push(...Array.from(unplacedMap.values()));

    for (const bar of openBars) {
      const barIndex = allBars.length + 1;
      const usedLengthMm = bar.cuts.reduce((sum, c) => sum + c.lengthMm, 0);
      const remainderMm = Math.max(0, bar.usableEndMm - bar.cursorMm);
      const isReusableDrop = remainderMm >= settings.minOffcutLengthMm - EPS;
      const yieldPct = bar.stock.lengthMm > 0 ? (usedLengthMm / bar.stock.lengthMm) * 100 : 0;

      allBars.push({
        barIndex,
        stockId: bar.stock.id,
        stockName: bar.stock.name,
        material: bar.stock.material,
        stockLengthMm: bar.stock.lengthMm,
        isOffcut: bar.isOffcut,
        cost: bar.isOffcut ? 0 : bar.stock.costPerPiece,
        cuts: bar.cuts,
        usedLengthMm,
        kerfLossMm: bar.kerfLossMm,
        remainderMm,
        isReusableDrop,
        yieldPct,
      });

      if (isReusableDrop) {
        reusableDrops.push({
          id: `drop-b${barIndex}`,
          material: bar.stock.material,
          lengthMm: remainderMm,
          fromBarIndex: barIndex,
        });
      }

      const shopKey = `${bar.stock.id}|${bar.isOffcut ? 'offcut' : 'new'}`;
      const existingLine = shoppingMap.get(shopKey);
      if (existingLine) {
        existingLine.qtyUsed += 1;
        existingLine.subtotal = existingLine.qtyUsed * existingLine.unitCost;
      } else {
        const unitCost = bar.isOffcut ? 0 : bar.stock.costPerPiece;
        shoppingMap.set(shopKey, {
          stockId: bar.stock.id,
          stockName: bar.stock.name,
          material: bar.stock.material,
          lengthMm: bar.stock.lengthMm,
          isOffcut: bar.isOffcut,
          qtyUsed: 1,
          unitCost,
          subtotal: unitCost,
        });
      }
    }
  }

  const totalPartsPlaced = allBars.reduce((acc, b) => acc + b.cuts.length, 0);
  const totalUsedLengthMm = allBars.reduce((acc, b) => acc + b.usedLengthMm, 0);
  const totalStockLengthMm = allBars.reduce((acc, b) => acc + b.stockLengthMm, 0);
  const overallYieldPct =
    totalStockLengthMm > 0 ? (totalUsedLengthMm / totalStockLengthMm) * 100 : 0;
  const overallWastePct = Math.max(0, 100 - overallYieldPct);
  const totalCost = allBars.reduce((acc, b) => acc + b.cost, 0);
  const offcutsReusedCount = allBars.filter((b) => b.isOffcut).length;
  const newBarsToBuyCount = allBars.length - offcutsReusedCount;

  return {
    bars: allBars,
    unplaced: allUnplaced,
    shoppingList: Array.from(shoppingMap.values()),
    totalBarsUsed: allBars.length,
    offcutsReusedCount,
    newBarsToBuyCount,
    totalPartsRequested,
    totalPartsPlaced,
    totalUsedLengthMm,
    totalStockLengthMm,
    overallYieldPct,
    overallWastePct,
    totalCost,
    reusableDrops,
  };
}
