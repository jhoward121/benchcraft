/**
 * BenchCraft CAD Studio — Parametric 3D CAD & Print-Prep Data Model.
 * Unifies Tinkercad Solid/Hole CSG, Onshape #variables + Feature Tree + 2D Sketch,
 * Layerling 3D-printing hardware generators + printer plates + overhang checks,
 * and PrintPal Prompt-to-CAD + Seller Pricing tools.
 */

export type CadShapeKind =
  // Tinkercad-style primitives
  | 'box'
  | 'cylinder'
  | 'sphere'
  | 'cone'
  | 'torus'
  | 'tube'
  | 'prism'
  | 'wedge'
  // Onshape-style 2D Sketch -> 3D
  | 'sketch_extrude'
  | 'sketch_revolve'
  // Layerling functional 3D printing & hardware generators
  | 'enclosure_box'
  | 'gridfinity_bin'
  | 'gridfinity_baseplate'
  | 'threaded_bolt'
  | 'threaded_nut'
  | 'heat_set_boss'
  | 'spur_gear'
  | 'print_in_place_hinge'
  | 'skadis_hook'
  | 'dust_port_adapter'
  // OpenGrid modular container system
  | 'opengrid_container'
  // PrintPal custom maker generators
  | 'name_sign_3d'
  | 'qr_plaque'
  | 'flexi_strip'
  // Imported user STL mesh
  | 'imported_stl';

export type CadParamValue = number | string | boolean;

export interface CadVariable {
  id: string;
  name: string; // referenced as #name
  value: number;
  min: number;
  max: number;
  step: number;
  unit: 'mm' | 'deg' | 'count';
  description?: string;
}

export interface CadTransform {
  x: number | string;
  y: number | string; // vertical height (Z-up in CAD display, mapped to Y-up in Three.js)
  z: number | string;
  rx: number | string;
  ry: number | string;
  rz: number | string;
}

export interface CadFeature {
  id: string;
  name: string;
  kind: CadShapeKind;
  operation: 'solid' | 'hole';
  groupId: string | null;
  suppressed: boolean;
  visible: boolean;
  locked: boolean;
  color: string;
  transform: CadTransform;
  params: Record<string, CadParamValue>;
  sketchPoints?: Array<[number, number]>;
  importedPositions?: number[];
}

export interface CadVersionSnapshot {
  id: string;
  label: string;
  createdAt: string;
  note: string;
  variables: CadVariable[];
  features: CadFeature[];
}

export interface PrinterBedProfile {
  id: string;
  name: string;
  brand: string;
  bedX: number; // mm
  bedY: number; // mm (depth)
  buildZ: number; // mm (height)
  heatedChamber?: boolean;
  partnerHref?: string;
  partnerLabel?: string;
}

export interface FilamentMaterialSpec {
  id: string;
  name: string;
  densityGcm3: number;
  defaultPricePerKg: number;
  bedTempC: number;
  nozzleTempC: number;
  volumetricMm3s: number;
}

export interface PrintabilityAnalysis {
  volumeCm3: number;
  surfaceAreaCm2: number;
  triangleCount: number;
  boundsMin: [number, number, number]; // [x, y_depth, z_height] in mm
  boundsMax: [number, number, number];
  sizeMm: [number, number, number]; // [width X, depth Y, height Z]
  fitsBed: boolean;
  bedOverflowAxes: string[];
  overhangAreaPct: number;
  overhangTriangleCount: number;
  estimatedWeightG: number;
  estimatedPrintMinutes: number;
  materialCostUsd: number;
  electricityCostUsd: number;
  totalUnitCostUsd: number;
  suggestedRetailUsd: number;
}

export interface CadProjectDocument {
  id: string;
  name: string;
  printerId: string;
  materialId: string;
  infillPct: number;
  overhangThresholdDeg: number;
  snapGridMm: number;
  variables: CadVariable[];
  features: CadFeature[];
  versions: CadVersionSnapshot[];
  updatedAt: string;
}

