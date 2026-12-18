import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileCode2,
  Flame,
  Image as ImageIcon,
  Layers,
  Search,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  formatDim,
  type CraftWizardConfig,
  type CraftWizardType,
  type DitherAlgorithm,
  type DitherSettings,
  type LaserMachineClass,
  type MaterialMockupId,
  type SheetPart,
  type UnitMode,
} from '../../cut/types';
import {
  LASER_MATERIAL_SETTINGS,
  MATERIAL_MOCKUP_PALETTES,
  NEVER_LASER_MATERIALS,
  computeLaserDitherMask,
  generateCraftWizardDrawing,
  generateSampleArtworkRGBA,
  renderMaterialMockupRGBA,
} from '../../cut/atommLaserTools';
import { boxDrawingToSheetParts } from '../../cut/boxesPyEngine';
import {
  exportRasterToLaserSVG,
  exportVectorDrawingToDXF,
  exportVectorDrawingToSVG,
  triggerFileDownload,
} from '../../cut/exporters';
import { HelpTip } from '../HelpWidgets';

interface AtommLabPanelProps {
  craftConfig: CraftWizardConfig;
  unit: UnitMode;
  onChangeCraftConfig: (next: CraftWizardConfig) => void;
  onSendPanelsToSheetOptimizer: (parts: SheetPart[], materialLabel: string, thicknessMm: number) => void;
}

type AtommSubTab = 'photo' | 'wizards' | 'settings';

const DITHER_ALGORITHMS: Array<{ id: DitherAlgorithm; label: string; desc: string }> = [
  { id: 'atkinson', label: 'Atkinson (Best for Wood)', desc: 'Crisp highlights, prevents birch & basswood over-charring' },
  { id: 'floyd-steinberg', label: 'Floyd-Steinberg', desc: 'Classic photographic shading for slate, acrylic & plaques' },
  { id: 'stucki', label: 'Stucki (Smooth CO2)', desc: 'Ultra-smooth 3-row gradients for high-res CO2 engraving' },
  { id: 'bayer', label: 'Bayer Halftone', desc: 'Geometric screen dots for anodized aluminum & coasters' },
  { id: 'edge-sketch', label: 'Sobel Edge Sketch', desc: 'Extracts crisp line-art contours from photos' },
  { id: 'threshold', label: 'Pure Silhouette', desc: 'Bold high-contrast logos, QR marks & stamps' },
];

const CRAFT_WIZARDS: Array<{ id: CraftWizardType; name: string; desc: string }> = [
  { id: 'layered_coaster', name: '2-Layer Mandala Coaster', desc: 'Solid backer + radial filigree cutout top' },
  { id: 'name_plaque', name: 'Name Sign / Cake Topper', desc: 'Slotted desk stand, cake stem, or wall mount' },
  { id: 'keychain_tag', name: 'Keychain / Luggage Tag', desc: 'Batch tags with keyring eyelet & border score' },
  { id: 'shop_label', name: 'Workshop Drawer Labels', desc: 'Screw/rivet-mount bin & cabinet labels' },
];

const MACHINE_CLASSES: Array<'All' | LaserMachineClass> = [
  'All',
  '10W Diode',
  '20W Diode',
  '40W Diode',
  '40W CO2',
  '60W+ CO2',
  '20W Fiber',
];

