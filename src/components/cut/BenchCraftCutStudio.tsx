import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BarChart3,
  Box,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  Hammer,
  HelpCircle,
  Layers,
  Lock,
  PackageCheck,
  Plus,
  Printer,
  Recycle,
  Ruler,
  Scissors,
  ShoppingCart,
  Sparkles,
  Trash2,
  Unlock,
  Wand2,
} from 'lucide-react';
import {
  PART_COLORS,
  SAW_KERF_PRESETS,
  WORKSHOP_PARTNER_LINKS,
  createCabinetSheetPreset,
  createStarterCutDocument,
  createWorkbenchLinearPreset,
  formatArea,
  formatDim,
  formatInputDim,
  formatLinearTotal,
  parseLengthInput,
  type CutStudioDocument,
  type EdgeBandingFlags,
  type LinearPart,
  type LinearStock,
  type SheetPart,
  type ShopOffcut1D,
  type ShopOffcut2D,
  type StockSheet,
  type StudioTab,
  type UnitMode,
} from '../../cut/types';
import { compareSheetSizes, optimizeSheets2D } from '../../cut/sheetOptimizer2D';
import { optimizeLinear1D } from '../../cut/linearOptimizer1D';
import {
  exportCutPlanToCSV,
  exportSheetPlanToDXF,
  exportSheetPlanToSVG,
  triggerFileDownload,
} from '../../cut/exporters';
import { BoxesPyPanel } from './BoxesPyPanel';
import { AtommLabPanel } from './AtommLabPanel';
import { ComponentFaqPanel, HelpTip } from '../HelpWidgets';

interface BenchCraftCutStudioProps {
  onBack: () => void;
  onOpenGuide?: () => void;
  initialTab?: StudioTab;
  modeGroup?: 'cut-planning' | 'laser-tools' | 'all';
  embedded?: boolean;
  onActiveTabChange?: (tab: StudioTab) => void;
}

