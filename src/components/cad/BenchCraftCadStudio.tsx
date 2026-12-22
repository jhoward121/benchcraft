import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  AlignCenter,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  Box,
  Check,
  CheckCircle2,
  Combine,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  Flame,
  FlipHorizontal2,
  GitBranch,
  HelpCircle,
  History,
  KeyRound,
  Layers,
  Loader2,
  MousePointer2,
  Move,
  PenTool,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  Sliders,
  Sparkles,
  Store,
  Trash2,
  Undo2,
  Ungroup,
  Upload,
  Variable,
  Wrench,
  X,
} from 'lucide-react';
import {
  CAD_FILAMENTS,
  CAD_PALETTE,
  PRINTER_PROFILES,
  SHAPE_CATALOG,
  createStarterProject,
  type CadFeature,
  type CadParamValue,
  type CadProjectDocument,
  type CadVariable,
  type ShapeCatalogEntry,
} from '../../cad/types';
import { evaluateNumericExpr } from '../../cad/paramEval';
import { analyzePrintability, buildFeatureGeometry, evaluateCadDocument } from '../../cad/geometryEngine';
import {
  export3MF,
  exportBinarySTL,
  exportOBJ,
  exportTopDownSVG,
  parseSTLFile,
} from '../../cad/exporters';
import {
  PROMPT_STARTER_EXAMPLES,
  generateSellerListing,
  loadByokSettings,
  runPromptCadWithOptionalAi,
  saveByokSettings,
  type ByokAiSettings,
} from '../../cad/promptCadEngine';
import { CadViewport3D, type GizmoMode } from './CadViewport3D';
import { SketchPad2DModal } from './SketchPad2DModal';
import { ComponentFaqPanel, HelpTip } from '../HelpWidgets';

interface BenchCraftCadStudioProps {
  onBack: () => void;
  onOpenGuide?: () => void;
  embedded?: boolean;
}

const PROJECT_STORAGE_KEY = 'benchcraft_cad_project_v1';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function loadSavedProject(): CadProjectDocument {
  try {
    const raw = window.localStorage.getItem(PROJECT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CadProjectDocument;
      if (parsed && Array.isArray(parsed.features) && Array.isArray(parsed.variables)) {
        return parsed;
      }
    }
  } catch {
    // fall back to starter project
  }
  const starter = createStarterProject();
  starter.versions[0].features = JSON.parse(JSON.stringify(starter.features)) as CadFeature[];
  return starter;
}