export const PRINTER_PROFILES: PrinterBedProfile[] = [
  {
    id: 'qidi-plus4',
    name: 'QIDI Plus4 (Heated Chamber)',
    brand: 'Qidi Tech',
    bedX: 305,
    bedY: 305,
    buildZ: 280,
    heatedChamber: true,
    partnerHref: '/go/aff-qidi-tech-corexy-heated-chamber',
    partnerLabel: 'Shop Qidi Plus4 Direct',
  },
  {
    id: 'qidi-q1-pro',
    name: 'QIDI Q1 Pro (Heated Chamber)',
    brand: 'Qidi Tech',
    bedX: 245,
    bedY: 245,
    buildZ: 240,
    heatedChamber: true,
    partnerHref: '/go/aff-qidi-tech-corexy-heated-chamber',
    partnerLabel: 'Shop Qidi Q1 Pro Direct',
  },
  {
    id: 'creality-k2-plus',
    name: 'Creality K2 Plus (Large CoreXY)',
    brand: 'Creality US',
    bedX: 350,
    bedY: 350,
    buildZ: 350,
    heatedChamber: true,
    partnerHref: '/go/aff-creality-us-k-series-3d-printers',
    partnerLabel: 'Shop Creality K2 Plus',
  },
  {
    id: 'creality-k1-max',
    name: 'Creality K1 Max',
    brand: 'Creality US',
    bedX: 300,
    bedY: 300,
    buildZ: 300,
    partnerHref: '/go/aff-creality-us-k-series-3d-printers',
    partnerLabel: 'Shop Creality K1 Max',
  },
  {
    id: 'creality-ender3-v3',
    name: 'Creality Ender-3 V3',
    brand: 'Creality US',
    bedX: 220,
    bedY: 220,
    buildZ: 250,
    partnerHref: '/go/aff-creality-us-k-series-3d-printers',
    partnerLabel: 'Shop Ender-3 V3',
  },
  {
    id: 'bambu-x1c-p1s',
    name: 'Bambu Lab X1C / P1S / A1',
    brand: 'Bambu Lab',
    bedX: 256,
    bedY: 256,
    buildZ: 256,
  },
  {
    id: 'bambu-a1-mini',
    name: 'Bambu Lab A1 Mini',
    brand: 'Bambu Lab',
    bedX: 180,
    bedY: 180,
    buildZ: 180,
  },
  {
    id: 'prusa-core-one',
    name: 'Prusa CORE One / MK4S',
    brand: 'Prusa',
    bedX: 250,
    bedY: 220,
    buildZ: 270,
  },
  {
    id: 'voron-24-350',
    name: 'Voron 2.4 (350 mm)',
    brand: 'Voron',
    bedX: 350,
    bedY: 350,
    buildZ: 350,
    heatedChamber: true,
  },
];

export const CAD_FILAMENTS: FilamentMaterialSpec[] = [
  { id: 'PLA', name: 'PLA / Matte PLA', densityGcm3: 1.24, defaultPricePerKg: 20, bedTempC: 60, nozzleTempC: 210, volumetricMm3s: 16 },
  { id: 'PETG', name: 'PETG (Shop Functional)', densityGcm3: 1.27, defaultPricePerKg: 22, bedTempC: 75, nozzleTempC: 240, volumetricMm3s: 13 },
  { id: 'ABS', name: 'ABS (Enclosed)', densityGcm3: 1.04, defaultPricePerKg: 24, bedTempC: 100, nozzleTempC: 255, volumetricMm3s: 14 },
  { id: 'ASA', name: 'ASA (UV / Outdoor)', densityGcm3: 1.07, defaultPricePerKg: 29, bedTempC: 100, nozzleTempC: 260, volumetricMm3s: 13 },
  { id: 'TPU', name: 'TPU 95A (Flex)', densityGcm3: 1.21, defaultPricePerKg: 32, bedTempC: 50, nozzleTempC: 225, volumetricMm3s: 5 },
  { id: 'PA-CF', name: 'PA12-CF (Carbon Nylon)', densityGcm3: 1.15, defaultPricePerKg: 68, bedTempC: 100, nozzleTempC: 295, volumetricMm3s: 10 },
];

export const CAD_PALETTE = [
  '#D97706', // Workshop Amber
  '#0F766E', // Precision Teal
  '#2563EB', // Blueprint Blue
  '#DC2626', // Safety Red
  '#7C3AED', // Maker Violet
  '#16A34A', // Shop Emerald
  '#EA580C', // Anodized Orange
  '#475569', // Machined Slate
  '#E5E7EB', // Matte White
  '#1F2937', // Carbon Black
];

