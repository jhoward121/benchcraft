/**
 * Shared Web-Standard Topic Query, Editorial Remapping, and Affiliate Hygiene Utilities.
 * Zero Node-only imports so Cloudflare Workers and local Express share identical behavior.
 */

export const DEFAULT_AMAZON_ASSOCIATE_TAG = 'benchcraft20-20';
export const DEFAULT_AWIN_AFFILIATE_ID = '3178841';
export const DEFAULT_NORTHSKY_AWIN_MID = '119387';
export const DEFAULT_QIDI_AWIN_MID = '33397';
export const NORTHSKY_HOME_URL = 'https://northskysupply.com/';
export const QIDI_HOME_URL = 'https://us.qidi3d.com/';
export const QIDI_AWIN_TRACKING_URL = 'https://www.awin1.com/cread.php?awinmid=33397&awinaffid=3178841';
export const CREALITY_US_HOME_URL = 'https://store.creality.com/';
export const CREALITY_US_TRACKING_URL = 'https://www.jdoqocy.com/click-101951664-17337054';

export interface CuratedPartnerCatalogItem {
  slug: string;
  merchant: 'Qidi Tech' | 'Creality US';
  network: string;
  badgeText: string;
  title: string;
  headline: string;
  description: string;
  destinationUrl: string;
  affiliateUrl: string;
  priceLabel: string;
  ctaText: string;
  avgOrderValue: number;
  commissionRate: number;
  topicHintSlug: string | null;
  slotType: 'leaderboard' | 'in_feed' | 'sidebar' | 'under_video' | 'inline_article';
  matchScope: 'specific' | 'topic_general' | 'network_wide';
  weight: number;
  keywords: string[];
}

export const PARTNER_3D_PRINTING_CATALOG: CuratedPartnerCatalogItem[] = [
  {
    slug: 'qidi-tech-corexy-heated-chamber',
    merchant: 'Qidi Tech',
    network: 'Awin / Qidi Tech',
    badgeText: 'Qidi Tech',
    title: 'QIDI Tech Active Heated-Chamber CoreXY 3D Printers (Plus4 & Q1 Pro)',
    headline: 'Print ABS, ASA & Carbon-Fiber Nylon Warp-Free: QIDI Tech CoreXY 3D Printers',
    description:
      'High-speed CoreXY 3D printers with actively heated chambers, 350°C–370°C hotends, and Klipper firmware built for functional engineering prints.',
    destinationUrl: QIDI_HOME_URL,
    affiliateUrl: QIDI_AWIN_TRACKING_URL,
    priceLabel: 'Shop Qidi Tech Direct',
    ctaText: 'Shop Qidi Tech Printers',
    avgOrderValue: 699.0,
    commissionRate: 0.06,
    topicHintSlug: 'digital-fabrication',
    slotType: 'in_feed',
    matchScope: 'specific',
    weight: 1.52,
    keywords: [
      '3d printing',
      '3d printer',
      'qidi',
      'qidi tech',
      'corexy',
      'heated chamber',
      'abs',
      'asa',
      'nylon',
      'pa-cf',
      'petg',
      'klipper',
      'filament',
      'digital fabrication',
    ],
  },
  {
    slug: 'qidi-tech-filaments-enclosures',
    merchant: 'Qidi Tech',
    network: 'Awin / Qidi Tech',
    badgeText: 'Qidi Tech',
    title: 'QIDI Tech Engineering Filaments, Nozzles & 3D Printer Accessories',
    headline: 'Upgrade Your Print Lab: QIDI Tech High-Temp Printers, CF Filaments & Parts',
    description:
      'Shop official QIDI Tech multi-color boxes, hardened steel nozzles, PA12-CF / ASA filaments, and enclosed workshop 3D printers directly.',
    destinationUrl: QIDI_HOME_URL,
    affiliateUrl: QIDI_AWIN_TRACKING_URL,
    priceLabel: 'View Qidi Deals',
    ctaText: 'Browse Qidi Tech Store',
    avgOrderValue: 449.0,
    commissionRate: 0.06,
    topicHintSlug: 'digital-fabrication',
    slotType: 'sidebar',
    matchScope: 'topic_general',
    weight: 1.44,
    keywords: [
      '3d printing',
      'filament',
      'pla',
      'petg',
      'asa',
      'nozzle',
      'hotend',
      'qidi',
      'digital fabrication',
      'maker',
    ],
  },
  {
    slug: 'creality-us-k-series-3d-printers',
    merchant: 'Creality US',
    network: 'CJ Affiliate / Creality US',
    badgeText: 'Creality US',
    title: 'Creality US High-Speed 3D Printers (K2 Plus, K1 Max & Ender-3 V3)',
    headline: 'Creality US Official Store — High-Speed CoreXY K-Series & Ender-3 3D Printers',
    description:
      'Explore Creality US multi-color CFS combos, K-Series enclosed CoreXY printers, Ender-3 V3 machines, and workshop filament bundles.',
    destinationUrl: CREALITY_US_HOME_URL,
    affiliateUrl: CREALITY_US_TRACKING_URL,
    priceLabel: 'Shop Creality US',
    ctaText: 'Shop Creality US Deals',
    avgOrderValue: 549.0,
    commissionRate: 0.05,
    topicHintSlug: 'digital-fabrication',
    slotType: 'in_feed',
    matchScope: 'specific',
    weight: 1.52,
    keywords: [
      '3d printing',
      '3d printer',
      'creality',
      'ender',
      'k1',
      'k2',
      'corexy',
      'pla',
      'petg',
      'filament',
      'resin',
      'laser',
      'digital fabrication',
    ],
  },
  {
    slug: 'creality-us-printers-lasers-filament',
    merchant: 'Creality US',
    network: 'CJ Affiliate / Creality US',
    badgeText: 'Creality US',
    title: 'Creality US 3D Printers, Falcon Laser Engravers & Filament Bundles',
    headline: 'Creality US Makerspace Gear: 3D Printers, Falcon Lasers & Hyper Filament',
    description:
      'Save on US-shipped Creality 3D printers, Space Pi filament dryers, Falcon diode laser engravers, and high-speed PLA/PETG spools.',
    destinationUrl: CREALITY_US_HOME_URL,
    affiliateUrl: CREALITY_US_TRACKING_URL,
    priceLabel: 'Check Creality US',
    ctaText: 'Browse Creality US Store',
    avgOrderValue: 399.0,
    commissionRate: 0.05,
    topicHintSlug: 'digital-fabrication',
    slotType: 'sidebar',
    matchScope: 'topic_general',
    weight: 1.46,
    keywords: [
      'creality',
      '3d printing',
      'filament dryer',
      'laser engraver',
      'diode laser',
      'falcon',
      'hyper pla',
      'digital fabrication',
      'cnc',
    ],
  },
];

export function buildAwinQidiUrl(awinAffId?: string | null): string {
  const affId = (awinAffId || '').trim();
  const effectiveAff = isPlaceholderAffiliateId(affId) ? DEFAULT_AWIN_AFFILIATE_ID : affId;
  return `https://www.awin1.com/cread.php?awinmid=${DEFAULT_QIDI_AWIN_MID}&awinaffid=${encodeURIComponent(effectiveAff)}`;
}

