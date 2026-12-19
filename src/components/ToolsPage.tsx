import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Droplets,
  Grid,
  HelpCircle,
  Layers,
  Loader2,
  Plus,
  Ruler,
  Scissors,
  ShoppingCart,
  Sparkles,
  Trash2,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import { MAKER_TOOLS, TOOL_BY_SLUG, type ToolSlug } from '../../server/data/toolsCatalog';
import type { StudioTab } from '../cut/types';
import { ComponentFaqPanel, HelpTip } from './HelpWidgets';

const BenchCraftCadStudio = lazy(() => import('./cad/BenchCraftCadStudio'));
const BenchCraftCutStudio = lazy(() => import('./cut/BenchCraftCutStudio'));

export type WorkshopToolId =
  | ToolSlug
  | 'cad'
  | 'sheet2d'
  | 'linear1d'
  | 'inventory'
  | 'boxespy'
  | 'atomm'
  | 'opengrid';

interface ToolsPageProps {
  activeTool: WorkshopToolId | null;
  onSelectTool: (tool: WorkshopToolId | null) => void;
  onBack: () => void;
  onTrackedClick?: (event: string, data?: Record<string, unknown>) => void;
}

const CALCULATOR_SLUGS = new Set<string>([
  'board-foot-calculator',
  'epoxy-resin-calculator',
  'filament-cost-calculator',
  'workshop-conversions',
]);

function isCalculatorTool(tool: WorkshopToolId | null): tool is ToolSlug {
  return Boolean(tool && CALCULATOR_SLUGS.has(tool));
}

function isCutPlanningTool(tool: WorkshopToolId | null): tool is 'sheet2d' | 'linear1d' | 'inventory' {
  return tool === 'sheet2d' || tool === 'linear1d' || tool === 'inventory';
}

function isLaserTool(tool: WorkshopToolId | null): tool is 'boxespy' | 'atomm' {
  return tool === 'boxespy' || tool === 'atomm';
}

export function getWorkshopToolHref(tool: WorkshopToolId): string {
  if (tool === 'cad') return '/cad';
  if (tool === 'sheet2d') return '/cut';
  if (tool === 'linear1d') return '/tools/linear-lumber';
  if (tool === 'inventory') return '/tools/offcuts';
  if (tool === 'boxespy') return '/tools/boxes-py';
  if (tool === 'atomm') return '/tools/atomm-laser';
  if (tool === 'opengrid') return '/opengrid';
  return `/tools/${tool}`;
}

interface BoardRow {
  id: number;
  label: string;
  thicknessIn: number;
  widthIn: number;
  lengthVal: number;
  lengthUnit: 'ft' | 'in';
  qty: number;
}

const QUARTER_PRESETS = [
  { label: '4/4 (1")', val: 1 },
  { label: '5/4 (1.25")', val: 1.25 },
  { label: '6/4 (1.5")', val: 1.5 },
  { label: '8/4 (2")', val: 2 },
  { label: '12/4 (3")', val: 3 },
];

const SPECIES_PRESETS = [
  { label: 'Black Walnut', price: 11.5 },
  { label: 'White Oak', price: 8.75 },
  { label: 'Hard Maple', price: 7.25 },
  { label: 'Cherry', price: 7.5 },
  { label: 'Poplar', price: 3.95 },
];

const FILAMENT_MATERIALS = [
  { id: 'PLA', label: 'PLA (1.24 g/cm³)', density: 1.24, defaultPrice: 20 },
  { id: 'PETG', label: 'PETG (1.27 g/cm³)', density: 1.27, defaultPrice: 22 },
  { id: 'ABS', label: 'ABS (1.04 g/cm³)', density: 1.04, defaultPrice: 24 },
  { id: 'ASA', label: 'ASA (1.07 g/cm³)', density: 1.07, defaultPrice: 29 },
  { id: 'TPU', label: 'TPU 95A (1.21 g/cm³)', density: 1.21, defaultPrice: 32 },
  { id: 'PA-CF', label: 'PA-CF Carbon Nylon (1.15 g/cm³)', density: 1.15, defaultPrice: 68 },
];

const SHOP_FRACTION_CHART = [
  { frac: '1/32"', dec: 0.03125, mm: 0.79, note: 'Fine kerf / veneer' },
  { frac: '1/16"', dec: 0.0625, mm: 1.59, note: 'Pilot hole / thin inlay' },
  { frac: '3/32"', dec: 0.09375, mm: 2.38, note: '#6 wood screw pilot' },
  { frac: '1/8"', dec: 0.125, mm: 3.18, note: 'Standard table saw kerf / 3mm birch' },
  { frac: '5/32"', dec: 0.15625, mm: 3.97, note: 'M4 clearance / #8 shank' },
  { frac: '3/16"', dec: 0.1875, mm: 4.76, note: 'Drawer bottom groove' },
  { frac: '1/4"', dec: 0.25, mm: 6.35, note: '1/4" router shank / 6mm ply' },
  { frac: '5/16"', dec: 0.3125, mm: 7.94, note: 'M8 bolt / dowel pin' },
  { frac: '3/8"', dec: 0.375, mm: 9.53, note: '3/8" Forstner / floating tenon' },
  { frac: '1/2"', dec: 0.5, mm: 12.7, note: '1/2" router shank (12mm ply = 0.472")' },
  { frac: '5/8"', dec: 0.625, mm: 15.88, note: '16mm sheet / thick panel' },
  { frac: '3/4"', dec: 0.75, mm: 19.05, note: 'Bench dog hole (18mm birch = 0.709")' },
  { frac: '7/8"', dec: 0.875, mm: 22.23, note: 'Heavy apron / stair tread' },
  { frac: '1"', dec: 1.0, mm: 25.4, note: '4/4 rough hardwood' },
];

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function formatNearest64th(inches: number): { label: string; exactVal: number; diffIn: number } {
  if (!Number.isFinite(inches) || inches < 0) return { label: '0"', exactVal: 0, diffIn: 0 };
  const whole = Math.floor(inches);
  const frac = inches - whole;
  let sixtyFourths = Math.round(frac * 64);
  let adjWhole = whole;
  if (sixtyFourths === 64) {
    adjWhole += 1;
    sixtyFourths = 0;
  }
  const exactVal = adjWhole + sixtyFourths / 64;
  const diffIn = inches - exactVal;
  if (sixtyFourths === 0) {
    return { label: `${adjWhole}"`, exactVal, diffIn };
  }
  const d = gcd(sixtyFourths, 64);
  const num = sixtyFourths / d;
  const den = 64 / d;
  const label = adjWhole > 0 ? `${adjWhole}-${num}/${den}"` : `${num}/${den}"`;
  return { label, exactVal, diffIn };
}