const STORAGE_KEY = 'benchcraft_cut_studio_v1';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function loadSavedDocument(): CutStudioDocument {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CutStudioDocument>;
      const starter = createStarterCutDocument();
      if (parsed && Array.isArray(parsed.sheetParts) && Array.isArray(parsed.stockSheets)) {
        return {
          ...starter,
          ...parsed,
          sheetSettings: { ...starter.sheetSettings, ...(parsed.sheetSettings || {}) },
          linearSettings: { ...starter.linearSettings, ...(parsed.linearSettings || {}) },
          boxConfig: { ...starter.boxConfig, ...(parsed.boxConfig || {}) },
          craftConfig: { ...starter.craftConfig, ...(parsed.craftConfig || {}) },
        };
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  return createStarterCutDocument();
}

/** Inline editable length cell supporting fractions ("24 3/4"), decimals, or mm */
function DimInput({
  valueMm,
  unit,
  onCommitMm,
  className = '',
  ariaLabel,
}: {
  valueMm: number;
  unit: UnitMode;
  onCommitMm: (mm: number) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(() => formatInputDim(valueMm, unit));

  useEffect(() => {
    setText(formatInputDim(valueMm, unit));
  }, [valueMm, unit]);

  const commit = () => {
    const parsed = parseLengthInput(text, unit);
    if (parsed !== null && parsed > 0) {
      onCommitMm(parsed);
      setText(formatInputDim(parsed, unit));
    } else {
      setText(formatInputDim(valueMm, unit));
    }
  };

  return (
    <input
      type="text"
      aria-label={ariaLabel}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
}

export default function BenchCraftCutStudio({
  onBack,
  initialTab = 'sheet2d',
  modeGroup = 'all',
  embedded = false,
  onActiveTabChange,
}: BenchCraftCutStudioProps) {
  const [doc, setDoc] = useState<CutStudioDocument>(() => loadSavedDocument());
  const [activeTab, setActiveTab] = useState<StudioTab>(initialTab);
  const [faqOpen, setFaqOpen] = useState(false);
  const faqRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const selectTab = (tab: StudioTab) => {
    setActiveTab(tab);
    onActiveTabChange?.(tab);
  };
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [highlightedPartId, setHighlightedPartId] = useState<string | null>(null);
  const [highlightedCutStep, setHighlightedCutStep] = useState<number | null>(null);
  const [showComparePanel, setShowComparePanel] = useState(false);
  const [compareMaterial, setCompareMaterial] = useState<string>('');
  const [compareCosts, setCompareCosts] = useState<Record<string, number>>({});
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Quick-add form states
  const [newPartLabel, setNewPartLabel] = useState('');
  const [newPartL, setNewPartL] = useState('24');
  const [newPartW, setNewPartW] = useState('12');
  const [newPartQty, setNewPartQty] = useState('2');
  const [newPartGrain, setNewPartGrain] = useState(true);

  const [newLinLabel, setNewLinLabel] = useState('');
  const [newLinL, setNewLinL] = useState('36');
  const [newLinQty, setNewLinQty] = useState('2');

  const [newOff2DLabel, setNewOff2DLabel] = useState('');
  const [newOff2DL, setNewOff2DL] = useState('30');
  const [newOff2DW, setNewOff2DW] = useState('18');
  const [newOff2DMat, setNewOff2DMat] = useState('3/4" Baltic Birch');

  const [newOff1DLabel, setNewOff1DLabel] = useState('');
  const [newOff1DL, setNewOff1DL] = useState('42');
  const [newOff1DMat, setNewOff1DMat] = useState('2×4 SPF Lumber');

  const flash = (msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast((prev) => (prev === msg ? null : prev)), 3600);
  };

  // Auto-save to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch {
      // ignore storage quota
    }
  }, [doc]);

  // Run 2D Sheet Optimizer
  const sheetPlan = useMemo(
    () =>
      optimizeSheets2D(
        doc.sheetParts,
        doc.stockSheets,
        doc.offcuts2D,
        doc.sheetSettings
      ),
    [doc.sheetParts, doc.stockSheets, doc.offcuts2D, doc.sheetSettings]
  );

  // Run 1D Linear Optimizer
  const linearPlan = useMemo(
    () =>
      optimizeLinear1D(
        doc.linearParts,
        doc.linearStocks,
        doc.offcuts1D,
        doc.linearSettings
      ),
    [doc.linearParts, doc.linearStocks, doc.offcuts1D, doc.linearSettings]
  );

  // Keep selectedSheetIdx in bounds
  const safeSheetIdx = Math.min(selectedSheetIdx, Math.max(0, sheetPlan.layouts.length - 1));
  const currentSheet = sheetPlan.layouts[safeSheetIdx] || null;

  // Distinct materials list for 2D & 1D dropdowns
  const sheetMaterials = useMemo(() => {
    const set = new Set<string>();
    doc.stockSheets.forEach((s) => s.material.trim() && set.add(s.material.trim()));
    doc.sheetParts.forEach((p) => p.material.trim() && set.add(p.material.trim()));
    return Array.from(set);
  }, [doc.stockSheets, doc.sheetParts]);

  const linearMaterials = useMemo(() => {
    const set = new Set<string>();
    doc.linearStocks.forEach((s) => s.material.trim() && set.add(s.material.trim()));
    doc.linearParts.forEach((p) => p.material.trim() && set.add(p.material.trim()));
    return Array.from(set);
  }, [doc.linearStocks, doc.linearParts]);

  const activeCompareMat = compareMaterial || sheetMaterials[0] || '';
  const sizeComparisonRows = useMemo(
    () =>
      showComparePanel
        ? compareSheetSizes(doc.sheetParts, activeCompareMat, doc.sheetSettings, compareCosts)
        : [],
    [showComparePanel, doc.sheetParts, activeCompareMat, doc.sheetSettings, compareCosts]
  );

  // ---- 2D Sheet Part Mutations ----
  const updatePart = (id: string, patch: Partial<SheetPart>) => {
    setDoc((prev) => ({
      ...prev,
      sheetParts: prev.sheetParts.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const togglePartEdge = (id: string, edge: keyof EdgeBandingFlags) => {
    setDoc((prev) => ({
      ...prev,
      sheetParts: prev.sheetParts.map((p) =>
        p.id === id
          ? { ...p, edgeBanding: { ...p.edgeBanding, [edge]: !p.edgeBanding[edge] } }
          : p
      ),
    }));
  };

  const addSheetPart = () => {
    const lMm = parseLengthInput(newPartL, doc.unit);
    const wMm = parseLengthInput(newPartW, doc.unit);
    const qty = Math.max(1, Math.floor(Number(newPartQty) || 1));
    if (!lMm || !wMm) {
      flash('Enter valid part length and width (e.g. 24 3/4 or 600mm).');
      return;
    }
    const mat = sheetMaterials[0] || '3/4" Baltic Birch';
    const nextPart: SheetPart = {
      id: uid('part'),
      label: newPartLabel.trim() || `Panel #${doc.sheetParts.length + 1}`,
      lengthMm: lMm,
      widthMm: wMm,
      qty,
      material: mat,
      grainLocked: newPartGrain,
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      color: PART_COLORS[doc.sheetParts.length % PART_COLORS.length],
    };
    setDoc((prev) => ({ ...prev, sheetParts: [...prev.sheetParts, nextPart] }));
    setNewPartLabel('');
  };

  const deleteSheetPart = (id: string) => {
    setDoc((prev) => ({ ...prev, sheetParts: prev.sheetParts.filter((p) => p.id !== id) }));
  };

  const addStockSheet = () => {
    const mat = sheetMaterials[0] || '3/4" Baltic Birch';
    const nextStock: StockSheet = {
      id: uid('stock'),
      name: doc.unit === 'in' ? 'New 4×8 Sheet' : 'New 2440×1220 Sheet',
      lengthMm: 2438.4,
      widthMm: 1219.2,
      thicknessMm: 18,
      material: mat,
      qty: 10,
      unlimited: true,
      costPerSheet: 65,
    };
    setDoc((prev) => ({ ...prev, stockSheets: [...prev.stockSheets, nextStock] }));
  };

  const updateStockSheet = (id: string, patch: Partial<StockSheet>) => {
    setDoc((prev) => ({
      ...prev,
      stockSheets: prev.stockSheets.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const deleteStockSheet = (id: string) => {
    setDoc((prev) => ({ ...prev, stockSheets: prev.stockSheets.filter((s) => s.id !== id) }));
  };

  // Apply winning Multi-Sheet Size Comparison directly to stock sheet!
  const applyComparedSheetSize = (row: (typeof sizeComparisonRows)[number]) => {
    setDoc((prev) => {
      const matNorm = activeCompareMat.trim().toLowerCase();
      let replaced = false;
      const nextStocks = prev.stockSheets.map((s) => {
        if (!replaced && s.material.trim().toLowerCase() === matNorm) {
          replaced = true;
          return {
            ...s,
            name: `${activeCompareMat} — ${row.name.split('(')[0].trim()}`,
            lengthMm: row.lengthMm,
            widthMm: row.widthMm,
            costPerSheet: row.costPerSheet,
          };
        }
        return s;
      });
      return { ...prev, stockSheets: nextStocks };
    });
    setSelectedSheetIdx(0);
    setShowComparePanel(false);
    flash(`Applied ${row.name} to ${activeCompareMat}.`);
  };

  // Save reusable 2D offcuts from current cut plan into CutWize Shop Rack!
  const saveReusableOffcuts2DToInventory = () => {
    if (sheetPlan.reusableOffcuts.length === 0) {
      flash('No reusable offcuts above your minimum offcut size in this layout.');
      return;
    }
    const today = new Date().toLocaleDateString();
    const added: ShopOffcut2D[] = sheetPlan.reusableOffcuts.map((o) => ({
      id: uid('off2d'),
      label: `Saved Drop — Sheet #${o.sheetIndex} (${formatDim(o.lengthMm, doc.unit, true)}×${formatDim(o.widthMm, doc.unit, true)})`,
      material: o.material,
      lengthMm: Math.round(o.lengthMm * 10) / 10,
      widthMm: Math.round(o.widthMm * 10) / 10,
      thicknessMm: o.thicknessMm,
      qty: 1,
      active: true,
      addedAt: today,
    }));
    setDoc((prev) => ({ ...prev, offcuts2D: [...added, ...prev.offcuts2D] }));
    flash(`Saved ${added.length} reusable sheet offcut(s) to your Shop Offcut Rack!`);
  };

  // ---- 1D Linear Mutations ----
  const addLinearPart = () => {
    const lMm = parseLengthInput(newLinL, doc.unit);
    const qty = Math.max(1, Math.floor(Number(newLinQty) || 1));
    if (!lMm) {
      flash('Enter a valid board cut length.');
      return;
    }
    const mat = linearMaterials[0] || '2×4 SPF Lumber';
    const nextPart: LinearPart = {
      id: uid('lpart'),
      label: newLinLabel.trim() || `Board Cut #${doc.linearParts.length + 1}`,
      lengthMm: lMm,
      qty,
      material: mat,
      color: PART_COLORS[doc.linearParts.length % PART_COLORS.length],
    };
    setDoc((prev) => ({ ...prev, linearParts: [...prev.linearParts, nextPart] }));
    setNewLinLabel('');
  };

  const updateLinearPart = (id: string, patch: Partial<LinearPart>) => {
    setDoc((prev) => ({
      ...prev,
      linearParts: prev.linearParts.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const deleteLinearPart = (id: string) => {
    setDoc((prev) => ({ ...prev, linearParts: prev.linearParts.filter((p) => p.id !== id) }));
  };

  const addLinearStock = () => {
    const mat = linearMaterials[0] || '2×4 SPF Lumber';
    const nextStock: LinearStock = {
      id: uid('lstock'),
      name: doc.unit === 'in' ? '12 ft Board (144")' : '3000 mm Extrusion',
      lengthMm: doc.unit === 'in' ? 3657.6 : 3000,
      material: mat,
      qty: 20,
      unlimited: true,
      costPerPiece: 7.4,
    };
    setDoc((prev) => ({ ...prev, linearStocks: [...prev.linearStocks, nextStock] }));
  };

  const updateLinearStock = (id: string, patch: Partial<LinearStock>) => {
    setDoc((prev) => ({
      ...prev,
      linearStocks: prev.linearStocks.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const deleteLinearStock = (id: string) => {
    setDoc((prev) => ({ ...prev, linearStocks: prev.linearStocks.filter((s) => s.id !== id) }));
  };

  const saveReusableDrops1DToInventory = () => {
    if (linearPlan.reusableDrops.length === 0) {
      flash('No leftover drops exceed your minimum offcut length.');
      return;
    }
    const today = new Date().toLocaleDateString();
    const added: ShopOffcut1D[] = linearPlan.reusableDrops.map((d) => ({
      id: uid('off1d'),
      label: `Saved Drop — Bar #${d.fromBarIndex} (${formatDim(d.lengthMm, doc.unit)})`,
      material: d.material,
      lengthMm: Math.round(d.lengthMm * 10) / 10,
      qty: 1,
      active: true,
      addedAt: today,
    }));
    setDoc((prev) => ({ ...prev, offcuts1D: [...added, ...prev.offcuts1D] }));
    flash(`Saved ${added.length} reusable lumber drop(s) to your Shop Offcut Rack!`);
  };

  // ---- Bridge from Boxes.py & Atomm Wizards -> 2D Sheet Optimizer! ----
  const handleSendLaserPanelsToOptimizer = (
    parts: SheetPart[],
    materialLabel: string,
    thicknessMm: number
  ) => {
    setDoc((prev) => {
      const hasMat = prev.stockSheets.some(
        (s) => s.material.trim().toLowerCase() === materialLabel.trim().toLowerCase()
      );
      const laserSheet: StockSheet = {
        id: uid('laser-stock'),
        name: `${materialLabel} — 24"×12" Laser Bed`,
        lengthMm: 609.6,
        widthMm: 304.8,
        thicknessMm,
        material: materialLabel,
        qty: 20,
        unlimited: true,
        costPerSheet: 7.5,
      };
      return {
        ...prev,
        sheetParts: [...parts, ...prev.sheetParts],
        stockSheets: hasMat ? prev.stockSheets : [laserSheet, ...prev.stockSheets],
        sheetSettings: {
          ...prev.sheetSettings,
          kerfMm: 0.25,
          trimMarginMm: 3,
        },
      };
    });
    setSelectedSheetIdx(0);
    selectTab('sheet2d');
    flash(`Sent ${parts.length} laser panel(s) to 2D Sheet Optimizer (kerf set to 0.25 mm)!`);
  };

  // ---- Load Presets ----
  const loadPreset = (preset: 'cabinet' | 'laser_batch' | 'workbench_1d' | 'extrusion_1d' | 'reset') => {
    if (preset === 'reset') {
      setDoc(createStarterCutDocument());
      setSelectedSheetIdx(0);
      flash('Restored starter Cabinet + Workbench + Boxes.py project.');
      return;
    }
    if (preset === 'workbench_1d') {
      const wb = createWorkbenchLinearPreset();
      setDoc((prev) => ({
        ...prev,
        projectName: 'Heavy-Duty 2×4 Workshop Bench Frame',
        unit: 'in',
        linearParts: wb.linearParts,
        linearStocks: wb.linearStocks,
        linearSettings: { ...prev.linearSettings, kerfMm: 3.175, endTrimMm: 6.35, minOffcutLengthMm: 304.8 },
      }));
      selectTab('linear1d');
      flash('Loaded 2×4 Workshop Bench Frame 1D Lumber Cut List.');
      return;
    }
    if (preset === 'cabinet') {
      const cab = createCabinetSheetPreset();
      setDoc((prev) => ({
        ...prev,
        projectName: cab.projectName,
        unit: 'in',
        sheetParts: cab.sheetParts,
        stockSheets: cab.stockSheets,
        sheetSettings: { ...prev.sheetSettings, kerfMm: 3.175, trimMarginMm: 6.35 },
      }));
      selectTab('sheet2d');
      setSelectedSheetIdx(0);
      flash('Loaded 3/4" Baltic Birch Base Cabinet cut list.');
      return;
    }
    if (preset === 'laser_batch') {
      setDoc((prev) => ({
        ...prev,
        projectName: '3mm Baltic Birch Craft Fair Production Batch',
        unit: 'mm',
        stockSheets: [
          {
            id: 'laser-24x12',
            name: '3mm Baltic Birch (600×300 mm Laser Sheet)',
            lengthMm: 600,
            widthMm: 300,
            thicknessMm: 3,
            material: '3mm Baltic Birch',
            qty: 20,
            unlimited: true,
            costPerSheet: 6.5,
          },
        ],
        sheetParts: [
          { id: 'lb-1', label: 'Mandala Coaster Set (Base+Top)', lengthMm: 100, widthMm: 100, qty: 8, material: '3mm Baltic Birch', grainLocked: false, edgeBanding: { top: false, bottom: false, left: false, right: false }, color: PART_COLORS[0] },
          { id: 'lb-2', label: 'Desk Name Plaque', lengthMm: 185, widthMm: 80, qty: 3, material: '3mm Baltic Birch', grainLocked: true, edgeBanding: { top: false, bottom: false, left: false, right: false }, color: PART_COLORS[1] },
          { id: 'lb-3', label: 'Box Side Panel', lengthMm: 160, widthMm: 65, qty: 6, material: '3mm Baltic Birch', grainLocked: false, edgeBanding: { top: false, bottom: false, left: false, right: false }, color: PART_COLORS[2] },
          { id: 'lb-4', label: 'Keychain Blank', lengthMm: 70, widthMm: 30, qty: 10, material: '3mm Baltic Birch', grainLocked: false, edgeBanding: { top: false, bottom: false, left: false, right: false }, color: PART_COLORS[5] },
        ],
        sheetSettings: { ...prev.sheetSettings, kerfMm: 0.25, trimMarginMm: 3 },
      }));
      selectTab('sheet2d');
      setSelectedSheetIdx(0);
      flash('Loaded 3mm Baltic Birch Craft Fair Laser Batch (Metric mm).');
      return;
    }
    // 2020 Aluminum Extrusion 3D Printer Enclosure (Metric 1D!)
    setDoc((prev) => ({
      ...prev,
      projectName: '2020 Aluminum Extrusion Enclosure Frame',
      unit: 'mm',
      linearStocks: [
        { id: 'ext-1000', name: '2020 Extrusion — 1000 mm', lengthMm: 1000, material: '2020 Aluminum', qty: 20, unlimited: true, costPerPiece: 11.5 },
        { id: 'ext-2000', name: '2020 Extrusion — 2000 mm', lengthMm: 2000, material: '2020 Aluminum', qty: 20, unlimited: true, costPerPiece: 21.0 },
      ],
      linearParts: [
        { id: 'ex-vert', label: 'Vertical Frame Pillars', lengthMm: 620, qty: 4, material: '2020 Aluminum', color: PART_COLORS[1] },
        { id: 'ex-w', label: 'Horizontal Width Rails', lengthMm: 540, qty: 6, material: '2020 Aluminum', color: PART_COLORS[2] },
        { id: 'ex-d', label: 'Depth Frame Rails', lengthMm: 510, qty: 4, material: '2020 Aluminum', color: PART_COLORS[0] },
        { id: 'ex-door', label: 'Door Cross Brace', lengthMm: 480, qty: 2, material: '2020 Aluminum', color: PART_COLORS[4] },
      ],
      linearSettings: { ...prev.linearSettings, kerfMm: 2.4, endTrimMm: 5, minOffcutLengthMm: 200 },
    }));
    selectTab('linear1d');
    flash('Loaded 2020 Aluminum Extrusion 1D Enclosure Cut List!');
  };

  // ---- Manual Offcut Rack Add ----
  const handleAddOffcut2D = () => {
    const l = parseLengthInput(newOff2DL, doc.unit);
    const w = parseLengthInput(newOff2DW, doc.unit);
    if (!l || !w) return;
    const item: ShopOffcut2D = {
      id: uid('off2d'),
      label: newOff2DLabel.trim() || `Shop Sheet Scrap`,
      material: newOff2DMat.trim() || sheetMaterials[0] || '3/4" Baltic Birch',
      lengthMm: l,
      widthMm: w,
      thicknessMm: 18,
      qty: 1,
      active: true,
      addedAt: new Date().toLocaleDateString(),
    };
    setDoc((prev) => ({ ...prev, offcuts2D: [item, ...prev.offcuts2D] }));
    setNewOff2DLabel('');
    flash('Added 2D sheet offcut to your Shop Rack.');
  };

  const handleAddOffcut1D = () => {
    const l = parseLengthInput(newOff1DL, doc.unit);
    if (!l) return;
    const item: ShopOffcut1D = {
      id: uid('off1d'),
      label: newOff1DLabel.trim() || `Shop Lumber Drop`,
      material: newOff1DMat.trim() || linearMaterials[0] || '2×4 SPF Lumber',
      lengthMm: l,
      qty: 1,
      active: true,
      addedAt: new Date().toLocaleDateString(),
    };
    setDoc((prev) => ({ ...prev, offcuts1D: [item, ...prev.offcuts1D] }));
    setNewOff1DLabel('');
    flash('Added 1D linear drop to your Shop Rack.');
  };

  const combinedTotalCost = sheetPlan.totalMaterialCost + linearPlan.totalCost;

  return (
    <div className="space-y-5">
      {/* ============================================================
          INTERACTIVE STUDIO WORKSPACE (hidden when printing PDF report)
         ============================================================ */}
      <div className="print:hidden space-y-5">
        {/* Studio Header Banner */}
        <section className="rounded-3xl border border-[#DFD3C3] bg-[#1C1917] text-stone-100 p-5 sm:p-6 shadow-md relative overflow-hidden">
          <div className="absolute inset-0 dark-blueprint opacity-45 pointer-events-none" />
          <div className="relative flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-700 bg-stone-900/90 px-3 py-1.5 text-xs font-bold text-stone-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  {embedded ? 'All Tools' : 'BenchCraft'}
                </button>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/30 px-3 py-1 text-[11px] font-bold text-amber-300">
                  <Scissors className="h-3.5 w-3.5" />
                  {modeGroup === 'cut-planning'
                    ? 'Cut & Cost Planning'
                    : modeGroup === 'laser-tools'
                      ? 'Laser Tools'
                      : 'All-in-One Cut List & Laser Studio'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFaqOpen(true);
                    window.setTimeout(
                      () => faqRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                      60
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-600 bg-stone-800/90 px-3 py-1.5 text-xs font-bold text-amber-200 hover:border-amber-400 hover:bg-amber-500 hover:text-[#1C1917] transition-colors cursor-pointer"
                  title="Open plain-English FAQs, glossary & tips right here"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                  FAQs &amp; Tips
                </button>
              </div>

              {/* Right Utility Controls: Units + Presets + Export + Print PDF */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Unit Switcher */}
                <div className="inline-flex items-center gap-1 rounded-full border border-stone-700 bg-stone-900 p-0.5 pr-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setDoc((prev) => ({ ...prev, unit: 'in' }))}
                    className={`rounded-full px-3 py-1 transition-colors cursor-pointer ${
                      doc.unit === 'in' ? 'bg-amber-500 text-[#1C1917]' : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    Inches (in)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDoc((prev) => ({ ...prev, unit: 'mm' }))}
                    className={`rounded-full px-3 py-1 transition-colors cursor-pointer ${
                      doc.unit === 'mm' ? 'bg-amber-500 text-[#1C1917]' : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    Metric (mm)
                  </button>
                  <HelpTip
                    tone="dark"
                    align="right"
                    title="Tape-Measure Fractions Supported"
                    text="In Inches mode you can type normal fractions like 24 3/4 or 34 3/8 directly — BenchCraft converts them automatically."
                  />
                </div>

                {/* Preset Switcher */}
                <select
                  aria-label="Load Workshop Preset"
                  defaultValue=""
                  onChange={(e) => {
                    const val = e.target.value as 'cabinet' | 'laser_batch' | 'workbench_1d' | 'extrusion_1d' | 'reset' | '';
                    if (val) {
                      loadPreset(val);
                      e.target.value = '';
                    }
                  }}
                  className="rounded-full border border-stone-700 bg-stone-900 px-3 py-1.5 text-xs font-semibold text-stone-200 focus:border-amber-400 focus:outline-none cursor-pointer"
                >
                  <option value="" disabled>
                    Load Preset...
                  </option>
                  <option value="cabinet">Cabinet Cut List (3/4&quot; Birch)</option>
                  <option value="laser_batch">3mm Birch Laser Craft Batch</option>
                  <option value="workbench_1d">2×4 Workbench Frame (1D Lumber)</option>
                  <option value="extrusion_1d">2020 Aluminum Extrusion Frame</option>
                  <option value="reset">Reset All Starters</option>
                </select>

                <button
                  type="button"
                  onClick={() =>
                    triggerFileDownload(
                      `${doc.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-cutlist.csv`,
                      exportCutPlanToCSV(doc.projectName, sheetPlan, linearPlan, doc.unit),
                      'text/csv;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-700 bg-stone-900 px-3 py-1.5 text-xs font-bold text-stone-200 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  CSV
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-[#1C1917] hover:bg-amber-400 transition-colors cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Workshop PDF
                </button>
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
              <div>
                {embedded ? (
                  <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    {modeGroup === 'cut-planning'
                      ? 'BenchCraft Cut & Cost Planning'
                      : modeGroup === 'laser-tools'
                        ? 'BenchCraft Laser Tools'
                        : 'BenchCraft Cut & Laser Studio'}
                  </h2>
                ) : (
                  <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    BenchCraft Cut &amp; Laser Studio
                  </h1>
                )}
                <p className="text-xs sm:text-sm text-stone-300 mt-1 max-w-3xl">
                  {modeGroup === 'cut-planning'
                    ? '2D plywood sheet nesting with table-saw cut steps, 1D linear lumber & pipe optimization, reusable shop offcut rack, and material cost planning — 100% free & local in your browser.'
                    : modeGroup === 'laser-tools'
                      ? 'Parametric Boxes.py finger-joint & living-hinge SVG/DXF box generators, Atomm photo-to-laser dithering, craft project wizards, and tested diode/CO2/fiber laser settings — 100% free & local in your browser.'
                      : 'Guillotine 2D panel nesting, 1D linear lumber optimization, shop offcut recycling, multi-sheet size cost comparisons, parametric Boxes.py finger-joint & living-hinge SVG/DXF generators, and Atomm photo dithering — 100% free & local in your browser.'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  value={doc.projectName}
                  onChange={(e) => setDoc((prev) => ({ ...prev, projectName: e.target.value }))}
                  aria-label="Project Name"
                  className="rounded-xl border border-stone-700 bg-stone-900/90 px-3 py-1.5 text-xs font-bold text-amber-200 w-60 focus:border-amber-400 focus:outline-none"
                />
                <span className="text-[10px] font-semibold text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Saved
                </span>
              </div>
            </div>

            {/* Studio Mode Tabs (Scoped to Cut & Cost Planning or Laser Tools when embedded) */}
            <div className="flex flex-wrap gap-2 pt-1">
              {(
                [
                  { id: 'sheet2d' as const, group: 'cut-planning' as const, label: '2D Sheet Optimizer', sub: 'CutWize • CutOptim • optiCutter', icon: Layers, count: `${sheetPlan.totalSheetsUsed} sh` },
                  { id: 'linear1d' as const, group: 'cut-planning' as const, label: '1D Linear Lumber', sub: 'Boards • Pipe • Extrusion', icon: Ruler, count: `${linearPlan.totalBarsUsed} bar` },
                  {
                    id: 'inventory' as const,
                    group: 'cut-planning' as const,
                    label: 'Offcuts & Shopping',
                    sub: 'Shop Scrap Rack + Cost',
                    icon: ShoppingCart,
                    count: `${doc.offcuts2D.length + doc.offcuts1D.length} drops`,
                  },
                  { id: 'boxespy' as const, group: 'laser-tools' as const, label: 'Boxes.py Laser Box', sub: 'Finger Joints • Living Hinge', icon: Box, count: '6 types' },
                  { id: 'atomm' as const, group: 'laser-tools' as const, label: 'Atomm Craft & Laser', sub: 'Photo Dither • Coasters • Settings', icon: Wand2, count: 'Lab' },
                ]
              )
                .filter((tab) => modeGroup === 'all' || tab.group === modeGroup)
                .map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => selectTab(tab.id)}
                      className={`group flex items-center gap-2.5 rounded-2xl border px-3.5 py-2 text-left transition-all cursor-pointer ${
                        active
                          ? 'border-amber-400 bg-amber-500 text-[#1C1917] shadow-md'
                          : 'border-stone-700/80 bg-stone-900/75 text-stone-200 hover:border-stone-500 hover:bg-stone-800'
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#1C1917]' : 'text-amber-400'}`} />
                      <div>
                        <div className="text-xs font-bold leading-none flex items-center gap-1.5">
                          {tab.label}
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                              active ? 'bg-[#1C1917]/15 text-[#1C1917]' : 'bg-stone-800 text-amber-300'
                            }`}
                          >
                            {tab.count}
                          </span>
                        </div>
                        <div className={`text-[10px] mt-0.5 ${active ? 'text-[#1C1917]/80 font-semibold' : 'text-stone-400'}`}>
                          {tab.sub}
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        </section>

        {/* ============================================================
            TAB 1: 2D SHEET OPTIMIZER (CutWize + optiCutter + CutOptim)
           ============================================================ */}
        {activeTab === 'sheet2d' && (
          <div className="space-y-5">
            {/* KPI Metric Strip */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Material Yield</div>
                <div className="text-xl font-editorial font-bold text-emerald-700 mt-0.5">
                  {sheetPlan.overallYieldPct.toFixed(1)}%
                </div>
                <div className="text-[11px] text-[#78716C]">
                  True scrap: {sheetPlan.effectiveWasteExcludingOffcutsPct.toFixed(1)}%
                </div>
              </div>

              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Sheets Needed</div>
                <div className="text-xl font-editorial font-bold text-[#1C1917] mt-0.5">
                  {sheetPlan.newSheetsToBuyCount} New
                  {sheetPlan.offcutsReusedCount > 0 && (
                    <span className="text-xs font-sans font-bold text-emerald-700 ml-1.5">
                      +{sheetPlan.offcutsReusedCount} Offcut
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  {sheetPlan.totalPartsPlaced} / {sheetPlan.totalPartsRequested} parts placed
                </div>
              </div>

              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Est. Sheet Cost</div>
                <div className="text-xl font-editorial font-bold text-[#B45309] mt-0.5">
                  ${sheetPlan.totalMaterialCost.toFixed(2)}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  {formatArea(sheetPlan.totalPartAreaMm2, doc.unit)} net parts
                </div>
              </div>

              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Edge Banding</div>
                <div className="text-base font-mono-tech font-bold text-[#1C1917] mt-1">
                  {formatLinearTotal(sheetPlan.totalEdgeBandingWithOverageMm, doc.unit)}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  Incl. +{doc.sheetSettings.edgeBandingOveragePct}% roll overage
                </div>
              </div>

              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5 shadow-2xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">Reusable Offcuts</div>
                <div className="text-xl font-editorial font-bold text-[#0F766E] mt-0.5">
                  {sheetPlan.reusableOffcuts.length} Drops
                </div>
                <div className="text-[11px] text-[#78716C]">
                  {formatArea(sheetPlan.totalReusableOffcutAreaMm2, doc.unit)} savable
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 flex flex-col justify-between">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#92400E]">CutOptim Compare</div>
                <button
                  type="button"
                  onClick={() => setShowComparePanel((v) => !v)}
                  className="mt-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#B45309] px-3 py-2 text-xs font-bold text-white hover:bg-[#92400E] transition-colors cursor-pointer"
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  {showComparePanel ? 'Hide Compare' : '4×8 vs 5×5 Size Test'}
                </button>
              </div>
            </div>

            {/* Unplaced Parts Warning Banner */}
            {sheetPlan.unplaced.length > 0 && (
              <div className="rounded-2xl border border-red-300 bg-red-50 p-3.5 flex items-start gap-2.5 text-xs text-red-900">
                <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Some parts could not fit on current stock sheets:</div>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5">
                    {sheetPlan.unplaced.map((u) => (
                      <li key={u.partId}>
                        <strong>
                          {u.count}× {u.label}
                        </strong>{' '}
                        ({formatDim(u.lengthMm, doc.unit)} × {formatDim(u.widthMm, doc.unit)}, {u.material}) — {u.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* CutOptim Multi-Sheet Size Comparator Panel */}
            {showComparePanel && (
              <div className="rounded-2xl border border-amber-300 bg-white p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#1C1917] flex items-center gap-1.5">
                      <BarChart3 className="h-4 w-4 text-[#B45309]" />
                      CutOptim Multi-Sheet Size Comparator — Which Sheet Size Saves the Most?
                    </h3>
                    <p className="text-[11px] text-[#78716C]">
                      Simulates your exact cut list across 4×8 ft plywood, 5×5 ft Baltic Birch, 4×4 ft, 2×4 ft, and 24&quot;×12&quot; laser sheets simultaneously.
                    </p>
                  </div>
                  <select
                    value={activeCompareMat}
                    onChange={(e) => setCompareMaterial(e.target.value)}
                    className="rounded-xl border border-[#DFD3C3] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold"
                  >
                    {sheetMaterials.map((m) => (
                      <option key={m} value={m}>
                        Material: {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#EFE7DC] text-[10px] uppercase text-[#78716C]">
                        <th className="py-2 pr-3">Standard Sheet Size</th>
                        <th className="py-2 pr-3">Cost / Sheet ($)</th>
                        <th className="py-2 pr-3">Sheets Needed</th>
                        <th className="py-2 pr-3">Total Cost</th>
                        <th className="py-2 pr-3">Yield %</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3ECE2]">
                      {sizeComparisonRows.map((row) => (
                        <tr
                          key={row.presetId}
                          className={row.isBestCost ? 'bg-emerald-50/70' : row.unplacedCount > 0 ? 'opacity-60' : ''}
                        >
                          <td className="py-2.5 pr-3 font-bold text-[#1C1917]">
                            {row.name}
                            {row.isBestCost && (
                              <span className="ml-2 rounded-full bg-emerald-600 px-2 py-0.5 text-[9px] font-bold text-white uppercase">
                                Lowest Cost
                              </span>
                            )}
                            {row.isBestYield && (
                              <span className="ml-1.5 rounded-full bg-amber-600 px-2 py-0.5 text-[9px] font-bold text-white uppercase">
                                Highest Yield
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            <input
                              type="number"
                              min={1}
                              step={1}
                              value={row.costPerSheet}
                              onChange={(e) =>
                                setCompareCosts((prev) => ({
                                  ...prev,
                                  [row.presetId]: Math.max(0, Number(e.target.value) || 0),
                                }))
                              }
                              className="w-20 rounded-lg border border-[#DFD3C3] px-2 py-1 font-mono-tech font-bold"
                            />
                          </td>
                          <td className="py-2.5 pr-3 font-mono-tech font-bold">{row.sheetsNeeded}</td>
                          <td className="py-2.5 pr-3 font-mono-tech font-bold text-[#B45309]">
                            ${row.totalCost.toFixed(2)}
                          </td>
                          <td className="py-2.5 pr-3 font-mono-tech font-bold text-emerald-700">
                            {row.yieldPct.toFixed(1)}%
                          </td>
                          <td className="py-2.5 pr-3">
                            {row.unplacedCount > 0 ? (
                              <span className="text-red-600 font-semibold">{row.unplacedCount} part(s) too large</span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">All parts fit</span>
                            )}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              disabled={row.unplacedCount > 0}
                              onClick={() => applyComparedSheetSize(row)}
                              className="rounded-lg bg-[#1C1917] px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-[#B45309] hover:text-white disabled:opacity-40 cursor-pointer"
                            >
                              Apply Size
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Main 2-Column 2D Optimizer Workspace */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Left Column: Saw Settings + Parts Table + Stock Sheets */}
              <div className="xl:col-span-5 space-y-4">
                {/* Blade Kerf & Cut Strategy Card */}
                <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#78716C]">
                      Blade Kerf, Trim &amp; Guillotine Strategy
                    </h3>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={doc.sheetSettings.useOffcutsFirst}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            sheetSettings: { ...prev.sheetSettings, useOffcutsFirst: e.target.checked },
                          }))
                        }
                        className="rounded accent-emerald-600"
                      />
                      <Recycle className="h-3.5 w-3.5 text-emerald-600" />
                      Reuse Shop Offcuts First
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#78716C]">Saw Kerf ({doc.unit})</label>
                      <DimInput
                        valueMm={doc.sheetSettings.kerfMm}
                        unit={doc.unit}
                        ariaLabel="Saw Blade Kerf"
                        onCommitMm={(mm) =>
                          setDoc((prev) => ({
                            ...prev,
                            sheetSettings: { ...prev.sheetSettings, kerfMm: Math.min(25, mm) },
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 font-mono-tech text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#78716C]">Edge Trim ({doc.unit})</label>
                      <DimInput
                        valueMm={doc.sheetSettings.trimMarginMm}
                        unit={doc.unit}
                        ariaLabel="Sheet Edge Trim"
                        onCommitMm={(mm) =>
                          setDoc((prev) => ({
                            ...prev,
                            sheetSettings: { ...prev.sheetSettings, trimMarginMm: Math.min(50, mm) },
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 font-mono-tech text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#78716C]">Cut Priority</label>
                      <select
                        value={doc.sheetSettings.guillotineOrientation}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            sheetSettings: {
                              ...prev.sheetSettings,
                              guillotineOrientation: e.target.value as CutStudioDocument['sheetSettings']['guillotineOrientation'],
                            },
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#DFD3C3] bg-white px-2 py-1.5 text-xs font-bold"
                      >
                        <option value="auto">Auto Best Yield</option>
                        <option value="rip_first">Rip First (Length)</option>
                        <option value="crosscut_first">Crosscut First</option>
                      </select>
                    </div>
                  </div>

                  {/* Quick Kerf Chips */}
                  <div className="flex flex-wrap gap-1">
                    {SAW_KERF_PRESETS.map((kp) => (
                      <button
                        key={kp.label}
                        type="button"
                        onClick={() =>
                          setDoc((prev) => ({
                            ...prev,
                            sheetSettings: { ...prev.sheetSettings, kerfMm: kp.kerfMm },
                          }))
                        }
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                          Math.abs(doc.sheetSettings.kerfMm - kp.kerfMm) < 0.05
                            ? 'bg-[#1C1917] text-amber-300'
                            : 'bg-[#F3ECE2] text-[#57534E] hover:bg-[#E7DDD0]'
                        }`}
                      >
                        {kp.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Parts Cut List Table */}
                <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#1C1917]">
                      Parts Cut List ({doc.sheetParts.length} rows • {sheetPlan.totalPartsRequested} pcs)
                    </h3>
                    <span className="text-[10px] text-[#78716C]">
                      Accepts fractions like <code>24 3/4</code> or <code>600mm</code>
                    </span>
                  </div>

                  {/* Quick Add Row */}
                  <div className="grid grid-cols-12 gap-1.5 rounded-xl bg-[#FAF7F2] border border-[#EFE7DC] p-2">
                    <input
                      type="text"
                      placeholder="Part name..."
                      value={newPartLabel}
                      onChange={(e) => setNewPartLabel(e.target.value)}
                      className="col-span-4 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      placeholder={`L (${doc.unit})`}
                      value={newPartL}
                      onChange={(e) => setNewPartL(e.target.value)}
                      className="col-span-2 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 font-mono-tech text-xs"
                    />
                    <input
                      type="text"
                      placeholder={`W (${doc.unit})`}
                      value={newPartW}
                      onChange={(e) => setNewPartW(e.target.value)}
                      className="col-span-2 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 font-mono-tech text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={newPartQty}
                      onChange={(e) => setNewPartQty(e.target.value)}
                      className="col-span-1 rounded-lg border border-[#DFD3C3] bg-white px-1 py-1 text-center font-mono-tech text-xs"
                      title="Qty"
                    />
                    <button
                      type="button"
                      onClick={() => setNewPartGrain((g) => !g)}
                      title={newPartGrain ? 'Grain Locked (No 90° rotate)' : 'Free Rotation'}
                      className={`col-span-1 rounded-lg border flex items-center justify-center cursor-pointer ${
                        newPartGrain
                          ? 'border-amber-400 bg-amber-50 text-[#B45309]'
                          : 'border-[#DFD3C3] bg-white text-[#78716C]'
                      }`}
                    >
                      {newPartGrain ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={addSheetPart}
                      className="col-span-2 rounded-lg bg-[#B45309] text-white text-xs font-bold hover:bg-[#92400E] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  </div>

                  {/* Parts Rows */}
                  <div className="max-h-[340px] overflow-y-auto space-y-1.5 pr-1">
                    {doc.sheetParts.map((part) => {
                      const active = highlightedPartId === part.id;
                      return (
                        <div
                          key={part.id}
                          onMouseEnter={() => setHighlightedPartId(part.id)}
                          onMouseLeave={() => setHighlightedPartId(null)}
                          className={`rounded-xl border p-2 transition-colors ${
                            active ? 'border-[#B45309] bg-amber-50/60' : 'border-[#EFE7DC] bg-white'
                          }`}
                        >
                          <div className="grid grid-cols-12 gap-1.5 items-center">
                            <div className="col-span-4 flex items-center gap-1.5 min-w-0">
                              <span
                                className="h-3 w-3 rounded-sm shrink-0"
                                style={{ backgroundColor: part.color }}
                              />
                              <input
                                type="text"
                                value={part.label}
                                onChange={(e) => updatePart(part.id, { label: e.target.value })}
                                className="w-full bg-transparent text-xs font-bold text-[#1C1917] focus:outline-none truncate"
                              />
                            </div>
                            <DimInput
                              valueMm={part.lengthMm}
                              unit={doc.unit}
                              ariaLabel={`${part.label} length`}
                              onCommitMm={(mm) => updatePart(part.id, { lengthMm: mm })}
                              className="col-span-2 rounded-md border border-[#E7DDD0] bg-[#FAF7F2] px-1.5 py-0.5 font-mono-tech text-[11px] font-bold text-center"
                            />
                            <DimInput
                              valueMm={part.widthMm}
                              unit={doc.unit}
                              ariaLabel={`${part.label} width`}
                              onCommitMm={(mm) => updatePart(part.id, { widthMm: mm })}
                              className="col-span-2 rounded-md border border-[#E7DDD0] bg-[#FAF7F2] px-1.5 py-0.5 font-mono-tech text-[11px] font-bold text-center"
                            />
                            <input
                              type="number"
                              min={1}
                              value={part.qty}
                              onChange={(e) => updatePart(part.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                              className="col-span-1 rounded-md border border-[#E7DDD0] bg-[#FAF7F2] py-0.5 font-mono-tech text-[11px] font-bold text-center"
                            />
                            <button
                              type="button"
                              onClick={() => updatePart(part.id, { grainLocked: !part.grainLocked })}
                              title={part.grainLocked ? 'Grain Locked along Length (click to unlock)' : 'Free Rotation (click to lock grain)'}
                              className={`col-span-2 rounded-md border px-1 py-0.5 text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                                part.grainLocked
                                  ? 'border-amber-300 bg-amber-50 text-[#92400E]'
                                  : 'border-[#E7DDD0] bg-white text-[#78716C]'
                              }`}
                            >
                              {part.grainLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                              {part.grainLocked ? 'Grain' : 'Rot'}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteSheetPart(part.id)}
                              className="col-span-1 flex justify-end text-stone-400 hover:text-red-600 cursor-pointer"
                              aria-label={`Delete ${part.label}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Material & Edge Banding Row */}
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                            <select
                              value={part.material}
                              onChange={(e) => updatePart(part.id, { material: e.target.value })}
                              className="rounded-md border border-[#EFE7DC] bg-[#FAF7F2] px-1.5 py-0.5 text-[10px] font-semibold text-[#57534E]"
                            >
                              {sheetMaterials.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>

                            <div className="flex items-center gap-1">
                              <span className="text-[#78716C] font-semibold mr-0.5">Edge Band:</span>
                              {(['top', 'bottom', 'left', 'right'] as const).map((side) => {
                                const on = part.edgeBanding[side];
                                return (
                                  <button
                                    key={side}
                                    type="button"
                                    onClick={() => togglePartEdge(part.id, side)}
                                    className={`w-5 h-4 rounded text-[9px] font-bold uppercase cursor-pointer ${
                                      on
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-[#F3ECE2] text-[#78716C] hover:bg-[#E7DDD0]'
                                    }`}
                                    title={`Toggle ${side} edge banding`}
                                  >
                                    {side[0]}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Stock Sheets Manager */}
                <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#1C1917]">Stock Sheet Inventory</h3>
                    <button
                      type="button"
                      onClick={addStockSheet}
                      className="inline-flex items-center gap-1 rounded-full border border-[#DFD3C3] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-bold text-[#44403C] hover:border-[#B45309] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Add Sheet Size
                    </button>
                  </div>

                  <div className="space-y-2">
                    {doc.stockSheets.map((s) => (
                      <div key={s.id} className="rounded-xl border border-[#EFE7DC] bg-[#FAF7F2] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={s.name}
                            onChange={(e) => updateStockSheet(s.id, { name: e.target.value })}
                            className="bg-transparent text-xs font-bold text-[#1C1917] flex-1 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => deleteStockSheet(s.id)}
                            className="text-stone-400 hover:text-red-600 cursor-pointer"
                            aria-label="Delete stock sheet"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-12 gap-1.5 text-[11px]">
                          <input
                            type="text"
                            value={s.material}
                            onChange={(e) => updateStockSheet(s.id, { material: e.target.value })}
                            className="col-span-4 rounded-md border border-[#DFD3C3] bg-white px-2 py-1 text-[11px] font-semibold"
                            placeholder="Material"
                          />
                          <DimInput
                            valueMm={s.lengthMm}
                            unit={doc.unit}
                            ariaLabel="Stock sheet length"
                            onCommitMm={(mm) => updateStockSheet(s.id, { lengthMm: mm })}
                            className="col-span-3 rounded-md border border-[#DFD3C3] bg-white px-1.5 py-1 font-mono-tech font-bold text-center"
                          />
                          <DimInput
                            valueMm={s.widthMm}
                            unit={doc.unit}
                            ariaLabel="Stock sheet width"
                            onCommitMm={(mm) => updateStockSheet(s.id, { widthMm: mm })}
                            className="col-span-3 rounded-md border border-[#DFD3C3] bg-white px-1.5 py-1 font-mono-tech font-bold text-center"
                          />
                          <div className="col-span-2 relative">
                            <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] text-[#78716C]">$</span>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={s.costPerSheet}
                              onChange={(e) => updateStockSheet(s.id, { costPerSheet: Math.max(0, Number(e.target.value) || 0) })}
                              className="w-full rounded-md border border-[#DFD3C3] bg-white pl-4 pr-1 py-1 font-mono-tech font-bold"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Column: Interactive SVG Cut Diagram + Numbered Guillotine Sequence */}
              <div className="xl:col-span-7 space-y-4">
                <div className="rounded-2xl border border-[#DFD3C3] bg-white overflow-hidden shadow-2xs">
                  {/* Sheet Switcher Header */}
                  <div className="border-b border-[#EFE7DC] bg-[#FAF7F2] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {sheetPlan.layouts.map((lay, idx) => {
                        const active = idx === safeSheetIdx;
                        return (
                          <button
                            key={lay.sheetIndex}
                            type="button"
                            onClick={() => {
                              setSelectedSheetIdx(idx);
                              setHighlightedCutStep(null);
                            }}
                            className={`rounded-xl border px-3 py-1.5 text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1C1917] bg-[#1C1917] text-white'
                                : 'border-[#DFD3C3] bg-white text-[#44403C] hover:border-[#B45309]'
                            }`}
                          >
                            <div className="text-[11px] font-bold flex items-center gap-1.5">
                              Sheet #{lay.sheetIndex}
                              {lay.isOffcut && (
                                <span className="rounded-full bg-emerald-500/20 text-emerald-400 px-1.5 py-0.2 text-[9px] uppercase">
                                  Offcut
                                </span>
                              )}
                            </div>
                            <div className={`text-[10px] ${active ? 'text-amber-300' : 'text-[#78716C]'}`}>
                              {lay.material} • {lay.yieldPct.toFixed(0)}% yield
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          triggerFileDownload(
                            `benchcraft-sheet-plan.svg`,
                            exportSheetPlanToSVG(sheetPlan, doc.unit),
                            'image/svg+xml;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#44403C] hover:border-[#B45309] cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" /> SVG
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerFileDownload(
                            `benchcraft-sheet-plan.dxf`,
                            exportSheetPlanToDXF(sheetPlan),
                            'application/dxf;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1C1917] px-2.5 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-stone-800 cursor-pointer"
                      >
                        <FileCode2 className="h-3.5 w-3.5" /> R12 DXF
                      </button>
                    </div>
                  </div>

                  {/* Interactive SVG Sheet Layout Diagram */}
                  {currentSheet ? (
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-bold text-[#1C1917]">{currentSheet.stockName}</span>{' '}
                          <span className="font-mono-tech text-[#57534E]">
                            ({formatDim(currentSheet.lengthMm, doc.unit)} × {formatDim(currentSheet.widthMm, doc.unit)})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px]">
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <span className="h-2.5 w-2.5 rounded-xs border border-dashed border-emerald-600 bg-emerald-100" />
                            Reusable Offcut
                          </span>
                          <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                            <span className="h-1 w-3.5 bg-amber-600 rounded-full" />
                            Edge Banded
                          </span>
                          <span className="inline-flex items-center gap-1 text-red-600 font-semibold">
                            <span className="h-0.5 w-3.5 border-t-2 border-dashed border-red-500" />
                            Guillotine Cut
                          </span>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-[#DFD3C3] bg-[#F8F5F0] p-3 workshop-grid overflow-x-auto">
                        <svg
                          viewBox={`-30 -30 ${currentSheet.lengthMm + 60} ${currentSheet.widthMm + 60}`}
                          className="w-full h-auto max-h-[430px]"
                        >
                          {/* Top & Left Overall Sheet Dimension Callouts */}
                          <text
                            x={currentSheet.lengthMm / 2}
                            y={-10}
                            textAnchor="middle"
                            fontSize={Math.max(24, currentSheet.lengthMm * 0.018)}
                            fontWeight="700"
                            fill="#44403C"
                          >
                            {formatDim(currentSheet.lengthMm, doc.unit)} ⇄ (Grain Axis)
                          </text>
                          <text
                            x={-12}
                            y={currentSheet.widthMm / 2}
                            textAnchor="middle"
                            fontSize={Math.max(24, currentSheet.lengthMm * 0.018)}
                            fontWeight="700"
                            fill="#44403C"
                            transform={`rotate(-90 -12 ${currentSheet.widthMm / 2})`}
                          >
                            {formatDim(currentSheet.widthMm, doc.unit)}
                          </text>

                          {/* Sheet Base Rectangle */}
                          <rect
                            x={0}
                            y={0}
                            width={currentSheet.lengthMm}
                            height={currentSheet.widthMm}
                            fill="#FFFDF9"
                            stroke="#1C1917"
                            strokeWidth={Math.max(3, currentSheet.lengthMm * 0.0022)}
                          />

                          {/* Reusable Offcuts */}
                          {currentSheet.reusableOffcuts.map((off) => (
                            <g key={off.id}>
                              <rect
                                x={off.x}
                                y={off.y}
                                width={off.lengthMm}
                                height={off.widthMm}
                                fill="rgba(16, 185, 129, 0.14)"
                                stroke="#059669"
                                strokeWidth={Math.max(2.5, currentSheet.lengthMm * 0.0018)}
                                strokeDasharray="16 10"
                              />
                              <text
                                x={off.x + off.lengthMm / 2}
                                y={off.y + off.widthMm / 2 - 12}
                                textAnchor="middle"
                                fontSize={Math.max(18, Math.min(34, Math.min(off.lengthMm, off.widthMm) * 0.12))}
                                fontWeight="700"
                                fill="#047857"
                              >
                                OFFCUT
                              </text>
                              <text
                                x={off.x + off.lengthMm / 2}
                                y={off.y + off.widthMm / 2 + 22}
                                textAnchor="middle"
                                fontSize={Math.max(16, Math.min(28, Math.min(off.lengthMm, off.widthMm) * 0.1))}
                                fontWeight="600"
                                fill="#065F46"
                              >
                                {formatDim(off.lengthMm, doc.unit, true)} × {formatDim(off.widthMm, doc.unit, true)}
                              </text>
                            </g>
                          ))}

                          {/* Placed Parts */}
                          {currentSheet.placements.map((p) => {
                            const isHi = highlightedPartId === p.partId;
                            const labelSize = Math.max(16, Math.min(36, Math.min(p.w, p.h) * 0.14));
                            const ebWidth = Math.max(5, currentSheet.lengthMm * 0.004);
                            // Map part edge banding flags onto rendered rect (accounting for 90° rotation)
                            const ebTop = p.rotated ? p.edgeBanding.left : p.edgeBanding.top;
                            const ebBottom = p.rotated ? p.edgeBanding.right : p.edgeBanding.bottom;
                            const ebLeft = p.rotated ? p.edgeBanding.bottom : p.edgeBanding.left;
                            const ebRight = p.rotated ? p.edgeBanding.top : p.edgeBanding.right;

                            return (
                              <g
                                key={p.instanceId}
                                onMouseEnter={() => setHighlightedPartId(p.partId)}
                                onMouseLeave={() => setHighlightedPartId(null)}
                                className="cursor-pointer"
                              >
                                <rect
                                  x={p.x}
                                  y={p.y}
                                  width={p.w}
                                  height={p.h}
                                  fill={p.color}
                                  fillOpacity={isHi ? 0.36 : 0.18}
                                  stroke={isHi ? '#1C1917' : p.color}
                                  strokeWidth={isHi ? Math.max(5, currentSheet.lengthMm * 0.0035) : Math.max(2.5, currentSheet.lengthMm * 0.0018)}
                                />

                                {/* Edge-Banding Amber Highlight Bars */}
                                {ebTop && (
                                  <line x1={p.x} y1={p.y + ebWidth / 2} x2={p.x + p.w} y2={p.y + ebWidth / 2} stroke="#D97706" strokeWidth={ebWidth} />
                                )}
                                {ebBottom && (
                                  <line x1={p.x} y1={p.y + p.h - ebWidth / 2} x2={p.x + p.w} y2={p.y + p.h - ebWidth / 2} stroke="#D97706" strokeWidth={ebWidth} />
                                )}
                                {ebLeft && (
                                  <line x1={p.x + ebWidth / 2} y1={p.y} x2={p.x + ebWidth / 2} y2={p.y + p.h} stroke="#D97706" strokeWidth={ebWidth} />
                                )}
                                {ebRight && (
                                  <line x1={p.x + p.w - ebWidth / 2} y1={p.y} x2={p.x + p.w - ebWidth / 2} y2={p.y + p.h} stroke="#D97706" strokeWidth={ebWidth} />
                                )}

                                {/* Label & Dimensions */}
                                {p.w > 60 && p.h > 45 && (
                                  <>
                                    <text
                                      x={p.x + p.w / 2}
                                      y={p.y + p.h / 2 - labelSize * 0.25}
                                      textAnchor="middle"
                                      fontSize={labelSize}
                                      fontWeight="700"
                                      fill="#1C1917"
                                    >
                                      {p.label.length > 22 ? `${p.label.slice(0, 20)}…` : p.label}
                                    </text>
                                    <text
                                      x={p.x + p.w / 2}
                                      y={p.y + p.h / 2 + labelSize * 0.95}
                                      textAnchor="middle"
                                      fontSize={labelSize * 0.78}
                                      fontWeight="600"
                                      fill="#44403C"
                                    >
                                      {formatDim(p.w, doc.unit, true)} × {formatDim(p.h, doc.unit, true)}
                                      {p.rotated ? ' ↻90°' : p.grainLocked ? ' ⇄' : ''}
                                    </text>
                                  </>
                                )}
                              </g>
                            );
                          })}

                          {/* Guillotine Cut Sequence Lines */}
                          {currentSheet.cutSteps.map((step) => {
                            const selected = highlightedCutStep === step.stepNumber;
                            return (
                              <g key={step.stepNumber}>
                                <line
                                  x1={step.x1}
                                  y1={step.y1}
                                  x2={step.x2}
                                  y2={step.y2}
                                  stroke={selected ? '#DC2626' : '#EF4444'}
                                  strokeOpacity={selected ? 1 : 0.45}
                                  strokeWidth={selected ? Math.max(7, currentSheet.lengthMm * 0.005) : Math.max(2, currentSheet.lengthMm * 0.0014)}
                                  strokeDasharray={selected ? undefined : '12 8'}
                                />
                                {selected && (
                                  <circle
                                    cx={(step.x1 + step.x2) / 2}
                                    cy={(step.y1 + step.y2) / 2}
                                    r={Math.max(20, currentSheet.lengthMm * 0.015)}
                                    fill="#DC2626"
                                  />
                                )}
                                {selected && (
                                  <text
                                    x={(step.x1 + step.x2) / 2}
                                    y={(step.y1 + step.y2) / 2 + 8}
                                    textAnchor="middle"
                                    fill="#FFFFFF"
                                    fontSize={Math.max(20, currentSheet.lengthMm * 0.014)}
                                    fontWeight="800"
                                  >
                                    {step.stepNumber}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </svg>
                      </div>

                      {/* Save Offcuts Action Strip */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-3.5 py-2.5 text-xs">
                        <div className="text-emerald-900">
                          <strong>CutWize Offcut Capture:</strong> {sheetPlan.reusableOffcuts.length} reusable drop(s) detected across this project (≥ {formatDim(doc.sheetSettings.minOffcutLengthMm, doc.unit)} × {formatDim(doc.sheetSettings.minOffcutWidthMm, doc.unit)}).
                        </div>
                        <button
                          type="button"
                          onClick={saveReusableOffcuts2DToInventory}
                          disabled={sheetPlan.reusableOffcuts.length === 0}
                          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                        >
                          <Archive className="h-3.5 w-3.5" />
                          Save Offcuts to Shop Rack
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-12 text-center text-sm text-[#78716C]">
                      Add parts and a matching stock sheet to generate your 2D cutting diagram.
                    </div>
                  )}
                </div>

                {/* Numbered Guillotine Table-Saw Cut Sequence (CutOptim) */}
                {currentSheet && (
                  <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-2.5 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-[#1C1917] flex items-center gap-1.5">
                          <Scissors className="h-4 w-4 text-red-600" />
                          Table-Saw Guillotine Cut Sequence — Sheet #{currentSheet.sheetIndex} ({currentSheet.cutSteps.length} cuts)
                        </h3>
                        <p className="text-[11px] text-[#78716C]">
                          Click any step below to illuminate that exact edge-to-edge saw pass on the diagram above.
                        </p>
                      </div>
                      <span className="font-mono-tech text-xs font-bold text-[#57534E]">
                        Total Saw Travel: {formatLinearTotal(currentSheet.totalCutLengthMm, doc.unit)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[210px] overflow-y-auto pr-1">
                      {currentSheet.cutSteps.map((step) => {
                        const selected = highlightedCutStep === step.stepNumber;
                        return (
                          <button
                            key={step.stepNumber}
                            type="button"
                            onClick={() =>
                              setHighlightedCutStep((prev) => (prev === step.stepNumber ? null : step.stepNumber))
                            }
                            className={`rounded-xl border px-2.5 py-2 text-left text-xs transition-colors flex items-start gap-2 cursor-pointer ${
                              selected
                                ? 'border-red-500 bg-red-50 text-red-950'
                                : 'border-[#EFE7DC] bg-[#FAF7F2] text-[#44403C] hover:border-red-300'
                            }`}
                          >
                            <span
                              className={`h-5 w-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                                selected ? 'bg-red-600 text-white' : 'bg-[#1C1917] text-amber-300'
                              }`}
                            >
                              {step.stepNumber}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold flex items-center gap-1.5">
                                <span className="uppercase text-[10px] text-red-700">{step.axis}</span>
                                <span className="font-mono-tech text-[11px]">
                                  Fence: {formatDim(step.fenceSettingMm, doc.unit)}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#57534E] truncate">{step.description}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ============================================================
            TAB 2: 1D LINEAR LUMBER OPTIMIZER (optiCutter + CutWize)
           ============================================================ */}
        {activeTab === 'linear1d' && (
          <div className="space-y-5">
            {/* 1D KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5">
                <div className="text-[10px] font-bold uppercase text-[#78716C]">Linear Yield</div>
                <div className="text-xl font-editorial font-bold text-emerald-700">
                  {linearPlan.overallYieldPct.toFixed(1)}%
                </div>
                <div className="text-[11px] text-[#78716C]">Waste: {linearPlan.overallWastePct.toFixed(1)}%</div>
              </div>
              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5">
                <div className="text-[10px] font-bold uppercase text-[#78716C]">Boards / Bars Needed</div>
                <div className="text-xl font-editorial font-bold text-[#1C1917]">
                  {linearPlan.newBarsToBuyCount} New
                  {linearPlan.offcutsReusedCount > 0 && (
                    <span className="text-xs font-sans text-emerald-700 ml-1">+{linearPlan.offcutsReusedCount} Drop</span>
                  )}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  {linearPlan.totalPartsPlaced}/{linearPlan.totalPartsRequested} cuts placed
                </div>
              </div>
              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5">
                <div className="text-[10px] font-bold uppercase text-[#78716C]">Est. Lumber Cost</div>
                <div className="text-xl font-editorial font-bold text-[#B45309]">
                  ${linearPlan.totalCost.toFixed(2)}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  {formatLinearTotal(linearPlan.totalStockLengthMm, doc.unit)} stock
                </div>
              </div>
              <div className="rounded-2xl border border-[#DFD3C3] bg-white p-3.5">
                <div className="text-[10px] font-bold uppercase text-[#78716C]">Reusable Drops</div>
                <div className="text-xl font-editorial font-bold text-[#0F766E]">
                  {linearPlan.reusableDrops.length} Drops
                </div>
                <div className="text-[11px] text-[#78716C]">
                  ≥ {formatDim(doc.linearSettings.minOffcutLengthMm, doc.unit)}
                </div>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex flex-col justify-between">
                <div className="text-[10px] font-bold uppercase text-emerald-800">CutWize Lumber Rack</div>
                <button
                  type="button"
                  onClick={saveReusableDrops1DToInventory}
                  disabled={linearPlan.reusableDrops.length === 0}
                  className="mt-1 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                >
                  Save {linearPlan.reusableDrops.length} Drop(s)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              {/* Left Inputs */}
              <div className="xl:col-span-5 space-y-4">
                {/* Settings */}
                <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase text-[#78716C]">Miter Saw Kerf &amp; End Trim</h3>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={doc.linearSettings.useOffcutsFirst}
                        onChange={(e) =>
                          setDoc((prev) => ({
                            ...prev,
                            linearSettings: { ...prev.linearSettings, useOffcutsFirst: e.target.checked },
                          }))
                        }
                        className="rounded accent-emerald-600"
                      />
                      Use Lumber Rack Drops First
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#78716C]">Kerf ({doc.unit})</label>
                      <DimInput
                        valueMm={doc.linearSettings.kerfMm}
                        unit={doc.unit}
                        onCommitMm={(mm) =>
                          setDoc((prev) => ({ ...prev, linearSettings: { ...prev.linearSettings, kerfMm: mm } }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2 py-1 font-mono-tech text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#78716C]">End Trim ({doc.unit})</label>
                      <DimInput
                        valueMm={doc.linearSettings.endTrimMm}
                        unit={doc.unit}
                        onCommitMm={(mm) =>
                          setDoc((prev) => ({ ...prev, linearSettings: { ...prev.linearSettings, endTrimMm: mm } }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2 py-1 font-mono-tech text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-[#78716C]">Min Drop ({doc.unit})</label>
                      <DimInput
                        valueMm={doc.linearSettings.minOffcutLengthMm}
                        unit={doc.unit}
                        onCommitMm={(mm) =>
                          setDoc((prev) => ({ ...prev, linearSettings: { ...prev.linearSettings, minOffcutLengthMm: mm } }))
                        }
                        className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2 py-1 font-mono-tech text-xs font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* Linear Parts */}
                <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-[#1C1917]">Required Linear Cuts</h3>
                  <div className="grid grid-cols-12 gap-1.5 rounded-xl bg-[#FAF7F2] border border-[#EFE7DC] p-2">
                    <input
                      type="text"
                      placeholder="Label (e.g. Legs)..."
                      value={newLinLabel}
                      onChange={(e) => setNewLinLabel(e.target.value)}
                      className="col-span-5 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      placeholder={`Length (${doc.unit})`}
                      value={newLinL}
                      onChange={(e) => setNewLinL(e.target.value)}
                      className="col-span-3 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 font-mono-tech text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={newLinQty}
                      onChange={(e) => setNewLinQty(e.target.value)}
                      className="col-span-2 rounded-lg border border-[#DFD3C3] bg-white px-1 py-1 text-center font-mono-tech text-xs"
                    />
                    <button
                      type="button"
                      onClick={addLinearPart}
                      className="col-span-2 rounded-lg bg-[#B45309] text-white text-xs font-bold hover:bg-[#92400E] cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-[260px] overflow-y-auto">
                    {doc.linearParts.map((lp) => (
                      <div key={lp.id} className="grid grid-cols-12 gap-1.5 items-center rounded-xl border border-[#EFE7DC] p-2">
                        <div className="col-span-5 flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded-sm shrink-0" style={{ backgroundColor: lp.color }} />
                          <input
                            type="text"
                            value={lp.label}
                            onChange={(e) => updateLinearPart(lp.id, { label: e.target.value })}
                            className="w-full text-xs font-bold bg-transparent focus:outline-none"
                          />
                        </div>
                        <DimInput
                          valueMm={lp.lengthMm}
                          unit={doc.unit}
                          onCommitMm={(mm) => updateLinearPart(lp.id, { lengthMm: mm })}
                          className="col-span-3 rounded-md border border-[#E7DDD0] bg-[#FAF7F2] px-1.5 py-0.5 font-mono-tech text-xs font-bold text-center"
                        />
                        <input
                          type="number"
                          min={1}
                          value={lp.qty}
                          onChange={(e) => updateLinearPart(lp.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                          className="col-span-2 rounded-md border border-[#E7DDD0] bg-[#FAF7F2] py-0.5 font-mono-tech text-xs font-bold text-center"
                        />
                        <button
                          type="button"
                          onClick={() => deleteLinearPart(lp.id)}
                          className="col-span-2 flex justify-end text-stone-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Available Linear Stock Lengths */}
                <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#1C1917]">Available Stock Lengths (Multi-Length Auto-Pick)</h3>
                    <button
                      type="button"
                      onClick={addLinearStock}
                      className="rounded-full border border-[#DFD3C3] bg-[#FAF7F2] px-2.5 py-1 text-[11px] font-bold hover:border-[#B45309] cursor-pointer"
                    >
                      + Stock Length
                    </button>
                  </div>
                  <div className="space-y-2">
                    {doc.linearStocks.map((st) => (
                      <div key={st.id} className="grid grid-cols-12 gap-1.5 items-center rounded-xl border border-[#EFE7DC] bg-[#FAF7F2] p-2">
                        <input
                          type="text"
                          value={st.name}
                          onChange={(e) => updateLinearStock(st.id, { name: e.target.value })}
                          className="col-span-5 text-xs font-bold bg-transparent focus:outline-none"
                        />
                        <DimInput
                          valueMm={st.lengthMm}
                          unit={doc.unit}
                          onCommitMm={(mm) => updateLinearStock(st.id, { lengthMm: mm })}
                          className="col-span-3 rounded-md border border-[#DFD3C3] bg-white px-1.5 py-1 font-mono-tech text-xs font-bold text-center"
                        />
                        <div className="col-span-3 relative">
                          <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] text-[#78716C]">$</span>
                          <input
                            type="number"
                            min={0}
                            step={0.25}
                            value={st.costPerPiece}
                            onChange={(e) => updateLinearStock(st.id, { costPerPiece: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-full rounded-md border border-[#DFD3C3] bg-white pl-4 pr-1 py-1 font-mono-tech text-xs font-bold"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteLinearStock(st.id)}
                          className="col-span-1 flex justify-end text-stone-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: Visual Linear Cut Bar Diagrams */}
              <div className="xl:col-span-7 rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-4 shadow-2xs">
                <div className="flex items-center justify-between border-b border-[#EFE7DC] pb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-[#1C1917]">
                      Optimized Board / Bar Cut Diagrams ({linearPlan.bars.length} pieces)
                    </h3>
                    <p className="text-[11px] text-[#78716C]">
                      Automatically mixes stock lengths (e.g. 8 ft + 10 ft) &amp; shop drops for lowest cost &amp; waste.
                    </p>
                  </div>
                </div>

                <div className="space-y-3.5">
                  {linearPlan.bars.map((bar) => (
                    <div key={bar.barIndex} className="rounded-xl border border-[#EFE7DC] bg-[#FAF7F2] p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="font-bold text-[#1C1917] flex items-center gap-2">
                          <span className="rounded-lg bg-[#1C1917] text-amber-300 px-2 py-0.5 text-[11px] font-mono-tech">
                            Bar #{bar.barIndex}
                          </span>
                          {bar.stockName}
                          {bar.isOffcut && (
                            <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                              Reused Offcut ($0)
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tech text-[11px] text-[#57534E]">
                          Yield <strong className="text-emerald-700">{bar.yieldPct.toFixed(1)}%</strong> • Remainder:{' '}
                          <strong className={bar.isReusableDrop ? 'text-emerald-700' : 'text-[#78716C]'}>
                            {formatDim(bar.remainderMm, doc.unit)} {bar.isReusableDrop ? '(Reusable Drop)' : '(Scrap)'}
                          </strong>
                        </div>
                      </div>

                      {/* Visual Proportioned Cut Bar */}
                      <div className="relative h-12 w-full rounded-lg border border-[#1C1917]/40 bg-stone-200 overflow-hidden flex">
                        {bar.cuts.map((c) => {
                          const leftPct = (c.startMm / bar.stockLengthMm) * 100;
                          const widthPct = (c.lengthMm / bar.stockLengthMm) * 100;
                          return (
                            <div
                              key={c.instanceId}
                              style={{
                                position: 'absolute',
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                backgroundColor: c.color,
                              }}
                              title={`${c.label}: ${formatDim(c.lengthMm, doc.unit)} (Cut @ ${formatDim(c.startMm + c.lengthMm, doc.unit)})`}
                              className="h-full border-r-2 border-[#1C1917] flex flex-col items-center justify-center px-1 text-white overflow-hidden"
                            >
                              <span className="text-[10px] font-bold leading-tight truncate max-w-full">
                                {c.label}
                              </span>
                              <span className="text-[10px] font-mono-tech opacity-95">
                                {formatDim(c.lengthMm, doc.unit, true)}
                              </span>
                            </div>
                          );
                        })}

                        {/* Remainder Segment */}
                        {bar.remainderMm > 1 && (
                          <div
                            style={{
                              position: 'absolute',
                              right: 0,
                              width: `${(bar.remainderMm / bar.stockLengthMm) * 100}%`,
                            }}
                            className={`h-full flex items-center justify-center text-[10px] font-bold ${
                              bar.isReusableDrop
                                ? 'bg-emerald-100 text-emerald-800 border-l-2 border-dashed border-emerald-600'
                                : 'bg-stone-300/80 text-stone-600'
                            }`}
                          >
                            {bar.remainderMm / bar.stockLengthMm > 0.08 && formatDim(bar.remainderMm, doc.unit, true)}
                          </div>
                        )}
                      </div>

                      {/* Tape-Measure Saw-Stop Marks */}
                      <div className="flex flex-wrap gap-1.5 text-[10px] text-[#57534E]">
                        <span className="font-bold text-[#78716C]">Cuts:</span>
                        {bar.cuts.map((c, idx) => (
                          <span key={c.instanceId} className="rounded-md bg-white border border-[#E7DDD0] px-1.5 py-0.5 font-mono-tech">
                            {idx + 1}. {c.label} ({formatDim(c.lengthMm, doc.unit)})
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================
            TAB 3: BOXES.PY LASER BOX STUDIO
           ============================================================ */}
        {activeTab === 'boxespy' && (
          <BoxesPyPanel
            config={doc.boxConfig}
            unit={doc.unit}
            onChange={(boxConfig) => setDoc((prev) => ({ ...prev, boxConfig }))}
            onSendPanelsToSheetOptimizer={handleSendLaserPanelsToOptimizer}
          />
        )}

        {/* ============================================================
            TAB 4: ATOMM LASER & CRAFT LAB
           ============================================================ */}
        {activeTab === 'atomm' && (
          <AtommLabPanel
            craftConfig={doc.craftConfig}
            unit={doc.unit}
            onChangeCraftConfig={(craftConfig) => setDoc((prev) => ({ ...prev, craftConfig }))}
            onSendPanelsToSheetOptimizer={handleSendLaserPanelsToOptimizer}
          />
        )}

        {/* ============================================================
            TAB 5: CUTWIZE SHOP OFFCUT RACK + SHOPPING LIST + PARTNERS
           ============================================================ */}
        {activeTab === 'inventory' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Combined Shopping List vs In-Stock Offcuts */}
              <div className="lg:col-span-6 rounded-2xl border border-[#DFD3C3] bg-white p-5 space-y-4 shadow-2xs">
                <div className="flex items-center justify-between border-b border-[#EFE7DC] pb-3">
                  <div>
                    <h3 className="text-base font-bold text-[#1C1917] flex items-center gap-2">
                      <ShoppingCart className="h-4 w-4 text-[#B45309]" />
                      Material Shopping List vs. Reused Offcuts
                    </h3>
                    <p className="text-xs text-[#78716C]">
                      Combined 2D sheet goods, 1D linear lumber, and edge banding for {doc.projectName}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-bold uppercase text-[#78716C]">Est. Material Buy</div>
                    <div className="font-editorial text-2xl font-bold text-[#B45309]">
                      ${combinedTotalCost.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">2D Sheet Goods</div>
                  {sheetPlan.shoppingList.map((line) => (
                    <div
                      key={`${line.stockId}-${line.isOffcut}`}
                      className="flex items-center justify-between rounded-xl border border-[#EFE7DC] bg-[#FAF7F2] px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-[#1C1917] flex items-center gap-1.5">
                          {line.qtyUsed}× {line.stockName}
                          {line.isOffcut ? (
                            <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px]">
                              In-Stock Offcut
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px]">
                              Buy New
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#78716C]">
                          {line.material} • {formatDim(line.lengthMm, doc.unit)} × {formatDim(line.widthMm, doc.unit)}
                        </div>
                      </div>
                      <div className="font-mono-tech font-bold text-[#1C1917]">${line.subtotal.toFixed(2)}</div>
                    </div>
                  ))}

                  {sheetPlan.totalEdgeBandingMm > 0 && (
                    <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
                      <div>
                        <div className="font-bold text-[#78350F]">Iron-On Edge Banding Roll</div>
                        <div className="text-[11px] text-[#92400E]">
                          Net {formatLinearTotal(sheetPlan.totalEdgeBandingMm, doc.unit)} + {doc.sheetSettings.edgeBandingOveragePct}% overage
                        </div>
                      </div>
                      <div className="font-mono-tech font-bold text-[#78350F]">
                        {formatLinearTotal(sheetPlan.totalEdgeBandingWithOverageMm, doc.unit)}
                      </div>
                    </div>
                  )}

                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C] pt-2">
                    1D Linear Lumber / Extrusions
                  </div>
                  {linearPlan.shoppingList.map((line) => (
                    <div
                      key={`${line.stockId}-${line.isOffcut}`}
                      className="flex items-center justify-between rounded-xl border border-[#EFE7DC] bg-[#FAF7F2] px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-[#1C1917] flex items-center gap-1.5">
                          {line.qtyUsed}× {line.stockName}
                          {line.isOffcut ? (
                            <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px]">
                              In-Stock Drop
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px]">
                              Buy New
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#78716C]">
                          {line.material} • {formatDim(line.lengthMm, doc.unit)}
                        </div>
                      </div>
                      <div className="font-mono-tech font-bold text-[#1C1917]">${line.subtotal.toFixed(2)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Persistent CutWize Shop Offcut Rack (2D + 1D) */}
              <div className="lg:col-span-6 space-y-4">
                {/* 2D Sheet Offcuts */}
                <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#1C1917] flex items-center gap-1.5">
                      <Recycle className="h-4 w-4 text-emerald-600" />
                      Shop 2D Sheet Offcut Rack ({doc.offcuts2D.length})
                    </h3>
                    <span className="text-[10px] font-semibold text-emerald-700">Auto-prioritized before buying new sheets</span>
                  </div>

                  <div className="grid grid-cols-12 gap-1.5 rounded-xl bg-[#FAF7F2] border border-[#EFE7DC] p-2">
                    <input
                      type="text"
                      placeholder="Material (e.g. 3/4&quot; Baltic Birch)"
                      value={newOff2DMat}
                      onChange={(e) => setNewOff2DMat(e.target.value)}
                      className="col-span-4 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Label"
                      value={newOff2DLabel}
                      onChange={(e) => setNewOff2DLabel(e.target.value)}
                      className="col-span-2 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      placeholder={`L (${doc.unit})`}
                      value={newOff2DL}
                      onChange={(e) => setNewOff2DL(e.target.value)}
                      className="col-span-2 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 font-mono-tech text-xs"
                    />
                    <input
                      type="text"
                      placeholder={`W (${doc.unit})`}
                      value={newOff2DW}
                      onChange={(e) => setNewOff2DW(e.target.value)}
                      className="col-span-2 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 font-mono-tech text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddOffcut2D}
                      className="col-span-2 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
                    >
                      + Rack
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
                    {doc.offcuts2D.map((off) => (
                      <div key={off.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE7DC] px-3 py-2 text-xs">
                        <label className="flex items-center gap-2 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={off.active}
                            onChange={(e) =>
                              setDoc((prev) => ({
                                ...prev,
                                offcuts2D: prev.offcuts2D.map((x) =>
                                  x.id === off.id ? { ...x, active: e.target.checked } : x
                                ),
                              }))
                            }
                            className="rounded accent-emerald-600"
                          />
                          <div className="truncate">
                            <div className="font-bold text-[#1C1917] truncate">{off.label}</div>
                            <div className="text-[11px] text-[#78716C]">
                              {off.material} • {formatDim(off.lengthMm, doc.unit)} × {formatDim(off.widthMm, doc.unit)}
                            </div>
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setDoc((prev) => ({ ...prev, offcuts2D: prev.offcuts2D.filter((x) => x.id !== off.id) }))
                          }
                          className="text-stone-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 1D Linear Drops */}
                <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-3 shadow-2xs">
                  <h3 className="text-sm font-bold text-[#1C1917] flex items-center gap-1.5">
                    <PackageCheck className="h-4 w-4 text-[#0F766E]" />
                    Shop 1D Lumber &amp; Extrusion Drop Rack ({doc.offcuts1D.length})
                  </h3>

                  <div className="grid grid-cols-12 gap-1.5 rounded-xl bg-[#FAF7F2] border border-[#EFE7DC] p-2">
                    <input
                      type="text"
                      placeholder="Material (e.g. 2×4 SPF Lumber)"
                      value={newOff1DMat}
                      onChange={(e) => setNewOff1DMat(e.target.value)}
                      className="col-span-5 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Label"
                      value={newOff1DLabel}
                      onChange={(e) => setNewOff1DLabel(e.target.value)}
                      className="col-span-3 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      placeholder={`L (${doc.unit})`}
                      value={newOff1DL}
                      onChange={(e) => setNewOff1DL(e.target.value)}
                      className="col-span-2 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 font-mono-tech text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddOffcut1D}
                      className="col-span-2 rounded-lg bg-[#0F766E] text-white text-xs font-bold hover:bg-teal-800 cursor-pointer"
                    >
                      + Rack
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                    {doc.offcuts1D.map((off) => (
                      <div key={off.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE7DC] px-3 py-2 text-xs">
                        <label className="flex items-center gap-2 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={off.active}
                            onChange={(e) =>
                              setDoc((prev) => ({
                                ...prev,
                                offcuts1D: prev.offcuts1D.map((x) =>
                                  x.id === off.id ? { ...x, active: e.target.checked } : x
                                ),
                              }))
                            }
                            className="rounded accent-teal-600"
                          />
                          <div className="truncate">
                            <div className="font-bold text-[#1C1917] truncate">{off.label}</div>
                            <div className="text-[11px] text-[#78716C]">
                              {off.material} • {formatDim(off.lengthMm, doc.unit)}
                            </div>
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setDoc((prev) => ({ ...prev, offcuts1D: prev.offcuts1D.filter((x) => x.id !== off.id) }))
                          }
                          className="text-stone-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================
            BENCHCRAFT VERIFIED WORKSHOP PARTNERS STRIP (Approved Affiliates)
           ============================================================ */}
        <section className="rounded-2xl border border-[#DFD3C3] bg-white p-5 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-editorial text-lg font-bold text-[#1C1917] flex items-center gap-2">
                <Hammer className="h-4 w-4 text-[#B45309]" />
                Recommended Cutting, Measuring &amp; Laser Gear
              </h2>
              <p className="text-xs text-[#78716C]">
                Verified BenchCraft partner hardware to take your cut plans &amp; Boxes.py laser files from screen to bench. (Affiliate links support free tools at no extra cost.)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {WORKSHOP_PARTNER_LINKS.map((item) => (
              <a
                key={item.id}
                href={item.url}
                target={item.url.startsWith('http') ? '_blank' : undefined}
                rel={item.url.startsWith('http') ? 'noopener noreferrer sponsored' : 'sponsored'}
                className="group rounded-xl border border-[#EFE7DC] bg-[#FAF7F2] p-3.5 hover:border-[#B45309] hover:bg-amber-50/40 transition-all flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F766E]">
                      {item.partner}
                    </span>
                    <span className="rounded-full bg-white border border-[#E7DDD0] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                      {item.badge}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[#1C1917] group-hover:text-[#B45309] leading-snug">
                    {item.title}
                  </div>
                  <p className="text-[11px] text-[#57534E] mt-1 leading-snug">{item.whyItFits}</p>
                </div>
                <div className="text-[11px] font-bold text-[#B45309] inline-flex items-center gap-1">
                  {item.partner === 'Amazon' ? 'Check Price on Amazon' : `Shop ${item.partner}`}
                  <ExternalLink className="h-3 w-3" />
                </div>
              </a>
            ))}
          </div>
        </section>

        {/* Embedded Plain-English FAQs, Glossary & Safety Tips (Scoped to Cut Planning or Laser Tools) */}
        <div ref={faqRef} className="scroll-mt-24">
          <ComponentFaqPanel
            guideSlug="cut-laser-studio"
            sectionIds={
              modeGroup === 'cut-planning'
                ? ['sheet-optimizer-2d', 'linear-lumber-1d', 'offcuts-and-print']
                : modeGroup === 'laser-tools'
                  ? ['boxespy-laser-studio', 'atomm-craft-lab']
                  : undefined
            }
            title={
              modeGroup === 'cut-planning'
                ? 'Cut & Cost Planning — FAQs, Kerf Tips & Glossary'
                : modeGroup === 'laser-tools'
                  ? 'Laser Tools — FAQs, Kerf & Safety Tips'
                  : 'Cut & Laser Studio — FAQs & Plain-English Tips'
            }
            open={faqOpen}
            onOpenChange={setFaqOpen}
          />
        </div>

        {/* Status Toast */}
        {statusToast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-full border border-amber-400/50 bg-[#1C1917] px-4 py-2 text-xs font-bold text-amber-200 shadow-2xl flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            {statusToast}
          </div>
        )}
      </div>

      {/* ============================================================
          DEDICATED PRINTABLE WORKSHOP PDF REPORT (@media print)
         ============================================================ */}
      <section id="benchcraft-cut-report" className="hidden print:block text-black bg-white p-4 space-y-6">
        <div className="border-b-2 border-black pb-3 flex justify-between items-end">
          <div>
            <h2 className="text-2xl font-bold">BenchCraft Workshop Cut Plan</h2>
            <div className="text-sm font-semibold">{doc.projectName}</div>
          </div>
          <div className="text-right text-xs">
            <div>benchcraft.cloud/cut</div>
            <div>
              Units: {doc.unit.toUpperCase()} • Kerf: {formatDim(doc.sheetSettings.kerfMm, doc.unit)} • Est. Material Cost: $
              {combinedTotalCost.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Print Shopping List */}
        <div>
          <h2 className="text-base font-bold border-b border-gray-400 pb-1 mb-2">Material Shopping List</h2>
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-gray-400 text-left">
                <th className="py-1">Item</th>
                <th className="py-1">Material</th>
                <th className="py-1">Dimensions</th>
                <th className="py-1">Qty</th>
                <th className="py-1 text-right">Est. Cost</th>
              </tr>
            </thead>
            <tbody>
              {sheetPlan.shoppingList.map((s) => (
                <tr key={`ps-${s.stockId}-${s.isOffcut}`} className="border-b border-gray-200">
                  <td className="py-1 font-semibold">{s.stockName}</td>
                  <td className="py-1">{s.material}</td>
                  <td className="py-1">
                    {formatDim(s.lengthMm, doc.unit)} × {formatDim(s.widthMm, doc.unit)}
                  </td>
                  <td className="py-1">{s.qtyUsed}</td>
                  <td className="py-1 text-right">${s.subtotal.toFixed(2)}</td>
                </tr>
              ))}
              {linearPlan.shoppingList.map((l) => (
                <tr key={`pl-${l.stockId}-${l.isOffcut}`} className="border-b border-gray-200">
                  <td className="py-1 font-semibold">{l.stockName}</td>
                  <td className="py-1">{l.material}</td>
                  <td className="py-1">{formatDim(l.lengthMm, doc.unit)}</td>
                  <td className="py-1">{l.qtyUsed}</td>
                  <td className="py-1 text-right">${l.subtotal.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Print Each 2D Sheet Layout */}
        {sheetPlan.layouts.map((lay) => (
          <div key={`print-sheet-${lay.sheetIndex}`} className="break-inside-avoid space-y-2 border-t border-gray-300 pt-3">
            <div className="flex justify-between text-xs font-bold">
              <span>
                Sheet #{lay.sheetIndex}: {lay.stockName} ({formatDim(lay.lengthMm, doc.unit)} × {formatDim(lay.widthMm, doc.unit)})
              </span>
              <span>
                Yield: {lay.yieldPct.toFixed(1)}% • {lay.placements.length} parts • {lay.cutSteps.length} cuts
              </span>
            </div>
            <svg viewBox={`0 0 ${lay.lengthMm} ${lay.widthMm}`} className="w-full h-auto max-h-[300px] border border-black">
              <rect x={0} y={0} width={lay.lengthMm} height={lay.widthMm} fill="#FFFFFF" stroke="#000000" strokeWidth={4} />
              {lay.placements.map((p) => (
                <g key={p.instanceId}>
                  <rect x={p.x} y={p.y} width={p.w} height={p.h} fill="#F3F4F6" stroke="#000000" strokeWidth={2.5} />
                  <text
                    x={p.x + p.w / 2}
                    y={p.y + p.h / 2}
                    textAnchor="middle"
                    fontSize={Math.max(18, Math.min(34, Math.min(p.w, p.h) * 0.14))}
                    fontWeight="700"
                    fill="#000000"
                  >
                    {p.label} ({formatDim(p.w, doc.unit, true)}×{formatDim(p.h, doc.unit, true)})
                  </text>
                </g>
              ))}
            </svg>
            <div className="text-[10px] grid grid-cols-2 gap-1">
              {lay.cutSteps.slice(0, 14).map((st) => (
                <div key={st.stepNumber}>
                  <strong>#{st.stepNumber} [{st.axis.toUpperCase()}]:</strong> Fence {formatDim(st.fenceSettingMm, doc.unit)} — {st.description}
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