export interface ShapeCatalogEntry {
  kind: CadShapeKind;
  label: string;
  group: 'Tinkercad Primitives' | 'Layerling Generators' | 'PrintPal Makers' | 'Onshape Sketch';
  description: string;
  defaultColor: string;
  defaultParams: Record<string, CadParamValue>;
  defaultSketchPoints?: Array<[number, number]>;
}

export const SHAPE_CATALOG: ShapeCatalogEntry[] = [
  // Tinkercad Primitives
  {
    kind: 'box',
    label: 'Beveled Box',
    group: 'Tinkercad Primitives',
    description: 'Parametric block with adjustable edge bevel/fillet.',
    defaultColor: '#D97706',
    defaultParams: { width: 40, depth: 30, height: 20, bevel: 2 },
  },
  {
    kind: 'cylinder',
    label: 'Cylinder',
    group: 'Tinkercad Primitives',
    description: 'Precision shaft, standoff, or round hole cutter.',
    defaultColor: '#0F766E',
    defaultParams: { radius: 15, height: 25, segments: 48 },
  },
  {
    kind: 'tube',
    label: 'Hollow Tube / Ring',
    group: 'Tinkercad Primitives',
    description: 'Washer, spacer collar, or hollow pipe segment.',
    defaultColor: '#2563EB',
    defaultParams: { outerRadius: 20, innerRadius: 12, height: 15, segments: 48 },
  },
  {
    kind: 'sphere',
    label: 'Sphere',
    group: 'Tinkercad Primitives',
    description: 'Smooth dome, knob, or ball joint.',
    defaultColor: '#7C3AED',
    defaultParams: { radius: 15, segments: 32 },
  },
  {
    kind: 'cone',
    label: 'Cone / Taper',
    group: 'Tinkercad Primitives',
    description: 'Tapered funnel, nozzle, or countersink hole.',
    defaultColor: '#EA580C',
    defaultParams: { bottomRadius: 18, topRadius: 6, height: 24, segments: 40 },
  },
  {
    kind: 'torus',
    label: 'Torus / O-Ring',
    group: 'Tinkercad Primitives',
    description: 'Rounded ring, handle grip, or grommet.',
    defaultColor: '#16A34A',
    defaultParams: { radius: 18, tubeRadius: 4.5, segments: 40 },
  },
  {
    kind: 'prism',
    label: 'Hex / Polygon Prism',
    group: 'Tinkercad Primitives',
    description: 'Hex nut recess, octagonal post, or triangular rail.',
    defaultColor: '#475569',
    defaultParams: { radius: 15, height: 18, sides: 6 },
  },
  {
    kind: 'wedge',
    label: 'Wedge / Gusset',
    group: 'Tinkercad Primitives',
    description: '45° printable support rib or angled bracket.',
    defaultColor: '#D97706',
    defaultParams: { width: 30, depth: 24, height: 20 },
  },

  // Layerling Functional Generators
  {
    kind: 'enclosure_box',
    label: 'Electronics Enclosure',
    group: 'Layerling Generators',
    description: 'Hollowed project box with rounded corners & 4× M3 heat-set bosses.',
    defaultColor: '#0F766E',
    defaultParams: { width: 100, depth: 70, height: 36, wall: 2.8, cornerRadius: 6, addBosses: true, bossHoleDia: 4.0 },
  },
  {
    kind: 'gridfinity_bin',
    label: 'Gridfinity Bin',
    group: 'Layerling Generators',
    description: 'Standard 42 mm modular workshop drawer bin with magnet base.',
    defaultColor: '#2563EB',
    defaultParams: { unitsX: 2, unitsY: 1, heightUnits: 4, wall: 1.6, magnetHoles: true },
  },
  {
    kind: 'gridfinity_baseplate',
    label: 'Gridfinity Baseplate',
    group: 'Layerling Generators',
    description: '42 mm interlocking drawer grid frame.',
    defaultColor: '#475569',
    defaultParams: { unitsX: 3, unitsY: 2 },
  },
  {
    kind: 'dust_port_adapter',
    label: 'Dust-Port Adapter',
    group: 'Layerling Generators',
    description: 'Lofted shop-vac to tool dust hose reducer (Ridgid / Festool / 2.5").',
    defaultColor: '#EA580C',
    defaultParams: { bottomOD: 58, topOD: 36, wall: 2.8, bottomLen: 26, transitionLen: 24, topLen: 26 },
  },
  {
    kind: 'spur_gear',
    label: 'Involute Spur Gear',
    group: 'Layerling Generators',
    description: 'Meshing mechanical gear with center shaft bore.',
    defaultColor: '#D97706',
    defaultParams: { teeth: 20, module: 2.0, thickness: 8, boreDia: 6 },
  },
  {
    kind: 'threaded_bolt',
    label: 'Metric Hex Bolt',
    group: 'Layerling Generators',
    description: 'ISO metric helical-threaded bolt (M6–M20).',
    defaultColor: '#475569',
    defaultParams: { diameter: 10, pitch: 1.5, length: 30, headHeight: 6.5 },
  },
  {
    kind: 'threaded_nut',
    label: 'Metric Hex Nut',
    group: 'Layerling Generators',
    description: 'Matching hex nut with clearance-tuned threaded bore.',
    defaultColor: '#475569',
    defaultParams: { diameter: 10, pitch: 1.5, height: 8, clearance: 0.35 },
  },
  {
    kind: 'heat_set_boss',
    label: 'Heat-Set Insert Boss',
    group: 'Layerling Generators',
    description: 'M2/M3/M4/M5 brass insert mounting pillar with chamfered lead-in.',
    defaultColor: '#B45309',
    defaultParams: { screwSize: 3, height: 12, wallThickness: 2.2 },
  },
  {
    kind: 'print_in_place_hinge',
    label: 'Print-in-Place Hinge',
    group: 'Layerling Generators',
    description: 'Pre-cleared articulated leaf hinge ready straight off the bed.',
    defaultColor: '#16A34A',
    defaultParams: { length: 54, width: 34, thickness: 5, segments: 5, clearance: 0.4 },
  },
  {
    kind: 'skadis_hook',
    label: 'IKEA Skådis Hook',
    group: 'Layerling Generators',
    description: 'Pegboard tool hook sized to exact Skådis 5×15 mm slot spacing.',
    defaultColor: '#2563EB',
    defaultParams: { armLength: 40, hookTipHeight: 12, width: 10, thickness: 4.5 },
  },

  // OpenGrid modular container system
  {
    kind: 'opengrid_container',
    label: 'OpenGrid Container',
    group: 'Layerling Generators',
    description: 'Modular container system for wall, desk, drawer, standalone with expansion connectors.',
    defaultColor: '#D97706',
    defaultParams: {
      gridX: 2,
      gridY: 2,
      gridZ: 3,
      wallThickness: 3,
      baseHeight: 25,
      mountType: 'desktop',
      expandable: true,
      expandSides: 'all',
      hasLid: false,
      hasDividers: false,
      dividerGrid: 1,
      useMagnets: false,
      magnetCount: 4,
      useScrewHoles: true,
      addLabel: true,
      labelText: 'OPENGRID',
    },
  },

  // PrintPal Custom Maker Generators
  {
    kind: 'name_sign_3d',
    label: '3D Name Sign / Tag',
    group: 'PrintPal Makers',
    description: 'Custom raised 3D lettering on a beveled desk sign or keychain plaque.',
    defaultColor: '#D97706',
    defaultParams: { text: 'BENCHCRAFT', letterHeight: 14, baseThickness: 3, textDepth: 3.5, padding: 8, keychainHole: false },
  },
  {
    kind: 'qr_plaque',
    label: 'Scannable QR Plaque',
    group: 'PrintPal Makers',
    description: 'Real scannable 3D-printed QR code plaque for craft booths & Wi-Fi.',
    defaultColor: '#1F2937',
    defaultParams: { content: 'https://benchcraft.cloud', size: 66, baseThickness: 2.6, qrHeight: 1.4, border: 4 },
  },
  {
    kind: 'flexi_strip',
    label: 'Flexi Articulated Chain',
    group: 'PrintPal Makers',
    description: 'Print-in-place linked articulated segments (zero assembly).',
    defaultColor: '#7C3AED',
    defaultParams: { segments: 6, segmentLen: 16, width: 18, height: 10, clearance: 0.5 },
  },

  // Onshape 2D Sketch -> 3D
  {
    kind: 'sketch_extrude',
    label: '2D Sketch → Extrude',
    group: 'Onshape Sketch',
    description: 'Draw exact millimeter 2D polygon outlines and extrude with bevels.',
    defaultColor: '#0F766E',
    defaultParams: { height: 14, bevel: 1.2 },
    defaultSketchPoints: [
      [-25, -20],
      [25, -20],
      [25, -6],
      [-8, -6],
      [-8, 20],
      [-25, 20],
    ],
  },
  {
    kind: 'sketch_revolve',
    label: '2D Sketch → Revolve',
    group: 'Onshape Sketch',
    description: 'Revolve a 2D cross-section 360° into knobs, pulleys, or vases.',
    defaultColor: '#EA580C',
    defaultParams: { segments: 48, angleDeg: 360 },
    defaultSketchPoints: [
      [0, 0],
      [18, 0],
      [18, 5],
      [11, 8],
      [14, 24],
      [18, 28],
      [15, 32],
      [0, 32],
    ],
  },
];