function parseFractionInput(raw: string): number | null {
  const s = raw.trim().replace(/"/g, '').replace(/\s+/g, ' ');
  if (!s) return null;
  // Mixed fraction e.g. "1 3/8" or "1-3/8"
  const mixed = s.match(/^(\d+(?:\.\d+)?)\s*[- ]\s*(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const den = Number(mixed[3]);
    if (den === 0) return null;
    return Number(mixed[1]) + Number(mixed[2]) / den;
  }
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const den = Number(frac[2]);
    if (den === 0) return null;
    return Number(frac[1]) / den;
  }
  const num = Number(s);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

const TOOL_ICONS: Record<ToolSlug, typeof Calculator> = {
  'board-foot-calculator': Layers,
  'epoxy-resin-calculator': Droplets,
  'filament-cost-calculator': Calculator,
  'workshop-conversions': Ruler,
  'opengrid-generator': Grid,
};

const CUT_PLANNING_TOOLS: Array<{
  id: 'sheet2d' | 'linear1d' | 'inventory';
  title: string;
  desc: string;
  badge: string;
  icon: typeof Layers;
}> = [
  {
    id: 'sheet2d',
    title: '2D Sheet Optimizer',
    desc: 'Nest plywood, MDF & laser sheets with numbered table-saw cuts, grain locks, edge banding & 4×8 vs 5×5 cost test.',
    badge: 'Plywood & Panels',
    icon: Layers,
  },
  {
    id: 'linear1d',
    title: '1D Linear Lumber',
    desc: 'Plan 2×4 boards, trim, pipe & aluminum extrusions across 8\', 10\' & 12\' lengths for the lowest bill and least scrap.',
    badge: 'Boards & Pipe',
    icon: Ruler,
  },
  {
    id: 'inventory',
    title: 'Offcuts & Shopping',
    desc: 'Save reusable shop scrap (2D sheets & 1D drops) to reuse first, plus a full material shopping list & printable PDF.',
    badge: 'Scrap Rack',
    icon: ShoppingCart,
  },
];

const LASER_TOOLS: Array<{
  id: 'boxespy' | 'atomm';
  title: string;
  desc: string;
  badge: string;
  icon: typeof Box;
}> = [
  {
    id: 'boxespy',
    title: 'Boxes.py Laser Box',
    desc: 'Generate kerf-compensated finger-joint boxes, sliding lids, grid divider trays, living-hinge flex boxes & kerf test combs.',
    badge: '1:1 SVG / DXF',
    icon: Box,
  },
  {
    id: 'atomm',
    title: 'Atomm Craft & Laser',
    desc: 'Turn photos into laser-ready dithered art with live wood/slate mockups, coaster & plaque wizards, and 24 tested settings.',
    badge: 'Photo & Crafts',
    icon: Wand2,
  },
];

export function ToolsPage({
  activeTool,
  onSelectTool,
  onBack,
  onTrackedClick,
}: ToolsPageProps) {
  const activeCalcSlug: ToolSlug | null = isCalculatorTool(activeTool) ? activeTool : null;
  const currentSlug: ToolSlug = activeCalcSlug || 'board-foot-calculator';
  const toolMeta = TOOL_BY_SLUG.get(currentSlug) || MAKER_TOOLS[0];
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [calcFaqOpen, setCalcFaqOpen] = useState(false);
  const expandedPanelRef = useRef<HTMLDivElement | null>(null);
  const calcFaqRef = useRef<HTMLDivElement | null>(null);

  // 1. Board Foot State
  const [boards, setBoards] = useState<BoardRow[]>([
    { id: 1, label: 'Tabletop Boards', thicknessIn: 1, widthIn: 8, lengthVal: 6, lengthUnit: 'ft', qty: 4 },
    { id: 2, label: 'Table Legs (8/4)', thicknessIn: 2, widthIn: 3.5, lengthVal: 30, lengthUnit: 'in', qty: 4 },
  ]);
  const [wastePct, setWastePct] = useState(15);
  const [pricePerBf, setPricePerBf] = useState(8.75);

  // 2. Epoxy Resin State
  const [epoxyShape, setEpoxyShape] = useState<'rect' | 'round'>('rect');
  const [epoxyUnit, setEpoxyUnit] = useState<'in' | 'mm'>('in');
  const [epoxyLength, setEpoxyLength] = useState(36);
  const [epoxyWidth, setEpoxyWidth] = useState(6);
  const [epoxyDiameter, setEpoxyDiameter] = useState(18);
  const [epoxyDepth, setEpoxyDepth] = useState(1.25);
  const [epoxyRatio, setEpoxyRatio] = useState<'1:1' | '2:1' | '3:1'>('2:1');
  const [epoxyWastePct, setEpoxyWastePct] = useState(10);

  // 3. 3D Filament State
  const [filMatId, setFilMatId] = useState('PETG');
  const [filInputMode, setFilInputMode] = useState<'grams' | 'meters'>('grams');
  const [filGrams, setFilGrams] = useState(145);
  const [filMeters, setFilMeters] = useState(47.5);
  const [filDiameter, setFilDiameter] = useState<1.75 | 2.85>(1.75);
  const [spoolPrice, setSpoolPrice] = useState(22);
  const [spoolWeightG, setSpoolWeightG] = useState(1000);
  const [printHours, setPrintHours] = useState(5.5);
  const [printerWatts, setPrinterWatts] = useState(140);
  const [kwhRate, setKwhRate] = useState(0.16);
  const [hardwareCost, setHardwareCost] = useState(1.5);
  const [failurePct, setFailurePct] = useState(10);
  const [markupMult, setMarkupMult] = useState(3.5);

  // 4. Shop Conversions & Kerf State
  const [fracText, setFracText] = useState('3/4');
  const [decimalIn, setDecimalIn] = useState(0.75);
  const [millimeters, setMillimeters] = useState(19.05);
  const [kerfUnit, setKerfUnit] = useState<'mm' | 'in'>('mm');
  const [nominalDim, setNominalDim] = useState(12);
  const [kerfWidth, setKerfWidth] = useState(0.14);
  const [fitStyle, setFitStyle] = useState<'tight' | 'snug' | 'slip'>('snug');
  const [chartSearch, setChartSearch] = useState('');

  useEffect(() => {
    if (activeCalcSlug) {
      document.title = toolMeta.seoTitle;
    } else if (activeTool === 'cad') {
      document.title = 'BenchCraft 3D CAD Studio — Free Browser Parametric 3D CAD & STL/3MF Export';
    } else if (isCutPlanningTool(activeTool)) {
      document.title = 'Cut & Cost Planning (2D Sheet Optimizer, 1D Lumber & Offcuts) — BenchCraft Tools';
    } else if (isLaserTool(activeTool)) {
      document.title = 'Laser Tools (Boxes.py Laser Box & Atomm Craft Lab) — BenchCraft Tools';
    } else {
      document.title = 'Free Workshop Tools (Calculators, 3D CAD, Cut & Cost Planning, Laser Tools) — BenchCraft';
    }
  }, [activeTool, activeCalcSlug, toolMeta.seoTitle]);

  useEffect(() => {
    if (!activeTool) return;
    const t = window.setTimeout(() => {
      expandedPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
    return () => window.clearTimeout(t);
  }, [activeTool]);

  const handleToggleTool = (toolId: WorkshopToolId) => {
    if (activeTool === toolId) {
      onSelectTool(null);
    } else {
      onSelectTool(toolId);
    }
  };

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  // --- Computed Results ---
  const boardMetrics = useMemo(() => {
    let netBf = 0;
    let totalLinearFt = 0;
    let totalSqFt = 0;
    const rowBf = boards.map((b) => {
      const lenFt = b.lengthUnit === 'ft' ? b.lengthVal : b.lengthVal / 12;
      const bf = ((b.thicknessIn * b.widthIn * lenFt) / 12) * b.qty;
      netBf += bf;
      totalLinearFt += lenFt * b.qty;
      totalSqFt += ((b.widthIn / 12) * lenFt) * b.qty;
      return { id: b.id, bf };
    });
    const wasteBf = netBf * (wastePct / 100);
    const orderBf = netBf + wasteBf;
    const totalCost = orderBf * pricePerBf;
    return { rowBf, netBf, wasteBf, orderBf, totalLinearFt, totalSqFt, totalCost };
  }, [boards, wastePct, pricePerBf]);

  const epoxyMetrics = useMemo(() => {
    const toIn = epoxyUnit === 'mm' ? 1 / 25.4 : 1;
    const dIn = epoxyDepth * toIn;
    let cubicIn = 0;
    if (epoxyShape === 'rect') {
      cubicIn = epoxyLength * toIn * (epoxyWidth * toIn) * dIn;
    } else {
      const r = (epoxyDiameter * toIn) / 2;
      cubicIn = Math.PI * r * r * dIn;
    }
    const baseFlOz = cubicIn * 0.554112554;
    const totalFlOz = baseFlOz * (1 + epoxyWastePct / 100);
    const totalMl = totalFlOz * 29.5735;
    const totalGallons = totalFlOz / 128;
    const ratioParts = epoxyRatio === '1:1' ? [1, 1] : epoxyRatio === '2:1' ? [2, 1] : [3, 1];
    const sumParts = ratioParts[0] + ratioParts[1];
    const partAFlOz = (totalFlOz * ratioParts[0]) / sumParts;
    const partBFlOz = (totalFlOz * ratioParts[1]) / sumParts;
    const partAMl = (totalMl * ratioParts[0]) / sumParts;
    const partBMl = (totalMl * ratioParts[1]) / sumParts;
    const isDeepPour = dIn > 0.35;
    return {
      cubicIn,
      totalFlOz,
      totalMl,
      totalGallons,
      partAFlOz,
      partBFlOz,
      partAMl,
      partBMl,
      isDeepPour,
    };
  }, [epoxyShape, epoxyUnit, epoxyLength, epoxyWidth, epoxyDiameter, epoxyDepth, epoxyRatio, epoxyWastePct]);

  const filamentMetrics = useMemo(() => {
    const mat = FILAMENT_MATERIALS.find((m) => m.id === filMatId) || FILAMENT_MATERIALS[0];
    const radiusCm = (filDiameter / 2) / 10;
    const areaCm2 = Math.PI * radiusCm * radiusCm;
    const gramsPerMeter = areaCm2 * 100 * mat.density;
    const effGrams = filInputMode === 'grams' ? filGrams : filMeters * gramsPerMeter;
    const effMeters = filInputMode === 'meters' ? filMeters : effGrams / gramsPerMeter;
    const materialCost = (effGrams / Math.max(1, spoolWeightG)) * spoolPrice;
    const kwhUsed = (printerWatts / 1000) * printHours;
    const powerCost = kwhUsed * kwhRate;
    const baseDirect = materialCost + powerCost + hardwareCost;
    const trueCost = baseDirect * (1 + failurePct / 100);
    const retailPrice = trueCost * markupMult;
    const profit = retailPrice - trueCost;
    const spoolsNeeded = effGrams / Math.max(1, spoolWeightG);
    return {
      mat,
      effGrams,
      effMeters,
      materialCost,
      powerCost,
      kwhUsed,
      trueCost,
      retailPrice,
      profit,
      spoolsNeeded,
    };
  }, [
    filMatId,
    filInputMode,
    filGrams,
    filMeters,
    filDiameter,
    spoolPrice,
    spoolWeightG,
    printHours,
    printerWatts,
    kwhRate,
    hardwareCost,
    failurePct,
    markupMult,
  ]);

  const nearest64 = useMemo(() => formatNearest64th(decimalIn), [decimalIn]);

  const kerfMetrics = useMemo(() => {
    const clearance =
      kerfUnit === 'mm'
        ? fitStyle === 'tight'
          ? 0
          : fitStyle === 'snug'
            ? 0.05
            : 0.15
        : fitStyle === 'tight'
          ? 0
          : fitStyle === 'snug'
            ? 0.002
            : 0.006;
    const tabCutDim = nominalDim + kerfWidth - clearance;
    const slotCutDim = Math.max(0, nominalDim - kerfWidth + clearance);
    return { tabCutDim, slotCutDim, clearance };
  }, [nominalDim, kerfWidth, fitStyle, kerfUnit]);

  const filteredChart = useMemo(() => {
    const q = chartSearch.trim().toLowerCase();
    if (!q) return SHOP_FRACTION_CHART;
    return SHOP_FRACTION_CHART.filter(
      (r) =>
        r.frac.toLowerCase().includes(q) ||
        String(r.mm).includes(q) ||
        r.note.toLowerCase().includes(q)
    );
  }, [chartSearch]);

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb + Hub Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:border-[#B45309] hover:text-[#B45309] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to BenchCraft Feed
        </button>
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#78716C]">
          <span>10 Free Browser Workshop Tools • Zero Login Required • Hover any ? for quick tips</span>
        </div>
      </div>

      {/* Unified Tools Hero Banner */}
      <section className="rounded-3xl border border-[#DFD3C3] bg-gradient-to-br from-[#1C1917] via-[#29221D] to-[#1F1A17] p-5 sm:p-7 text-stone-100 shadow-md print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Wrench className="h-3.5 w-3.5" />
              BenchCraft Workshop Toolkit
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-white leading-tight">
              Free Makerspace Tools — Pick Any Tool Below to Expand It
            </h1>
            <p className="text-sm text-stone-300 leading-relaxed">
              Every free browser tool on BenchCraft organized into 4 clear categories: <strong>Calculators</strong>,{' '}
              <strong>3D CAD</strong>, <strong>Cut and Cost Planning</strong>, and <strong>Laser Tools</strong>.
              Click any tool to open it right on this page — everything runs free and locally in your browser.
            </p>
          </div>
          {activeTool && (
            <button
              type="button"
              onClick={() => onSelectTool(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500 hover:text-stone-950 transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Collapse Open Tool
            </button>
          )}
        </div>
      </section>

      {/* ================================================================== */}
      {/* 4 CATEGORY BOXES — CLICK ANY TOOL TO EXPAND IT BELOW               */}
      {/* ================================================================== */}
      <section aria-label="Workshop Tool Categories" className="grid grid-cols-1 gap-5 lg:grid-cols-2 print:hidden">
        {/* BOX 1: CALCULATORS */}
        <div className="flex flex-col justify-between rounded-3xl border border-amber-200/90 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-950">
                <Calculator className="h-3 w-3 text-[#B45309]" />
                Box 1 • 4 Tools
              </span>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917] inline-flex items-center gap-1.5">
                Calculators
                <HelpTip
                  title="Workshop Calculators"
                  text="Skip scratch-paper errors! Every calculator updates live as you type and includes a 1-click Copy button for quotes or lumber-yard trips."
                />
              </h2>
              <p className="text-xs text-[#57534E]">
                Quick, mistake-proof workshop math for hardwood lumber, epoxy resin pours, 3D filament pricing, and fractions/mm.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MAKER_TOOLS.map((t) => {
              const Icon = TOOL_ICONS[t.slug];
              const isOpen = activeTool === t.slug;
              return (
                <a
                  key={t.slug}
                  href={getWorkshopToolHref(t.slug)}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      handleToggleTool(t.slug);
                    }
                  }}
                  className={`group flex items-start justify-between gap-2.5 rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                    isOpen
                      ? 'border-[#B45309] bg-amber-50/90 ring-2 ring-amber-400/40 shadow-xs'
                      : 'border-[#EAE0D3] bg-[#FFFDF9] hover:border-[#B45309] hover:bg-amber-50/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: t.accentColor }}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1C1917] group-hover:text-[#B45309] leading-snug">
                        {t.shortTitle}
                      </div>
                      <div className="text-[11px] text-[#78716C] mt-0.5 line-clamp-2 leading-snug">
                        {t.badge}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`mt-0.5 shrink-0 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isOpen
                        ? 'bg-[#B45309] text-white'
                        : 'bg-[#F3ECE2] text-[#57534E] group-hover:bg-amber-100 group-hover:text-[#92400E]'
                    }`}
                  >
                    {isOpen ? (
                      <>
                        Open <ChevronUp className="h-3 w-3" />
                      </>
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </span>
                </a>
              );
            })}
          </div>
        </div>

        {/* BOX 2: 3D CAD */}
        <div className="flex flex-col justify-between rounded-3xl border border-teal-200/90 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-950">
                <Box className="h-3 w-3 text-[#0F766E]" />
                Box 2 • 3D Modeling &amp; Printing
              </span>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917] inline-flex items-center gap-1.5">
                3D CAD
                <HelpTip
                  title="Browser 3D CAD Studio"
                  text="Combine Solid shapes with Hole cutouts, pick from 20+ generators like Gridfinity bins & bolts, check overhangs, and download slicer-ready STL or 3MF files. Your project auto-saves locally."
                />
              </h2>
              <p className="text-xs text-[#57534E]">
                Design 3D-printable brackets, enclosures, Gridfinity bins, gears, signs &amp; QR plaques right in your browser.
              </p>
            </div>
          </div>

          <a
            href={getWorkshopToolHref('cad')}
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                e.preventDefault();
                handleToggleTool('cad');
              }
            }}
            className={`group flex flex-1 flex-col justify-between gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
              activeTool === 'cad'
                ? 'border-[#0F766E] bg-teal-50/90 ring-2 ring-teal-400/40 shadow-xs'
                : 'border-[#DFECE9] bg-[#F8FCFB] hover:border-[#0F766E] hover:bg-teal-50/40'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-white shadow-xs">
                  <Box className="h-5 w-5" />
                </span>
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#1C1917] group-hover:text-[#0F766E]">
                    BenchCraft 3D CAD Studio
                  </div>
                  <p className="text-xs text-[#57534E] leading-relaxed">
                    Solid/Hole cutouts, named #variables, 2D Sketch-to-3D Extrude &amp; Revolve, Prompt-to-CAD, overhang heatmap, and direct STL / 3MF / OBJ / SVG export.
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  activeTool === 'cad'
                    ? 'bg-[#0F766E] text-white'
                    : 'bg-teal-100 text-teal-950 group-hover:bg-[#0F766E] group-hover:text-white'
                }`}
              >
                {activeTool === 'cad' ? (
                  <>
                    Expanded <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Expand <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                'Solid / Hole CSG',
                'Gridfinity & Threads',
                '2D Sketch & Prompt-to-CAD',
                'Overhang Check',
                'STL / 3MF / SVG',
              ].map((pill) => (
                <span
                  key={pill}
                  className="rounded-full border border-teal-200/80 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-teal-900"
                >
                  {pill}
                </span>
              ))}
            </div>
          </a>
        </div>

        {/* BOX 3: CUT AND COST PLANNING */}
        <div className="flex flex-col justify-between rounded-3xl border border-orange-200/90 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-950">
                <Scissors className="h-3 w-3 text-[#9A3412]" />
                Box 3 • 3 Tools
              </span>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917] inline-flex items-center gap-1.5">
                Cut and Cost Planning
                <HelpTip
                  title="Cut & Cost Planning"
                  text="Type inches (even fractions like 24 3/4) or millimeters. Every plan factors in your saw blade kerf, lets you lock wood grain direction, and reuses your saved shop scrap first!"
                />
              </h2>
              <p className="text-xs text-[#57534E]">
                Lay out plywood sheets, optimize 2×4 &amp; board lengths, recycle shop offcuts, and compare sheet prices before cutting.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {CUT_PLANNING_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const isOpen = activeTool === tool.id;
              return (
                <a
                  key={tool.id}
                  href={getWorkshopToolHref(tool.id)}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      handleToggleTool(tool.id);
                    }
                  }}
                  className={`group flex items-start justify-between gap-3 rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                    isOpen
                      ? 'border-[#9A3412] bg-orange-50/90 ring-2 ring-orange-400/40 shadow-xs'
                      : 'border-[#EFE2D5] bg-[#FFFDF9] hover:border-[#9A3412] hover:bg-orange-50/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#9A3412] text-white">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-[#1C1917] group-hover:text-[#9A3412]">
                          {tool.title}
                        </span>
                        <span className="rounded-full bg-orange-100/80 px-2 py-0.5 text-[10px] font-semibold text-orange-900">
                          {tool.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#57534E] mt-0.5 leading-snug">{tool.desc}</p>
                    </div>
                  </div>
                  <span
                    className={`mt-1 shrink-0 inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      isOpen
                        ? 'bg-[#9A3412] text-white'
                        : 'bg-[#F3ECE2] text-[#57534E] group-hover:bg-orange-100 group-hover:text-[#9A3412]'
                    }`}
                  >
                    {isOpen ? (
                      <>
                        Open <ChevronUp className="h-3 w-3" />
                      </>
                    ) : (
                      <>
                        Expand <ChevronDown className="h-3 w-3" />
                      </>
                    )}
                  </span>
                </a>
              );
            })}
          </div>
        </div>

        {/* BOX 4: LASER TOOLS */}
        <div className="flex flex-col justify-between rounded-3xl border border-purple-200/90 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-purple-950">
                <Sparkles className="h-3 w-3 text-[#7E22CE]" />
                Box 4 • 2 Tools
              </span>
              <h2 className="font-editorial text-xl font-bold text-[#1C1917] inline-flex items-center gap-1.5">
                Laser Tools
                <HelpTip
                  title="Laser Box & Craft Lab"
                  text="Exports exact 1:1 mm SVG and AutoCAD R12 DXF ready for LightBurn, xTool Creative Space, and Glowforge — plus photo dithering and tested diode/CO2/fiber settings."
                />
              </h2>
              <p className="text-xs text-[#57534E]">
                Create press-fit finger-joint boxes, living hinges, dithered photo engravings, craft coasters &amp; tested laser settings.
              </p>
            </div>
          </div>

          <div className="flex-1 flex flex-col justify-center space-y-2.5">
            {LASER_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const isOpen = activeTool === tool.id;
              return (
                <a
                  key={tool.id}
                  href={getWorkshopToolHref(tool.id)}
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      handleToggleTool(tool.id);
                    }
                  }}
                  className={`group flex items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                    isOpen
                      ? 'border-[#7E22CE] bg-purple-50/90 ring-2 ring-purple-400/40 shadow-xs'
                      : 'border-[#EBE2F5] bg-[#FDFBFF] hover:border-[#7E22CE] hover:bg-purple-50/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#7E22CE] text-white">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-bold text-[#1C1917] group-hover:text-[#7E22CE]">
                          {tool.title}
                        </span>
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-purple-900">
                          {tool.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#57534E] mt-1 leading-snug">{tool.desc}</p>
                    </div>
                  </div>
                  <span
                    className={`mt-1 shrink-0 inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      isOpen
                        ? 'bg-[#7E22CE] text-white'
                        : 'bg-[#F3ECE2] text-[#57534E] group-hover:bg-purple-100 group-hover:text-[#7E22CE]'
                    }`}
                  >
                    {isOpen ? (
                      <>
                        Open <ChevronUp className="h-3 w-3" />
                      </>
                    ) : (
                      <>
                        Expand <ChevronDown className="h-3 w-3" />
                      </>
                    )}
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================================================================== */}
      {/* EXPANDED ACTIVE TOOL WORKSPACE                                     */}
      {/* ================================================================== */}
      <div ref={expandedPanelRef} className="scroll-mt-24">
        {/* EXPANDED: 3D CAD STUDIO */}
        {activeTool === 'cad' && (
          <Suspense
            fallback={
              <div className="rounded-3xl border border-[#DFD3C3] bg-[#1A1614] p-16 text-center text-stone-200 space-y-3">
                <Loader2 className="h-7 w-7 animate-spin text-amber-400 mx-auto" />
                <div className="font-editorial text-lg font-bold text-white">
                  Expanding BenchCraft 3D CAD Studio...
                </div>
                <p className="text-xs text-stone-400">
                  Initializing Three.js WebGL viewport, CSG Boolean kernel &amp; parametric generators
                </p>
              </div>
            }
          >
            <BenchCraftCadStudio
              embedded
              onBack={() => onSelectTool(null)}
            />
          </Suspense>
        )}

        {/* EXPANDED: CUT AND COST PLANNING OR LASER TOOLS */}
        {(isCutPlanningTool(activeTool) || isLaserTool(activeTool)) && (
          <Suspense
            fallback={
              <div className="rounded-3xl border border-[#DFD3C3] bg-[#1A1614] p-16 text-center text-stone-200 space-y-3">
                <Loader2 className="h-7 w-7 animate-spin text-amber-400 mx-auto" />
                <div className="font-editorial text-lg font-bold text-white">
                  Expanding {isLaserTool(activeTool) ? 'Laser Tools' : 'Cut & Cost Planning'}...
                </div>
                <p className="text-xs text-stone-400">
                  Loading optimizers, SVG/DXF exporters &amp; your saved browser workspace
                </p>
              </div>
            }
          >
            <BenchCraftCutStudio
              embedded
              initialTab={activeTool as StudioTab}
              modeGroup={isLaserTool(activeTool) ? 'laser-tools' : 'cut-planning'}
              onBack={() => onSelectTool(null)}
              onActiveTabChange={(tab) => onSelectTool(tab)}
            />
          </Suspense>
        )}

        {/* EXPANDED: CALCULATOR + CONTEXTUAL GEAR RAIL */}
        {activeCalcSlug && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DFD3C3] bg-[#1C1917] px-4 py-3 text-white shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Calculators
                </span>
                <span className="font-editorial text-sm sm:text-base font-bold text-white">
                  {toolMeta.title}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCalcFaqOpen(true);
                    window.setTimeout(
                      () => calcFaqRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                      60
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500 hover:text-stone-950 transition-colors cursor-pointer"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  FAQs &amp; Tips
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTool(null)}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-stone-200 hover:bg-white/20 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Close
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              <div className="lg:col-span-8 space-y-6">
          {/* ================================================================ */}
          {/* 1. BOARD FOOT & LUMBER COST CALCULATOR                           */}
          {/* ================================================================ */}
          {currentSlug === 'board-foot-calculator' && (
            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE6DA] pb-4">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                    Multi-Board Cut List &amp; Hardwood Cost
                  </h2>
                  <p className="text-xs text-[#78716C] font-mono-tech mt-0.5">
                    {toolMeta.formulaSummary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setBoards((prev) => [
                      ...prev,
                      {
                        id: Date.now(),
                        label: `Board #${prev.length + 1}`,
                        thicknessIn: 1,
                        widthIn: 6,
                        lengthVal: 8,
                        lengthUnit: 'ft',
                        qty: 1,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-[#B45309] hover:text-white transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Board Row
                </button>
              </div>

              {/* Quick Quarter-Thickness Helper + Species Pricing */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-2xl bg-[#FAF6F0] border border-[#EFE6DA] p-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-bold text-[#1C1917]">Lumber Price ($ / Board Foot)</label>
                    <span className="font-mono-tech font-bold text-[#B45309]">${pricePerBf.toFixed(2)}/BF</span>
                  </div>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={pricePerBf}
                    onChange={(e) => setPricePerBf(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 font-mono-tech text-xs"
                  />
                  <div className="flex flex-wrap gap-1">
                    {SPECIES_PRESETS.map((sp) => (
                      <button
                        key={sp.label}
                        type="button"
                        onClick={() => setPricePerBf(sp.price)}
                        className="rounded-full border border-[#DFD3C3] bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#57534E] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                      >
                        {sp.label} (${sp.price})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-bold text-[#1C1917] inline-flex items-center gap-1">
                      Waste &amp; Milling Allowance
                      <HelpTip
                        title="Why Add Lumber Waste?"
                        text="Hardwood boards have rough ends, sapwood, knots, and planer loss. Add 15% for clean FAS boards or 20–25% for rustic lumber and grain matching."
                      />
                    </label>
                    <span className="font-mono-tech font-bold text-[#B45309]">{wastePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={35}
                    step={5}
                    value={wastePct}
                    onChange={(e) => setWastePct(Number(e.target.value))}
                    className="w-full accent-[#B45309]"
                  />
                  <p className="text-[11px] text-[#78716C]">
                    15% for clean FAS boards • 20–25% for knots, sapwood &amp; grain matching.
                  </p>
                </div>
              </div>

              {/* Board Rows */}
              <div className="space-y-3">
                {boards.map((b, idx) => {
                  const rowRes = boardMetrics.rowBf.find((r) => r.id === b.id);
                  return (
                    <div
                      key={b.id}
                      className="rounded-2xl border border-[#E6DCD0] bg-[#FFFDF9] p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={b.label}
                          onChange={(e) =>
                            setBoards((prev) =>
                              prev.map((row) =>
                                row.id === b.id ? { ...row, label: e.target.value } : row
                              )
                            )
                          }
                          className="font-semibold text-xs text-[#1C1917] bg-transparent border-b border-transparent focus:border-[#B45309] focus:outline-none"
                          aria-label={`Row ${idx + 1} label`}
                        />
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono-tech text-[11px] font-bold text-amber-950">
                            {(rowRes?.bf || 0).toFixed(2)} BF
                          </span>
                          {boards.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setBoards((prev) => prev.filter((r) => r.id !== b.id))}
                              className="rounded-lg p-1 text-[#78716C] hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              aria-label="Remove board row"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                        <div>
                          <label className="flex items-center gap-1 text-[10px] font-semibold uppercase text-[#78716C] mb-1">
                            Thickness (in)
                            <HelpTip
                              title="Rough Quarter Thickness (4/4, 8/4)"
                              text="Lumber yards price wood by rough thickness BEFORE planing: 4/4 = 1&quot; rough (planes to ~3/4&quot;), 8/4 = 2&quot; rough. Always enter the rough thickness you are buying."
                            />
                          </label>
                          <input
                            type="number"
                            step="0.25"
                            min="0.25"
                            value={b.thicknessIn}
                            onChange={(e) =>
                              setBoards((prev) =>
                                prev.map((row) =>
                                  row.id === b.id
                                    ? { ...row, thicknessIn: Math.max(0.125, Number(e.target.value) || 0) }
                                    : row
                                )
                              )
                            }
                            className="w-full rounded-xl border border-[#D8CBB8] bg-white px-2.5 py-1.5 font-mono-tech text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-[#78716C] mb-1">
                            Width (in)
                          </label>
                          <input
                            type="number"
                            step="0.25"
                            min="0.25"
                            value={b.widthIn}
                            onChange={(e) =>
                              setBoards((prev) =>
                                prev.map((row) =>
                                  row.id === b.id
                                    ? { ...row, widthIn: Math.max(0.25, Number(e.target.value) || 0) }
                                    : row
                                )
                              )
                            }
                            className="w-full rounded-xl border border-[#D8CBB8] bg-white px-2.5 py-1.5 font-mono-tech text-xs"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-2">
                          <label className="block text-[10px] font-semibold uppercase text-[#78716C] mb-1">
                            Length
                          </label>
                          <div className="flex gap-1">
                            <input
                              type="number"
                              step="0.5"
                              min="0.5"
                              value={b.lengthVal}
                              onChange={(e) =>
                                setBoards((prev) =>
                                  prev.map((row) =>
                                    row.id === b.id
                                      ? { ...row, lengthVal: Math.max(0.5, Number(e.target.value) || 0) }
                                      : row
                                  )
                                )
                              }
                              className="w-full rounded-xl border border-[#D8CBB8] bg-white px-2.5 py-1.5 font-mono-tech text-xs"
                            />
                            <select
                              value={b.lengthUnit}
                              onChange={(e) =>
                                setBoards((prev) =>
                                  prev.map((row) =>
                                    row.id === b.id
                                      ? { ...row, lengthUnit: e.target.value as 'ft' | 'in' }
                                      : row
                                  )
                                )
                              }
                              className="rounded-xl border border-[#D8CBB8] bg-white px-2 py-1.5 text-xs font-semibold"
                            >
                              <option value="ft">ft</option>
                              <option value="in">in</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold uppercase text-[#78716C] mb-1">
                            Qty
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={b.qty}
                            onChange={(e) =>
                              setBoards((prev) =>
                                prev.map((row) =>
                                  row.id === b.id
                                    ? { ...row, qty: Math.max(1, Math.round(Number(e.target.value) || 1)) }
                                    : row
                                )
                              )
                            }
                            className="w-full rounded-xl border border-[#D8CBB8] bg-white px-2.5 py-1.5 font-mono-tech text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {QUARTER_PRESETS.map((qp) => (
                          <button
                            key={qp.label}
                            type="button"
                            onClick={() =>
                              setBoards((prev) =>
                                prev.map((row) =>
                                  row.id === b.id ? { ...row, thicknessIn: qp.val } : row
                                )
                              )
                            }
                            className={`rounded-md px-2 py-0.5 font-mono-tech text-[10px] font-semibold cursor-pointer ${
                              b.thicknessIn === qp.val
                                ? 'bg-[#1C1917] text-amber-300'
                                : 'bg-[#F3ECE2] text-[#57534E] hover:bg-[#E7D8C5]'
                            }`}
                          >
                            {qp.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Totals Readout */}
              <div className="rounded-2xl bg-[#1C1917] p-5 text-white space-y-4">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">Net Board Feet</div>
                    <div className="font-mono-tech text-2xl font-bold text-white">
                      {boardMetrics.netBf.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-amber-300">
                      Order w/ {wastePct}% Waste
                    </div>
                    <div className="font-mono-tech text-2xl font-bold text-amber-400">
                      {boardMetrics.orderBf.toFixed(2)} BF
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-300">
                      Est. Lumber Total
                    </div>
                    <div className="font-mono-tech text-2xl font-bold text-emerald-400">
                      ${boardMetrics.totalCost.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">
                      Linear / Surface
                    </div>
                    <div className="font-mono-tech text-sm font-semibold text-stone-200 mt-1">
                      {boardMetrics.totalLinearFt.toFixed(1)} lin ft • {boardMetrics.totalSqFt.toFixed(1)} sq ft
                    </div>
                  </div>
                </div>
                <div className="flex justify-end border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'bf',
                        `BenchCraft Lumber Cut List\n${boards
                          .map((b) => `- ${b.label}: ${b.qty}x (${b.thicknessIn}" × ${b.widthIn}" × ${b.lengthVal}${b.lengthUnit})`)
                          .join('\n')}\nNet: ${boardMetrics.netBf.toFixed(2)} BF | With ${wastePct}% Waste: ${boardMetrics.orderBf.toFixed(2)} BF | Est Cost @ $${pricePerBf.toFixed(2)}/BF: $${boardMetrics.totalCost.toFixed(2)}\nhttps://benchcraft.cloud/tools/board-foot-calculator`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-white/20 cursor-pointer"
                  >
                    {copiedId === 'bf' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === 'bf' ? 'Cut List Copied!' : 'Copy Lumber Cut List'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 2. EPOXY RESIN VOLUME & MIX RATIO CALCULATOR                     */}
          {/* ================================================================ */}
          {currentSlug === 'epoxy-resin-calculator' && (
            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE6DA] pb-4">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                    Epoxy Pour Volume &amp; Part A / Part B Mix
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Switch between rectangular river tables/molds and circular coasters or tabletops.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEpoxyShape('rect')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      epoxyShape === 'rect' ? 'bg-[#1C1917] text-amber-200' : 'bg-[#FAF6F0] text-[#57534E]'
                    }`}
                  >
                    Rectangular
                  </button>
                  <button
                    type="button"
                    onClick={() => setEpoxyShape('round')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      epoxyShape === 'round' ? 'bg-[#1C1917] text-amber-200' : 'bg-[#FAF6F0] text-[#57534E]'
                    }`}
                  >
                    Round / Circle
                  </button>
                  <button
                    type="button"
                    onClick={() => setEpoxyUnit((u) => (u === 'in' ? 'mm' : 'in'))}
                    className="rounded-lg border border-[#D8CBB8] bg-white px-2.5 py-1.5 font-mono-tech text-xs font-bold text-[#B45309] cursor-pointer"
                  >
                    Units: {epoxyUnit}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {epoxyShape === 'rect' ? (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-[#44403C] mb-1">
                        Length ({epoxyUnit})
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min="0.1"
                        value={epoxyLength}
                        onChange={(e) => setEpoxyLength(Math.max(0.1, Number(e.target.value) || 0))}
                        className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#44403C] mb-1">
                        Width ({epoxyUnit})
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min="0.1"
                        value={epoxyWidth}
                        onChange={(e) => setEpoxyWidth(Math.max(0.1, Number(e.target.value) || 0))}
                        className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                      />
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Diameter ({epoxyUnit})
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min="0.1"
                      value={epoxyDiameter}
                      onChange={(e) => setEpoxyDiameter(Math.max(0.1, Number(e.target.value) || 0))}
                      className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Pour Depth ({epoxyUnit})
                  </label>
                  <input
                    type="number"
                    step="0.125"
                    min="0.05"
                    value={epoxyDepth}
                    onChange={(e) => setEpoxyDepth(Math.max(0.05, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-2xl bg-[#FAF6F0] border border-[#EFE6DA] p-4">
                <div>
                  <label className="block text-xs font-bold text-[#1C1917] mb-1.5">
                    Mix Ratio (Resin A : Hardener B)
                  </label>
                  <div className="flex gap-2">
                    {(['1:1', '2:1', '3:1'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setEpoxyRatio(r)}
                        className={`flex-1 rounded-xl px-3 py-2 font-mono-tech text-xs font-bold cursor-pointer ${
                          epoxyRatio === r
                            ? 'bg-[#BE185D] text-white'
                            : 'border border-[#D8CBB8] bg-white text-[#44403C]'
                        }`}
                      >
                        {r} {r === '1:1' ? 'Tabletop' : r === '2:1' ? 'Deep Pour' : 'Casting'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label className="font-bold text-[#1C1917]">Overpour / Bucket Loss Buffer</label>
                    <span className="font-mono-tech font-bold text-[#BE185D]">{epoxyWastePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={25}
                    step={5}
                    value={epoxyWastePct}
                    onChange={(e) => setEpoxyWastePct(Number(e.target.value))}
                    className="w-full accent-[#BE185D]"
                  />
                </div>
              </div>

              {epoxyMetrics.isDeepPour && epoxyRatio === '1:1' && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                  <strong>Deep-Pour Warning:</strong> Your pour exceeds 3/8" depth. Switch to a slow-curing <strong>2:1 Deep-Pour Epoxy</strong> (or pour in multiple thin layers) so exothermic heat does not crack or yellow the resin.
                </div>
              )}

              <div className="rounded-2xl bg-[#1C1917] p-5 text-white space-y-4">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">Total Fluid Oz</div>
                    <div className="font-mono-tech text-2xl font-bold text-amber-400">
                      {epoxyMetrics.totalFlOz.toFixed(1)} oz
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">Total Milliliters</div>
                    <div className="font-mono-tech text-2xl font-bold text-white">
                      {Math.round(epoxyMetrics.totalMl).toLocaleString()} mL
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">US Gallons</div>
                    <div className="font-mono-tech text-2xl font-bold text-emerald-400">
                      {epoxyMetrics.totalGallons.toFixed(2)} gal
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">Volume (in³)</div>
                    <div className="font-mono-tech text-xl font-bold text-stone-200 mt-0.5">
                      {epoxyMetrics.cubicIn.toFixed(1)} in³
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-white/10 pt-3">
                  <div className="rounded-xl bg-white/10 px-4 py-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Part A — Epoxy Resin ({epoxyRatio.split(':')[0]} parts)
                    </div>
                    <div className="font-mono-tech text-lg font-bold text-white mt-0.5">
                      {epoxyMetrics.partAFlOz.toFixed(1)} fl oz{' '}
                      <span className="text-xs font-normal text-stone-300">
                        ({Math.round(epoxyMetrics.partAMl).toLocaleString()} mL)
                      </span>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/10 px-4 py-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-pink-300">
                      Part B — Hardener ({epoxyRatio.split(':')[1]} part)
                    </div>
                    <div className="font-mono-tech text-lg font-bold text-white mt-0.5">
                      {epoxyMetrics.partBFlOz.toFixed(1)} fl oz{' '}
                      <span className="text-xs font-normal text-stone-300">
                        ({Math.round(epoxyMetrics.partBMl).toLocaleString()} mL)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'epoxy',
                        `BenchCraft Epoxy Mix (${epoxyRatio}, +${epoxyWastePct}% buffer)\nTotal: ${epoxyMetrics.totalFlOz.toFixed(1)} fl oz (${Math.round(epoxyMetrics.totalMl)} mL / ${epoxyMetrics.totalGallons.toFixed(2)} gal)\nPart A Resin: ${epoxyMetrics.partAFlOz.toFixed(1)} fl oz (${Math.round(epoxyMetrics.partAMl)} mL)\nPart B Hardener: ${epoxyMetrics.partBFlOz.toFixed(1)} fl oz (${Math.round(epoxyMetrics.partBMl)} mL)\nhttps://benchcraft.cloud/tools/epoxy-resin-calculator`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-white/20 cursor-pointer"
                  >
                    {copiedId === 'epoxy' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === 'epoxy' ? 'Pour Recipe Copied!' : 'Copy Pour Recipe'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 3. 3D PRINTING FILAMENT & PRINT COST CALCULATOR                  */}
          {/* ================================================================ */}
          {currentSlug === 'filament-cost-calculator' && (
            <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE6DA] pb-4">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                    3D Filament Weight, Energy &amp; Shop Price
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Paste slicer grams or meters to compute true part cost and profitable shop pricing.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFilInputMode('grams')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      filInputMode === 'grams' ? 'bg-[#0F766E] text-white' : 'bg-[#FAF6F0] text-[#57534E]'
                    }`}
                  >
                    By Grams (g)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilInputMode('meters')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      filInputMode === 'meters' ? 'bg-[#0F766E] text-white' : 'bg-[#FAF6F0] text-[#57534E]'
                    }`}
                  >
                    By Length (m)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">Material</label>
                  <select
                    value={filMatId}
                    onChange={(e) => {
                      const next = FILAMENT_MATERIALS.find((m) => m.id === e.target.value);
                      setFilMatId(e.target.value);
                      if (next) setSpoolPrice(next.defaultPrice);
                    }}
                    className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs font-semibold"
                  >
                    {FILAMENT_MATERIALS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                {filInputMode === 'grams' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Slicer Filament Weight (g)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={filGrams}
                      onChange={(e) => setFilGrams(Math.max(0.1, Number(e.target.value) || 0))}
                      className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Filament Length (meters)
                    </label>
                    <input
                      type="number"
                      min="0.1"
                      step="0.5"
                      value={filMeters}
                      onChange={(e) => setFilMeters(Math.max(0.1, Number(e.target.value) || 0))}
                      className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Filament Diameter
                  </label>
                  <select
                    value={filDiameter}
                    onChange={(e) => setFilDiameter(Number(e.target.value) as 1.75 | 2.85)}
                    className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 font-mono-tech text-xs font-semibold"
                  >
                    <option value={1.75}>1.75 mm (Standard)</option>
                    <option value={2.85}>2.85 mm (Ultimaker/LulzBot)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Spool Price ($)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={spoolPrice}
                    onChange={(e) => setSpoolPrice(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Spool Weight (g)
                  </label>
                  <input
                    type="number"
                    min="100"
                    step="50"
                    value={spoolWeightG}
                    onChange={(e) => setSpoolWeightG(Math.max(50, Number(e.target.value) || 1000))}
                    className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Print Time (hours)
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    step="0.25"
                    value={printHours}
                    onChange={(e) => setPrintHours(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Printer Avg Watts (W)
                  </label>
                  <input
                    type="number"
                    min="20"
                    step="10"
                    value={printerWatts}
                    onChange={(e) => setPrinterWatts(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Electricity ($ / kWh)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={kwhRate}
                    onChange={(e) => setKwhRate(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Inserts / Hardware ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    value={hardwareCost}
                    onChange={(e) => setHardwareCost(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-2xl bg-[#FAF6F0] border border-[#EFE6DA] p-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-bold text-[#1C1917]">Failure / Purge Buffer</span>
                    <span className="font-mono-tech font-bold text-[#0F766E]">{failurePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    step={5}
                    value={failurePct}
                    onChange={(e) => setFailurePct(Number(e.target.value))}
                    className="w-full accent-[#0F766E]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-bold text-[#1C1917]">Shop / Etsy Markup Multiplier</span>
                    <span className="font-mono-tech font-bold text-[#0F766E]">{markupMult.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={6}
                    step={0.5}
                    value={markupMult}
                    onChange={(e) => setMarkupMult(Number(e.target.value))}
                    className="w-full accent-[#0F766E]"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#1C1917] p-5 text-white space-y-4">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">Filament Used</div>
                    <div className="font-mono-tech text-xl font-bold text-white">
                      {filamentMetrics.effGrams.toFixed(0)} g
                    </div>
                    <div className="font-mono-tech text-[11px] text-stone-400">
                      {filamentMetrics.effMeters.toFixed(1)} m ({(filamentMetrics.spoolsNeeded * 100).toFixed(0)}% spool)
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">Material + Power</div>
                    <div className="font-mono-tech text-xl font-bold text-stone-100">
                      ${(filamentMetrics.materialCost + filamentMetrics.powerCost).toFixed(2)}
                    </div>
                    <div className="font-mono-tech text-[11px] text-stone-400">
                      ${filamentMetrics.materialCost.toFixed(2)} fil • ${filamentMetrics.powerCost.toFixed(2)} elec
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-amber-300">True Part Cost</div>
                    <div className="font-mono-tech text-2xl font-bold text-amber-400">
                      ${filamentMetrics.trueCost.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-300">
                      Suggested Retail ({markupMult.toFixed(1)}×)
                    </div>
                    <div className="font-mono-tech text-2xl font-bold text-emerald-400">
                      ${filamentMetrics.retailPrice.toFixed(2)}
                    </div>
                    <div className="font-mono-tech text-[11px] text-emerald-300/80">
                      +${filamentMetrics.profit.toFixed(2)} margin
                    </div>
                  </div>
                </div>
                <div className="flex justify-end border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'fil',
                        `BenchCraft 3D Print Quote (${filMatId})\nWeight: ${filamentMetrics.effGrams.toFixed(1)} g (${filamentMetrics.effMeters.toFixed(1)} m) | Print Time: ${printHours}h\nMaterial: $${filamentMetrics.materialCost.toFixed(2)} | Power: $${filamentMetrics.powerCost.toFixed(2)} | Hardware: $${hardwareCost.toFixed(2)}\nTrue Cost (+${failurePct}% buffer): $${filamentMetrics.trueCost.toFixed(2)} | Suggested Retail (${markupMult}x): $${filamentMetrics.retailPrice.toFixed(2)}\nhttps://benchcraft.cloud/tools/filament-cost-calculator`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-white/20 cursor-pointer"
                  >
                    {copiedId === 'fil' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === 'fil' ? 'Print Quote Copied!' : 'Copy Print Quote'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* 4. WORKSHOP CONVERSIONS, KERF & DRILL BIT CHART                  */}
          {/* ================================================================ */}
          {currentSlug === 'workshop-conversions' && (
            <div className="space-y-6">
              <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-5 shadow-2xs">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#1C1917]">
                    Fractional Inch ↔ Decimal Inch ↔ Millimeters
                  </h2>
                  <p className="text-xs text-[#78716C]">
                    Type any fraction (like <code className="font-mono-tech">1-3/16</code>), decimal inch, or millimeter value for instant 3-way conversion.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Fraction (e.g. 5/8 or 1-3/16)
                    </label>
                    <input
                      type="text"
                      value={fracText}
                      onChange={(e) => {
                        setFracText(e.target.value);
                        const parsed = parseFractionInput(e.target.value);
                        if (parsed !== null) {
                          setDecimalIn(Number(parsed.toFixed(4)));
                          setMillimeters(Number((parsed * 25.4).toFixed(3)));
                        }
                      }}
                      className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2.5 font-mono-tech text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Decimal Inches (in)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={decimalIn}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0);
                        setDecimalIn(v);
                        setMillimeters(Number((v * 25.4).toFixed(3)));
                        setFracText(formatNearest64th(v).label.replace(/"/g, ''));
                      }}
                      className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2.5 font-mono-tech text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Millimeters (mm)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={millimeters}
                      onChange={(e) => {
                        const mm = Math.max(0, Number(e.target.value) || 0);
                        const inc = mm / 25.4;
                        setMillimeters(mm);
                        setDecimalIn(Number(inc.toFixed(4)));
                        setFracText(formatNearest64th(inc).label.replace(/"/g, ''));
                      }}
                      className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2.5 font-mono-tech text-sm font-bold"
                    />
                  </div>
                </div>

                <div className="rounded-2xl bg-[#1C1917] p-4 text-white flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-amber-300">
                      Nearest Woodworker Ruler Mark (1/64&quot;)
                    </div>
                    <div className="font-mono-tech text-2xl font-bold text-white">
                      {nearest64.label}{' '}
                      <span className="text-xs font-normal text-stone-300">
                        ({millimeters.toFixed(2)} mm • {decimalIn.toFixed(4)}&quot;)
                      </span>
                    </div>
                  </div>
                  <div className="font-mono-tech text-xs text-emerald-300">
                    Delta: {nearest64.diffIn >= 0 ? '+' : ''}
                    {nearest64.diffIn.toFixed(4)}&quot;
                  </div>
                </div>
              </div>

              {/* Saw / Laser Kerf Fit Calculator */}
              <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
                      Laser &amp; Saw Kerf Joint Fit Calculator
                    </h3>
                    <p className="text-xs text-[#78716C]">
                      Compensate finger joints, inlays, and CNC slots for exact blade or laser kerf.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (kerfUnit === 'mm') {
                        setKerfUnit('in');
                        setNominalDim(0.5);
                        setKerfWidth(0.125);
                      } else {
                        setKerfUnit('mm');
                        setNominalDim(12);
                        setKerfWidth(0.14);
                      }
                    }}
                    className="rounded-lg border border-[#D8CBB8] bg-[#FAF6F0] px-3 py-1.5 font-mono-tech text-xs font-bold text-[#1D4ED8] cursor-pointer"
                  >
                    Switch to {kerfUnit === 'mm' ? 'Inches (Saw)' : 'Millimeters (Laser/CNC)'}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Target Tab / Slot Width ({kerfUnit})
                    </label>
                    <input
                      type="number"
                      step={kerfUnit === 'mm' ? '0.5' : '0.0625'}
                      value={nominalDim}
                      onChange={(e) => setNominalDim(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Measured Kerf ({kerfUnit})
                    </label>
                    <input
                      type="number"
                      step={kerfUnit === 'mm' ? '0.01' : '0.005'}
                      value={kerfWidth}
                      onChange={(e) => setKerfWidth(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-xl border border-[#D8CBB8] px-3 py-2 font-mono-tech text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Desired Joint Fit
                    </label>
                    <select
                      value={fitStyle}
                      onChange={(e) => setFitStyle(e.target.value as 'tight' | 'snug' | 'slip')}
                      className="w-full rounded-xl border border-[#D8CBB8] bg-white px-3 py-2 text-xs font-semibold"
                    >
                      <option value="tight">Tight Press Fit (Mallet)</option>
                      <option value="snug">Snug Glue Fit (Hand Press)</option>
                      <option value="slip">Easy Slip Fit</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-2xl bg-[#FAF6F0] border border-[#EFE6DA] p-4 font-mono-tech">
                  <div>
                    <div className="text-[10px] font-sans font-bold uppercase tracking-wider text-[#78716C]">
                      Draw Tab / Tenon At
                    </div>
                    <div className="text-lg font-bold text-[#1C1917]">
                      {kerfMetrics.tabCutDim.toFixed(kerfUnit === 'mm' ? 2 : 4)} {kerfUnit}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans font-bold uppercase tracking-wider text-[#78716C]">
                      Draw Slot / Mortise At
                    </div>
                    <div className="text-lg font-bold text-[#1D4ED8]">
                      {kerfMetrics.slotCutDim.toFixed(kerfUnit === 'mm' ? 2 : 4)} {kerfUnit}
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Shop Reference Table */}
              <div className="rounded-3xl border border-[#E6DCD0] bg-white p-6 space-y-3 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-editorial text-lg font-bold text-[#1C1917]">
                    Shop Fraction, Metric &amp; Drill Bit Quick Chart
                  </h3>
                  <input
                    type="text"
                    value={chartSearch}
                    onChange={(e) => setChartSearch(e.target.value)}
                    placeholder="Filter e.g. 3/8, 12, router..."
                    className="rounded-full border border-[#DFD3C3] bg-[#FAF6F0] px-3 py-1 text-xs"
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#EFE6DA] text-[10px] uppercase tracking-wider text-[#78716C]">
                      <tr>
                        <th className="py-2 pr-3">Fraction</th>
                        <th className="py-2 pr-3">Decimal (in)</th>
                        <th className="py-2 pr-3">Metric (mm)</th>
                        <th className="py-2">Common Workshop Use</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3ECE2] font-mono-tech">
                      {filteredChart.map((row) => (
                        <tr key={row.frac} className="hover:bg-[#FCF9F4]">
                          <td className="py-2 pr-3 font-bold text-[#1C1917]">{row.frac}</td>
                          <td className="py-2 pr-3 text-[#44403C]">{row.dec.toFixed(4)}&quot;</td>
                          <td className="py-2 pr-3 font-semibold text-[#B45309]">{row.mm.toFixed(2)} mm</td>
                          <td className="py-2 font-sans text-[#57534E]">{row.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Contextual Calculator FAQs & Plain-English Tips */}
          <div ref={calcFaqRef} className="scroll-mt-24">
            <ComponentFaqPanel
              guideSlug="maker-calculators"
              title={`${toolMeta.shortTitle} — FAQs & Workshop Tips`}
              subtitle={toolMeta.seoDescription}
              extraFaqs={toolMeta.faqs}
              open={calcFaqOpen}
              onOpenChange={setCalcFaqOpen}
            />
          </div>
        </div>
            </div>
          </div>
        )}

        {/* Default Tools Hub FAQs (shown when browsing the 4 boxes with no tool expanded) */}
        {!activeTool && (
          <ComponentFaqPanel
            guideSlug="maker-calculators"
            title="Workshop Tools — Quick FAQs & Plain-English Tips"
            subtitle="Everything runs 100% free and privately in your browser — click any box above to expand a tool, or open FAQs below."
            extraFaqs={[
              {
                q: 'Do I need to install software or create an account to use these tools?',
                a: 'No! All 10 tools across Calculators, 3D CAD, Cut and Cost Planning, and Laser Tools run right inside your web browser for free — no login, no subscription, and your projects auto-save locally on your own device.',
              },
              {
                q: 'Which box should I pick for woodworking vs. 3D printing vs. laser cutting?',
                a: 'Pick Calculators for fast lumber, resin, filament, and fraction/mm math; 3D CAD for 3D-printable parts & STL/3MF files; Cut and Cost Planning for plywood sheet nesting, 2×4 lumber lengths, and shop offcuts; and Laser Tools for Boxes.py finger-joint boxes and Atomm photo engraving.',
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