function formatDuration(mins: number): string {
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

// Human-friendly parameter metadata for the Inspector panel
const PARAM_LABELS: Record<string, { label: string; min: number; max: number; step: number; unit?: string }> = {
  width: { label: 'Width (X)', min: 2, max: 340, step: 1, unit: 'mm' },
  depth: { label: 'Depth (Y)', min: 2, max: 340, step: 1, unit: 'mm' },
  height: { label: 'Height (Z)', min: 1, max: 300, step: 1, unit: 'mm' },
  bevel: { label: 'Edge Bevel / Fillet', min: 0, max: 8, step: 0.2, unit: 'mm' },
  radius: { label: 'Radius', min: 1, max: 160, step: 0.5, unit: 'mm' },
  outerRadius: { label: 'Outer Radius', min: 2, max: 160, step: 0.5, unit: 'mm' },
  innerRadius: { label: 'Inner Radius', min: 0.5, max: 150, step: 0.5, unit: 'mm' },
  bottomRadius: { label: 'Bottom Radius', min: 1, max: 160, step: 0.5, unit: 'mm' },
  topRadius: { label: 'Top Radius', min: 0, max: 160, step: 0.5, unit: 'mm' },
  tubeRadius: { label: 'Tube Radius', min: 0.5, max: 40, step: 0.5, unit: 'mm' },
  segments: { label: 'Segments / Resolution', min: 3, max: 96, step: 1 },
  sides: { label: 'Polygon Sides', min: 3, max: 24, step: 1 },
  wall: { label: 'Wall Thickness', min: 1.0, max: 10, step: 0.2, unit: 'mm' },
  wallThickness: { label: 'Wall Thickness', min: 1.2, max: 8, step: 0.2, unit: 'mm' },
  cornerRadius: { label: 'Corner Fillet', min: 0, max: 30, step: 0.5, unit: 'mm' },
  bossHoleDia: { label: 'Insert Boss ID', min: 2.0, max: 8.5, step: 0.2, unit: 'mm' },
  unitsX: { label: 'Grid Units X (×42mm)', min: 1, max: 7, step: 1 },
  unitsY: { label: 'Grid Units Y (×42mm)', min: 1, max: 7, step: 1 },
  heightUnits: { label: 'Height Units (×7mm)', min: 2, max: 12, step: 1 },
  bottomOD: { label: 'Bottom End OD', min: 16, max: 140, step: 0.5, unit: 'mm' },
  topOD: { label: 'Top End OD', min: 14, max: 140, step: 0.5, unit: 'mm' },
  bottomLen: { label: 'Bottom Collar Len', min: 8, max: 70, step: 1, unit: 'mm' },
  transitionLen: { label: 'Taper Transition Len', min: 6, max: 70, step: 1, unit: 'mm' },
  topLen: { label: 'Top Collar Len', min: 8, max: 70, step: 1, unit: 'mm' },
  teeth: { label: 'Gear Teeth', min: 6, max: 60, step: 1 },
  module: { label: 'Gear Module', min: 0.8, max: 5, step: 0.2, unit: 'mm' },
  thickness: { label: 'Thickness', min: 2, max: 40, step: 0.5, unit: 'mm' },
  boreDia: { label: 'Center Bore Dia', min: 0, max: 60, step: 0.5, unit: 'mm' },
  diameter: { label: 'Thread Nominal (M)', min: 4, max: 28, step: 1, unit: 'mm' },
  pitch: { label: 'Thread Pitch', min: 0.7, max: 3.5, step: 0.25, unit: 'mm' },
  length: { label: 'Length', min: 8, max: 160, step: 1, unit: 'mm' },
  headHeight: { label: 'Hex Head Height', min: 3, max: 20, step: 0.5, unit: 'mm' },
  clearance: { label: 'Print Clearance', min: 0.15, max: 1.0, step: 0.05, unit: 'mm' },
  screwSize: { label: 'Metric Insert (M2–M6)', min: 2, max: 6, step: 1 },
  armLength: { label: 'Hook Arm Length', min: 15, max: 110, step: 1, unit: 'mm' },
  hookTipHeight: { label: 'Front Tip Lip', min: 4, max: 32, step: 1, unit: 'mm' },
  letterHeight: { label: 'Letter Height', min: 6, max: 40, step: 1, unit: 'mm' },
  baseThickness: { label: 'Base Plaque Thick', min: 1.2, max: 12, step: 0.2, unit: 'mm' },
  textDepth: { label: 'Raised Text Depth', min: 0.8, max: 12, step: 0.2, unit: 'mm' },
  padding: { label: 'Border Padding', min: 3, max: 20, step: 1, unit: 'mm' },
  size: { label: 'Plaque Size', min: 36, max: 160, step: 2, unit: 'mm' },
  qrHeight: { label: 'QR Module Relief', min: 0.6, max: 4, step: 0.2, unit: 'mm' },
  border: { label: 'Quiet-Zone Border', min: 2, max: 12, step: 0.5, unit: 'mm' },
  segmentLen: { label: 'Segment Length', min: 10, max: 32, step: 1, unit: 'mm' },
  angleDeg: { label: 'Revolve Angle', min: 30, max: 360, step: 15, unit: '°' },
  // OpenGrid Container parameters
  gridX: { label: 'Grid Units X (×42mm)', min: 1, max: 10, step: 1 },
  gridY: { label: 'Grid Units Y (×42mm)', min: 1, max: 10, step: 1 },
  gridZ: { label: 'Height Units (×42mm)', min: 1, max: 6, step: 1 },
  baseHeight: { label: 'Base Height', min: 15, max: 50, step: 5, unit: 'mm' },
  mountType: { label: 'Mount Type', min: 0, max: 4, step: 1 },
  expandable: { label: 'Expandable', min: 0, max: 1, step: 1 },
  expandSides: { label: 'Expand Sides', min: 0, max: 3, step: 1 },
  hasLid: { label: 'Include Lid', min: 0, max: 1, step: 1 },
  hasDividers: { label: 'Internal Dividers', min: 0, max: 1, step: 1 },
  dividerGrid: { label: 'Divider Grid Spacing', min: 1, max: 3, step: 1 },
  useMagnets: { label: 'Magnet Mounting', min: 0, max: 1, step: 1 },
  magnetCount: { label: 'Magnet Count', min: 0, max: 8, step: 1 },
  useScrewHoles: { label: 'Screw Holes', min: 0, max: 1, step: 1 },
  addLabel: { label: 'Add Label', min: 0, max: 1, step: 1 },
  labelText: { label: 'Label Text', min: 0, max: 1, step: 1 },
};

export function BenchCraftCadStudio({
  onBack,
  embedded = false,
}: BenchCraftCadStudioProps) {
  const [faqOpen, setFaqOpen] = useState(false);
  const faqRef = useRef<HTMLDivElement | null>(null);
  const [project, setProject] = useState<CadProjectDocument>(() => loadSavedProject());
  const [historyPast, setHistoryPast] = useState<CadProjectDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<CadProjectDocument[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    project.features[0] ? [project.features[0].id] : []
  );
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [showOverhangs, setShowOverhangs] = useState(false);

  // Docks & modals
  const [leftTab, setLeftTab] = useState<'shapes' | 'tree' | 'vars' | 'versions'>('shapes');
  const [rightTab, setRightTab] = useState<'inspect' | 'print' | 'seller'>('inspect');
  const [shapeFilter, setShapeFilter] = useState<'all' | ShapeCatalogEntry['group']>('all');
  const [sketchModal, setSketchModal] = useState<{
    mode: 'extrude' | 'revolve';
    editFeatureId?: string;
    points?: Array<[number, number]>;
  } | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showByokModal, setShowByokModal] = useState(false);
  const [byok, setByok] = useState<ByokAiSettings>(() => loadByokSettings());

  // Prompt-to-CAD bar state
  const [promptInput, setPromptInput] = useState('');
  const [promptBusy, setPromptBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // New Variable & Snapshot forms
  const [newVarName, setNewVarName] = useState('');
  const [newVarValue, setNewVarValue] = useState('25');
  const [snapshotLabel, setSnapshotLabel] = useState('');

  const stlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    document.title = `${project.name} — BenchCraft 3D CAD Studio`;
  }, [project.name]);

  // Persist local-first automatically (Layerling philosophy)
  useEffect(() => {
    try {
      // Avoid storing huge imported STL vertex arrays above localStorage safety threshold
      const lightweight = {
        ...project,
        features: project.features.map((f) =>
          f.importedPositions && f.importedPositions.length > 90000
            ? { ...f, importedPositions: f.importedPositions.slice(0, 90000) }
            : f
        ),
      };
      window.localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(lightweight));
    } catch {
      // ignore quota errors
    }
  }, [project]);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 5000);
  }, []);

  const commitProject = useCallback(
    (updater: (prev: CadProjectDocument) => CadProjectDocument, recordUndo = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (recordUndo) {
          setHistoryPast((p) => [...p.slice(-24), prev]);
          setHistoryFuture([]);
        }
        return { ...next, updatedAt: new Date().toISOString() };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setProject((curr) => {
        setHistoryFuture((fut) => [curr, ...fut.slice(0, 24)]);
        return previous;
      });
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setProject((curr) => {
        setHistoryPast((past) => [...past.slice(-24), curr]);
        return next;
      });
      return fut.slice(1);
    });
  }, []);

  // Evaluate entire 3D CAD Feature Tree + CSG Booleans + Overhang/Printability live!
  const { renderItems, exportGeometry } = useMemo(
    () => evaluateCadDocument(project.features, project.variables),
    [project.features, project.variables]
  );

  // Dispose old geometries on cleanup
  useEffect(() => {
    return () => {
      for (const item of renderItems) item.geometry.dispose();
      exportGeometry?.dispose();
    };
  }, [renderItems, exportGeometry]);

  const { analysis, overhangGeometry } = useMemo(
    () =>
      analyzePrintability(
        exportGeometry,
        project.printerId,
        project.materialId,
        project.infillPct,
        project.overhangThresholdDeg
      ),
    [
      exportGeometry,
      project.printerId,
      project.materialId,
      project.infillPct,
      project.overhangThresholdDeg,
    ]
  );

  useEffect(() => {
    return () => {
      overhangGeometry?.dispose();
    };
  }, [overhangGeometry]);

  const activePrinter = useMemo(
    () => PRINTER_PROFILES.find((p) => p.id === project.printerId) || PRINTER_PROFILES[0],
    [project.printerId]
  );

  const primarySelected = useMemo(() => {
    if (selectedIds.length === 0) return null;
    return project.features.find((f) => f.id === selectedIds[0]) || null;
  }, [project.features, selectedIds]);

  const sellerListing = useMemo(
    () => generateSellerListing(project.name, project.materialId, analysis, project.features),
    [project.name, project.materialId, analysis, project.features]
  );

  // Add a shape or generator from the Shapes Catalog
  const addFromCatalog = (entry: ShapeCatalogEntry, asHole = false) => {
    if (entry.kind === 'sketch_extrude' || entry.kind === 'sketch_revolve') {
      setSketchModal({
        mode: entry.kind === 'sketch_revolve' ? 'revolve' : 'extrude',
        points: entry.defaultSketchPoints,
      });
      return;
    }
    const offset = (project.features.length % 4) * 14;
    const newFeat: CadFeature = {
      id: uid('feat'),
      name: asHole ? `${entry.label} (Hole)` : entry.label,
      kind: entry.kind,
      operation: asHole ? 'hole' : 'solid',
      groupId: null,
      suppressed: false,
      visible: true,
      locked: false,
      color: asHole ? '#DC2626' : entry.defaultColor,
      transform: { x: offset, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      params: { ...entry.defaultParams },
      sketchPoints: entry.defaultSketchPoints ? [...entry.defaultSketchPoints] : undefined,
    };
    commitProject((prev) => ({ ...prev, features: [...prev.features, newFeat] }));
    setSelectedIds([newFeat.id]);
    flashNotice(`Added ${newFeat.name} to the build plate.`);
  };

  // Tinkercad Actions: Group CSG, Ungroup, Align Center, Drop to Bed, Mirror X, Duplicate, Delete
  const handleGroupSelected = useCallback(() => {
    if (selectedIds.length < 2) {
      flashNotice('Shift+Click (or check in Tree) 2+ features to Group CSG Solid/Hole booleans.');
      return;
    }
    const newGroupId = uid('grp');
    const set = new Set(selectedIds);
    commitProject((prev) => ({
      ...prev,
      features: prev.features.map((f) => (set.has(f.id) ? { ...f, groupId: newGroupId } : f)),
    }));
    flashNotice('Grouped features with live CSG Boolean union/subtraction!');
  }, [selectedIds, commitProject, flashNotice]);

  const handleUngroupSelected = () => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    commitProject((prev) => ({
      ...prev,
      features: prev.features.map((f) => (set.has(f.id) ? { ...f, groupId: null } : f)),
    }));
    flashNotice('Ungrouped selected features back to editable primitives.');
  };

  const handleDropToBed = () => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    commitProject((prev) => ({
      ...prev,
      features: prev.features.map((f) => {
        if (!set.has(f.id)) return f;
        const g = buildFeatureGeometry(f, prev.variables, true);
        g.computeBoundingBox();
        const minY = g.boundingBox ? g.boundingBox.min.y : 0;
        g.dispose();
        const currY = evaluateNumericExpr(f.transform.y, prev.variables, 0);
        return {
          ...f,
          transform: { ...f.transform, y: Math.round((currY - minY) * 100) / 100 },
        };
      }),
    }));
    flashNotice('Dropped selected part(s) flat onto Z = 0 build plate.');
  };

  const handleAlignCenter = () => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    commitProject((prev) => ({
      ...prev,
      features: prev.features.map((f) =>
        set.has(f.id) ? { ...f, transform: { ...f.transform, x: 0, z: 0 } } : f
      ),
    }));
    flashNotice('Aligned selected feature(s) to build-plate center (0, 0).');
  };

  const handleMirrorX = () => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    commitProject((prev) => ({
      ...prev,
      features: prev.features.map((f) => {
        if (!set.has(f.id)) return f;
        const cx = evaluateNumericExpr(f.transform.x, prev.variables, 0);
        const ry = evaluateNumericExpr(f.transform.ry, prev.variables, 0);
        return {
          ...f,
          transform: { ...f.transform, x: -cx, ry: (ry + 180) % 360 },
        };
      }),
    }));
    flashNotice('Mirrored selected feature(s) across the X axis.');
  };

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    const createdIds: string[] = [];
    commitProject((prev) => {
      const clones: CadFeature[] = [];
      for (const f of prev.features) {
        if (!set.has(f.id)) continue;
        const id = uid('feat');
        createdIds.push(id);
        const cx = evaluateNumericExpr(f.transform.x, prev.variables, 0);
        clones.push({
          ...JSON.parse(JSON.stringify(f)),
          id,
          name: `${f.name} Copy`,
          groupId: null,
          transform: { ...f.transform, x: cx + 22 },
        });
      }
      return { ...prev, features: [...prev.features, ...clones] };
    });
    if (createdIds.length > 0) setSelectedIds(createdIds);
    flashNotice(`Duplicated ${createdIds.length} feature(s).`);
  }, [selectedIds, commitProject, flashNotice]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const set = new Set(selectedIds);
    commitProject((prev) => ({
      ...prev,
      features: prev.features.filter((f) => !set.has(f.id)),
    }));
    setSelectedIds([]);
  }, [selectedIds, commitProject]);

  // Global keyboard shortcuts (W Move, E Rotate, Q Select, Ctrl+G Group, Ctrl+D Duplicate, Ctrl+Z/Y Undo/Redo, Del)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        handleGroupSelected();
      } else if (e.key.toLowerCase() === 'w') {
        setGizmoMode('translate');
      } else if (e.key.toLowerCase() === 'e') {
        setGizmoMode('rotate');
      } else if (e.key.toLowerCase() === 'q') {
        setGizmoMode('select');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDuplicateSelected, handleGroupSelected, handleDeleteSelected]);

  // TransformControls 3D gizmo drag callback
  const handleViewportTransformDelta = useCallback(
    (
      featureIds: string[],
      delta: { dx: number; dy: number; dz: number; drx: number; dry: number; drz: number }
    ) => {
      const set = new Set(featureIds);
      commitProject((prev) => ({
        ...prev,
        features: prev.features.map((f) => {
          if (!set.has(f.id) || f.locked) return f;
          const x = evaluateNumericExpr(f.transform.x, prev.variables, 0) + delta.dx;
          const y = evaluateNumericExpr(f.transform.y, prev.variables, 0) + delta.dy;
          const z = evaluateNumericExpr(f.transform.z, prev.variables, 0) + delta.dz;
          const rx = evaluateNumericExpr(f.transform.rx, prev.variables, 0) + delta.drx;
          const ry = evaluateNumericExpr(f.transform.ry, prev.variables, 0) + delta.dry;
          const rz = evaluateNumericExpr(f.transform.rz, prev.variables, 0) + delta.drz;
          return {
            ...f,
            transform: {
              x: Math.round(x * 100) / 100,
              y: Math.round(y * 100) / 100,
              z: Math.round(z * 100) / 100,
              rx: Math.round(rx),
              ry: Math.round(ry),
              rz: Math.round(rz),
            },
          };
        }),
      }));
    },
    [commitProject]
  );

  // Prompt-to-CAD Submit Handler
  const handleRunPrompt = async (e?: FormEvent, presetPrompt?: string) => {
    if (e) e.preventDefault();
    const text = (presetPrompt ?? promptInput).trim();
    if (!text || promptBusy) return;
    setPromptBusy(true);
    try {
      const res = await runPromptCadWithOptionalAi(text, project.features, byok);
      commitProject((prev) => ({
        ...prev,
        features: res.replaceScene ? res.addedFeatures : [...prev.features, ...res.addedFeatures],
        variables: [...prev.variables, ...res.addedVariables],
      }));
      if (res.addedFeatures.length > 0) {
        setSelectedIds(res.addedFeatures.map((f) => f.id));
      }
      setPromptInput('');
      flashNotice(res.summary);
    } finally {
      setPromptBusy(false);
    }
  };

  // STL File Importer
  const handleStlFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseSTLFile(file);
      const feat: CadFeature = {
        id: uid('stl'),
        name: parsed.name,
        kind: 'imported_stl',
        operation: 'solid',
        groupId: null,
        suppressed: false,
        visible: true,
        locked: false,
        color: '#2563EB',
        transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
        params: {},
        importedPositions: parsed.positions,
      };
      commitProject((prev) => ({ ...prev, features: [...prev.features, feat] }));
      setSelectedIds([feat.id]);
      flashNotice(
        `Imported "${parsed.name}" (${Math.round(parsed.positions.length / 9).toLocaleString()} triangles) onto build plate.`
      );
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Could not import STL file.');
    }
  };

  const updateFeature = (id: string, patch: Partial<CadFeature>, recordUndo = true) => {
    commitProject(
      (prev) => ({
        ...prev,
        features: prev.features.map((f) => (f.id === id ? { ...f, ...patch } : f)),
      }),
      recordUndo
    );
  };

  const moveFeatureOrder = (id: string, dir: -1 | 1) => {
    commitProject((prev) => {
      const idx = prev.features.findIndex((f) => f.id === id);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.features.length) return prev;
      const copy = [...prev.features];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return { ...prev, features: copy };
    });
  };

  const handleAddVariable = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newVarName
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/[^a-z0-9_]/g, '_');
    const val = Number(newVarValue);
    if (!cleanName || !Number.isFinite(val)) return;
    if (project.variables.some((v) => v.name === cleanName)) {
      flashNotice(`Variable #${cleanName} already exists.`);
      return;
    }
    const v: CadVariable = {
      id: uid('var'),
      name: cleanName,
      value: val,
      min: Math.min(0, Math.floor(val * 0.25)),
      max: Math.max(100, Math.ceil(val * 3)),
      step: val < 10 ? 0.2 : 1,
      unit: 'mm',
    };
    commitProject((prev) => ({ ...prev, variables: [...prev.variables, v] }));
    setNewVarName('');
    flashNotice(`Added variable #${cleanName} = ${val} mm. Use "#${cleanName}" in any dimension field!`);
  };

  const handleSaveSnapshot = (e: FormEvent) => {
    e.preventDefault();
    const label =
      snapshotLabel.trim() || `v${project.versions.length + 1} — ${new Date().toLocaleTimeString()}`;
    commitProject(
      (prev) => ({
        ...prev,
        versions: [
          {
            id: uid('ver'),
            label,
            createdAt: new Date().toISOString(),
            note: `${prev.features.length} features • ${analysis.sizeMm[0].toFixed(0)}×${analysis.sizeMm[1].toFixed(0)}×${analysis.sizeMm[2].toFixed(0)} mm`,
            variables: JSON.parse(JSON.stringify(prev.variables)) as CadVariable[],
            features: JSON.parse(JSON.stringify(prev.features)) as CadFeature[],
          },
          ...prev.versions.slice(0, 14),
        ],
      }),
      false
    );
    setSnapshotLabel('');
    flashNotice(`Saved version checkpoint "${label}".`);
  };

  const handleCopy = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1800);
  };

  const handleExportProjectJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-z0-9-_]+/gi, '_')}.benchcraft.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const filteredCatalog = useMemo(() => {
    if (shapeFilter === 'all') return SHAPE_CATALOG;
    return SHAPE_CATALOG.filter((s) => s.group === shapeFilter);
  }, [shapeFilter]);

  return (
    <div className="space-y-3">
      {/* Hidden STL file input */}
      <input
        ref={stlInputRef}
        type="file"
        accept=".stl"
        onChange={handleStlFileUpload}
        className="hidden"
      />

      {/* TOP STUDIO RIBBON */}
      <div className="rounded-2xl border border-[#3A312A] bg-[#1A1614] p-3 text-stone-100 shadow-md space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: Back + Brand + Editable Project Title */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:border-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {embedded ? 'All Tools' : 'Feed'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFaqOpen(true);
                window.setTimeout(
                  () => faqRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                  60
                );
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500 hover:text-stone-950 transition-colors cursor-pointer"
              title="Open plain-English 3D CAD Studio FAQs, shortcuts & glossary right here"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              FAQs &amp; Tips
            </button>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500 text-stone-950">
                <Box className="h-4 w-4" />
              </span>
              {embedded ? (
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-300 whitespace-nowrap">
                  3D CAD Studio
                </h2>
              ) : (
                <h1 className="text-xs font-extrabold uppercase tracking-wider text-amber-300 whitespace-nowrap">
                  3D CAD Studio
                </h1>
              )}
              <input
                type="text"
                value={project.name}
                onChange={(e) => commitProject((p) => ({ ...p, name: e.target.value }), false)}
                aria-label="Project name"
                className="w-48 sm:w-60 rounded-lg border border-transparent bg-transparent px-2 py-1 font-editorial text-sm font-bold text-white hover:border-white/15 focus:border-amber-400 focus:bg-white/5 focus:outline-none"
              />
            </div>
            <span className="hidden lg:inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
              Local-First Auto-Saved
            </span>
          </div>

          {/* Right: Printer Selector, Import STL, Export Menu */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1 text-xs">
              <Printer className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <select
                value={project.printerId}
                onChange={(e) => commitProject((p) => ({ ...p, printerId: e.target.value }), false)}
                className="bg-transparent text-xs font-semibold text-stone-100 focus:outline-none cursor-pointer"
              >
                {PRINTER_PROFILES.map((pr) => (
                  <option key={pr.id} value={pr.id} className="bg-[#1A1614] text-stone-100">
                    {pr.name} ({pr.bedX}×{pr.bedY})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => stlInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-stone-200 hover:border-amber-400 hover:text-amber-300 cursor-pointer"
              title="Import any binary or ASCII .STL file onto the build plate"
            >
              <Upload className="h-3.5 w-3.5" />
              Import STL
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowExportMenu((v) => !v)}
                disabled={!exportGeometry}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-stone-950 hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export 3D / SVG
              </button>
              {showExportMenu && exportGeometry && (
                <div className="absolute right-0 top-10 z-40 w-60 rounded-2xl border border-white/15 bg-[#1F1A17] p-1.5 shadow-2xl space-y-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      export3MF(exportGeometry, project.name);
                      setShowExportMenu(false);
                      flashNotice('Exported slicer-ready .3MF (mm, Z-up)!');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950 font-semibold cursor-pointer"
                  >
                    <span>Export .3MF (Recommended)</span>
                    <span className="font-mono-tech text-[10px] opacity-80">Slicer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportBinarySTL(exportGeometry, project.name);
                      setShowExportMenu(false);
                      flashNotice('Exported watertight Binary .STL (mm, Z-up)!');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-stone-100 hover:bg-amber-500 hover:text-stone-950 font-semibold cursor-pointer"
                  >
                    <span>Export Binary .STL</span>
                    <span className="font-mono-tech text-[10px] opacity-80">3D Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportOBJ(exportGeometry, project.name);
                      setShowExportMenu(false);
                      flashNotice('Exported Wavefront .OBJ mesh!');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-stone-100 hover:bg-white/10 font-semibold cursor-pointer"
                  >
                    <span>Export .OBJ Mesh</span>
                    <span className="font-mono-tech text-[10px] opacity-70">Blender</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportTopDownSVG(exportGeometry, project.name);
                      setShowExportMenu(false);
                      flashNotice('Exported 1:1 mm Top-Down Laser/CNC .SVG!');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-stone-100 hover:bg-white/10 font-semibold cursor-pointer"
                  >
                    <span>Export 2D Laser/CNC .SVG</span>
                    <span className="font-mono-tech text-[10px] opacity-70">1:1 mm</span>
                  </button>
                  <div className="my-1 border-t border-white/10" />
                  <button
                    type="button"
                    onClick={() => {
                      handleExportProjectJson();
                      setShowExportMenu(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-stone-300 hover:bg-white/10 cursor-pointer"
                  >
                    <span>Save Parametric .JSON</span>
                    <FileCode2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Tinkercad + Onshape CAD Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyPast.length === 0}
              className="rounded-lg bg-white/5 p-1.5 text-stone-200 hover:bg-white/15 disabled:opacity-30 cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyFuture.length === 0}
              className="rounded-lg bg-white/5 p-1.5 text-stone-200 hover:bg-white/15 disabled:opacity-30 cursor-pointer"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <span className="mx-1 h-4 w-px bg-white/15" />

            {/* Gizmo Modes */}
            {(
              [
                { id: 'select', label: 'Select', icon: MousePointer2 },
                { id: 'translate', label: 'Move (W)', icon: Move },
                { id: 'rotate', label: 'Rotate (E)', icon: RotateCw },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setGizmoMode(m.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    gizmoMode === m.id
                      ? 'bg-amber-500 text-stone-950'
                      : 'bg-white/5 text-stone-300 hover:bg-white/15'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{m.label}</span>
                </button>
              );
            })}

            <span className="mx-1 h-4 w-px bg-white/15" />

            {/* Tinkercad CSG / Align / Mirror / Drop */}
            <button
              type="button"
              onClick={handleGroupSelected}
              className="inline-flex items-center gap-1 rounded-lg bg-teal-600/90 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-teal-500 cursor-pointer"
              title="Boolean CSG Group selected Solids & Holes (Ctrl+G)"
            >
              <Combine className="h-3.5 w-3.5" />
              Group CSG
            </button>
            <button
              type="button"
              onClick={handleUngroupSelected}
              disabled={selectedIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Ungroup CSG boolean"
            >
              <Ungroup className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Ungroup</span>
            </button>
            <button
              type="button"
              onClick={handleAlignCenter}
              disabled={selectedIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Center selected on build plate (X=0, Y=0)"
            >
              <AlignCenter className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Center</span>
            </button>
            <button
              type="button"
              onClick={handleDropToBed}
              disabled={selectedIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Drop selected flat to build plate (Z=0)"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Drop</span>
            </button>
            <button
              type="button"
              onClick={handleMirrorX}
              disabled={selectedIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Mirror across X axis"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDuplicateSelected}
              disabled={selectedIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] font-semibold text-stone-200 hover:bg-white/15 disabled:opacity-35 cursor-pointer"
              title="Duplicate (Ctrl+D)"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              disabled={selectedIds.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-red-500/20 px-2 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/35 disabled:opacity-35 cursor-pointer"
              title="Delete selected (Del)"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Right Quick Actions: 2D Sketch, Snap Grid, New/Starter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSketchModal({ mode: 'extrude' })}
                className="inline-flex items-center gap-1 rounded-lg border border-teal-400/40 bg-teal-500/15 px-2.5 py-1 text-[11px] font-bold text-teal-200 hover:bg-teal-500 hover:text-stone-950 cursor-pointer"
              >
                <PenTool className="h-3.5 w-3.5" />
                2D Sketch
              </button>
              <HelpTip
                tone="dark"
                title="2D Sketch to 3D"
                text="Draw any flat shape with clicks, then Extrude it straight up into a 3D bracket or Revolve it like a wood lathe into knobs, cups, or bushings."
              />
            </span>

            <div className="flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[10px]">
              <span className="text-stone-400">Snap:</span>
              <HelpTip
                tone="dark"
                title="Snap Grid (mm)"
                text="Controls how finely parts snap when dragging on the bed. Use 0.5 mm for tight fits or 5 mm for quick rough layouts."
              />
              {[0.5, 1, 2, 5].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => commitProject((p) => ({ ...p, snapGridMm: s }), false)}
                  className={`rounded px-1.5 py-0.5 font-mono-tech font-bold cursor-pointer ${
                    project.snapGridMm === s ? 'bg-amber-500 text-stone-950' : 'text-stone-300 hover:bg-white/10'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const blank = createStarterProject();
                blank.name = 'Untitled Workshop Part';
                blank.features = [];
                blank.variables = [];
                blank.versions = [];
                commitProject(() => blank);
                setSelectedIds([]);
                flashNotice('Cleared build plate for a fresh design.');
              }}
              className="rounded-lg bg-white/5 px-2 py-1 text-[11px] font-semibold text-stone-300 hover:bg-white/15 cursor-pointer"
              title="Start from a blank build plate"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => {
                const s = createStarterProject();
                s.versions[0].features = JSON.parse(JSON.stringify(s.features)) as CadFeature[];
                commitProject(() => s);
                setSelectedIds([s.features[0].id]);
                flashNotice('Loaded parametric ESP32 Enclosure starter project.');
              }}
              className="rounded-lg bg-white/5 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-white/15 cursor-pointer"
              title="Reload starter parametric ESP32 enclosure demo"
            >
              Demo
            </button>
          </div>
        </div>

        {/* Row 3: PrintPal-Style Prompt-to-CAD Bar */}
        <form onSubmit={handleRunPrompt} className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
          <div className="relative flex-1 min-w-[240px]">
            <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-amber-400" />
            <input
              type="text"
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              placeholder='Prompt-to-CAD: e.g. "Create a 120x80x40mm electronics box with 3mm walls", "2x3 Gridfinity bin", "63mm to 38mm dust port adapter"...'
              className="w-full rounded-xl border border-amber-500/35 bg-black/35 py-2 pl-9 pr-3 text-xs text-white placeholder:text-stone-400 focus:border-amber-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={promptBusy || !promptInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-bold text-stone-950 hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 cursor-pointer"
          >
            {promptBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Generate CAD
          </button>
          <button
            type="button"
            onClick={() => setShowByokModal(true)}
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
              byok.provider !== 'none' && byok.apiKey
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
                : 'border-white/15 bg-white/5 text-stone-300 hover:border-amber-400'
            }`}
            title="Works 100% free without keys — or plug in your own Gemini/OpenAI key for advanced AI CAD"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {byok.provider !== 'none' && byok.apiKey ? `AI: ${byok.provider.toUpperCase()}` : 'BYO AI Key'}
          </button>
        </form>

        {/* Quick 1-click starter prompt chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-stone-400">Try:</span>
          {PROMPT_STARTER_EXAMPLES.slice(0, 6).map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => void handleRunPrompt(undefined, ex)}
              className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] text-stone-300 hover:border-amber-400 hover:text-amber-300 cursor-pointer"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      {statusNotice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-950">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-[#B45309] shrink-0" />
            {statusNotice}
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-amber-800 hover:text-amber-950 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* MAIN 3-COLUMN CAD WORKSPACE */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT DOCK: Shapes & Generators / Feature Tree / #Variables / Versions */}
        <aside className="lg:col-span-3 flex flex-col rounded-2xl border border-[#DFD3C3] bg-white shadow-2xs overflow-hidden max-h-[680px]">
          <div className="grid grid-cols-4 border-b border-[#EFE6DA] bg-[#FAF6F0] p-1 gap-1 text-[11px] font-bold">
            {(
              [
                { id: 'shapes', label: 'Shapes', icon: Box },
                { id: 'tree', label: `Tree (${project.features.length})`, icon: Layers },
                { id: 'vars', label: `#Vars (${project.variables.length})`, icon: Variable },
                { id: 'versions', label: 'History', icon: History },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLeftTab(t.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-colors cursor-pointer ${
                    leftTab === t.id
                      ? 'bg-[#1C1917] text-amber-300 shadow-2xs'
                      : 'text-[#57534E] hover:bg-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="truncate text-[10px]">{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {/* TAB 1: SHAPES & GENERATORS */}
            {leftTab === 'shapes' && (
              <>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'all', label: 'All (23)' },
                      { id: 'Tinkercad Primitives', label: 'Primitives' },
                      { id: 'Layerling Generators', label: 'Layerling' },
                      { id: 'PrintPal Makers', label: 'PrintPal' },
                      { id: 'Onshape Sketch', label: 'Sketch' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setShapeFilter(f.id)}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                        shapeFilter === f.id
                          ? 'bg-[#B45309] text-white'
                          : 'border border-[#E5DACB] bg-[#FAF6F0] text-[#57534E] hover:border-[#B45309]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {filteredCatalog.map((entry) => (
                    <div
                      key={entry.kind}
                      className="rounded-xl border border-[#EAE0D3] bg-[#FFFDF9] p-2.5 hover:border-[#B45309] transition-colors space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: entry.defaultColor }}
                            />
                            <span className="font-editorial text-xs font-bold text-[#1C1917] truncate">
                              {entry.label}
                            </span>
                          </div>
                          <p className="text-[10px] leading-snug text-[#78716C] mt-0.5">
                            {entry.description}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => addFromCatalog(entry, false)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#1C1917] px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-[#B45309] hover:text-white cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          {entry.kind.startsWith('sketch_') ? 'Open Sketch' : 'Add Solid'}
                        </button>
                        {entry.group === 'Tinkercad Primitives' && (
                          <button
                            type="button"
                            onClick={() => addFromCatalog(entry, true)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-bold text-red-700 hover:bg-red-600 hover:text-white cursor-pointer"
                            title="Add as a Tinkercad CSG Hole Cutter"
                          >
                            <Scissors className="h-3 w-3" />
                            Hole
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* TAB 2: ONSHAPE NON-DESTRUCTIVE FEATURE TREE */}
            {leftTab === 'tree' && (
              <div className="space-y-2">
                <p className="text-[11px] text-[#78716C]">
                  Click to select, Shift+Click to multi-select for <strong>Group CSG</strong>, or reorder/suppress steps non-destructively.
                </p>
                {project.features.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#DFD3C3] p-6 text-center text-xs text-[#78716C]">
                    No features yet. Add shapes or run a Prompt-to-CAD command above!
                  </div>
                ) : (
                  project.features.map((feat, idx) => {
                    const isSel = selectedIds.includes(feat.id);
                    return (
                      <div
                        key={feat.id}
                        onClick={(e) => {
                          if (e.shiftKey) {
                            setSelectedIds((prev) =>
                              prev.includes(feat.id)
                                ? prev.filter((id) => id !== feat.id)
                                : [...prev, feat.id]
                            );
                          } else {
                            setSelectedIds([feat.id]);
                          }
                        }}
                        className={`rounded-xl border p-2.5 transition-all cursor-pointer space-y-1.5 ${
                          isSel
                            ? 'border-[#B45309] bg-amber-50/70 shadow-2xs'
                            : 'border-[#EAE0D3] bg-[#FFFDF9] hover:border-[#D8CBB8]'
                        } ${feat.suppressed ? 'opacity-50' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0 border border-black/15"
                              style={{ backgroundColor: feat.operation === 'hole' ? '#EF4444' : feat.color }}
                            />
                            <span className="text-xs font-bold text-[#1C1917] truncate">
                              {feat.name}
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase shrink-0 ${
                              feat.operation === 'hole'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {feat.operation}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-[#78716C]">
                          <span className="font-mono-tech truncate">
                            {feat.groupId ? `CSG:${feat.groupId.slice(-4)}` : feat.kind}
                          </span>
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveFeatureOrder(feat.id, -1)}
                              className="rounded bg-[#F3ECE2] px-1 py-0.5 hover:bg-[#E5DACB] disabled:opacity-30 cursor-pointer"
                              title="Move up"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              disabled={idx === project.features.length - 1}
                              onClick={() => moveFeatureOrder(feat.id, 1)}
                              className="rounded bg-[#F3ECE2] px-1 py-0.5 hover:bg-[#E5DACB] disabled:opacity-30 cursor-pointer"
                              title="Move down"
                            >
                              ↓
                            </button>
                            <button
                              type="button"
                              onClick={() => updateFeature(feat.id, { visible: !feat.visible })}
                              className="rounded bg-[#F3ECE2] p-0.5 hover:bg-[#E5DACB] cursor-pointer"
                              title="Toggle visibility"
                            >
                              {feat.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateFeature(feat.id, { suppressed: !feat.suppressed })}
                              className={`rounded px-1.5 py-0.5 font-bold cursor-pointer ${
                                feat.suppressed
                                  ? 'bg-amber-200 text-amber-950'
                                  : 'bg-[#F3ECE2] text-[#57534E] hover:bg-amber-100'
                              }`}
                              title="Suppress / unsuppress feature non-destructively"
                            >
                              {feat.suppressed ? 'Off' : 'On'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* TAB 3: ONSHAPE NAMED #VARIABLES */}
            {leftTab === 'vars' && (
              <div className="space-y-3">
                <p className="text-[11px] text-[#57534E] leading-snug">
                  Define named variables (like <code className="font-mono-tech text-[#B45309]">#box_width</code>) and reference them in any dimension or position formula (e.g. <code className="font-mono-tech">#box_width / 2</code>). Slide below to update the 3D model live!
                </p>

                <form onSubmit={handleAddVariable} className="grid grid-cols-12 gap-1.5">
                  <input
                    type="text"
                    value={newVarName}
                    onChange={(e) => setNewVarName(e.target.value)}
                    placeholder="#tolerance"
                    className="col-span-6 rounded-lg border border-[#DFD3C3] bg-[#FAF6F0] px-2 py-1.5 font-mono-tech text-[11px] focus:border-[#B45309] focus:bg-white focus:outline-none"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={newVarValue}
                    onChange={(e) => setNewVarValue(e.target.value)}
                    className="col-span-3 rounded-lg border border-[#DFD3C3] bg-white px-2 py-1.5 font-mono-tech text-[11px] focus:border-[#B45309] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="col-span-3 rounded-lg bg-[#B45309] text-[11px] font-bold text-white hover:bg-[#92400E] cursor-pointer"
                  >
                    + Add
                  </button>
                </form>

                <div className="space-y-2.5">
                  {project.variables.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-xl border border-[#EAE0D3] bg-[#FFFDF9] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech text-xs font-bold text-[#B45309]">
                          #{v.name}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step={v.step}
                            value={v.value}
                            onChange={(e) => {
                              const nv = Number(e.target.value);
                              if (!Number.isFinite(nv)) return;
                              commitProject(
                                (prev) => ({
                                  ...prev,
                                  variables: prev.variables.map((item) =>
                                    item.id === v.id ? { ...item, value: nv } : item
                                  ),
                                }),
                                false
                              );
                            }}
                            className="w-16 rounded-md border border-[#DFD3C3] bg-white px-1.5 py-0.5 text-right font-mono-tech text-xs font-bold"
                          />
                          <span className="text-[10px] text-[#78716C]">{v.unit}</span>
                          <button
                            type="button"
                            onClick={() =>
                              commitProject((prev) => ({
                                ...prev,
                                variables: prev.variables.filter((item) => item.id !== v.id),
                              }))
                            }
                            className="text-[#A8A29E] hover:text-red-600 cursor-pointer"
                            title="Remove variable"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={v.min}
                        max={v.max}
                        step={v.step}
                        value={v.value}
                        onChange={(e) => {
                          const nv = Number(e.target.value);
                          commitProject(
                            (prev) => ({
                              ...prev,
                              variables: prev.variables.map((item) =>
                                item.id === v.id ? { ...item, value: nv } : item
                              ),
                            }),
                            false
                          );
                        }}
                        className="w-full accent-[#B45309] cursor-pointer"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: ONSHAPE VERSION CHECKPOINTS */}
            {leftTab === 'versions' && (
              <div className="space-y-3">
                <p className="text-[11px] text-[#57534E]">
                  Save named design checkpoints before trying major edits—restore any version in one click.
                </p>
                <form onSubmit={handleSaveSnapshot} className="flex gap-1.5">
                  <input
                    type="text"
                    value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="e.g. v2 — Added USB port"
                    className="flex-1 rounded-lg border border-[#DFD3C3] bg-[#FAF6F0] px-2.5 py-1.5 text-xs focus:border-[#B45309] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#B45309] hover:text-white cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save
                  </button>
                </form>

                <div className="space-y-2">
                  {project.versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="rounded-xl border border-[#EAE0D3] bg-[#FFFDF9] p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-editorial text-xs font-bold text-[#1C1917]">
                          <GitBranch className="h-3.5 w-3.5 text-[#0F766E]" />
                          {ver.label}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#78716C]">{ver.note}</div>
                      <div className="flex items-center justify-between text-[10px] text-[#A8A29E]">
                        <span>{new Date(ver.createdAt).toLocaleString()}</span>
                        <button
                          type="button"
                          onClick={() => {
                            commitProject((prev) => ({
                              ...prev,
                              variables: JSON.parse(JSON.stringify(ver.variables)) as CadVariable[],
                              features: JSON.parse(JSON.stringify(ver.features)) as CadFeature[],
                            }));
                            setSelectedIds([]);
                            flashNotice(`Restored snapshot "${ver.label}".`);
                          }}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-bold text-amber-950 hover:bg-amber-200 cursor-pointer"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          Restore
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* CENTER: INTERACTIVE 3D WEBGL VIEWPORT */}
        <section className="lg:col-span-6 h-[560px] lg:h-[680px]">
          <CadViewport3D
            renderItems={renderItems}
            overhangGeometry={overhangGeometry}
            showOverhangs={showOverhangs}
            onToggleOverhangs={() => setShowOverhangs((v) => !v)}
            printer={activePrinter}
            analysis={analysis}
            selectedFeatureIds={selectedIds}
            gizmoMode={gizmoMode}
            snapGridMm={project.snapGridMm}
            onSelectFeatures={(ids, additive) => {
              if (ids.length === 0) {
                setSelectedIds([]);
                return;
              }
              if (additive) {
                setSelectedIds((prev) => {
                  const s = new Set(prev);
                  for (const id of ids) {
                    if (s.has(id)) s.delete(id);
                    else s.add(id);
                  }
                  return Array.from(s);
                });
              } else {
                setSelectedIds(ids);
              }
            }}
            onTransformDelta={handleViewportTransformDelta}
          />
        </section>

        {/* RIGHT DOCK: Inspector / Layerling Print Prep / PrintPal Seller Listing */}
        <aside className="lg:col-span-3 flex flex-col rounded-2xl border border-[#DFD3C3] bg-white shadow-2xs overflow-hidden max-h-[680px]">
          <div className="grid grid-cols-3 border-b border-[#EFE6DA] bg-[#FAF6F0] p-1 gap-1 text-[11px] font-bold">
            {(
              [
                { id: 'inspect', label: 'Inspect', icon: Sliders },
                { id: 'print', label: 'Print Prep', icon: Flame },
                { id: 'seller', label: 'Seller Tools', icon: Store },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRightTab(t.id)}
                  className={`flex items-center justify-center gap-1 rounded-xl py-2 transition-colors cursor-pointer ${
                    rightTab === t.id
                      ? 'bg-[#1C1917] text-amber-300 shadow-2xs'
                      : 'text-[#57534E] hover:bg-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="text-[11px]">{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* RIGHT TAB 1: FEATURE PROPERTIES & PARAMETRIC INSPECTOR */}
            {rightTab === 'inspect' && (
              !primarySelected ? (
                <div className="rounded-2xl border border-dashed border-[#DFD3C3] bg-[#FAF6F0]/60 p-6 text-center space-y-2">
                  <Box className="h-7 w-7 text-[#B45309] mx-auto opacity-80" />
                  <div className="font-editorial text-sm font-bold text-[#1C1917]">
                    Click Any 3D Part to Inspect
                  </div>
                  <p className="text-xs text-[#78716C]">
                    Edit millimeter dimensions, type <code className="font-mono-tech">#variable</code> expressions, switch Solid ↔ Hole, or adjust bevels, threads, gear teeth, and text.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Feature Name & Solid/Hole Toggle */}
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={primarySelected.name}
                      onChange={(e) => updateFeature(primarySelected.id, { name: e.target.value }, false)}
                      className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] px-3 py-1.5 font-editorial text-sm font-bold text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateFeature(primarySelected.id, { operation: 'solid' })}
                        className={`rounded-xl py-1.5 text-xs font-bold cursor-pointer ${
                          primarySelected.operation === 'solid'
                            ? 'bg-emerald-700 text-white'
                            : 'border border-[#DFD3C3] bg-white text-[#57534E]'
                        }`}
                      >
                        Solid Body
                      </button>
                      <button
                        type="button"
                        onClick={() => updateFeature(primarySelected.id, { operation: 'hole' })}
                        className={`rounded-xl py-1.5 text-xs font-bold cursor-pointer ${
                          primarySelected.operation === 'hole'
                            ? 'bg-red-600 text-white'
                            : 'border border-[#DFD3C3] bg-white text-[#57534E]'
                        }`}
                      >
                        Hole Cutter
                      </button>
                    </div>
                  </div>

                  {/* Color Palette */}
                  {primarySelected.operation === 'solid' && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                        Filament Preview Color
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {CAD_PALETTE.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateFeature(primarySelected.id, { color: hex }, false)}
                            className={`h-6 w-6 rounded-full border-2 cursor-pointer transition-transform ${
                              primarySelected.color === hex
                                ? 'border-[#1C1917] scale-110'
                                : 'border-white shadow-xs'
                            }`}
                            style={{ backgroundColor: hex }}
                            aria-label={`Color ${hex}`}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Edit 2D Sketch button for sketch features */}
                  {(primarySelected.kind === 'sketch_extrude' || primarySelected.kind === 'sketch_revolve') && (
                    <button
                      type="button"
                      onClick={() =>
                        setSketchModal({
                          mode: primarySelected.kind === 'sketch_revolve' ? 'revolve' : 'extrude',
                          editFeatureId: primarySelected.id,
                          points: primarySelected.sketchPoints,
                        })
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white hover:bg-teal-800 cursor-pointer"
                    >
                      <PenTool className="h-3.5 w-3.5" />
                      Edit 2D Sketch Profile
                    </button>
                  )}

                  {/* Exact Position & Rotation (accepts #variable expressions!) */}
                  <div className="rounded-xl border border-[#EFE6DA] bg-[#FAF6F0]/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                      <span>Transform (mm / °)</span>
                      <span className="font-mono-tech text-[#B45309]">Supports #vars</span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { k: 'x', label: 'X (Width)' },
                          { k: 'z', label: 'Y (Depth)' },
                          { k: 'y', label: 'Z (Height ↑)' },
                        ] as const
                      ).map((ax) => (
                        <label key={ax.k} className="space-y-0.5 text-[10px]">
                          <span className="font-semibold text-[#57534E]">{ax.label}</span>
                          <input
                            type="text"
                            value={String(primarySelected.transform[ax.k])}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const num = Number(raw);
                              const val = raw.trim() !== '' && Number.isFinite(num) && !raw.includes('#') ? num : raw;
                              updateFeature(
                                primarySelected.id,
                                { transform: { ...primarySelected.transform, [ax.k]: val } },
                                false
                              );
                            }}
                            className="w-full rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 font-mono-tech text-[11px] text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { k: 'rx', label: 'Rot X°' },
                          { k: 'ry', label: 'Rot Y°' },
                          { k: 'rz', label: 'Rot Z°' },
                        ] as const
                      ).map((ax) => (
                        <label key={ax.k} className="space-y-0.5 text-[10px]">
                          <span className="font-semibold text-[#57534E]">{ax.label}</span>
                          <input
                            type="text"
                            value={String(primarySelected.transform[ax.k])}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const num = Number(raw);
                              const val = raw.trim() !== '' && Number.isFinite(num) && !raw.includes('#') ? num : raw;
                              updateFeature(
                                primarySelected.id,
                                { transform: { ...primarySelected.transform, [ax.k]: val } },
                                false
                              );
                            }}
                            className="w-full rounded-lg border border-[#DFD3C3] bg-white px-2 py-1 font-mono-tech text-[11px] text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Dynamic Shape Parameters */}
                  {Object.keys(primarySelected.params).length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                        <span>Geometry Parameters</span>
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </div>
                      {Object.entries(primarySelected.params).map(([key, rawVal]) => {
                        const meta = PARAM_LABELS[key];
                        if (typeof rawVal === 'boolean') {
                          return (
                            <label
                              key={key}
                              className="flex items-center justify-between rounded-xl border border-[#EAE0D3] bg-[#FFFDF9] px-3 py-2 text-xs font-semibold text-[#1C1917] cursor-pointer"
                            >
                              <span className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                              <input
                                type="checkbox"
                                checked={rawVal}
                                onChange={(e) =>
                                  updateFeature(primarySelected.id, {
                                    params: { ...primarySelected.params, [key]: e.target.checked },
                                  })
                                }
                                className="h-4 w-4 accent-[#B45309]"
                              />
                            </label>
                          );
                        }
                        if (key === 'text' || key === 'content') {
                          return (
                            <label key={key} className="block space-y-1 text-xs">
                              <span className="font-semibold text-[#44403C]">
                                {key === 'text' ? '3D Sign Text' : 'QR Code URL / Text'}
                              </span>
                              <input
                                type="text"
                                value={String(rawVal)}
                                onChange={(e) =>
                                  updateFeature(
                                    primarySelected.id,
                                    { params: { ...primarySelected.params, [key]: e.target.value } },
                                    false
                                  )
                                }
                                className="w-full rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-1.5 font-mono-tech text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                              />
                            </label>
                          );
                        }

                        const evaluated = evaluateNumericExpr(rawVal, project.variables, 10);
                        const isFormula = typeof rawVal === 'string' && rawVal.includes('#');
                        return (
                          <div
                            key={key}
                            className="rounded-xl border border-[#EAE0D3] bg-[#FFFDF9] p-2.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-[#44403C]">
                                {meta?.label || key}
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={String(rawVal)}
                                  onChange={(e) => {
                                    const str = e.target.value;
                                    const parsed = Number(str);
                                    const nextVal: CadParamValue =
                                      str.trim() !== '' && Number.isFinite(parsed) && !str.includes('#')
                                        ? parsed
                                        : str;
                                    updateFeature(
                                      primarySelected.id,
                                      { params: { ...primarySelected.params, [key]: nextVal } },
                                      false
                                    );
                                  }}
                                  className="w-24 rounded-md border border-[#DFD3C3] bg-white px-2 py-0.5 text-right font-mono-tech text-[11px] font-bold text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                                />
                                {meta?.unit && (
                                  <span className="text-[10px] text-[#78716C]">{meta.unit}</span>
                                )}
                              </div>
                            </div>
                            {isFormula ? (
                              <div className="text-[10px] font-mono-tech text-[#0F766E]">
                                Evaluates to {evaluated.toFixed(2)} {meta?.unit || ''}
                              </div>
                            ) : meta ? (
                              <input
                                type="range"
                                min={meta.min}
                                max={meta.max}
                                step={meta.step}
                                value={evaluated}
                                onChange={(e) =>
                                  updateFeature(
                                    primarySelected.id,
                                    {
                                      params: {
                                        ...primarySelected.params,
                                        [key]: Number(e.target.value),
                                      },
                                    },
                                    false
                                  )
                                }
                                className="w-full accent-[#B45309] cursor-pointer"
                              />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )
            )}

            {/* RIGHT TAB 2: LAYERLING PRINT-PREP, OVERHANGS & PRINTPAL COST */}
            {rightTab === 'print' && (
              <div className="space-y-3.5 text-xs">
                {/* Bed Fit Status */}
                <div
                  className={`rounded-2xl border p-3.5 space-y-1.5 ${
                    analysis.fitsBed
                      ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
                      : 'border-red-300 bg-red-50 text-red-950'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    {analysis.fitsBed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-red-600" />
                    )}
                    {analysis.fitsBed
                      ? `Fits ${activePrinter.name}`
                      : `Exceeds ${activePrinter.name} Bed`}
                  </div>
                  <div className="font-mono-tech text-[11px]">
                    Part: {analysis.sizeMm[0].toFixed(1)} × {analysis.sizeMm[1].toFixed(1)} × {analysis.sizeMm[2].toFixed(1)} mm
                  </div>
                  {!analysis.fitsBed && (
                    <div className="text-[11px] font-semibold">
                      Overflow: {analysis.bedOverflowAxes.join(', ')}
                    </div>
                  )}
                </div>

                {/* Overhang Analysis Control */}
                <div className="rounded-2xl border border-[#EAE0D3] bg-[#FFFDF9] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1C1917] inline-flex items-center gap-1">
                      <Flame className="h-3.5 w-3.5 text-red-600" />
                      Overhang Check ({project.overhangThresholdDeg}°)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOverhangs((v) => !v)}
                      className={`rounded-lg px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                        showOverhangs
                          ? 'bg-red-600 text-white'
                          : 'bg-[#F3ECE2] text-[#44403C] hover:bg-red-100'
                      }`}
                    >
                      {showOverhangs ? 'Heatmap ON' : 'Show Red Zones'}
                    </button>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={70}
                    step={5}
                    value={project.overhangThresholdDeg}
                    onChange={(e) =>
                      commitProject(
                        (p) => ({ ...p, overhangThresholdDeg: Number(e.target.value) }),
                        false
                      )
                    }
                    className="w-full accent-red-600 cursor-pointer"
                  />
                  <div className="text-[11px] text-[#57534E]">
                    <strong>{analysis.overhangAreaPct.toFixed(1)}%</strong> steep overhang surface (
                    {analysis.overhangAreaPct < 4
                      ? 'Support-free print ready!'
                      : 'Enable tree supports in slicer.'}
                    )
                  </div>
                </div>

                {/* Material & Infill */}
                <div className="rounded-2xl border border-[#EAE0D3] bg-[#FFFDF9] p-3.5 space-y-2.5">
                  <label className="block space-y-1">
                    <span className="font-bold text-[#44403C]">Filament Material</span>
                    <select
                      value={project.materialId}
                      onChange={(e) =>
                        commitProject((p) => ({ ...p, materialId: e.target.value }), false)
                      }
                      className="w-full rounded-xl border border-[#DFD3C3] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1C1917]"
                    >
                      {CAD_FILAMENTS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} (${m.defaultPricePerKg}/kg)
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="space-y-1">
                    <div className="flex justify-between font-semibold text-[#44403C]">
                      <span>Infill Density</span>
                      <span className="font-mono-tech text-[#B45309]">{project.infillPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={project.infillPct}
                      onChange={(e) =>
                        commitProject((p) => ({ ...p, infillPct: Number(e.target.value) }), false)
                      }
                      className="w-full accent-[#B45309] cursor-pointer"
                    />
                  </div>
                </div>

                {/* Live Cost, Weight & Print Time KPI Grid */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-[#EAE0D3] bg-[#FAF6F0] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-[#78716C]">Est. Filament</div>
                    <div className="font-mono-tech text-base font-bold text-[#1C1917]">
                      {analysis.estimatedWeightG.toFixed(1)} g
                    </div>
                    <div className="text-[10px] text-[#78716C]">{analysis.volumeCm3.toFixed(1)} cm³</div>
                  </div>
                  <div className="rounded-xl border border-[#EAE0D3] bg-[#FAF6F0] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-[#78716C]">Est. Print Time</div>
                    <div className="font-mono-tech text-base font-bold text-[#1C1917]">
                      {formatDuration(analysis.estimatedPrintMinutes)}
                    </div>
                    <div className="text-[10px] text-[#78716C]">
                      {analysis.triangleCount.toLocaleString()} tris
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#EAE0D3] bg-[#FAF6F0] p-2.5">
                    <div className="text-[10px] font-bold uppercase text-[#78716C]">Unit Cost</div>
                    <div className="font-mono-tech text-base font-bold text-[#0F766E]">
                      ${analysis.totalUnitCostUsd.toFixed(2)}
                    </div>
                    <div className="text-[10px] text-[#78716C]">Material + power + 12%</div>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                    <div className="text-[10px] font-bold uppercase text-[#92400E]">Retail Price</div>
                    <div className="font-mono-tech text-base font-bold text-[#B45309]">
                      ${analysis.suggestedRetailUsd.toFixed(2)}
                    </div>
                    <div className="text-[10px] text-amber-900">Etsy / Craft Market</div>
                  </div>
                </div>

                {/* Approved BenchCraft Partner Links */}
                <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-[#FFFDF9] to-[#FEF7EC] p-3 space-y-2">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                    <span className="inline-flex items-center gap-1">
                      <Wrench className="h-3 w-3" />
                      Recommended Print Gear
                    </span>
                    <span>Affiliate</span>
                  </div>
                  {activePrinter.partnerHref && activePrinter.partnerLabel && (
                    <a
                      href={activePrinter.partnerHref}
                      target="_blank"
                      rel="sponsored noopener noreferrer"
                      className="flex items-center justify-between rounded-xl bg-[#1C1917] px-3 py-2 text-[11px] font-bold text-amber-300 hover:bg-[#B45309] hover:text-white"
                    >
                      <span>{activePrinter.partnerLabel}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  <a
                    href="/go/aff-qidi-tech-corexy-heated-chamber"
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                    className="flex items-center justify-between rounded-xl border border-[#E5DACB] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1C1917] hover:border-[#B45309]"
                  >
                    <span>QIDI Tech Heated-Chamber Printers</span>
                    <ExternalLink className="h-3 w-3 text-[#B45309]" />
                  </a>
                  <a
                    href="/go/aff-creality-us-k-series-3d-printers"
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                    className="flex items-center justify-between rounded-xl border border-[#E5DACB] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1C1917] hover:border-[#B45309]"
                  >
                    <span>Creality US High-Speed 3D Printers</span>
                    <ExternalLink className="h-3 w-3 text-[#B45309]" />
                  </a>
                  <a
                    href="/go/aff-northsky-digital-calipers-6in"
                    target="_blank"
                    rel="sponsored noopener noreferrer"
                    className="flex items-center justify-between rounded-xl border border-[#E5DACB] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1C1917] hover:border-[#B45309]"
                  >
                    <span>NorthSky 6&quot; Digital Calipers</span>
                    <ExternalLink className="h-3 w-3 text-[#B45309]" />
                  </a>
                </div>
              </div>
            )}

            {/* RIGHT TAB 3: PRINTPAL SELLER LISTING ASSISTANT */}
            {rightTab === 'seller' && (
              <div className="space-y-3 text-xs">
                <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 space-y-1">
                  <div className="font-bold text-amber-950 flex items-center justify-between">
                    <span>Suggested Listing Price</span>
                    <span className="font-mono-tech text-base text-[#B45309]">
                      {sellerListing.recommendedPrice}
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-900">{sellerListing.estimatedProfit}</div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                      Etsy / Shopify SEO Title
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('title', sellerListing.seoTitle)}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#B45309] hover:underline cursor-pointer"
                    >
                      {copiedKey === 'title' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedKey === 'title' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div className="rounded-xl border border-[#EAE0D3] bg-[#FAF6F0] p-2.5 text-[11px] font-semibold text-[#1C1917]">
                    {sellerListing.seoTitle}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                      Product Description (Live Dimensions)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('desc', sellerListing.description)}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#B45309] hover:underline cursor-pointer"
                    >
                      {copiedKey === 'desc' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedKey === 'desc' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="whitespace-pre-wrap rounded-xl border border-[#EAE0D3] bg-[#FAF6F0] p-2.5 font-sans text-[11px] text-[#44403C] max-h-44 overflow-y-auto">
                    {sellerListing.description}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#57534E]">
                      13 Etsy Search Tags
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('tags', sellerListing.tags.join(', '))}
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#B45309] hover:underline cursor-pointer"
                    >
                      {copiedKey === 'tags' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedKey === 'tags' ? 'Copied All' : 'Copy All'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {sellerListing.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[#E5DACB] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#44403C]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* ONSHAPE 2D SKETCH MODAL */}
      {sketchModal && (
        <SketchPad2DModal
          initialMode={sketchModal.mode}
          initialPoints={sketchModal.points}
          onCancel={() => setSketchModal(null)}
          onConfirm={({ mode, name, points, height, bevel, angleDeg }) => {
            if (sketchModal.editFeatureId) {
              updateFeature(sketchModal.editFeatureId, {
                name,
                kind: mode === 'revolve' ? 'sketch_revolve' : 'sketch_extrude',
                sketchPoints: points,
                params: mode === 'revolve' ? { segments: 48, angleDeg } : { height, bevel },
              });
              flashNotice(`Updated 2D sketch "${name}".`);
            } else {
              const feat: CadFeature = {
                id: uid('sk'),
                name,
                kind: mode === 'revolve' ? 'sketch_revolve' : 'sketch_extrude',
                operation: 'solid',
                groupId: null,
                suppressed: false,
                visible: true,
                locked: false,
                color: mode === 'revolve' ? '#EA580C' : '#0F766E',
                transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
                params: mode === 'revolve' ? { segments: 48, angleDeg } : { height, bevel },
                sketchPoints: points,
              };
              commitProject((prev) => ({ ...prev, features: [...prev.features, feat] }));
              setSelectedIds([feat.id]);
              flashNotice(`Created 3D ${mode === 'revolve' ? 'Revolved' : 'Extruded'} feature "${name}".`);
            }
            setSketchModal(null);
          }}
        />
      )}

      {/* OPTIONAL BYO AI API KEY MODAL */}
      {showByokModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          onClick={() => setShowByokModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-[#DFD3C3] bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-editorial text-lg font-bold text-[#1C1917]">
                <KeyRound className="h-5 w-5 text-[#B45309]" />
                Prompt-to-CAD Engine Settings
              </div>
              <button
                type="button"
                onClick={() => setShowByokModal(false)}
                className="text-[#78716C] hover:text-[#1C1917] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#57534E] leading-relaxed">
              BenchCraft’s built-in Prompt-to-CAD parser works <strong>100% free with zero API keys</strong>. For complex multi-part AI prompts, you may optionally connect your own Gemini or OpenAI key — stored strictly in your browser’s local storage and never sent to BenchCraft’s servers.
            </p>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-bold text-[#44403C]">AI Provider</span>
                <select
                  value={byok.provider}
                  onChange={(e) =>
                    setByok((prev) => ({
                      ...prev,
                      provider: e.target.value as ByokAiSettings['provider'],
                    }))
                  }
                  className="w-full rounded-xl border border-[#DFD3C3] bg-white px-3 py-2 text-xs"
                >
                  <option value="none">Built-In Zero-Key CAD Engine (Free)</option>
                  <option value="gemini">Google Gemini API (gemini-2.0-flash)</option>
                  <option value="openai">OpenAI API (gpt-4o-mini)</option>
                </select>
              </label>
              {byok.provider !== 'none' && (
                <label className="block space-y-1">
                  <span className="font-bold text-[#44403C]">API Key (Stored Locally Only)</span>
                  <input
                    type="password"
                    value={byok.apiKey}
                    onChange={(e) => setByok((prev) => ({ ...prev, apiKey: e.target.value }))}
                    placeholder="Paste your API key..."
                    className="w-full rounded-xl border border-[#DFD3C3] bg-[#FAF6F0] px-3 py-2 font-mono-tech text-xs"
                  />
                </label>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowByokModal(false)}
                className="rounded-xl border border-[#DFD3C3] px-4 py-2 text-xs font-semibold text-[#57534E] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  saveByokSettings(byok);
                  setShowByokModal(false);
                  flashNotice(
                    byok.provider === 'none'
                      ? 'Using built-in zero-key Prompt-to-CAD engine.'
                      : `Saved ${byok.provider.toUpperCase()} BYO key locally in your browser.`
                  );
                }}
                className="rounded-xl bg-[#B45309] px-4 py-2 text-xs font-bold text-white hover:bg-[#92400E] cursor-pointer"
              >
                Save Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Embedded Plain-English 3D CAD Studio FAQs, Glossary & Quick Start */}
      <div ref={faqRef} className="scroll-mt-24 pt-2">
        <ComponentFaqPanel
          guideSlug="cad-studio"
          title="3D CAD Studio — FAQs, Shortcuts & Plain-English Tips"
          theme="dark"
          open={faqOpen}
          onOpenChange={setFaqOpen}
        />
      </div>
    </div>
  );
}

export default BenchCraftCadStudio;
