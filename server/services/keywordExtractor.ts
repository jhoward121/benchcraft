import type { DetectedEntity } from '../types.js';

interface TaxonomyEntry {
  term: string;
  aliases: string[];
  category: DetectedEntity['category'];
  searchQuery: string;
  suggestedMerchant: string;
  estimatedPrice: string;
  avgOrderValue: number;
  commissionRate: number;
}

const MAKERSPACE_TAXONOMY: TaxonomyEntry[] = [
  // Woodworking & Workshop Hardware (NorthSky Supply via Awin)
  {
    term: '48" × 24" Adjustable Workbench with Pegboard & Storage',
    aliases: ['workbench', 'roubo', 'vise', 'holdfast', 'bench dog', 'french cleat', 'shop layout', 'bench'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/products/nss0011076',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$199.95',
    avgOrderValue: 199.95,
    commissionRate: 0.06,
  },
  {
    term: '12" Heavy-Duty Bar Clamp (600 lb) & 3-Pc C-Clamp Set',
    aliases: ['clamp', 'clamps', 'glue-up', 'wood glue', 'panel glue', 'cutting board', 'butcher block'],
    category: 'supply',
    searchQuery: 'https://northskysupply.com/products/ae8346051',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$9.95',
    avgOrderValue: 48,
    commissionRate: 0.06,
  },
  {
    term: '10-Piece Brad-Point & Precision Forstner Wood Drill Bits',
    aliases: ['drill', 'drill bit', 'brad-point', 'forstner', 'dowel', 'hinge', 'drill press', 'boring'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/products/ae8091382',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$24.95',
    avgOrderValue: 42,
    commissionRate: 0.06,
  },
  {
    term: 'Hand Saws & Precision Joinery Blades',
    aliases: ['dovetail', 'dovetails', 'joinery', 'hand-cut joinery', 'box joint', 'hacksaw', 'hand saw'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/collections/hand-tools-hand-saws-blades',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$15.99',
    avgOrderValue: 54,
    commissionRate: 0.06,
  },
  {
    term: 'Workshop Hand Tools & Planes Collection',
    aliases: ['hand plane', 'block plane', 'jack plane', 'smoothing plane', 'planing', 'hand tool'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/collections/hand-tools',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$39.95',
    avgOrderValue: 75,
    commissionRate: 0.06,
  },
  {
    term: 'Japanese Pull Saw (Ryoba / Dozuki)',
    aliases: ['pull saw', 'ryoba', 'dozuki', 'japanese saw', 'flush trim saw'],
    category: 'tool',
    searchQuery: 'suizan japanese ryoba pull saw woodworking',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 52,
    commissionRate: 0.05,
  },
  {
    term: 'Power Tool Accessories & Router Cutting Bits',
    aliases: ['router', 'router table', 'chamfer', 'dado', 'rabbet', 'flush trim', 'template routing'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/collections/power-tool-accessories',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$29.95',
    avgOrderValue: 85,
    commissionRate: 0.06,
  },
  {
    term: '9" Torpedo & 24" I-Beam Aluminum Levels & Machine Alignment',
    aliases: ['table saw', 'crosscut sled', 'miter gauge', 'rip cut', 'sawstop', 'cabinet saw', 'level', 'calibration'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/products/80000072',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$23.66',
    avgOrderValue: 64,
    commissionRate: 0.06,
  },
  {
    term: '3-Piece Chisel Bit Set & Bench Carving Tools',
    aliases: ['chisel', 'chisels', 'mortise', 'tenon', 'sharpening', 'whetstone', 'honing'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/products/ae8055320',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$21.95',
    avgOrderValue: 58,
    commissionRate: 0.06,
  },
  {
    term: 'Hardwood Finish Oil & Rubio Monocoat',
    aliases: ['finish', 'finishing', 'walnut', 'oak', 'maple', 'cherry', 'rubio', 'tung oil', 'shellac', 'lacquer', 'polyurethane'],
    category: 'material',
    searchQuery: 'rubio monocoat oil plus 2c wood finish',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 64,
    commissionRate: 0.05,
  },
  {
    term: 'Woodturning Lathe Chisel Kit',
    aliases: ['lathe', 'woodturning', 'bowl turning', 'spindle turning', 'gouge', 'turning'],
    category: 'tool',
    searchQuery: 'carbide woodturning lathe chisel set bowl gouge',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 138,
    commissionRate: 0.05,
  },
  {
    term: '7-Drawer Rolling Tool Cabinet & Steel Tool Storage',
    aliases: ['tool cabinet', 'rolling cabinet', 'tool storage', 'shop storage', 'tool box', 'toolbox', 'organizer'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/products/nss0007345',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$349.95',
    avgOrderValue: 220,
    commissionRate: 0.06,
  },
  {
    term: 'Anti-Scratch / Anti-Fog Shop Safety Glasses (PPE)',
    aliases: ['safety', 'ppe', 'dust collection', 'eye protection', 'respirator', 'dust'],
    category: 'supply',
    searchQuery: 'https://northskysupply.com/products/ae8721859',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$6.95',
    avgOrderValue: 28,
    commissionRate: 0.06,
  },
  {
    term: '6-Pack Painter’s Tape & Workshop Adhesives',
    aliases: ['painters tape', 'masking tape', 'duct tape', 'tape', 'workholding', 'adhesive'],
    category: 'supply',
    searchQuery: 'https://northskysupply.com/products/nss0007746',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$13.95',
    avgOrderValue: 24,
    commissionRate: 0.06,
  },

  // 3D Printing (Amazon Associates + NorthSky Calipers)
  {
    term: 'High-Speed Matte PLA & PETG Filament Bundle',
    aliases: ['pla', 'petg', 'filament', 'spool', 'multicolor', 'ams', 'silk pla', 'matte pla', '3d print', '3d printing'],
    category: 'material',
    searchQuery: 'polymaker high speed matte pla petg 1.75mm filament bundle',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 78,
    commissionRate: 0.05,
  },
  {
    term: 'CoreXY High-Speed 3D Printer & Enclosure',
    aliases: ['bambu', 'prusa', 'corexy', 'voron', 'ender', 'klipper', 'input shaping', 'extruder', '3d printer'],
    category: 'brand',
    searchQuery: 'corexy high speed 3d printer enclosure multi-color',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 620,
    commissionRate: 0.04,
  },
  {
    term: 'Hardened Steel Nozzles & Ceramic Hotend',
    aliases: ['nozzle', 'hotend', 'carbon fiber', 'pa-cf', 'nylon', 'abrasive', 'clog', 'flow rate'],
    category: 'tool',
    searchQuery: 'hardened steel 0.4mm 0.6mm 3d printer nozzle kit',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 42,
    commissionRate: 0.05,
  },
  {
    term: 'Active Filament Dryer Box & Desiccant',
    aliases: ['filament dryer', 'moisture', 'stringing', 'tpu', 'nylon', 'dehydrator', 'dry box'],
    category: 'supply',
    searchQuery: 'dual spool 3d printer filament dryer box',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 68,
    commissionRate: 0.05,
  },
  {
    term: '8K Photopolymer Resin & Wash/Cure Station',
    aliases: ['resin', 'sla', 'msla', 'miniature', 'miniatures', 'uv cure', 'wash and cure', 'elegoo', 'anycubic'],
    category: 'material',
    searchQuery: '8k photopolymer 3d printer resin wash cure station',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 160,
    commissionRate: 0.05,
  },
  {
    term: '6" / 150 mm Precision Digital Calipers',
    aliases: ['cad', 'tolerance', 'caliper', 'calipers', 'fusion 360', 'parametric', 'heat-set', 'threaded insert', 'functional print', 'enclosure'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/products/ae8242806',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$59.95',
    avgOrderValue: 59.95,
    commissionRate: 0.06,
  },

  // Crafting & DIY (Amazon Associates)
  {
    term: 'Smart Cutting Machine & Vinyl Starter Pack',
    aliases: ['cricut', 'silhouette', 'vinyl', 'htv', 'sticker', 'die cut', 'sublimation', 'craft cutter'],
    category: 'tool',
    searchQuery: 'smart vinyl cutting machine craft starter bundle',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 249,
    commissionRate: 0.05,
  },
  {
    term: 'Crystal Clear Deep-Pour Epoxy Resin Kit',
    aliases: ['epoxy', 'river table', 'resin casting', 'silicone mold', 'mica pigment', 'casting resin'],
    category: 'material',
    searchQuery: 'crystal clear deep pour epoxy resin mica pigment kit',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 72,
    commissionRate: 0.05,
  },
  {
    term: 'Precision Self-Healing Cutting Mat & Rotary Set',
    aliases: ['sewing', 'quilting', 'embroidery', 'fabric', 'papercraft', 'bookbinding', 'origami', 'crafting', 'craft'],
    category: 'supply',
    searchQuery: 'olfa self healing cutting mat rotary cutter precision craft knives',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 48,
    commissionRate: 0.05,
  },

  // CNC & Laser Cutting
  {
    term: 'Desktop Diode / CO2 Laser Engraver & Air Assist',
    aliases: ['laser', 'laser cutter', 'laser engraving', 'lightburn', 'xtool', 'glowforge', 'diode laser', 'co2 laser', 'plywood engraving'],
    category: 'tool',
    searchQuery: 'diode laser engraver air assist honeycomb bed',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 640,
    commissionRate: 0.04,
  },
  {
    term: 'CNC Drilling, End Mill & Power Tool Accessories',
    aliases: ['cnc', 'shapeoko', 'onefinity', 'x-carve', 'spindle', 'v-carve', 'end mill', 'cam', 'gcode', 'g-code', 'spoilboard'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/collections/power-tool-accessories',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$34.95',
    avgOrderValue: 95,
    commissionRate: 0.06,
  },
  {
    term: 'Baltic Birch Laser-Grade Plywood Pack',
    aliases: ['baltic birch', 'plywood', 'basswood', 'acrylic sheet', 'mdf', 'sheet goods'],
    category: 'material',
    searchQuery: 'baltic birch 3mm laser cutting plywood sheets pack',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 55,
    commissionRate: 0.05,
  },

  // Electronics & Robotics
  {
    term: 'CAT III 1000V Digital Multimeter & Test Instruments',
    aliases: ['multimeter', 'voltage', 'continuity', 'electrical', 'wiring', 'circuit', 'pcb'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/products/ae8267588',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$44.95',
    avgOrderValue: 44.95,
    commissionRate: 0.06,
  },
  {
    term: 'Temperature-Controlled Soldering Station',
    aliases: ['soldering', 'solder', 'esp32', 'arduino', 'raspberry pi', 'microcontroller', 'electronics', 'robotics'],
    category: 'tool',
    searchQuery: 'hakko pinecil digital soldering iron station flux kit',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 85,
    commissionRate: 0.05,
  },
  {
    term: 'ESP32 / Arduino Maker Sensor & Breadboard Kit',
    aliases: ['esp32', 'arduino', 'sensor', 'iot', 'home automation', 'servo', 'stepper', 'led', 'ws2812', 'neopixel'],
    category: 'supply',
    searchQuery: 'esp32 s3 maker starter kit sensors breadboard oled',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 54,
    commissionRate: 0.05,
  },

  // Leathercraft & Metalworking
  {
    term: 'Veg-Tan Leatherworking Tool & Stitching Kit',
    aliases: ['leather', 'leathercraft', 'veg-tan', 'saddle stitch', 'pricking iron', 'edge beveler', 'wallet'],
    category: 'tool',
    searchQuery: 'vegetable tanned leathercraft stitching chisel beveler tool kit',
    suggestedMerchant: 'Amazon',
    estimatedPrice: 'Live Price on Amazon',
    avgOrderValue: 74,
    commissionRate: 0.05,
  },
  {
    term: '3-Piece Heavy-Duty C-Clamp & Metal Hacksaw Fabrication Kit',
    aliases: ['welding', 'mig', 'tig', 'blacksmith', 'forge', 'metalworking', 'steel', 'aluminum', 'grinder', 'knife making', 'damascus'],
    category: 'tool',
    searchQuery: 'https://northskysupply.com/products/80000013',
    suggestedMerchant: 'NorthSky Supply',
    estimatedPrice: '$26.46',
    avgOrderValue: 68,
    commissionRate: 0.06,
  },
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'your', 'into', 'how',
  'what', 'why', 'when', 'where', 'make', 'making', 'build', 'building', 'guide',
  'best', 'tips', 'tricks', 'review', 'complete', 'ultimate', 'beginner', 'beginners',
  'project', 'projects', 'video', 'article', 'book', 'magazine', 'edition', 'part',
  'using', 'about', 'more', 'most', 'step', 'steps', 'easy', 'simple', 'new', 'you',
  'are', 'was', 'were', 'will', 'can', 'our', 'their', 'they', 'have', 'has', 'had',
  'all', 'out', 'not', 'but', 'one', 'two', 'three', 'top', 'first', 'every', 'home',
]);

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function truncateWordSafe(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced).replace(/[,:;–—-]+$/, '').trim();
}

export function extractKeywordsAndEntities(input: {
  title: string;
  summary: string;
  excerpt?: string | null;
  topicName: string;
  topicKeywords?: string[];
  contentType?: string;
  isbn?: string | null;
  author?: string;
}): { keywords: string[]; entities: DetectedEntity[] } {
  const fullText = `${input.title} ${input.summary} ${input.excerpt || ''}`.toLowerCase();
  const keywordSet = new Set<string>();
  const entities: DetectedEntity[] = [];
  const seenEntityTerms = new Set<string>();

  // 1. Add topic base keywords that appear or relate
  const topicSlugWords = input.topicName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  for (const w of topicSlugWords) keywordSet.add(w);

  for (const kw of input.topicKeywords || []) {
    const clean = kw.toLowerCase().trim();
    if (clean && fullText.includes(clean)) {
      keywordSet.add(clean);
    }
  }

  // 2. Match makerspace taxonomy tools/materials/brands
  for (const entry of MAKERSPACE_TAXONOMY) {
    let matchedAlias: string | null = null;
    for (const alias of entry.aliases) {
      if (fullText.includes(alias)) {
        matchedAlias = alias;
        keywordSet.add(alias);
      }
    }
    if (matchedAlias && !seenEntityTerms.has(entry.term)) {
      seenEntityTerms.add(entry.term);
      entities.push({
        term: entry.term,
        category: entry.category,
        searchQuery: entry.searchQuery,
        suggestedMerchant: entry.suggestedMerchant,
        estimatedPrice: entry.estimatedPrice,
        avgOrderValue: entry.avgOrderValue,
        commissionRate: entry.commissionRate,
      });
    }
  }

  // 3. If it's a book, mint a direct Book entity (ISBN or title-based) via Amazon Associates
  if (input.contentType === 'book') {
    const bookTerm = `${truncateWordSafe(input.title, 54)} (Print / Hardcover)`;
    entities.unshift({
      term: bookTerm,
      category: 'book',
      searchQuery: input.isbn
        ? input.isbn
        : `${input.title} ${input.author || ''} book`.trim(),
      suggestedMerchant: 'Amazon',
      estimatedPrice: 'Live Price on Amazon',
      avgOrderValue: 32,
      commissionRate: 0.045,
    });
    keywordSet.add('book');
    keywordSet.add('maker library');
  }

  // 4. Token frequency extraction for general / custom topics (e.g. "pottery", "stained glass")
  const tokens = fullText
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));

  const counts = new Map<string, number>();
  for (const t of tokens) {
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  const topTokens = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([t]) => t);

  for (const t of topTokens) keywordSet.add(t);

  // 5. Fallback dynamic supply entity for custom topics with zero predefined taxonomy hits
  if (entities.length === 0) {
    const focusPhrase = topTokens.slice(0, 2).join(' ') || input.topicName.toLowerCase();
    entities.push({
      term: `${input.topicName} Essential Starter & Supply Kit`,
      category: 'supply',
      searchQuery: `${input.topicName} ${focusPhrase} tools supplies kit`.trim(),
      suggestedMerchant: 'Amazon',
      estimatedPrice: 'Live Price on Amazon',
      avgOrderValue: 56,
      commissionRate: 0.05,
    });
  }

  return {
    keywords: [...keywordSet].slice(0, 14),
    entities: entities.slice(0, 3),
  };
}