export function buildCrealityUsUrl(): string {
  return CREALITY_US_TRACKING_URL;
}

const PLACEHOLDER_AFFILIATE_IDS = new Set([
  '',
  'benchcraft-20',
  'benchcraft',
  'bc-wood',
  'bc-rockler',
  'bc-3dp',
  'bc-impact',
]);

export function isPlaceholderAffiliateId(raw?: string | null): boolean {
  return PLACEHOLDER_AFFILIATE_IDS.has(String(raw || '').trim().toLowerCase());
}

/**
 * Verified live product catalog from northskysupply.com (verified product URLs & pricing).
 * Every item wraps cleanly through Awin (awinmid=119387, awinaffid=3178841).
 */
export interface NorthSkyCatalogItem {
  slug: string;
  sku: string;
  title: string;
  headline: string;
  description: string;
  productUrl: string;
  priceLabel: string;
  avgOrderValue: number;
  commissionRate: number;
  topicHintSlug: string | null;
  slotType: 'leaderboard' | 'in_feed' | 'sidebar' | 'under_video' | 'inline_article';
  matchScope: 'specific' | 'topic_general' | 'network_wide';
  weight: number;
  keywords: string[];
  matchTerms: string[];
}

export const NORTHSKY_CURATED_CATALOG: NorthSkyCatalogItem[] = [
  {
    slug: 'northsky-adjustable-workbench-48x24',
    sku: 'nss0011076',
    title: 'NorthSky 48" × 24" Adjustable Workbench (2,200 lb Capacity, Pegboard & Storage)',
    headline: 'Heavy-Duty 48" × 24" Adjustable Workshop Workbench — 2,200 lb Capacity with Pegboard',
    description:
      'Solid adjustable-height makerspace workbench with 2,200 lb load rating, integrated pegboard, and under-bench storage from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/nss0011076',
    priceLabel: '$199.95',
    avgOrderValue: 199.95,
    commissionRate: 0.06,
    topicHintSlug: null,
    slotType: 'leaderboard',
    matchScope: 'network_wide',
    weight: 1.45,
    keywords: ['workbench', 'workshop', 'bench', 'shop layout', 'makerspace', 'pegboard', 'woodworking', 'storage', 'vise'],
    matchTerms: ['workbench', 'roubo', 'bench dog', 'holdfast', 'vise', 'shop layout', 'french cleat'],
  },
  {
    slug: 'northsky-rolling-tool-cabinet-7-drawer',
    sku: 'nss0007345',
    title: 'NorthSky 7-Drawer Rolling Tool Cabinet (27.5 in Heavy-Duty Steel)',
    headline: 'Organize Your Entire Shop: 7-Drawer 27.5" Rolling Steel Tool Cabinet',
    description:
      'Keep chisels, calipers, router bits, and shop hardware organized and mobile with a 7-drawer steel rolling cabinet from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/nss0007345',
    priceLabel: '$349.95',
    avgOrderValue: 349.95,
    commissionRate: 0.06,
    topicHintSlug: 'workshop-finishing-business',
    slotType: 'in_feed',
    matchScope: 'topic_general',
    weight: 1.38,
    keywords: ['tool cabinet', 'rolling cabinet', 'tool storage', 'workshop', 'organization', 'shop', 'cabinet', 'storage'],
    matchTerms: ['rolling cabinet', 'tool cabinet', 'tool chest', 'shop storage', 'organization'],
  },
  {
    slug: 'northsky-digital-calipers-6in',
    sku: 'ae8242806',
    title: 'NorthSky Digital Calipers (6 in / 150 mm Precision Stainless)',
    headline: 'Precision 6" / 150 mm Digital Calipers for CAD Tolerances, CNC & Joinery',
    description:
      'Dial in 3D-printed tolerances, heat-set insert bosses, CNC kerfs, and woodworking tenon fits with 6-inch digital calipers from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/ae8242806',
    priceLabel: '$59.95',
    avgOrderValue: 59.95,
    commissionRate: 0.06,
    topicHintSlug: '3d-printing',
    slotType: 'in_feed',
    matchScope: 'specific',
    weight: 1.35,
    keywords: ['caliper', 'calipers', 'tolerance', 'cad', 'measuring', '3d printing', 'cnc', 'layout', 'precision'],
    matchTerms: ['caliper', 'calipers', 'tolerance', 'measuring', 'micrometer', 'parametric', 'kerf'],
  },
  {
    slug: 'northsky-digital-multimeter-cat-iii',
    sku: 'ae8267588',
    title: 'NorthSky CAT III 1000V Digital Multimeter',
    headline: 'CAT III 1000V Digital Multimeter for ESP32, Arduino & Workshop Wiring',
    description:
      'Test continuity, voltage drop, power supplies, and shop dust-collector circuits accurately with a CAT III 1000V digital multimeter from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/ae8267588',
    priceLabel: '$44.95',
    avgOrderValue: 44.95,
    commissionRate: 0.06,
    topicHintSlug: 'electronics',
    slotType: 'in_feed',
    matchScope: 'specific',
    weight: 1.35,
    keywords: ['multimeter', 'electronics', 'circuit', 'voltage', 'arduino', 'esp32', 'soldering', 'electrical', 'robotics'],
    matchTerms: ['multimeter', 'voltage', 'continuity', 'electrical', 'power supply', 'wiring', 'circuit', 'pcb', 'soldering'],
  },
  {
    slug: 'northsky-12in-bar-clamp-600lb',
    sku: 'ae8346051',
    title: 'NorthSky 12" Bar Clamp (600 lb Clamping Force)',
    headline: '600 lb 12" Heavy-Duty Bar Clamps for Panel Glue-Ups & Cutting Boards',
    description:
      'Lock down panel glue-ups, edge-grain cutting boards, and assembly jigs with 600 lb clamping force bar clamps from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/ae8346051',
    priceLabel: '$9.95',
    avgOrderValue: 39.8,
    commissionRate: 0.06,
    topicHintSlug: 'woodworking',
    slotType: 'in_feed',
    matchScope: 'specific',
    weight: 1.32,
    keywords: ['clamp', 'clamps', 'bar clamp', 'glue-up', 'panel glue', 'cutting board', 'woodworking', 'joinery'],
    matchTerms: ['bar clamp', 'parallel clamp', 'clamp', 'clamps', 'glue-up', 'panel glue', 'cutting board'],
  },
  {
    slug: 'northsky-3pc-c-clamp-set',
    sku: '80000013',
    title: 'NorthSky 3-Piece Heavy-Duty C-Clamp Set',
    headline: '3-Piece C-Clamp Set for Jigs, Welding Hold-Downs & Bench Fixtures',
    description:
      'Versatile 3-piece steel C-clamp set for securing router templates, welding stock, and workshop fixtures from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/80000013',
    priceLabel: '$26.46',
    avgOrderValue: 26.46,
    commissionRate: 0.06,
    topicHintSlug: 'woodworking',
    slotType: 'sidebar',
    matchScope: 'specific',
    weight: 1.2,
    keywords: ['c-clamp', 'clamp', 'jig', 'template', 'welding', 'metalworking', 'fixture', 'woodworking'],
    matchTerms: ['c-clamp', 'c clamp', 'fixture', 'hold-down', 'template', 'jig'],
  },
  {
    slug: 'northsky-10pc-brad-point-drill-bits',
    sku: 'ae8091382',
    title: 'NorthSky 10-Piece Brad-Point Wood Drill Bit Set',
    headline: 'Tear-Out Free Wood Drilling: 10-Piece Brad-Point Drill Bit Set',
    description:
      'Crisp, wander-free holes in walnut, oak, and Baltic birch for dowels, bench dogs, and cabinet hardware from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/ae8091382',
    priceLabel: '$24.95',
    avgOrderValue: 24.95,
    commissionRate: 0.06,
    topicHintSlug: 'woodworking',
    slotType: 'under_video',
    matchScope: 'specific',
    weight: 1.22,
    keywords: ['drill bit', 'brad-point', 'drilling', 'dowel', 'woodworking', 'joinery', 'hardware', 'plywood'],
    matchTerms: ['brad-point', 'brad point', 'drill bit', 'drilling', 'dowel', 'drill press'],
  },
  {
    slug: 'northsky-forstner-bit-3-8',
    sku: 'ae8091390',
    title: 'NorthSky Precision Forstner Bit (3/8 in Flat-Bottom)',
    headline: 'Flat-Bottom Precision Forstner Bits for Hinges, Mortises & Pocket Recesses',
    description:
      'Cut clean flat-bottomed holes and overlapping mortises in hardwood and plywood with NorthSky Supply Forstner bits.',
    productUrl: 'https://northskysupply.com/products/ae8091390',
    priceLabel: '$5.45',
    avgOrderValue: 28.0,
    commissionRate: 0.06,
    topicHintSlug: 'woodworking',
    slotType: 'sidebar',
    matchScope: 'specific',
    weight: 1.15,
    keywords: ['forstner', 'drill', 'mortise', 'hinge', 'woodworking', 'cabinet', 'hardwood', 'joinery'],
    matchTerms: ['forstner', 'flat-bottom', 'hinge cup', 'mortise'],
  },
  {
    slug: 'northsky-hacksaw-frame-blade-set',
    sku: '80000071',
    title: 'NorthSky Hacksaw Frame & Blade Set',
    headline: 'Heavy-Duty Hacksaw Frame & Blade Set for Aluminum, Brass & Rod Stock',
    description:
      'Cut aluminum extrusion, threaded rod, brass pins, and tubing cleanly at the makerspace bench with NorthSky Supply’s hacksaw kit.',
    productUrl: 'https://northskysupply.com/products/80000071',
    priceLabel: '$15.99',
    avgOrderValue: 15.99,
    commissionRate: 0.06,
    topicHintSlug: 'metal-leather',
    slotType: 'sidebar',
    matchScope: 'specific',
    weight: 1.18,
    keywords: ['hacksaw', 'hand saw', 'saw', 'metalworking', 'aluminum', 'steel', 'blade', 'fabrication'],
    matchTerms: ['hacksaw', 'hand saw', 'saw blade', 'pull saw', 'dovetail saw', 'back saw'],
  },
  {
    slug: 'northsky-sds-plus-chisel-set',
    sku: 'ae8055320',
    title: 'NorthSky 3-Piece SDS-Plus Chisel Bit Set',
    headline: '3-Piece Heavy-Duty Chisel Bit Set for Masonry, Metal & Shop Demo',
    description:
      'Hardened 3-piece SDS-Plus chisel set built for heavy workshop fabrication, stone carving, and shop build-outs from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/ae8055320',
    priceLabel: '$21.95',
    avgOrderValue: 21.95,
    commissionRate: 0.06,
    topicHintSlug: 'woodworking',
    slotType: 'sidebar',
    matchScope: 'specific',
    weight: 1.12,
    keywords: ['chisel', 'chisels', 'sds', 'carving', 'bit set', 'power tool', 'workshop'],
    matchTerms: ['sds-plus', 'sds chisel', 'chisel', 'chisels'],
  },
  {
    slug: 'northsky-aluminum-levels-9-24',
    sku: '80000072',
    title: 'NorthSky 9" Torpedo & 24" I-Beam Aluminum Level Set',
    headline: '9" Torpedo & 24" I-Beam Aluminum Levels for Cabinet & Shop Machine Setup',
    description:
      'Level table saw wings, CNC frames, French cleats, and built-in cabinetry accurately with NorthSky Supply’s aluminum level duo.',
    productUrl: 'https://northskysupply.com/products/80000072',
    priceLabel: '$23.66',
    avgOrderValue: 23.66,
    commissionRate: 0.06,
    topicHintSlug: 'workshop-finishing-business',
    slotType: 'inline_article',
    matchScope: 'specific',
    weight: 1.18,
    keywords: ['level', 'layout', 'measuring', 'cabinet', 'table saw', 'cnc', 'alignment', 'calibration'],
    matchTerms: ['level', 'torpedo level', 'i-beam', 'calibration', 'alignment', 'square', 'layout'],
  },
  {
    slug: 'northsky-safety-glasses-antifog',
    sku: 'ae8721859',
    title: 'NorthSky Anti-Scratch / Anti-Fog Full-Frame Safety Glasses',
    headline: 'Shop Eye Protection: Anti-Fog Full-Frame Safety Glasses ($6.95)',
    description:
      'Keep clear, scratch-resistant eye protection at every saw, router, lathe, and resin station with NorthSky Supply PPE.',
    productUrl: 'https://northskysupply.com/products/ae8721859',
    priceLabel: '$6.95',
    avgOrderValue: 24.0,
    commissionRate: 0.06,
    topicHintSlug: null,
    slotType: 'sidebar',
    matchScope: 'network_wide',
    weight: 1.24,
    keywords: ['safety', 'ppe', 'safety glasses', 'dust', 'workshop', 'table saw', 'router', 'resin', 'lathe'],
    matchTerms: ['safety', 'ppe', 'glasses', 'eye protection', 'dust collection', 'respirator', 'protection'],
  },
  {
    slug: 'northsky-painters-tape-6pack',
    sku: 'nss0007746',
    title: 'NorthSky Painter’s Tape 6-Pack (3/4 in × 60 yd)',
    headline: '6-Pack Precision Painter’s Tape for Finishing, Epoxy Dams & CNC Hold-Down',
    description:
      'Clean-release painter’s tape 6-pack ideal for CA-glue CNC workholding, hardwood finishing masks, and epoxy mold sealing from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/nss0007746',
    priceLabel: '$13.95',
    avgOrderValue: 13.95,
    commissionRate: 0.06,
    topicHintSlug: 'crafting',
    slotType: 'inline_article',
    matchScope: 'specific',
    weight: 1.25,
    keywords: ['painters tape', 'tape', 'finishing', 'epoxy', 'resin', 'cnc', 'workholding', 'masking', 'crafting'],
    matchTerms: ["painter's tape", 'painters tape', 'masking tape', 'tape', 'epoxy dam', 'workholding', 'finishing'],
  },
  {
    slug: 'northsky-duct-tape-9mil',
    sku: 'nss0000083',
    title: 'NorthSky General Purpose 9-Mil Duct Tape (2 in × 60 yd)',
    headline: 'Heavy 9-Mil Workshop Duct Tape for Dust Hoses, Mold Forms & Shop Repairs',
    description:
      'High-tack 9-mil workshop duct tape built for sealing dust-collection fittings, temporary casting forms, and heavy shop fixes from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/nss0000083',
    priceLabel: '$5.50',
    avgOrderValue: 18.0,
    commissionRate: 0.06,
    topicHintSlug: 'crafting',
    slotType: 'sidebar',
    matchScope: 'specific',
    weight: 1.12,
    keywords: ['duct tape', 'tape', 'adhesive', 'dust collection', 'mold', 'casting', 'workshop', 'repair'],
    matchTerms: ['duct tape', 'adhesive', 'dust hose', 'seal'],
  },
  {
    slug: 'northsky-portable-steel-toolbox',
    sku: 'nss0000024',
    title: 'NorthSky Portable Steel Tool Box (16-1/8 in)',
    headline: 'Rugged 16-1/8" Portable Steel Tool Box for Hand Tools & Field Kits',
    description:
      'Keep your everyday measuring tools, blades, fasteners, and craft essentials protected in a durable steel toolbox from NorthSky Supply.',
    productUrl: 'https://northskysupply.com/products/nss0000024',
    priceLabel: '$46.99',
    avgOrderValue: 46.99,
    commissionRate: 0.06,
    topicHintSlug: 'workshop-finishing-business',
    slotType: 'under_video',
    matchScope: 'topic_general',
    weight: 1.22,
    keywords: ['tool box', 'toolbox', 'tool storage', 'hand tools', 'workshop', 'portable', 'chest'],
    matchTerms: ['tool box', 'toolbox', 'tool chest', 'tool roll', 'hand tool'],
  },
];

