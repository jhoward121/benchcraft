/**
 * Shared Free Interactive Maker Calculators metadata catalog.
 * Zero Node-only imports so both the React frontend and Cloudflare Worker Edge SEO / sitemap share identical slugs & metadata.
 */

export type ToolSlug =
  | 'board-foot-calculator'
  | 'epoxy-resin-calculator'
  | 'filament-cost-calculator'
  | 'workshop-conversions'
  | 'opengrid-generator';

export interface MakerToolMeta {
  slug: ToolSlug;
  shortTitle: string;
  title: string;
  seoTitle: string;
  seoDescription: string;
  category: string;
  badge: string;
  accentColor: string;
  formulaSummary: string;
  recommendedTopicSlug: string;
  recommendedSlugs: string[];
  faqs: Array<{ q: string; a: string }>;
}

export const MAKER_TOOLS: MakerToolMeta[] = [
  {
    slug: 'board-foot-calculator',
    shortTitle: 'Board Foot & Lumber',
    title: 'Board Foot & Hardwood Lumber Cost Calculator',
    seoTitle: 'Free Board Foot & Lumber Cost Calculator (Multi-Board + Waste %) — BenchCraft',
    seoDescription:
      'Calculate exact woodworking board feet, quarter-thickness rough lumber (4/4, 6/4, 8/4), waste allowance, linear feet, and hardwood project cost instantly.',
    category: 'Woodworking',
    badge: 'Woodshop Math',
    accentColor: '#B45309',
    formulaSummary: 'Board Feet = (Thickness in × Width in × Length ft) ÷ 12',
    recommendedTopicSlug: 'wood-traditional-craft',
    recommendedSlugs: [
      'aff-northsky-12in-bar-clamp-600lb',
      'aff-northsky-adjustable-workbench-48x24',
      'aff-northsky-10pc-brad-point-drill-bits',
      'aff-northsky-aluminum-levels-9-24',
    ],
    faqs: [
      {
        q: 'How is rough-sawn hardwood thickness measured in quarters (4/4, 8/4)?',
        a: 'Hardwood yards sell rough lumber in quarter-inch increments: 4/4 equals 1 inch rough (typically surfacing down to ~3/4"–13/16"), 5/4 equals 1.25 inches, 6/4 equals 1.5 inches, and 8/4 equals 2 inches. Always price rough lumber by its nominal quarter thickness before planing.',
      },
      {
        q: 'How much lumber waste factor should I add to a furniture cut list?',
        a: 'Plan 15% waste for straight FAS walnut, oak, or maple boards with wide widths, 20%–25% for rustic or character-grade lumber with knots and sapwood, and up to 30% if you are color-matching grain across a large dining tabletop.',
      },
    ],
  },
  {
    slug: 'epoxy-resin-calculator',
    shortTitle: 'Epoxy Resin Volume',
    title: 'Epoxy Resin Pour Volume & Mix Ratio Calculator',
    seoTitle: 'Free Epoxy Resin Calculator (River Tables, Coasters, 1:1 & 2:1 Mix Ratios) — BenchCraft',
    seoDescription:
      'Calculate exact epoxy resin volume in fluid ounces, milliliters, and gallons with Part A & Part B mix ratios (1:1 tabletop, 2:1 deep pour, 3:1) for rectangular and round molds.',
    category: 'Casting & Resin',
    badge: 'Casting & Pouring',
    accentColor: '#BE185D',
    formulaSummary: 'Rectangular fl oz = (L × W × Depth in³) × 0.55411 • Round fl oz = (π × r² × Depth) × 0.55411',
    recommendedTopicSlug: 'textiles-casting-mixed-media',
    recommendedSlugs: [
      'aff-northsky-painters-tape-6pack',
      'aff-northsky-safety-glasses-antifog',
      'aff-northsky-duct-tape-9mil',
      'aff-northsky-adjustable-workbench-48x24',
    ],
    faqs: [
      {
        q: 'When should I use 2:1 deep-pour epoxy instead of 1:1 tabletop epoxy?',
        a: 'Use 1:1 tabletop resin for thin flood coats, seal coats, and shallow molds up to 1/4 inch (6 mm) thick. For river tables, charcuterie channels, and deep castings from 1/2 inch to 2 inches thick, switch to a slow-curing 2:1 deep-pour resin to avoid overheating, yellowing, or cracking.',
      },
      {
        q: 'Why add a 10% overpour buffer to epoxy calculations?',
        a: 'A small amount of mixed resin always clings to mixing bucket walls, stir sticks, and live-edge crevices. Adding 10% ensures you never come up short mid-pour while the bottom layer is already setting.',
      },
    ],
  },
  {
    slug: 'filament-cost-calculator',
    shortTitle: '3D Filament & Print Cost',
    title: '3D Printing Filament Weight, Energy & Shop Pricing Calculator',
    seoTitle: 'Free 3D Printing Filament Cost, Length & Retail Pricing Calculator — BenchCraft',
    seoDescription:
      'Convert 3D filament meters to grams for PLA, PETG, ABS, ASA, TPU & PA-CF, calculate electricity and failure buffer costs, and price 3D-printed parts accurately.',
    category: '3D Printing',
    badge: 'Digital Fabrication',
    accentColor: '#0F766E',
    formulaSummary: 'Weight (g) = π × (d/2)² × Length (cm) × Density (g/cm³) • Unit Cost = (Material + Power + Hardware) × (1 + Failure %)',
    recommendedTopicSlug: 'digital-fabrication',
    recommendedSlugs: [
      'aff-qidi-tech-corexy-heated-chamber',
      'aff-creality-us-k-series-3d-printers',
      'aff-northsky-digital-calipers-6in',
      'aff-northsky-rolling-tool-cabinet-7-drawer',
    ],
    faqs: [
      {
        q: 'How many meters of 1.75 mm filament are on a 1 kg PLA spool?',
        a: 'Standard 1.75 mm PLA (density ~1.24 g/cm³) contains roughly 335 meters (about 1,100 feet) per 1 kg spool. PETG is slightly denser (~1.27 g/cm³) at ~327 meters, while lighter ABS (~1.04 g/cm³) yields roughly 400 meters per 1 kg spool.',
      },
      {
        q: 'What markup should small makerspace shops use when selling 3D prints?',
        a: 'Raw filament is only a fraction of real cost once you factor in failed prints, nozzle wear, bed adhesion prep, packaging, and marketplace fees. Most Etsy and local print shops price functional parts at 3× to 5× direct material + power cost.',
      },
    ],
  },
  {
    slug: 'workshop-conversions',
    shortTitle: 'Shop Conversions & Kerf',
    title: 'Workshop Fraction ↔ Metric, Drill Bit & Kerf Fit Converter',
    seoTitle: 'Free Woodworking Fraction to MM Converter, Drill Bit Chart & Kerf Calculator — BenchCraft',
    seoDescription:
      'Convert fractional inches, decimal inches, and millimeters with nearest 1/64" ruler readout, plus a saw/laser kerf offset calculator and quick woodworker drill bit chart.',
    category: 'Workshop Math',
    badge: 'Layout & Tolerance',
    accentColor: '#1D4ED8',
    formulaSummary: 'mm = inches × 25.4 • Laser/Saw Press-Fit Tab = Nominal + Kerf (or Slot = Nominal − Kerf)',
    recommendedTopicSlug: 'workshop-finishing-business',
    recommendedSlugs: [
      'aff-northsky-digital-calipers-6in',
      'aff-northsky-10pc-brad-point-drill-bits',
      'aff-northsky-forstner-bit-3-8',
      'aff-northsky-aluminum-levels-9-24',
    ],
    faqs: [
      {
        q: 'How do I measure kerf for tight press-fit laser box joints?',
        a: 'Cut a 50 mm square (or ten adjacent 10 mm strips) out of your target 3 mm Baltic birch or acrylic, push the pieces tightly together, measure the gap with digital calipers, and divide by the number of cuts. Typical 10W–40W diode lasers have a kerf between 0.10 mm and 0.18 mm.',
      },
      {
        q: 'Why does a 1/2" nominal plywood sheet measure closer to 12 mm?',
        a: 'Most modern cabinet-grade Baltic birch and imported sheet goods are manufactured to true metric thicknesses (12 mm ≈ 0.472", 18 mm ≈ 0.709") rather than full fractional inches. Measure actual sheet thickness with calipers before cutting dadoes or CNC tabs.',
      },
    ],
  },
  {
    slug: 'opengrid-generator',
    shortTitle: 'Opengrid Generator',
    title: 'Opengrid Ecosystem Generator — Modular 14mm Grid Storage Designer',
    seoTitle: 'Free Opengrid Generator — Design 14mm Grid Boxes, Drawers, Wall Mounts & Organizers for 3D Printing — BenchCraft',
    seoDescription:
      'Design parametric Opengrid modular workshop storage: boxes, drawers, wall mounts, hangers, connectors, panels, dividers. Customize 14mm grid patterns (square/diamond/hex), wall thickness, dimensions. Export STL for 3D printing.',
    category: 'Digital Fabrication',
    badge: 'Opengrid Ecosystem',
    accentColor: '#D97706',
    formulaSummary: 'Modular 14mm grid system — Box: W×D×H cells, Wall: 3mm default, Patterns: square/diamond/hex',
    recommendedTopicSlug: 'digital-fabrication',
    recommendedSlugs: [
      'aff-qidi-tech-corexy-heated-chamber',
      'aff-creality-us-k-series-3d-printers',
      'aff-northsky-digital-calipers-6in',
      'aff-northsky-rolling-tool-cabinet-7-drawer',
    ],
    faqs: [
      {
        q: 'What is the Opengrid 14mm standard?',
        a: 'Opengrid is a modular workshop storage ecosystem based on a 14mm grid. All parts share this grid so boxes, drawers, wall mounts, and accessories interlock and stack perfectly. The 14mm cell size balances printability (no tiny features) with useful granularity for organizing tools and parts.',
      },
      {
        q: 'Which wall pattern should I choose: square, diamond, or hex?',
        a: 'Square (default) is strongest and easiest to print — straight grid lines. Diamond rotates the grid 45° for a distinctive look and better diagonal rigidity. Hex uses hexagonal cutouts for maximum airflow/visibility and a unique aesthetic — slightly more print time. All patterns maintain the same 14mm cell spacing.',
      },
      {
        q: 'Can I mix Opengrid boxes with Gridfinity?',
        a: 'No — Opengrid uses 14mm cells while Gridfinity uses 42mm (or 21mm half-grid). They are incompatible by design. Opengrid targets smaller workshop items (bits, screws, hand tools) with finer granularity; Gridfinity targets larger bins and shop organization.',
      },
      {
        q: 'What wall thickness is recommended for 3D printing?',
        a: '3mm (default) is a great balance of strength, print speed, and material use for PETG/PLA. For heavy loads, increase to 4–5mm. For light organizers, 2.4mm (3 perimeters @ 0.4mm nozzle) works but is less rigid. Always use ≥3 perimeters for grid walls.',
      },
    ],
  },
];

export const TOOL_BY_SLUG = new Map<string, MakerToolMeta>(
  MAKER_TOOLS.map((t) => [t.slug, t])
);
