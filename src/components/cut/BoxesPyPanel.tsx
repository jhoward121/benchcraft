import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Box,
  Download,
  Eye,
  FileCode2,
  Flame,
  Grid3x3,
  Layers,
  Ruler,
  Sliders,
  Sparkles,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  formatDim,
  type BoxConfig,
  type BoxType,
  type SheetPart,
  type UnitMode,
  type VectorDrawing2D,
} from '../../cut/types';
import { boxDrawingToSheetParts, generateBoxesPyDrawing } from '../../cut/boxesPyEngine';
import {
  exportVectorDrawingToDXF,
  exportVectorDrawingToSVG,
  triggerFileDownload,
} from '../../cut/exporters';
import { HelpTip } from '../HelpWidgets';

interface BoxesPyPanelProps {
  config: BoxConfig;
  unit: UnitMode;
  onChange: (next: BoxConfig) => void;
  onSendPanelsToSheetOptimizer: (parts: SheetPart[], materialLabel: string, sheetThicknessMm: number) => void;
}

const BOX_TYPES: Array<{
  id: BoxType;
  name: string;
  tagline: string;
  badge: string;
}> = [
  { id: 'closed_box', name: 'Closed Box', tagline: '6 interlocking finger-joint walls', badge: 'Classic' },
  { id: 'open_box', name: 'Open Crate', tagline: '5-face open desktop bin', badge: 'Storage' },
  { id: 'sliding_lid', name: 'Sliding Lid', tagline: 'Grooved rails + finger-pull lid', badge: 'Gift Box' },
  { id: 'compartment_tray', name: 'Grid Divider Tray', tagline: 'Open tray + notched X×Y dividers', badge: 'Organizer' },
  { id: 'living_hinge_box', name: 'Living-Hinge Flex', tagline: 'Curved kerf-bend wraparound box', badge: 'FlexBox' },
  { id: 'burn_test_comb', name: 'Kerf Burn Comb', tagline: '9-slot laser press-fit gauge', badge: 'Calibrate' },
];

const THICKNESS_PRESETS = [
  { label: '3.0 mm Birch', mm: 3.0 },
  { label: '1/8" (3.18 mm)', mm: 3.175 },
  { label: '4.0 mm Ply', mm: 4.0 },
  { label: '6.0 mm Birch', mm: 6.0 },
  { label: '1/4" (6.35 mm)', mm: 6.35 },
];