const NORTHSKY_COLLECTIONS: Array<{ pattern: RegExp; url: string }> = [
  { pattern: /\b(clamp|clamps|vise|holdfast|glue-up)\b/i, url: 'https://northskysupply.com/collections/hand-tools-clamps' },
  { pattern: /\b(saw|saws|blade|blades|dovetail|ryoba|dozuki|hacksaw)\b/i, url: 'https://northskysupply.com/collections/hand-tools-hand-saws-blades' },
  { pattern: /\b(drill|forstner|brad-point|hole saw|auger|boring)\b/i, url: 'https://northskysupply.com/collections/power-tool-accessories-drilling-holemaking' },
  { pattern: /\b(router|end mill|carbide|table saw|spindle|bit set|power tool|sandpaper|abrasive)\b/i, url: 'https://northskysupply.com/collections/power-tool-accessories' },
  { pattern: /\b(caliper|level|square|gauge|measuring|layout|ruler|tape measure)\b/i, url: 'https://northskysupply.com/collections/measuring-layout-tools' },
  { pattern: /\b(ppe|glasses|goggles|gloves|respirator|earmuff|hearing)\b/i, url: 'https://northskysupply.com/collections/safety-personal-protective-equipment' },
  { pattern: /\b(safety|dust|fume|shield|first aid)\b/i, url: 'https://northskysupply.com/collections/safety' },
  { pattern: /\b(tape|adhesive|glue|ca glue|masking|sealant)\b/i, url: 'https://northskysupply.com/collections/tape-adhesives' },
  { pattern: /\b(storage|cabinet|toolbox|tool box|workbench|pegboard|organizer|chest)\b/i, url: 'https://northskysupply.com/collections/tool-storage' },
  { pattern: /\b(multimeter|oscilloscope|tester|meter|voltage|continuity)\b/i, url: 'https://northskysupply.com/collections/test-instruments' },
  { pattern: /\b(electrical|wiring|wire|stripper|crimp|terminal|solder|circuit)\b/i, url: 'https://northskysupply.com/collections/electrical' },
  { pattern: /\b(hand plane|plane|chisel|mallet|wrench|pliers|screwdriver|hand tool|woodworking|joinery|turning)\b/i, url: 'https://northskysupply.com/collections/hand-tools' },
];