export function AtommLabPanel({
  craftConfig,
  unit,
  onChangeCraftConfig,
  onSendPanelsToSheetOptimizer,
}: AtommLabPanelProps) {
  const [subTab, setSubTab] = useState<AtommSubTab>('photo');

  // ---- Photo-to-Laser Dithering State ----
  const [sampleVariant, setSampleVariant] = useState<'mountain' | 'compass' | 'sawblade'>('mountain');
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [sourceBitmap, setSourceBitmap] = useState<{
    rgba: Uint8ClampedArray;
    width: number;
    height: number;
  }>(() => ({
    rgba: generateSampleArtworkRGBA(360, 360, 'mountain'),
    width: 360,
    height: 360,
  }));
  const [includeSvgBorder, setIncludeSvgBorder] = useState(true);
  const [dither, setDither] = useState<DitherSettings>({
    algorithm: 'atkinson',
    brightness: 4,
    contrast: 16,
    gamma: 1.05,
    threshold: 128,
    invert: false,
    outputWidthMm: 100,
    dpi: 254,
    mockup: 'birch',
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dithered = useMemo(
    () => computeLaserDitherMask(sourceBitmap.rgba, sourceBitmap.width, sourceBitmap.height, dither),
    [sourceBitmap, dither]
  );

  // Render live material mockup onto HTML5 canvas whenever mask or material changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = sourceBitmap.width;
    canvas.height = sourceBitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const mockupRgba = renderMaterialMockupRGBA(
      dithered.mask,
      sourceBitmap.width,
      sourceBitmap.height,
      dither.mockup
    );
    const imgData = new ImageData(
      new Uint8ClampedArray(mockupRgba),
      sourceBitmap.width,
      sourceBitmap.height
    );
    ctx.putImageData(imgData, 0, 0);
  }, [dithered.mask, dither.mockup, sourceBitmap.width, sourceBitmap.height]);

  const handleLoadSample = (variant: 'mountain' | 'compass' | 'sawblade') => {
    setSampleVariant(variant);
    setUploadedName(null);
    setSourceBitmap({
      rgba: generateSampleArtworkRGBA(360, 360, variant),
      width: 360,
      height: 360,
    });
  };

  const handleUploadPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxDim = 480;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(32, Math.round(img.width * scale));
      const h = Math.max(32, Math.round(img.height * scale));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        setSourceBitmap({ rgba: new Uint8ClampedArray(data), width: w, height: h });
        setUploadedName(file.name);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const buildPureMaskPngDataUrl = (): string => {
    const off = document.createElement('canvas');
    off.width = sourceBitmap.width;
    off.height = sourceBitmap.height;
    const ctx = off.getContext('2d');
    if (!ctx) return '';
    const bw = renderMaterialMockupRGBA(dithered.mask, sourceBitmap.width, sourceBitmap.height, 'raw_bw');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(bw), sourceBitmap.width, sourceBitmap.height), 0, 0);
    return off.toDataURL('image/png');
  };

  const handleDownloadDitherPNG = () => {
    const dataUrl = buildPureMaskPngDataUrl();
    if (!dataUrl) return;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `benchcraft-laser-${dither.algorithm}-${dither.outputWidthMm}mm.png`;
    a.click();
  };

  const handleDownloadDitherSVG = () => {
    const dataUrl = buildPureMaskPngDataUrl();
    if (!dataUrl) return;
    const aspect = sourceBitmap.height / Math.max(1, sourceBitmap.width);
    const heightMm = Math.round(dither.outputWidthMm * aspect * 10) / 10;
    const svg = exportRasterToLaserSVG(
      dataUrl,
      dither.outputWidthMm,
      heightMm,
      includeSvgBorder,
      uploadedName || `Sample ${sampleVariant}`
    );
    triggerFileDownload(
      `benchcraft-laser-${dither.algorithm}-${dither.outputWidthMm}mm.svg`,
      svg,
      'image/svg+xml;charset=utf-8'
    );
  };

  const handleDownloadMockupPNG = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `benchcraft-mockup-${dither.mockup}.png`;
    a.click();
  };

  const activePalette =
    MATERIAL_MOCKUP_PALETTES.find((m) => m.id === dither.mockup) || MATERIAL_MOCKUP_PALETTES[0];
  const outputHeightMm = Math.round((dither.outputWidthMm * sourceBitmap.height) / Math.max(1, sourceBitmap.width));

  // ---- Craft Wizards State ----
  const craftDrawing = useMemo(() => generateCraftWizardDrawing(craftConfig), [craftConfig]);
  const updateCraft = <K extends keyof CraftWizardConfig>(key: K, val: CraftWizardConfig[K]) => {
    onChangeCraftConfig({ ...craftConfig, [key]: val });
  };

  // ---- Tested Material Settings Filter ----
  const [machineFilter, setMachineFilter] = useState<'All' | LaserMachineClass>('All');
  const [matSearch, setMatSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredSettings = useMemo(() => {
    const q = matSearch.trim().toLowerCase();
    return LASER_MATERIAL_SETTINGS.filter((row) => {
      if (machineFilter !== 'All' && row.machineClass !== machineFilter) return false;
      if (!q) return true;
      return (
        row.material.toLowerCase().includes(q) ||
        row.machineClass.toLowerCase().includes(q) ||
        row.operation.toLowerCase().includes(q) ||
        row.notes.toLowerCase().includes(q)
      );
    });
  }, [machineFilter, matSearch]);

  const handleCopySetting = (row: (typeof LASER_MATERIAL_SETTINGS)[number]) => {
    const summary = `${row.machineClass} | ${row.material} (${row.thicknessLabel}) | ${row.operation}: ${row.speedMmMin} mm/min (${row.speedMmSec} mm/s) @ ${row.powerPct}% Power, ${row.passes} pass(es), Air Assist: ${row.airAssist ? 'ON' : 'OFF'}`;
    void navigator.clipboard?.writeText(summary);
    setCopiedId(row.id);
    setTimeout(() => setCopiedId((prev) => (prev === row.id ? null : prev)), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('photo')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'photo'
              ? 'bg-[#1C1917] text-amber-300 shadow-xs'
              : 'border border-[#DFD3C3] bg-white text-[#44403C] hover:border-[#B45309]'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          Photo-to-Laser Dithering &amp; Material Mockup
          <HelpTip
            tone={subTab === 'photo' ? 'dark' : 'light'}
            title="Which Dither Mode Should I Pick?"
            text="Use Atkinson for Baltic Birch & Basswood (prevents dark charring). Use Floyd-Steinberg for Slate or Acrylic. Clicking Slate or Black Aluminum turns on Invert Image automatically!"
          />
        </button>
        <button
          type="button"
          onClick={() => setSubTab('wizards')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'wizards'
              ? 'bg-[#1C1917] text-amber-300 shadow-xs'
              : 'border border-[#DFD3C3] bg-white text-[#44403C] hover:border-[#B45309]'
          }`}
        >
          <Wand2 className="h-3.5 w-3.5" />
          Craft Project Wizards (Coasters / Signs / Tags)
        </button>
        <button
          type="button"
          onClick={() => setSubTab('settings')}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
            subTab === 'settings'
              ? 'bg-[#1C1917] text-amber-300 shadow-xs'
              : 'border border-[#DFD3C3] bg-white text-[#44403C] hover:border-[#B45309]'
          }`}
        >
          <Flame className="h-3.5 w-3.5" />
          Tested Laser Material Settings ({LASER_MATERIAL_SETTINGS.length})
        </button>
      </div>

      {/* ============================================================
          SUB-TAB A: PHOTO-TO-LASER DITHERING & LIVE MATERIAL MOCKUP
         ============================================================ */}
      {subTab === 'photo' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Controls */}
          <div className="lg:col-span-5 rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-4 shadow-2xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#1C1917]">1. Photo or Sample Artwork</h3>
                <span className="text-[10px] font-bold text-[#0F766E] bg-teal-50 border border-teal-200 rounded-full px-2 py-0.5">
                  100% Local in Browser
                </span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleUploadPhoto}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-xl border-2 border-dashed border-[#D8CBB8] bg-[#FAF7F2] px-3 py-3 text-xs font-bold text-[#44403C] hover:border-[#B45309] hover:bg-amber-50/40 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="h-4 w-4 text-[#B45309]" />
                {uploadedName ? `Loaded: ${uploadedName} (Click to replace)` : 'Upload JPG / PNG / WebP Photo to Dither'}
              </button>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold uppercase text-[#78716C] mr-1">Or test sample:</span>
                {(['mountain', 'compass', 'sawblade'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => handleLoadSample(v)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold capitalize cursor-pointer ${
                      !uploadedName && sampleVariant === v
                        ? 'bg-[#B45309] text-white'
                        : 'bg-[#F3ECE2] text-[#57534E] hover:bg-[#E7DDD0]'
                    }`}
                  >
                    {v === 'mountain' ? 'Mountain Crest' : v === 'compass' ? 'Compass Rose' : 'Sawblade Emblem'}
                  </button>
                ))}
              </div>
            </div>

            {/* Algorithm Picker */}
            <div className="space-y-1.5 border-t border-[#EFE7DC] pt-3">
              <div className="text-xs font-bold text-[#1C1917]">2. Laser Dithering Kernel</div>
              <div className="grid grid-cols-2 gap-1.5">
                {DITHER_ALGORITHMS.map((alg) => (
                  <button
                    key={alg.id}
                    type="button"
                    onClick={() => setDither((d) => ({ ...d, algorithm: alg.id }))}
                    className={`rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      dither.algorithm === alg.id
                        ? 'border-[#B45309] bg-amber-50 text-[#78350F]'
                        : 'border-[#EFE7DC] bg-white text-[#44403C] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <div className="text-[11px] font-bold">{alg.label}</div>
                    <div className="text-[10px] text-[#78716C] leading-tight mt-0.5">{alg.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Tone Sliders */}
            <div className="space-y-2.5 border-t border-[#EFE7DC] pt-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>Brightness</span>
                    <span className="font-mono-tech">{dither.brightness > 0 ? `+${dither.brightness}` : dither.brightness}</span>
                  </div>
                  <input
                    type="range"
                    min={-80}
                    max={80}
                    value={dither.brightness}
                    onChange={(e) => setDither((d) => ({ ...d, brightness: Number(e.target.value) }))}
                    className="w-full accent-[#B45309]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>Contrast</span>
                    <span className="font-mono-tech">{dither.contrast > 0 ? `+${dither.contrast}` : dither.contrast}</span>
                  </div>
                  <input
                    type="range"
                    min={-80}
                    max={90}
                    value={dither.contrast}
                    onChange={(e) => setDither((d) => ({ ...d, contrast: Number(e.target.value) }))}
                    className="w-full accent-[#B45309]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>Gamma</span>
                    <span className="font-mono-tech">{dither.gamma.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.2}
                    step={0.05}
                    value={dither.gamma}
                    onChange={(e) => setDither((d) => ({ ...d, gamma: Number(e.target.value) }))}
                    className="w-full accent-[#B45309]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>Threshold</span>
                    <span className="font-mono-tech">{dither.threshold}</span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={230}
                    value={dither.threshold}
                    onChange={(e) => setDither((d) => ({ ...d, threshold: Number(e.target.value) }))}
                    className="w-full accent-[#B45309]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-[#44403C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dither.invert}
                    onChange={(e) => setDither((d) => ({ ...d, invert: e.target.checked }))}
                    className="rounded accent-[#B45309]"
                  />
                  Invert Image (For Slate / Black Anodized)
                </label>
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-[#78716C] font-semibold">Target Width:</span>
                  <input
                    type="number"
                    min={20}
                    max={600}
                    value={dither.outputWidthMm}
                    onChange={(e) => setDither((d) => ({ ...d, outputWidthMm: Math.max(20, Number(e.target.value) || 100) }))}
                    className="w-16 rounded-lg border border-[#DFD3C3] px-2 py-0.5 font-mono-tech font-bold text-right"
                  />
                  <span className="text-[#78716C]">mm</span>
                </div>
              </div>
            </div>

            {/* Export Controls */}
            <div className="space-y-2 border-t border-[#EFE7DC] pt-3">
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-[#57534E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSvgBorder}
                  onChange={(e) => setIncludeSvgBorder(e.target.checked)}
                  className="rounded accent-red-600"
                />
                Include red outer cut-frame rectangle in 1:1 mm SVG export
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadDitherPNG}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#B45309] px-2.5 py-2 text-[11px] font-bold text-white hover:bg-[#92400E] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> 1-Bit PNG
                </button>
                <button
                  type="button"
                  onClick={handleDownloadDitherSVG}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#1C1917] px-2.5 py-2 text-[11px] font-bold text-amber-200 hover:bg-stone-800 cursor-pointer"
                >
                  <FileCode2 className="h-3.5 w-3.5" /> 1:1 SVG
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMockupPNG}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-2 text-[11px] font-bold text-[#44403C] hover:border-[#1C1917] cursor-pointer"
                >
                  <ImageIcon className="h-3.5 w-3.5" /> Mockup
                </button>
              </div>
            </div>
          </div>

          {/* Live Engraved Material Mockup Viewport */}
          <div className="lg:col-span-7 rounded-2xl border border-[#DFD3C3] bg-white overflow-hidden shadow-2xs flex flex-col">
            <div className="border-b border-[#EFE7DC] bg-[#FAF7F2] px-4 py-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#1C1917]">Real-Time Laser Material Preview</div>
                  <div className="text-[11px] text-[#78716C]">
                    Engrave size: {formatDim(dither.outputWidthMm, unit)} × {formatDim(outputHeightMm, unit)} • Burn Coverage:{' '}
                    <strong className="text-[#1C1917]">{dithered.burnCoveragePct.toFixed(1)}%</strong>
                  </div>
                </div>
              </div>
              {/* Material Switcher Swatches */}
              <div className="flex flex-wrap gap-1.5">
                {MATERIAL_MOCKUP_PALETTES.map((mat) => {
                  const active = dither.mockup === mat.id;
                  return (
                    <button
                      key={mat.id}
                      type="button"
                      onClick={() => {
                        setDither((d) => ({
                          ...d,
                          mockup: mat.id as MaterialMockupId,
                          invert: Boolean(mat.invertBurnLook),
                        }));
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1C1917] bg-[#1C1917] text-amber-200'
                          : 'border-[#DFD3C3] bg-white text-[#44403C] hover:border-[#B45309]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-black/20"
                        style={{ backgroundColor: `rgb(${mat.baseRgb.join(',')})` }}
                      />
                      {mat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 bg-[#1C1917] p-5 flex items-center justify-center min-h-[360px]">
              <canvas
                ref={canvasRef}
                className="max-w-full max-h-[400px] rounded-xl shadow-2xl border border-white/15"
                style={{ imageRendering: 'pixelated' }}
              />
            </div>

            <div className="border-t border-[#EFE7DC] bg-amber-50/70 px-4 py-2.5 text-[11px] text-[#78350F] flex items-start gap-2">
              <Sparkles className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
              <div>
                <strong>{activePalette.label} Tip:</strong> {activePalette.tip}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          SUB-TAB B: ATOMM CRAFT PROJECT WIZARDS
         ============================================================ */}
      {subTab === 'wizards' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {CRAFT_WIZARDS.map((w) => {
              const active = craftConfig.wizardType === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    const defaults: Partial<CraftWizardConfig> =
                      w.id === 'keychain_tag'
                        ? { widthMm: 68, heightMm: 28, shapeStyle: 'capsule', quantity: 4 }
                        : w.id === 'name_plaque'
                          ? { widthMm: 180, heightMm: 75, mountStyle: 'stand_base', quantity: 1 }
                          : w.id === 'layered_coaster'
                            ? { widthMm: 98, heightMm: 98, shapeStyle: 'hexagon', quantity: 4 }
                            : { widthMm: 76, heightMm: 28, quantity: 6 };
                    onChangeCraftConfig({ ...craftConfig, wizardType: w.id, ...defaults });
                  }}
                  className={`rounded-2xl border p-3 text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[#0F766E] bg-[#1C1917] text-white shadow-md'
                      : 'border-[#DFD3C3] bg-white text-[#1C1917] hover:border-[#0F766E]'
                  }`}
                >
                  <div className="text-xs font-bold">{w.name}</div>
                  <div className={`text-[11px] mt-0.5 ${active ? 'text-stone-300' : 'text-[#78716C]'}`}>{w.desc}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-4 rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-3.5 shadow-2xs">
              <div className="text-sm font-bold text-[#1C1917] border-b border-[#EFE7DC] pb-2">
                Craft Wizard Parameters
              </div>

              <div>
                <label className="text-[11px] font-bold text-[#44403C]">Primary Engraved Text</label>
                <input
                  type="text"
                  value={craftConfig.titleText}
                  onChange={(e) => updateCraft('titleText', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD3C3] px-3 py-1.5 text-xs font-bold"
                  placeholder="BENCHCRAFT"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#44403C]">Subtitle / Date (Optional)</label>
                <input
                  type="text"
                  value={craftConfig.subtitleText}
                  onChange={(e) => updateCraft('subtitleText', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DFD3C3] px-3 py-1.5 text-xs"
                  placeholder="WORKSHOP EST. 2026"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-[#44403C]">Width (mm)</label>
                  <input
                    type="number"
                    min={25}
                    max={400}
                    value={craftConfig.widthMm}
                    onChange={(e) => updateCraft('widthMm', Number(e.target.value) || 80)}
                    className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 text-xs font-mono-tech font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#44403C]">Height (mm)</label>
                  <input
                    type="number"
                    min={18}
                    max={300}
                    value={craftConfig.heightMm}
                    onChange={(e) => updateCraft('heightMm', Number(e.target.value) || 40)}
                    className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 text-xs font-mono-tech font-bold"
                  />
                </div>
              </div>

              {(craftConfig.wizardType === 'keychain_tag' || craftConfig.wizardType === 'layered_coaster') && (
                <div>
                  <label className="text-[11px] font-bold text-[#44403C]">Outer Shape</label>
                  <div className="grid grid-cols-2 gap-1.5 mt-1">
                    {(craftConfig.wizardType === 'layered_coaster'
                      ? (['hexagon', 'circle'] as const)
                      : (['rounded', 'capsule', 'hexagon', 'circle'] as const)
                    ).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateCraft('shapeStyle', st)}
                        className={`rounded-lg border px-2 py-1.5 text-xs font-bold capitalize cursor-pointer ${
                          craftConfig.shapeStyle === st
                            ? 'border-[#0F766E] bg-teal-50 text-[#0F766E]'
                            : 'border-[#DFD3C3] text-[#57534E]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {craftConfig.wizardType === 'layered_coaster' && (
                <div>
                  <div className="flex justify-between text-[11px] font-bold text-[#44403C]">
                    <span>Radial Mandala Petals</span>
                    <span className="font-mono-tech">{craftConfig.patternSpokes}</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={20}
                    step={2}
                    value={craftConfig.patternSpokes}
                    onChange={(e) => updateCraft('patternSpokes', Number(e.target.value))}
                    className="w-full accent-[#0F766E]"
                  />
                </div>
              )}

              {craftConfig.wizardType === 'name_plaque' && (
                <div>
                  <label className="text-[11px] font-bold text-[#44403C]">Mounting Style</label>
                  <div className="grid grid-cols-3 gap-1.5 mt-1">
                    {(
                      [
                        { id: 'stand_base', label: 'Desk Stand' },
                        { id: 'cake_stem', label: 'Cake Stem' },
                        { id: 'hanging_holes', label: 'Wall Holes' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => updateCraft('mountStyle', m.id)}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold cursor-pointer ${
                          craftConfig.mountStyle === m.id
                            ? 'border-[#0F766E] bg-teal-50 text-[#0F766E]'
                            : 'border-[#DFD3C3] text-[#57534E]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-[#44403C]">Material Thick (mm)</label>
                  <input
                    type="number"
                    step={0.1}
                    min={1.5}
                    max={12}
                    value={craftConfig.thicknessMm}
                    onChange={(e) => updateCraft('thicknessMm', Number(e.target.value) || 3)}
                    className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 text-xs font-mono-tech font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#44403C]">Batch Quantity</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={craftConfig.quantity}
                    onChange={(e) => updateCraft('quantity', Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                    className="mt-1 w-full rounded-lg border border-[#DFD3C3] px-2.5 py-1.5 text-xs font-mono-tech font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-[#EFE7DC] pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerFileDownload(
                        `benchcraft-${craftConfig.wizardType}.svg`,
                        exportVectorDrawingToSVG(craftDrawing),
                        'image/svg+xml;charset=utf-8'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#B45309] px-3 py-2 text-xs font-bold text-white hover:bg-[#92400E] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> 1:1 mm SVG
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerFileDownload(
                        `benchcraft-${craftConfig.wizardType}.dxf`,
                        exportVectorDrawingToDXF(craftDrawing),
                        'application/dxf;charset=utf-8'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] px-3 py-2 text-xs font-bold text-amber-200 hover:bg-stone-800 cursor-pointer"
                  >
                    <FileCode2 className="h-3.5 w-3.5" /> R12 DXF
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const matName = `${craftConfig.thicknessMm.toFixed(1)}mm Laser Craft Sheet`;
                    onSendPanelsToSheetOptimizer(
                      boxDrawingToSheetParts(craftDrawing, matName),
                      matName,
                      craftConfig.thicknessMm
                    );
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-teal-300 bg-teal-50 px-3 py-2 text-xs font-bold text-[#0F766E] hover:bg-[#0F766E] hover:text-white transition-colors cursor-pointer"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Nest Batch in 2D Sheet Optimizer
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Live Craft Vector Preview */}
            <div className="lg:col-span-8 rounded-2xl border border-[#DFD3C3] bg-white overflow-hidden shadow-2xs flex flex-col">
              <div className="border-b border-[#EFE7DC] bg-[#FAF7F2] px-4 py-2.5 flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-[#1C1917]">{craftDrawing.title}</div>
                  <div className="text-[11px] text-[#78716C]">{craftDrawing.subtitle}</div>
                </div>
                <span className="font-mono-tech text-xs font-bold text-[#0F766E]">
                  {formatDim(craftDrawing.widthMm, unit)} × {formatDim(craftDrawing.heightMm, unit)}
                </span>
              </div>
              <div className="flex-1 dark-blueprint p-6 flex items-center justify-center min-h-[340px]">
                <svg
                  viewBox={`0 0 ${craftDrawing.widthMm} ${craftDrawing.heightMm}`}
                  className="max-w-full max-h-[380px] w-full h-auto"
                >
                  {craftDrawing.entities.map((e, idx) => {
                    const stroke =
                      e.layer === 'cut' ? '#F87171' : e.layer === 'score' ? '#60A5FA' : '#2DD4BF';
                    if (e.kind === 'polyline') {
                      const pts = e.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
                      return e.closed ? (
                        <polygon
                          key={idx}
                          points={pts}
                          fill={e.layer === 'cut' ? 'rgba(245, 158, 11, 0.09)' : 'none'}
                          stroke={stroke}
                          strokeWidth={Math.max(0.45, craftDrawing.widthMm / 420)}
                        />
                      ) : (
                        <polyline
                          key={idx}
                          points={pts}
                          fill="none"
                          stroke={stroke}
                          strokeWidth={Math.max(0.45, craftDrawing.widthMm / 420)}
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
                          strokeWidth={Math.max(0.45, craftDrawing.widthMm / 420)}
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
                        fontWeight="700"
                        fontFamily="sans-serif"
                        textAnchor={e.anchor || 'middle'}
                        dominantBaseline="middle"
                      >
                        {e.text}
                      </text>
                    );
                  })}
                </svg>
              </div>
              <div className="border-t border-[#EFE7DC] bg-[#FAF7F2] px-4 py-2.5 text-[11px] text-[#57534E] flex flex-wrap justify-between gap-2">
                <span>Cut Path: <strong>{(craftDrawing.totalCutLengthMm / 1000).toFixed(2)} m</strong></span>
                <span>Est. 20W Diode Time: <strong>~{craftDrawing.estimatedLaserMinutes.toFixed(1)} min</strong></span>
                <span>{craftDrawing.notes[0]}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          SUB-TAB C: TESTED LASER MATERIAL SETTINGS + SAFETY ALERT
         ============================================================ */}
      {subTab === 'settings' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="rounded-2xl border border-[#DFD3C3] bg-white p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {MACHINE_CLASSES.map((mc) => (
                  <button
                    key={mc}
                    type="button"
                    onClick={() => setMachineFilter(mc)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      machineFilter === mc
                        ? 'bg-[#B45309] text-white'
                        : 'bg-[#F3ECE2] text-[#44403C] hover:bg-[#E7DDD0]'
                    }`}
                  >
                    {mc}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="h-3.5 w-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={matSearch}
                  onChange={(e) => setMatSearch(e.target.value)}
                  placeholder="Filter birch, slate, acrylic..."
                  className="w-full rounded-full border border-[#DFD3C3] bg-[#FAF7F2] pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EFE7DC] text-[10px] uppercase tracking-wider text-[#78716C]">
                    <th className="py-2 pr-3">Laser Class</th>
                    <th className="py-2 pr-3">Material &amp; Thick</th>
                    <th className="py-2 pr-3">Op</th>
                    <th className="py-2 pr-3">Speed (mm/min | mm/s)</th>
                    <th className="py-2 pr-3">Power / Passes</th>
                    <th className="py-2 pr-3">Air Assist</th>
                    <th className="py-2 pr-3">Shop Notes</th>
                    <th className="py-2 text-right">Copy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3ECE2]">
                  {filteredSettings.map((row) => (
                    <tr key={row.id} className="hover:bg-amber-50/40">
                      <td className="py-2.5 pr-3 font-bold text-[#1C1917] whitespace-nowrap">{row.machineClass}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-[#1C1917]">{row.material}</div>
                        <div className="text-[10px] text-[#78716C]">{row.thicknessLabel}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            row.operation === 'Cut'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : row.operation === 'Score'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-teal-50 text-teal-700 border border-teal-200'
                          }`}
                        >
                          {row.operation}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tech font-bold text-[#1C1917] whitespace-nowrap">
                        {row.speedMmMin} mm/min{' '}
                        <span className="text-[#78716C] font-normal">({row.speedMmSec} mm/s)</span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tech font-bold text-[#B45309] whitespace-nowrap">
                        {row.powerPct}% × {row.passes}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className={`text-[11px] font-bold ${row.airAssist ? 'text-emerald-700' : 'text-[#78716C]'}`}>
                          {row.airAssist ? 'ON (High)' : 'OFF / Low'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-[11px] text-[#57534E] max-w-xs">{row.notes}</td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleCopySetting(row)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 text-[10px] font-bold text-[#44403C] hover:border-[#B45309] cursor-pointer"
                        >
                          {copiedId === row.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" /> Copy
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Red Safety Reference: NEVER LASER CUT */}
          <div className="rounded-2xl border border-red-300 bg-red-50/90 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-red-900 font-bold text-sm">
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" />
              Workshop Laser Safety: NEVER Cut or Engrave These Materials
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {NEVER_LASER_MATERIALS.map((item) => (
                <div key={item.material} className="rounded-xl border border-red-200 bg-white/90 p-2.5 text-xs">
                  <div className="font-bold text-red-800">{item.material}</div>
                  <div className="text-[11px] text-red-900/80 mt-0.5 leading-snug">{item.hazard}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