export function BoxesPyPanel({
  config,
  unit,
  onChange,
  onSendPanelsToSheetOptimizer,
}: BoxesPyPanelProps) {
  const [zoom, setZoom] = useState(1);
  const [darkBlueprint, setDarkBlueprint] = useState(true);
  const [showCut, setShowCut] = useState(true);
  const [showScore, setShowScore] = useState(true);
  const [showEngrave, setShowEngrave] = useState(true);

  const drawing: VectorDrawing2D = useMemo(() => generateBoxesPyDrawing(config), [config]);

  const update = <K extends keyof BoxConfig>(key: K, value: BoxConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const handleDownloadSVG = () => {
    const svg = exportVectorDrawingToSVG(drawing);
    triggerFileDownload(`benchcraft-${config.boxType}-${Math.round(config.innerWidthMm)}x${Math.round(config.innerDepthMm)}mm.svg`, svg, 'image/svg+xml;charset=utf-8');
  };

  const handleDownloadDXF = () => {
    const dxf = exportVectorDrawingToDXF(drawing);
    triggerFileDownload(`benchcraft-${config.boxType}-${Math.round(config.innerWidthMm)}x${Math.round(config.innerDepthMm)}mm.dxf`, dxf, 'application/dxf;charset=utf-8');
  };

  const handleBridgeToOptimizer = () => {
    const matName = `${config.thicknessMm.toFixed(1)}mm Laser Plywood`;
    const parts = boxDrawingToSheetParts(drawing, matName);
    onSendPanelsToSheetOptimizer(parts, matName, config.thicknessMm);
  };

  return (
    <div className="space-y-5">
      {/* Box Type Selector Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {BOX_TYPES.map((bt) => {
          const active = config.boxType === bt.id;
          return (
            <button
              key={bt.id}
              type="button"
              onClick={() => update('boxType', bt.id)}
              className={`rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                active
                  ? 'border-amber-500 bg-[#1C1917] text-white shadow-md ring-2 ring-amber-400/30'
                  : 'border-[#DFD3C3] bg-white text-[#1C1917] hover:border-[#B45309] hover:bg-amber-50/40'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-xs font-bold leading-tight">{bt.name}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    active ? 'bg-amber-500/20 text-amber-300' : 'bg-[#F3ECE2] text-[#78716C]'
                  }`}
                >
                  {bt.badge}
                </span>
              </div>
              <div className={`text-[11px] leading-snug ${active ? 'text-stone-300' : 'text-[#78716C]'}`}>
                {bt.tagline}
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Split: Parametric Controls (Left) + Live 1:1 mm Vector Blueprint (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Parametric Control Panel */}
        <div className="lg:col-span-4 space-y-4 rounded-2xl border border-[#DFD3C3] bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between border-b border-[#EFE7DC] pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#B45309]" />
              <h3 className="text-sm font-bold text-[#1C1917]">Parametric Box Dimensions</h3>
            </div>
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
              1:1 mm Exact
            </span>
          </div>

          {config.boxType !== 'burn_test_comb' && (
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#44403C]">Inner Width (X)</span>
                  <span className="font-mono-tech font-bold text-[#1C1917]">
                    {config.innerWidthMm} mm ({formatDim(config.innerWidthMm, 'in')})
                  </span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={420}
                  step={5}
                  value={config.innerWidthMm}
                  onChange={(e) => update('innerWidthMm', Number(e.target.value))}
                  className="w-full accent-[#B45309]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#44403C]">Inner Depth (Y)</span>
                  <span className="font-mono-tech font-bold text-[#1C1917]">
                    {config.innerDepthMm} mm ({formatDim(config.innerDepthMm, 'in')})
                  </span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={360}
                  step={5}
                  value={config.innerDepthMm}
                  onChange={(e) => update('innerDepthMm', Number(e.target.value))}
                  className="w-full accent-[#B45309]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#44403C]">Inner Height (Z)</span>
                  <span className="font-mono-tech font-bold text-[#1C1917]">
                    {config.innerHeightMm} mm ({formatDim(config.innerHeightMm, 'in')})
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={240}
                  step={5}
                  value={config.innerHeightMm}
                  onChange={(e) => update('innerHeightMm', Number(e.target.value))}
                  className="w-full accent-[#B45309]"
                />
              </div>
            </div>
          )}

          {/* Material Thickness + Caliper Quick Chips */}
          <div className="space-y-2 border-t border-[#EFE7DC] pt-3">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-[#44403C] flex items-center gap-1">
                <Ruler className="h-3.5 w-3.5 text-[#0F766E]" />
                Material Thickness (mm)
                <HelpTip
                  title="Measure Real Sheet Thickness"
                  text="Real 1/8&quot; plywood often measures 2.9–3.3 mm. Measure your sheet with digital calipers first so finger joints sit flush!"
                />
              </span>
              <input
                type="number"
                step="0.05"
                min="1.5"
                max="19"
                value={config.thicknessMm}
                onChange={(e) => update('thicknessMm', Math.max(1.5, Number(e.target.value) || 3))}
                className="w-20 rounded-lg border border-[#DFD3C3] px-2 py-0.5 text-right font-mono-tech text-xs font-bold text-[#1C1917]"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {THICKNESS_PRESETS.map((tp) => (
                <button
                  key={tp.label}
                  type="button"
                  onClick={() => update('thicknessMm', tp.mm)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                    Math.abs(config.thicknessMm - tp.mm) < 0.03
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#F3ECE2] text-[#57534E] hover:bg-[#E7DDD0]'
                  }`}
                >
                  {tp.label}
                </button>
              ))}
            </div>
          </div>

          {/* Laser Burn (Kerf) Compensation */}
          <div className="space-y-1.5 border-t border-[#EFE7DC] pt-3">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-[#44403C] flex items-center gap-1">
                <Flame className="h-3.5 w-3.5 text-red-600" />
                Laser Burn / Kerf (mm)
                <HelpTip
                  title="What Is Laser Burn (Kerf)?"
                  text="The sliver of wood your laser vaporizes (usually 0.10–0.20 mm). Tip: Cut the Kerf Burn Comb preset on scrap first, test which slot fits snug, and enter that number here!"
                />
              </span>
              <span className="font-mono-tech font-bold text-red-700">
                {config.burnMm.toFixed(2)} mm
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.4}
              step={0.01}
              value={config.burnMm}
              onChange={(e) => update('burnMm', Number(e.target.value))}
              className="w-full accent-red-600"
            />
            <p className="text-[11px] text-[#78716C] leading-snug">
              Widens tabs by +{config.burnMm.toFixed(2)} mm and tightens slots by -{config.burnMm.toFixed(2)} mm.
              Typical: <strong>0.10–0.14 mm</strong> (CO2 / 20W diode), <strong>0.16–0.20 mm</strong> (40W diode).
            </p>
          </div>

          {/* Contextual Controls per Box Type */}
          {config.boxType === 'compartment_tray' && (
            <div className="grid grid-cols-2 gap-3 border-t border-[#EFE7DC] pt-3">
              <div>
                <label className="text-[11px] font-bold text-[#44403C] flex items-center gap-1 mb-1">
                  <Grid3x3 className="h-3 w-3 text-[#0F766E]" /> Columns (X)
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={config.dividersX}
                  onChange={(e) => update('dividersX', Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
                  className="w-full rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#44403C] flex items-center gap-1 mb-1">
                  <Grid3x3 className="h-3 w-3 text-[#0F766E]" /> Rows (Y)
                </label>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={config.dividersY}
                  onChange={(e) => update('dividersY', Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
                  className="w-full rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
            </div>
          )}

          {config.boxType === 'living_hinge_box' && (
            <div className="space-y-2.5 border-t border-[#EFE7DC] pt-3">
              <div>
                <div className="flex justify-between text-xs mb-0.5">
                  <span className="font-semibold text-[#44403C]">Corner Bend Radius</span>
                  <span className="font-mono-tech font-bold">{config.hingeRadiusMm} mm</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={45}
                  step={1}
                  value={config.hingeRadiusMm}
                  onChange={(e) => update('hingeRadiusMm', Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-semibold text-[#44403C]">Slit Pitch (mm)</label>
                  <input
                    type="number"
                    min={1.2}
                    max={4.0}
                    step={0.2}
                    value={config.hingeSpacingMm}
                    onChange={(e) => update('hingeSpacingMm', Number(e.target.value) || 2)}
                    className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2 py-1 text-xs font-mono-tech font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#44403C]">Bridge Width (mm)</label>
                  <input
                    type="number"
                    min={2.5}
                    max={9}
                    step={0.5}
                    value={config.hingeBridgeMm}
                    onChange={(e) => update('hingeBridgeMm', Number(e.target.value) || 4.5)}
                    className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2 py-1 text-xs font-mono-tech font-bold"
                  />
                </div>
              </div>
            </div>
          )}

          {config.boxType !== 'burn_test_comb' && config.boxType !== 'living_hinge_box' && (
            <div className="grid grid-cols-2 gap-3 border-t border-[#EFE7DC] pt-3">
              <div>
                <label className="text-[11px] font-semibold text-[#44403C]">Finger Size (× T)</label>
                <input
                  type="number"
                  min={1.5}
                  max={5}
                  step={0.25}
                  value={config.fingerWidthFactor}
                  onChange={(e) => update('fingerWidthFactor', Number(e.target.value) || 2.5)}
                  className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2 py-1 text-xs font-mono-tech font-bold"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#44403C]">Part Spacing (mm)</label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  step={1}
                  value={config.panelGapMm}
                  onChange={(e) => update('panelGapMm', Number(e.target.value) || 5)}
                  className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2 py-1 text-xs font-mono-tech font-bold"
                />
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-semibold text-[#44403C] pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={config.includeLabels}
              onChange={(e) => update('includeLabels', e.target.checked)}
              className="rounded accent-[#B45309]"
            />
            Include Engraved Assembly Labels (Teal Layer)
          </label>

          {/* Action Buttons */}
          <div className="space-y-2 border-t border-[#EFE7DC] pt-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadSVG}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#B45309] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#92400E] transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                1:1 mm SVG
              </button>
              <button
                type="button"
                onClick={handleDownloadDXF}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] px-3 py-2.5 text-xs font-bold text-amber-200 hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5" />
                AutoCAD DXF
              </button>
            </div>
            <button
              type="button"
              onClick={handleBridgeToOptimizer}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-teal-300 bg-teal-50 px-3 py-2.5 text-xs font-bold text-[#0F766E] hover:bg-[#0F766E] hover:text-white transition-colors cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              Send {drawing.panels.length} Panels to 2D Sheet Optimizer
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right Interactive SVG Vector Blueprint Canvas */}
        <div className="lg:col-span-8 flex flex-col rounded-2xl border border-[#DFD3C3] bg-white overflow-hidden shadow-2xs">
          {/* Canvas Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE7DC] bg-[#FAF7F2] px-4 py-2.5">
            <div>
              <div className="text-sm font-bold text-[#1C1917] flex items-center gap-1.5">
                <Box className="h-4 w-4 text-[#B45309]" />
                {drawing.title}
              </div>
              <div className="text-[11px] text-[#78716C]">{drawing.subtitle}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowCut((v) => !v)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold border cursor-pointer ${
                  showCut ? 'border-red-300 bg-red-50 text-red-700' : 'border-stone-200 text-stone-400'
                }`}
              >
                ● Cut
              </button>
              <button
                type="button"
                onClick={() => setShowScore((v) => !v)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold border cursor-pointer ${
                  showScore ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-stone-200 text-stone-400'
                }`}
              >
                ● Score/Flex
              </button>
              <button
                type="button"
                onClick={() => setShowEngrave((v) => !v)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold border cursor-pointer ${
                  showEngrave ? 'border-teal-300 bg-teal-50 text-teal-700' : 'border-stone-200 text-stone-400'
                }`}
              >
                ● Labels
              </button>
              <button
                type="button"
                onClick={() => setDarkBlueprint((v) => !v)}
                className="rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 text-[10px] font-bold text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                title="Toggle Dark Blueprint vs Light Sheet View"
              >
                <Eye className="h-3.5 w-3.5 inline mr-1" />
                {darkBlueprint ? 'Dark' : 'Light'}
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                className="rounded-lg border border-[#DFD3C3] bg-white p-1 text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono-tech text-[11px] font-bold text-[#44403C] w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
                className="rounded-lg border border-[#DFD3C3] bg-white p-1 text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Interactive SVG Blueprint Area */}
          <div
            className={`relative flex-1 overflow-auto min-h-[380px] max-h-[540px] p-4 flex items-center justify-center ${
              darkBlueprint ? 'dark-blueprint' : 'workshop-grid bg-[#FAF7F2]'
            }`}
          >
            <svg
              viewBox={`0 0 ${drawing.widthMm} ${drawing.heightMm}`}
              style={{
                width: `${Math.round(zoom * 100)}%`,
                maxWidth: zoom <= 1 ? '100%' : 'none',
                height: 'auto',
                minHeight: '300px',
              }}
              className="drop-shadow-sm"
            >
              {/* Subtle sheet bounds outline */}
              <rect
                x={0.5}
                y={0.5}
                width={drawing.widthMm - 1}
                height={drawing.heightMm - 1}
                fill={darkBlueprint ? 'rgba(28, 25, 23, 0.55)' : 'rgba(255, 255, 255, 0.85)'}
                stroke={darkBlueprint ? 'rgba(245, 158, 11, 0.28)' : '#D6C7B2'}
                strokeWidth={0.6}
                strokeDasharray="3 2"
              />

              {drawing.entities.map((e, idx) => {
                if (e.layer === 'cut' && !showCut) return null;
                if (e.layer === 'score' && !showScore) return null;
                if (e.layer === 'engrave' && !showEngrave) return null;

                const stroke =
                  e.layer === 'cut'
                    ? darkBlueprint
                      ? '#F87171'
                      : '#DC2626'
                    : e.layer === 'score'
                      ? darkBlueprint
                        ? '#60A5FA'
                        : '#2563EB'
                      : darkBlueprint
                        ? '#2DD4BF'
                        : '#0F766E';

                if (e.kind === 'polyline') {
                  const ptsStr = e.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
                  if (e.closed) {
                    return (
                      <polygon
                        key={idx}
                        points={ptsStr}
                        fill={
                          e.layer === 'cut'
                            ? darkBlueprint
                              ? 'rgba(245, 158, 11, 0.08)'
                              : 'rgba(180, 83, 9, 0.06)'
                            : 'none'
                        }
                        stroke={stroke}
                        strokeWidth={Math.max(0.45, drawing.widthMm / 700)}
                        strokeLinejoin="round"
                      />
                    );
                  }
                  return (
                    <polyline
                      key={idx}
                      points={ptsStr}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={Math.max(0.4, drawing.widthMm / 800)}
                      strokeLinecap="round"
                    />
                  );
                }

                if (e.kind === 'circle') {
                  return (
                    <circle
                      key={idx}
                      cx={e.cx}
                      cy={e.cy}
                      r={e.r}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={Math.max(0.45, drawing.widthMm / 700)}
                    />
                  );
                }

                return (
                  <text
                    key={idx}
                    x={e.x}
                    y={e.y}
                    fill={stroke}
                    fontSize={e.fontSizeMm}
                    fontFamily="sans-serif"
                    fontWeight="700"
                    textAnchor={e.anchor || 'middle'}
                    dominantBaseline="middle"
                  >
                    {e.text}
                  </text>
                );
              })}
            </svg>
          </div>

          {/* Metrics & Workshop Notes Footer */}
          <div className="border-t border-[#EFE7DC] bg-[#FAF7F2] px-4 py-3 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl border border-[#E7DDD0] bg-white px-3 py-2">
                <div className="text-[10px] font-semibold uppercase text-[#78716C]">Flat Sheet Footprint</div>
                <div className="font-mono-tech font-bold text-[#1C1917]">
                  {formatDim(drawing.widthMm, unit)} × {formatDim(drawing.heightMm, unit)}
                </div>
              </div>
              <div className="rounded-xl border border-[#E7DDD0] bg-white px-3 py-2">
                <div className="text-[10px] font-semibold uppercase text-[#78716C]">Total Cut Path</div>
                <div className="font-mono-tech font-bold text-red-700">
                  {(drawing.totalCutLengthMm / 1000).toFixed(2)} m
                </div>
              </div>
              <div className="rounded-xl border border-[#E7DDD0] bg-white px-3 py-2">
                <div className="text-[10px] font-semibold uppercase text-[#78716C]">Panels Generated</div>
                <div className="font-mono-tech font-bold text-[#0F766E]">
                  {drawing.panels.length} parts
                </div>
              </div>
              <div className="rounded-xl border border-[#E7DDD0] bg-white px-3 py-2">
                <div className="text-[10px] font-semibold uppercase text-[#78716C]">Est. 20W Diode Time</div>
                <div className="font-mono-tech font-bold text-[#B45309]">
                  ~{drawing.estimatedLaserMinutes.toFixed(1)} min
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-[11px] text-[#78350F] space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#B45309]" />
                Laser Cut Notes &amp; Press-Fit Guidance
              </div>
              {drawing.notes.map((n, i) => (
                <div key={i}>• {n}</div>
              ))}
              <div className="pt-1 flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                <a href="/go/aff-northsky-digital-calipers-6in" className="text-[#0F766E] hover:underline inline-flex items-center gap-1">
                  <Wrench className="h-3 w-3" /> Measure exact ply thickness with NorthSky 6" Digital Calipers →
                </a>
                <a href="/go/aff-creality-us-printers-lasers-filament" className="text-[#B45309] hover:underline inline-flex items-center gap-1">
                  <Flame className="h-3 w-3" /> Shop Creality Falcon Laser Engravers →
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