/**
 * Unwraps an Awin cread.php link to its inner `ued` destination URL if already wrapped.
 */
export function unwrapAwinDestination(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\/(?:www\.)?awin1\.com\/cread\.php/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const ued = parsed.searchParams.get('ued');
      if (ued && /^https?:\/\//i.test(ued)) return ued;
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

/**
 * Wraps any verified northskysupply.com destination URL into the official Awin tracking link:
 * https://www.awin1.com/cread.php?awinmid=119387&awinaffid=3178841&ued=<encoded_dest>
 */
export function buildAwinNorthSkyUrl(
  destUrl: string,
  awinAffId?: string | null,
  awinMid?: string | null
): string {
  const cleanDest = unwrapAwinDestination(destUrl) || NORTHSKY_HOME_URL;
  const affId = (awinAffId || '').trim();
  const mid = (awinMid || DEFAULT_NORTHSKY_AWIN_MID).trim() || DEFAULT_NORTHSKY_AWIN_MID;
  if (isPlaceholderAffiliateId(affId)) {
    return cleanDest;
  }
  if (cleanDest === NORTHSKY_HOME_URL || cleanDest === 'https://northskysupply.com') {
    return `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(mid)}&awinaffid=${encodeURIComponent(affId)}`;
  }
  return `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(mid)}&awinaffid=${encodeURIComponent(affId)}&ued=${encodeURIComponent(cleanDest)}`;
}

/**
 * Resolves a product query, title, or existing URL to the best verified NorthSky Supply destination:
 * 1) Existing valid northskysupply.com /products/ or /collections/ URL (preserved verbatim)
 * 2) Exact match against our 15 verified northskysupply.com/products/... items
 * 3) Match against our 12 verified northskysupply.com/collections/... categories
 * 4) Fallback to northskysupply.com/search?type=product&q=...
 */
export function matchNorthSkyDestination(
  queryOrTitle: string,
  existingDestUrl?: string | null
): { destinationUrl: string; matchedItem?: NorthSkyCatalogItem } {
  const candidateDirect = unwrapAwinDestination(
    /^https?:\/\//i.test((queryOrTitle || '').trim()) ? queryOrTitle : existingDestUrl || ''
  );
  if (
    /^https?:\/\/(?:www\.)?northskysupply\.com\/(?:products|collections)\/[a-z0-9_-]+/i.test(
      candidateDirect
    )
  ) {
    const matchedItem = NORTHSKY_CURATED_CATALOG.find((item) => item.productUrl === candidateDirect);
    return { destinationUrl: candidateDirect, matchedItem };
  }

  const hay = (queryOrTitle || '').toLowerCase();

  // Score verified direct products
  let bestProduct: NorthSkyCatalogItem | null = null;
  let bestScore = 0;
  for (const item of NORTHSKY_CURATED_CATALOG) {
    let score = 0;
    if (hay.includes(item.sku.toLowerCase())) score += 100;
    for (const term of item.matchTerms) {
      if (hay.includes(term.toLowerCase())) {
        score += term.includes(' ') ? 14 : 8;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestProduct = item;
    }
  }
  if (bestProduct && bestScore >= 8) {
    return { destinationUrl: bestProduct.productUrl, matchedItem: bestProduct };
  }

  // Match verified collections
  for (const col of NORTHSKY_COLLECTIONS) {
    if (col.pattern.test(hay)) {
      return { destinationUrl: col.url };
    }
  }

  // Fallback to verified NorthSky Shopify product search URL
  const cleanSearch = (queryOrTitle || 'workshop tools')
    .replace(/^https?:\/\/\S+/i, '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return {
    destinationUrl: `https://northskysupply.com/search?type=product&q=${encodeURIComponent(
      cleanSearch || 'workshop tools'
    )}`,
  };
}

/**
 * Decides whether a product/topic belongs on NorthSky Supply (hardware, hand tools, clamps,
 * drill bits, workbenches, measuring/calipers, safety PPE, tape, storage, multimeters/electrical)
 * versus Amazon Associates (books, 3D filaments/printers, epoxy/photopolymer resin, vinyl/sewing,
 * leathercraft, desktop laser engravers, ESP32 sensor kits).
 */
export function isNorthSkyFriendlyQuery(queryOrTitle: string, preferredMerchant?: string): boolean {
  const pref = (preferredMerchant || '').toLowerCase();
  if (pref.includes('northsky') || pref.includes('awin')) return true;

  const text = (queryOrTitle || '').toLowerCase();
  // Explicitly Amazon-better categories (books, 3D printing consumables, craft resins, lasers, leather, boards)
  if (
    /\b(book|hardcover|paperback|handbook|isbn|filament|pla|petg|corexy|3d printer|nozzle|hotend|filament dryer|photopolymer|deep-pour|deep pour|epoxy resin|silicone mold|mica pigment|cricut|vinyl|sewing|quilting|bookbinding|laser engraver|diode laser|co2 laser|lightburn|xtool|leather|veg-tan|arduino|esp32|raspberry pi|breadboard|rubio monocoat|tung oil|hardwax)\b/i.test(
      text
    )
  ) {
    return false;
  }

  // Strong NorthSky Supply hardware/shop categories
  if (
    /\b(workbench|clamp|clamps|c-clamp|bar clamp|chisel|chisels|drill|forstner|brad-point|saw|hacksaw|dovetail|hand plane|plane|router|table saw|caliper|level|measuring|layout|safety|ppe|glasses|tape|adhesive|toolbox|tool box|tool cabinet|rolling cabinet|storage|multimeter|electrical|test instrument|shop tools|workshop|vise|holdfast|hardware|cnc|end mill|metalworking|welder|welding|woodworking|traditional craft)\b/i.test(
      text
    )
  ) {
    return true;
  }

  // Legacy tool merchants default to NorthSky Supply when not explicitly in Amazon-only categories
  if (pref === 'woodcraft' || pref === 'rockler') return true;
  return false;
}

export interface AffiliateCredentialSettings {
  amazonAffiliateTag?: string;
  awinAffiliateId?: string;
  northskyAwinMid?: string;
  bookshopAffiliateId?: string;
  woodcraftAffiliateId?: string;
  rocklerAffiliateId?: string;
  matterhackersAffiliateId?: string;
  impactPartnerId?: string;
}

/**
 * Ensures BenchCraft ONLY links to approved, configured affiliate programs.
 * When only NorthSky Supply (Awin) and Amazon Associates are configured, every
 * unapproved/pending merchant automatically routes to NorthSky Supply or Amazon.
 */
export function resolveActiveAffiliateMerchant(
  preferredMerchant: string,
  queryOrTitle: string,
  settings: AffiliateCredentialSettings,
  isBook = false
): string {
  const norm = (preferredMerchant || '').trim();
  const hasAwin = !isPlaceholderAffiliateId(settings.awinAffiliateId);
  const hasAmazon = !isPlaceholderAffiliateId(settings.amazonAffiliateTag);
  const hasBookshop = !isPlaceholderAffiliateId(settings.bookshopAffiliateId);
  const hasWoodcraft = !isPlaceholderAffiliateId(settings.woodcraftAffiliateId);
  const hasRockler = !isPlaceholderAffiliateId(settings.rocklerAffiliateId);
  const hasMatterHackers = !isPlaceholderAffiliateId(settings.matterhackersAffiliateId);
  const hasImpact = !isPlaceholderAffiliateId(settings.impactPartnerId);

  if (norm === 'NorthSky Supply' && hasAwin) return 'NorthSky Supply';
  if (norm === 'Qidi Tech' && hasAwin) return 'Qidi Tech';
  if (norm === 'Creality US') return 'Creality US';
  if (norm === 'Amazon' && hasAmazon) return 'Amazon';
  if (norm === 'Bookshop.org' && hasBookshop) return 'Bookshop.org';
  if (norm === 'Woodcraft' && hasWoodcraft) return 'Woodcraft';
  if (norm === 'Rockler' && hasRockler) return 'Rockler';
  if (norm === 'MatterHackers' && hasMatterHackers) return 'MatterHackers';
  if ((norm === 'Impact Makers' || norm === 'xTool / Maker Direct') && hasImpact) {
    return 'xTool / Maker Direct';
  }

  // Reroute unapproved/unconfigured merchants strictly to active approved programs
  if (isBook) return hasAmazon ? 'Amazon' : hasAwin ? 'NorthSky Supply' : 'Amazon';
  const lowerQuery = (queryOrTitle || '').toLowerCase();
  if (hasAwin && /\b(qidi|heated chamber|pa-cf|pa12|high-temp 3d)\b/i.test(lowerQuery)) {
    return 'Qidi Tech';
  }
  if (/\b(creality|ender-3|ender 3|k1 max|k2 plus|falcon laser|space pi)\b/i.test(lowerQuery)) {
    return 'Creality US';
  }
  if (/\b(corexy|3d printer)\b/i.test(lowerQuery)) {
    return hasAwin ? 'Qidi Tech' : 'Creality US';
  }
  if (hasAwin && isNorthSkyFriendlyQuery(queryOrTitle, norm)) {
    return 'NorthSky Supply';
  }
  return hasAmazon ? 'Amazon' : hasAwin ? 'NorthSky Supply' : 'Amazon';
}

/**
 * Extracts clean search phrases from a topic's name and focus keywords,
 * avoiding literal quoted multi-subject strings like "Wood & Traditional Craft".
 */
function extractCoreTopicTerms(topicName: string, keywords: string[]): string[] {
  const fromKeywords = keywords
    .map((k) => k.trim())
    .filter((k) => k.length >= 3 && k.length <= 36 && !/[&,]/.test(k));

  const fromName = topicName
    .split(/[&,\/|]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3);

  const combined = [...fromKeywords, ...fromName];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const term of combined) {
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(term);
  }
  return unique;
}

export const CRAFT_RELEVANCE_VERSION = 'craft_relevance_v1';

export const ELECTRONICS_MAKER_DESCRIPTION =
  'Electronics, Robotics & Code built specifically for hands-on makers, woodworkers, crafters, and 3D-printing shops — covering Arduino & ESP32 workshop automation (dust collection blast gates, smart shop sensors), LED & NeoPixel lamps/signs/cosplay props, 3D-printed enclosures & motorized builds, CNC/Klipper firmware, and bench soldering.';

export const ELECTRONICS_MAKER_KEYWORDS = [
  'maker electronics',
  'ESP32 workshop',
  'Arduino craft',
  '3D printed enclosure',
  'LED lamp craft',
  'NeoPixel cosplay',
  'CNC firmware',
  'Klipper',
  'GRBL',
  'stepper motor',
  'servo mechanism',
  'shop automation',
  'dust collection trigger',
  'soldering',
  'DIY PCB',
  'multimeter',
  'wearable electronics',
  'kinetic sculpture',
  'CircuitPython',
  'maker robotics',
];

export function isElectronicsTopic(topicSlugOrName: string): boolean {
  return /\b(electronic|robotics?|mechatronics?|arduino|esp32|microcontroller|code|firmware)\b/i.test(
    topicSlugOrName || ''
  );
}

export function isDigitalFabTopic(topicSlugOrName: string): boolean {
  return /\b(digital[\s-]*fab|3d[\s-]*print|cnc|laser|additive|cad)\b/i.test(topicSlugOrName || '');
}

export function buildSmartNewsQuery(topicName: string, keywords: string[]): string {
  const exclude =
    '-mars -nasa -satellite -orbiter -spacecraft -astronomy -hacker -breach -cyber -malware -merger -acquisition -billion -equity -stock -lawsuit -earnings -crime -arrest -apple -ipad -iphone';

  if (isElectronicsTopic(topicName)) {
    return `("Arduino" OR "ESP32" OR "3D printed electronics" OR "CNC controller" OR "LED craft" OR "wearable electronics") (woodworking OR "3d printing" OR workshop OR makerspace OR crafting OR cosplay OR enclosure) ${exclude}`;
  }
  if (isDigitalFabTopic(topicName)) {
    return `("3d printing" OR filament OR "laser engraver" OR "CNC router" OR CoreXY) (workshop OR makerspace OR woodworking OR crafting OR DIY OR prototype) ${exclude}`;
  }

  const terms = extractCoreTopicTerms(topicName, keywords).slice(0, 4);
  if (terms.length === 0) {
    return `${topicName.replace(/[&,]/g, ' ').trim()} makerspace workshop tools ${exclude}`;
  }
  const orClause = terms.map((t) => (t.includes(' ') ? `"${t}"` : t)).join(' OR ');
  return `(${orClause}) (makerspace OR woodworking OR "3d printing" OR workshop OR tools OR DIY) ${exclude}`;
}

const NOISY_NEWS_PUBLISHERS = [
  'pei private equity',
  "mealey's",
  'los alamos reporter',
  'south oc beaches',
  'patch',
  'car and driver',
  'capeandislands',
  'streetinsider',
  'seeking alpha',
  'benzinga',
  'pr newswire',
  'globenewswire',
  'business wire',
  'security.com',
  'bleepingcomputer',
  'the hacker news',
  'manufacturing dive',
  'nature',
  'space.com',
  'nasa',
  'geeky gadgets',
];

const GLOBAL_OFF_TOPIC_RE =
  /\b(mars\s+(odyssey|rover|mission|orbiter|lander)|orbiter\s+mission|perseverance\s+(rover|returns)|moon\s+base|fictional\s+moon|heinlein|nasa\s+(mission|probe|telescope|satellite|launch)|spacex|starlink|exoplanet|asteroid|spacecraft|space\s+station|satellite\s+(launch|orbit|mission|constellation)|satellites?\s+on\s+mars|james\s+webb|voyager\s+[12]|rocket\s+launch|lunar\s+(lander|orbit|mission)|interstellar|black\s+hole|dark\s+matter|quantum\s+(computing|supremacy|entanglement)|particle\s+collider|time\s+reflection\s+at\s+optical|optical\s+frequencies|iran-linked|north\s+korea|chinese\s+hackers|russian\s+hackers|seedworm|ransomware|spying\s+campaign|cyberattack|cyber\s+attack|data\s+breach|breached|trojan\s+power\s+strip|zero-day|phishing|malware|botnet|pentagon|missile|fighter\s+jet|avionics|private\s+equity|ipo|quarterly\s+earnings|stock\s+price|lawsuit|indicted|arrested|murder|sentenced|plead\s+scienter|investor\s+failed|acquires|acquisition|to\s+pay\s+\$\d|merger\s+with|city\s+council|school\s+board|real\s+estate\s+market|mortgage\s+rate|car\s+review|suv|sedan|apple\s+reportedly|macos\s+on\s+ipads|iphone\s+\d|holiday\s+shipping|shipping\s+deadlines|deadlines\s+approaching|stormwater\s+infrastructure|relocates\s+.*fish|central\s+park\s+conservancy|indian\s+tutors|latity-\d+|magical\s+misinformation|portable\s+tv|ssb\s+transceiver|polar\s+modulation|dma\s+data\s+requests|silk\s+moth\s+antenna|microinductors\s+for\s+radio|on-chip\s+3d\s+printing|kim-1\s+restore|nakama\s+to\s+omuni|forgescm|movies\s+.*wishes\s+he\s+could\s+see|why\s+hereford\s+in\s+england)\b/i;

const ELECTRONICS_NON_CRAFT_RE =
  /\b(datacenter|data\s+center|enterprise\s+ai|llm\s+training|wall\s+street|semiconductor\s+stocks|chipmaker|tsmc|nvidia\s+stock|smartphone|tablet|ipad|macos|windows\s+11|cybersecurity|espionage|cryptocurrency|bitcoin|blockchain|retro\s+computer|vintage\s+tv|1978\s+sears|ham\s+radio|amateur\s+radio|rf\s+transceiver|radio\s+frequency|satellites?|orbiter|mars|lunar|astronomy|space\s+mission|substation|power\s+grid|shipping\s+deadline|store\s+holiday|funny|prank|meme|comedy|vpn|stream\s+archive)\b/i;

const ELECTRONICS_CRAFT_SIGNAL_RE =
  /\b(3d\s*print(?:ed|ing|ers?)?|enclosures?|wood(?:work|working|shop)?|cnc|lasers?(?:\s+cut|\s+engrav)?|craft(?:ing|ers?|s)?|workshops?|workbenches?|shop\s+(?:automation|tools?|sensors?|dust|jigs?)|dust\s+collect\w*|blast\s+gates?|planers?|routers?|table\s+saws?|lathes?|resin|epoxy|cosplay|wearables?|e-?textiles?|sewing|embroid\w*|led\s*(?:matrix|strips?|signs?|lamps?|clocks?|cubes?|lights?|diffusers?|props?)|neopixels?|pixel\s+clocks?|animatronics?|kinetic|automata|plotters?|pen\s+plotters?|drawing\s+robots?|steppers?|servos?|motorized|actuators?|soldering|solder|crimp(?:ing)?|jst|dupont|breadboards?|multimeters?|print(?:ing|ed)?\s+pcbs?|diy\s+pcbs?|home\s+pcbs?|custom\s+pcbs?|pcbs?\s+mill\w*|circuitpython|arduino|esp32|raspberry\s+pi|klipper|marlin|grbl|fluidnc|lightburn|filaments?|hotends?|extruders?|nozzles?|jigs?|fixtures?|maker\s+projects?|diy\s+electronics|hardware\s+projects?|bench\s+tools?|power\s+suppl(?:y|ies)|rotary\s+encoders?|limit\s+switch(?:es)?|test\s+electronics|robotics?\s+builds?|robot\s+arms?|making|makerspaces?)\b/i;

const DIGITAL_FAB_SIGNAL_RE =
  /\b(3d\s*print(?:ed|ing|ers?)?|filaments?|pla|petg|abs|asa|tpu|resins?|sla|fdm|corexy|bambu|prusa|qidi|creality|voron|klipper|nozzles?|extruders?|slicers?|cad|openscad|fusion\s*360|cnc|spindles?|end\s+mills?|routers?|lasers?|lightburn|engravers?|engrav\w*|vevor|xtool|vinyl|plotters?|milling|cam\b|printables?|formnext|additive|plywood|aluminum|acrylic|wood(?:work\w*)?|ornaments?|box\s+generators?|homelab\s+racks?|planers?|spoilboards?|dust-ports?|makers?|builds?|crafts?)\b/i;

export function isOffTopicForBenchCraft(
  item: {
    title: string;
    summary?: string | null;
    publisher?: string | null;
    contentType?: string | null;
  },
  topic?: { slug?: string; name?: string } | null
): boolean {
  const pubLower = (item.publisher || '').toLowerCase().trim();
  // Never filter out BenchCraft's own curated editorial guides
  if (pubLower === 'benchcraft editorial') return false;

  const title = (item.title || '').trim();
  const summary = (item.summary || '').trim();
  const combined = `${title} ${summary}`;

  if (NOISY_NEWS_PUBLISHERS.some((p) => pubLower.includes(p))) return true;
  if (GLOBAL_OFF_TOPIC_RE.test(title) || GLOBAL_OFF_TOPIC_RE.test(summary)) return true;

  const topicKey = `${topic?.slug || ''} ${topic?.name || ''}`;
  if (isElectronicsTopic(topicKey)) {
    if (ELECTRONICS_NON_CRAFT_RE.test(title)) return true;
    // Books & handcrafted tutorials still require a real maker/workshop/craft electronics signal
    if (!ELECTRONICS_CRAFT_SIGNAL_RE.test(combined)) return true;
  } else if (isDigitalFabTopic(topicKey)) {
    if (!DIGITAL_FAB_SIGNAL_RE.test(combined)) return true;
  }

  return false;
}

export function isNoisyOffTopicNewsItem(title: string, publisher: string): boolean {
  return isOffTopicForBenchCraft({ title, publisher, contentType: 'news' });
}

export function hasUnfilteredGeneralistFeed(
  feeds: Array<{ name: string; url: string }>
): boolean {
  return feeds.some((f) =>
    /^https?:\/\/(?:www\.)?hackaday\.com\/(?:blog\/)?feed\/?$/i.test(f.url.trim()) ||
    /^https?:\/\/blog\.adafruit\.com\/feed\/?$/i.test(f.url.trim()) ||
    /all3dp\.com|core77\.com|makezine\.com\/category\//i.test(f.url)
  );
}

/**
 * Verified HTTP-200 high-traffic makerspace YouTube channels (100% distinct from community Spotlight channels)
 * used to supply fresh high-traffic maker videos on the front page and topic feeds.
 */
export function pickDefaultHighTrafficYouTubeChannels(
  topicName: string,
  keywords: string[]
): Array<{ name: string; channelId: string }> {
  const nameLower = (topicName || '').toLowerCase();
  const haystack = `${nameLower} ${keywords.join(' ')}`.toLowerCase();
  const channels: Array<{ name: string; channelId: string }> = [];
  const add = (name: string, channelId: string) => {
    if (!channels.some((c) => c.channelId === channelId)) channels.push({ name, channelId });
  };

  if (isElectronicsTopic(nameLower)) {
    add('Stuff Made Here', 'UCj1VqrHhDte54oLgPG4xpuQ');
    add('Teaching Tech', 'UCbgBDBrwsikmtoLqtpc59Bw');
    add('GreatScott!', 'UC6mIxFTvXkWQVEHPsEdflzQ');
    add('Simone Giertz', 'UC3KEoMzNz8eYnwBC34RaKCQ');
    return channels.slice(0, 4);
  }
  if (isDigitalFabTopic(nameLower)) {
    add("Maker's Muse", 'UCxQbYGpbdrh-b2ND-AfIybg');
    add('3D Printing Nerd', 'UC_7aK9PpYTqt08ERh1MewlQ');
    add('Teaching Tech', 'UCbgBDBrwsikmtoLqtpc59Bw');
    add('CNC Kitchen', 'UCiczXOhGpvoQGhOL16EZiTg');
    return channels.slice(0, 4);
  }
  if (/wood|joinery|carving|turning|lathe|furniture|hand tool|cabinet|traditional craft/.test(nameLower)) {
    add("Adam Savage's Tested", 'UCiDJtJKMICpb9B1qf7qjEOA');
    add('Rex Krueger', 'UCj4SLNED1DiNPHComZTCbzw');
    add('Paul Sellers', 'UCc3EpWncNq5QL0QhwUNQb7w');
    add('Steve Ramsey - WWMM', 'UCBB7sYb14uBtk8UqSQYc9-w');
    return channels.slice(0, 4);
  }
  if (/textile|sewing|quilt|embroid|resin|epoxy|casting|mold|cosplay|miniature|mixed media|craft/.test(nameLower)) {
    add('Make: Magazine', 'UChtY6O8Ahw2cz05PS2GhUbg');
    add('Simone Giertz', 'UC3KEoMzNz8eYnwBC34RaKCQ');
    return channels.slice(0, 4);
  }
  if (/workshop|finishing|business|jig|dust|sharpening|restoration|upcycling|shop/.test(nameLower)) {
    add('Stumpy Nubs', 'UCstwpLSByklww1YojZN-KiQ');
    add('The Wood Whisperer', 'UCKp44bWWZIiOPShPN_ytShw');
    return channels.slice(0, 4);
  }

  // Fallback for custom user-created topics based on full keyword haystack
  if (/electronic|robot|arduino|esp32|raspberry|pcb|solder|circuit|code|firmware|iot/.test(haystack)) {
    add('Stuff Made Here', 'UCj1VqrHhDte54oLgPG4xpuQ');
    add('Teaching Tech', 'UCbgBDBrwsikmtoLqtpc59Bw');
    add('GreatScott!', 'UC6mIxFTvXkWQVEHPsEdflzQ');
  }
  if (/3d print|digital fab|cnc|laser|cad|filament|additive|router|slicer/.test(haystack)) {
    add("Maker's Muse", 'UCxQbYGpbdrh-b2ND-AfIybg');
    add('CNC Kitchen', 'UCiczXOhGpvoQGhOL16EZiTg');
  }
  if (/wood|joinery|carving|turning|lathe|furniture|hand tool|cabinet|traditional craft/.test(haystack)) {
    add("Adam Savage's Tested", 'UCiDJtJKMICpb9B1qf7qjEOA');
    add('Rex Krueger', 'UCj4SLNED1DiNPHComZTCbzw');
  }

  if (channels.length === 0) {
    add("Adam Savage's Tested", 'UCiDJtJKMICpb9B1qf7qjEOA');
    add('Make: Magazine', 'UChtY6O8Ahw2cz05PS2GhUbg');
  }
  return channels.slice(0, 4);
}

export function buildSmartBookQuery(topicName: string, keywords: string[]): string {
  if (isElectronicsTopic(topicName)) {
    return 'Arduino ESP32 maker electronics workshop projects crafting';
  }
  if (isDigitalFabTopic(topicName)) {
    return '3D printing CNC laser cutting workshop handbook';
  }
  const terms = extractCoreTopicTerms(topicName, keywords).slice(0, 2);
  if (terms.length === 0) {
    return `${topicName.replace(/[&,]/g, ' ').trim()} craft handbook`;
  }
  return `${terms.join(' ')} craft handbook`;
}

export function isLegacyBrokenQuery(query: string, topicName: string): boolean {
  const q = (query || '').trim();
  if (!q) return true;
  if (/[&,]/.test(topicName) && q.includes(topicName)) return true;
  if (/^"[^"]*[&,][^"]*"/.test(q)) return true;
  if (q.includes('craft workshop handbook guide') && /[&,]/.test(topicName)) return true;
  return false;
}

export function pickDefaultMagazineFeeds(
  topicName: string,
  keywords: string[]
): Array<{ name: string; url: string }> {
  const nameLower = (topicName || '').toLowerCase();
  const haystack = `${nameLower} ${keywords.join(' ')}`.toLowerCase();
  const feeds: Array<{ name: string; url: string }> = [];
  const add = (name: string, url: string) => {
    if (!feeds.some((f) => f.url === url)) feeds.push({ name, url });
  };

  if (isElectronicsTopic(nameLower)) {
    add('Hackaday LED & Craft Builds', 'https://hackaday.com/category/led-hacks/feed/');
    add('Hackaday Shop Tool Hacks', 'https://hackaday.com/category/tool-hacks/feed/');
    add('Adafruit 3D Printing & Enclosures', 'https://blog.adafruit.com/category/3d-printing/feed/');
    return feeds.slice(0, 3);
  }
  if (isDigitalFabTopic(nameLower)) {
    add('Prusa 3D Blog', 'https://blog.prusa3d.com/feed/');
    add('Hackaday 3D Printing', 'https://hackaday.com/category/3d-printer-hacks/feed/');
    add('Hackaday CNC & Shop Hacks', 'https://hackaday.com/category/cnc-hacks/feed/');
    return feeds.slice(0, 3);
  }
  if (/wood|joinery|carving|turning|lathe|furniture|hand tool|cabinet|leather|blacksmith|forging|traditional craft/.test(nameLower)) {
    add('Fine Woodworking', 'https://www.finewoodworking.com/feed');
    add('Popular Woodworking', 'https://www.popularwoodworking.com/feed/');
    add('Lost Art Press', 'https://blog.lostartpress.com/feed/');
    return feeds.slice(0, 3);
  }
  if (/textile|sewing|quilt|embroid|resin|epoxy|casting|mold|cosplay|miniature|jewelry|bookbinding|mixed media|craft/.test(nameLower)) {
    add('Make: Magazine', 'https://makezine.com/feed/');
    add('Adafruit Wearables & Craft', 'https://blog.adafruit.com/category/wearables/feed/');
    return feeds.slice(0, 3);
  }
  if (/workshop|finishing|business|jig|dust|sharpening|restoration|upcycling|shop/.test(nameLower)) {
    add('Fine Woodworking', 'https://www.finewoodworking.com/feed');
    add('Popular Woodworking', 'https://www.popularwoodworking.com/feed/');
    add('Make: Magazine', 'https://makezine.com/feed/');
    return feeds.slice(0, 3);
  }

  // Fallback for custom user-created topics
  if (/3d print|digital fab|cnc|laser|cad|filament|additive|router|slicer/.test(haystack)) {
    add('Prusa 3D Blog', 'https://blog.prusa3d.com/feed/');
    add('Hackaday 3D Printing', 'https://hackaday.com/category/3d-printer-hacks/feed/');
  }
  if (/electronic|robot|arduino|esp32|raspberry|pcb|solder|circuit|code|firmware|iot/.test(haystack)) {
    add('Hackaday LED & Craft Builds', 'https://hackaday.com/category/led-hacks/feed/');
    add('Hackaday Shop Tool Hacks', 'https://hackaday.com/category/tool-hacks/feed/');
  }
  if (feeds.length === 0) {
    add('Make: Magazine', 'https://makezine.com/feed/');
  }
  return feeds.slice(0, 3);
}

export interface TopicTarget {
  id: number;
  slug: string;
  name: string;
  keywords: string[];
}

const SLUG_TO_CONCEPT_HINTS: Record<string, string[]> = {
  woodworking: ['woodworking', 'wood', 'joinery', 'furniture', 'hand tools', 'traditional craft'],
  '3d-printing': ['3d printing', 'digital fabrication', 'fdm', 'resin printing', 'additive', 'cad'],
  'cnc-laser': ['cnc', 'laser', 'digital fabrication', 'router', 'cam', 'vector'],
  crafting: ['crafting', 'resin', 'epoxy', 'casting', 'mold', 'textiles', 'mixed media', 'bookbinding'],
  electronics: ['electronics', 'robotics', 'arduino', 'esp32', 'soldering', 'code', 'circuit'],
  'metal-leather': ['metalworking', 'leathercraft', 'forging', 'blacksmithing', 'welding', 'traditional craft'],
  'workshop-finishing-business': ['workshop', 'finishing', 'storage', 'cabinet', 'level', 'bench', 'business'],
};

/**
 * Resolves the best active Topic for an editorial article, affiliate offer, or ad campaign —
 * even when the site owner renames or replaces the original starter topics.
 */
export function resolveBestTopicForItem<T extends TopicTarget>(
  item: {
    topicSlug?: string | null;
    title?: string;
    summary?: string;
    keywords?: string[];
  },
  topics: T[]
): T | null {
  if (topics.length === 0) return null;

  // 1. Exact slug match always wins
  if (item.topicSlug) {
    const exact = topics.find((t) => t.slug === item.topicSlug);
    if (exact) return exact;
  }

  const hintTerms = item.topicSlug ? SLUG_TO_CONCEPT_HINTS[item.topicSlug] || [] : [];
  const itemText = `${item.title || ''} ${item.summary || ''} ${(item.keywords || []).join(' ')} ${hintTerms.join(' ')}`.toLowerCase();

  let best: T | null = null;
  let bestScore = -1;

  for (const topic of topics) {
    let score = 0;
    const topicSlugLower = topic.slug.toLowerCase();
    const topicNameLower = topic.name.toLowerCase();

    for (const kw of topic.keywords) {
      const clean = kw.toLowerCase().trim();
      if (clean.length >= 3 && itemText.includes(clean)) {
        score += clean.includes(' ') ? 5 : 3;
      }
    }

    const nameTokens = `${topicNameLower} ${topicSlugLower.replace(/-/g, ' ')}`
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !['and', 'the', 'for', 'with'].includes(w));
    for (const tok of nameTokens) {
      if (itemText.includes(tok)) score += 4;
    }

    if (
      /workshop|finishing|business/.test(topicSlugLower) &&
      /\b(finish|finishes|oil vs|polyurethane|lacquer|dust collection|sharpen|sharpening|scary sharp|workbench|jig|jigs|shop layout|restoration|calibration|workshop|tool cabinet|tool box|rolling|level)\b/i.test(
        itemText
      )
    ) {
      score += 24;
    }

    if (score > bestScore) {
      bestScore = score;
      best = topic;
    }
  }

  return bestScore > 0 ? best : topics[0];
}
