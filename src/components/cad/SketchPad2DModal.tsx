import { useState } from 'react';
import { Check, PenTool, RotateCcw, Trash2, X } from 'lucide-react';

interface SketchPad2DModalProps {
  initialMode: 'extrude' | 'revolve';
  initialPoints?: Array<[number, number]>;
  onCancel: () => void;
  onConfirm: (payload: {
    mode: 'extrude' | 'revolve';
    name: string;
    points: Array<[number, number]>;
    height: number;
    bevel: number;
    angleDeg: number;
  }) => void;
}

const EXTRUDE_PRESETS: Array<{ label: string; points: Array<[number, number]> }> = [
  {
    label: 'L-Bracket',
    points: [
      [-25, -20],
      [25, -20],
      [25, -6],
      [-8, -6],
      [-8, 20],
      [-25, 20],
    ],
  },
  {
    label: 'T-Slot Nut',
    points: [
      [-18, -10],
      [18, -10],
      [18, -2],
      [8, -2],
      [8, 12],
      [-8, 12],
      [-8, -2],
      [-18, -2],
    ],
  },
  {
    label: 'Cable Clip',
    points: [
      [-20, -14],
      [20, -14],
      [20, 14],
      [8, 14],
      [8, -4],
      [-8, -4],
      [-8, 14],
      [-20, 14],
    ],
  },
  {
    label: 'Octagon Flange',
    points: [
      [-12, -26],
      [12, -26],
      [26, -12],
      [26, 12],
      [12, 26],
      [-12, 26],
      [-26, 12],
      [-26, -12],
    ],
  },
];

const REVOLVE_PRESETS: Array<{ label: string; points: Array<[number, number]> }> = [
  {
    label: 'Shop Knob',
    points: [
      [0, 0],
      [10, 0],
      [10, 8],
      [18, 12],
      [18, 22],
      [14, 26],
      [0, 26],
    ],
  },
  {
    label: 'Pulley Wheel',
    points: [
      [4, 0],
      [22, 0],
      [22, 4],
      [16, 8],
      [16, 14],
      [22, 18],
      [22, 22],
      [4, 22],
      [4, 0],
    ],
  },
  {
    label: 'Planter / Cup',
    points: [
      [0, 0],
      [24, 0],
      [30, 42],
      [26, 42],
      [21, 4],
      [0, 4],
    ],
  },
];