export function createStarterProject(): CadProjectDocument {
  const now = new Date().toISOString();
  return {
    id: 'benchcraft-starter-project',
    name: 'Smart Shop ESP32 Enclosure',
    printerId: 'qidi-plus4',
    materialId: 'PETG',
    infillPct: 20,
    overhangThresholdDeg: 45,
    snapGridMm: 1,
    variables: [
      { id: 'v-w', name: 'box_width', value: 96, min: 40, max: 240, step: 2, unit: 'mm', description: 'Outer enclosure X width' },
      { id: 'v-d', name: 'box_depth', value: 64, min: 35, max: 200, step: 2, unit: 'mm', description: 'Outer enclosure Y depth' },
      { id: 'v-h', name: 'box_height', value: 32, min: 16, max: 120, step: 2, unit: 'mm', description: 'Outer enclosure Z height' },
      { id: 'v-wall', name: 'wall', value: 2.8, min: 1.6, max: 6, step: 0.2, unit: 'mm', description: 'Enclosure wall thickness' },
      { id: 'v-usb', name: 'usb_dia', value: 12, min: 6, max: 24, step: 0.5, unit: 'mm', description: 'USB-C / cable pass-through hole' },
    ],
    features: [
      {
        id: 'feat-enclosure',
        name: 'Main ESP32 Enclosure',
        kind: 'enclosure_box',
        operation: 'solid',
        groupId: 'grp-main',
        suppressed: false,
        visible: true,
        locked: false,
        color: '#0F766E',
        transform: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
        params: {
          width: '#box_width',
          depth: '#box_depth',
          height: '#box_height',
          wall: '#wall',
          cornerRadius: 6,
          addBosses: true,
          bossHoleDia: 4.0,
        },
      },
      {
        id: 'feat-usb-hole',
        name: 'Cable Port Cutout (Hole)',
        kind: 'cylinder',
        operation: 'hole',
        groupId: 'grp-main',
        suppressed: false,
        visible: true,
        locked: false,
        color: '#DC2626',
        transform: { x: '#box_width / 2', y: 14, z: 0, rx: 0, ry: 0, rz: 90 },
        params: {
          radius: '#usb_dia / 2',
          height: 16,
          segments: 32,
        },
      },
    ],
    versions: [
      {
        id: 'ver-initial',
        label: 'v1 — Initial Parametric Box',
        createdAt: now,
        note: 'Starter enclosure with #box_width, #box_depth, #box_height, #wall and M3 heat-set bosses.',
        variables: [
          { id: 'v-w', name: 'box_width', value: 96, min: 40, max: 240, step: 2, unit: 'mm', description: 'Outer enclosure X width' },
          { id: 'v-d', name: 'box_depth', value: 64, min: 35, max: 200, step: 2, unit: 'mm', description: 'Outer enclosure Y depth' },
          { id: 'v-h', name: 'box_height', value: 32, min: 16, max: 120, step: 2, unit: 'mm', description: 'Outer enclosure Z height' },
          { id: 'v-wall', name: 'wall', value: 2.8, min: 1.6, max: 6, step: 0.2, unit: 'mm', description: 'Enclosure wall thickness' },
          { id: 'v-usb', name: 'usb_dia', value: 12, min: 6, max: 24, step: 0.5, unit: 'mm', description: 'USB-C / cable pass-through hole' },
        ],
        features: [],
      },
    ],
    updatedAt: now,
  };
}