export function SketchPad2DModal({
  initialMode,
  initialPoints,
  onCancel,
  onConfirm,
}: SketchPad2DModalProps) {
  const [mode, setMode] = useState<'extrude' | 'revolve'>(initialMode);
  const [name, setName] = useState(
    initialMode === 'revolve' ? 'Revolved Profile' : '2D Sketch Extrusion'
  );
  const [points, setPoints] = useState<Array<[number, number]>>(
    initialPoints && initialPoints.length >= 2
      ? initialPoints
      : initialMode === 'revolve'
        ? REVOLVE_PRESETS[0].points
        : EXTRUDE_PRESETS[0].points
  );
  const [height, setHeight] = useState(14);
  const [bevel, setBevel] = useState(1.2);
  const [angleDeg, setAngleDeg] = useState(360);
  const [snapMm, setSnapMm] = useState(2);

  // SVG viewport: 400x400 px -> -50..50 mm (extrude) or X: 0..50 mm, Y: 0..60 mm (revolve)
  const sizePx = 380;
  const toSvg = (pt: [number, number]): [number, number] => {
    if (mode === 'extrude') {
      return [((pt[0] + 50) / 100) * sizePx, ((50 - pt[1]) / 100) * sizePx];
    }
    return [(pt[0] / 55) * sizePx, ((55 - pt[1]) / 60) * sizePx];
  };

  const fromSvg = (svgX: number, svgY: number): [number, number] => {
    const snap = (v: number) => Math.round(v / snapMm) * snapMm;
    if (mode === 'extrude') {
      const mmX = snap((svgX / sizePx) * 100 - 50);
      const mmY = snap(50 - (svgY / sizePx) * 100);
      return [Math.max(-48, Math.min(48, mmX)), Math.max(-48, Math.min(48, mmY))];
    }
    const mmR = snap((svgX / sizePx) * 55);
    const mmH = snap(55 - (svgY / sizePx) * 60);
    return [Math.max(0, Math.min(52, mmR)), Math.max(0, Math.min(54, mmH))];
  };

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * sizePx;
    const y = ((e.clientY - rect.top) / rect.height) * sizePx;
    const pt = fromSvg(x, y);
    setPoints((prev) => [...prev, pt]);
  };

  const svgPoints = points.map(toSvg);
  const polyString = svgPoints.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-5"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-4xl rounded-3xl border border-[#3E352E] bg-[#1A1614] text-stone-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-stone-950">
              <PenTool className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-editorial text-lg font-bold text-white">
                Onshape-Style 2D Sketch → 3D Studio
              </h2>
              <p className="text-[11px] text-stone-400">
                Click on the millimeter grid to plot exact vertices, pick a shop preset, then Extrude or Revolve into a parametric 3D solid.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-stone-300 hover:bg-white/20 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 p-5 md:grid-cols-12">
          {/* Left: Interactive SVG Millimeter Grid */}
          <div className="md:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('extrude');
                    setPoints(EXTRUDE_PRESETS[0].points);
                    setName('2D Sketch Extrusion');
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    mode === 'extrude'
                      ? 'bg-amber-500 text-stone-950'
                      : 'bg-white/10 text-stone-300 hover:bg-white/20'
                  }`}
                >
                  Extrude (Closed 2D)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('revolve');
                    setPoints(REVOLVE_PRESETS[0].points);
                    setName('Revolved Profile');
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    mode === 'revolve'
                      ? 'bg-amber-500 text-stone-950'
                      : 'bg-white/10 text-stone-300 hover:bg-white/20'
                  }`}
                >
                  Revolve / Lathe (360°)
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-stone-400">Snap:</span>
                {[1, 2, 5].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSnapMm(s)}
                    className={`rounded-md px-2 py-0.5 font-mono-tech text-[10px] font-bold cursor-pointer ${
                      snapMm === s ? 'bg-teal-600 text-white' : 'bg-white/10 text-stone-300'
                    }`}
                  >
                    {s}mm
                  </button>
                ))}
              </div>
            </div>

            <div className="relative rounded-2xl border border-white/15 bg-[#110F0D] p-3 flex items-center justify-center">
              <svg
                viewBox={`0 0 ${sizePx} ${sizePx}`}
                onClick={handleCanvasClick}
                className="w-full max-w-[380px] aspect-square cursor-crosshair select-none rounded-xl bg-[#161310]"
              >
                {/* Grid lines */}
                {Array.from({ length: 11 }).map((_, idx) => {
                  const p = (idx / 10) * sizePx;
                  return (
                    <g key={idx}>
                      <line x1={p} y1={0} x2={p} y2={sizePx} stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
                      <line x1={0} y1={p} x2={sizePx} y2={p} stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
                    </g>
                  );
                })}
                {/* Center Axes */}
                {mode === 'extrude' ? (
                  <>
                    <line x1={sizePx / 2} y1={0} x2={sizePx / 2} y2={sizePx} stroke="rgba(245,158,11,0.35)" strokeWidth="1.5" strokeDasharray="4 4" />
                    <line x1={0} y1={sizePx / 2} x2={sizePx} y2={sizePx / 2} stroke="rgba(245,158,11,0.35)" strokeWidth="1.5" strokeDasharray="4 4" />
                  </>
                ) : (
                  <>
                    <line x1={0} y1={0} x2={0} y2={sizePx} stroke="#F59E0B" strokeWidth="3" />
                    <text x={8} y={16} fill="#F59E0B" fontSize="10" fontFamily="monospace">
                      REVOLVE AXIS (R = 0)
                    </text>
                  </>
                )}

                {/* Filled Preview Polygon / Path */}
                {svgPoints.length >= 2 && (
                  mode === 'extrude' ? (
                    <polygon
                      points={polyString}
                      fill="rgba(15, 118, 110, 0.35)"
                      stroke="#2DD4BF"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <polyline
                      points={polyString}
                      fill="rgba(234, 88, 12, 0.25)"
                      stroke="#FB923C"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                    />
                  )
                )}

                {/* Edge Length Callouts (mm) */}
                {points.map((pt, i) => {
                  const nextIdx = (i + 1) % points.length;
                  if (mode === 'revolve' && i === points.length - 1) return null;
                  if (points.length < 2) return null;
                  const nextPt = points[nextIdx];
                  const len = Math.hypot(nextPt[0] - pt[0], nextPt[1] - pt[1]);
                  if (len < 3) return null;
                  const [x1, y1] = svgPoints[i];
                  const [x2, y2] = svgPoints[nextIdx];
                  return (
                    <text
                      key={`lbl-${i}`}
                      x={(x1 + x2) / 2}
                      y={(y1 + y2) / 2 - 4}
                      fill="#FCD34D"
                      fontSize="9.5"
                      fontFamily="monospace"
                      textAnchor="middle"
                    >
                      {len.toFixed(0)}mm
                    </text>
                  );
                })}

                {/* Vertices */}
                {svgPoints.map(([cx, cy], i) => (
                  <g key={`v-${i}`}>
                    <circle cx={cx} cy={cy} r={4.5} fill={i === 0 ? '#F59E0B' : '#FFFFFF'} stroke="#110F0D" strokeWidth="1.5" />
                  </g>
                ))}
              </svg>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(mode === 'extrude' ? EXTRUDE_PRESETS : REVOLVE_PRESETS).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPoints(preset.points);
                      setName(preset.label);
                    }}
                    className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:border-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPoints((prev) => prev.slice(0, -1))}
                  disabled={points.length === 0}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-stone-200 hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" /> Undo Pt
                </button>
                <button
                  type="button"
                  onClick={() => setPoints([])}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-500/20 px-2.5 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/30 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              </div>
            </div>
          </div>

          {/* Right: Extrude / Revolve Parameters & Vertex List */}
          <div className="md:col-span-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-stone-300">Feature Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </label>

              {mode === 'extrude' ? (
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-stone-300">Extrude Height (mm)</span>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      step={1}
                      value={height}
                      onChange={(e) => setHeight(Number(e.target.value) || 10)}
                      className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 font-mono-tech text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-stone-300">Edge Bevel (mm)</span>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      step={0.2}
                      value={bevel}
                      onChange={(e) => setBevel(Number(e.target.value) || 0)}
                      className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 font-mono-tech text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                  </label>
                </div>
              ) : (
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-stone-300">Revolve Sweep Angle (°)</span>
                  <input
                    type="number"
                    min={30}
                    max={360}
                    step={15}
                    value={angleDeg}
                    onChange={(e) => setAngleDeg(Number(e.target.value) || 360)}
                    className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 font-mono-tech text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </label>
              )}

              <div className="rounded-xl border border-white/10 bg-white/5 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-stone-300">
                  <span>Sketch Coordinates ({points.length} vertices)</span>
                  <span className="font-mono-tech text-amber-300">
                    {mode === 'extrude' ? '(X, Y) mm' : '(Radius, Height) mm'}
                  </span>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 font-mono-tech text-[11px] text-stone-300">
                  {points.length === 0 ? (
                    <div className="text-stone-500">Click the grid to add vertices...</div>
                  ) : (
                    points.map(([x, y], i) => (
                      <div key={i} className="flex items-center justify-between rounded-md bg-black/25 px-2 py-0.5">
                        <span>P{i + 1}: ({x}, {y}) mm</span>
                        <button
                          type="button"
                          onClick={() => setPoints((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-stone-500 hover:text-red-400 cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-stone-300 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={points.length < (mode === 'extrude' ? 3 : 2)}
                onClick={() =>
                  onConfirm({
                    mode,
                    name: name.trim() || (mode === 'extrude' ? '2D Sketch Extrusion' : 'Revolved Profile'),
                    points,
                    height,
                    bevel,
                    angleDeg,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                Create 3D Feature
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
