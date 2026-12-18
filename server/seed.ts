import { db, getSettings } from './db.js';
import { EDITORIAL_ARTICLES } from './data/editorialArticles.js';
import { extractKeywordsAndEntities } from './services/keywordExtractor.js';
import {
  ensureNorthSkyAndAmazonMigration,
  runAutoAffiliateCreation,
} from './services/affiliateEngine.js';
import { recomputeContextualMatches } from './services/adManager.js';
import { resolveBestTopicForItem } from './services/topicSmartUtils.js';
import type { ContentType } from './types.js';

interface SeedTopic {
  slug: string;
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  keywords: string[];
  youtubeChannels: Array<{ name: string; channelId: string }>;
  magazineFeeds: Array<{ name: string; url: string }>;
  newsQuery: string;
  bookQuery: string;
}

const SEED_TOPICS: SeedTopic[] = [
  {
    slug: 'woodworking',
    name: 'Woodworking',
    description: 'Hand-tool joinery, fine furniture, shop jigs, woodturning, and hardwood finishing.',
    icon: 'Hammer',
    accentColor: '#B45309',
    keywords: ['woodworking', 'dovetail', 'joinery', 'hand plane', 'router', 'table saw', 'walnut', 'oak', 'workbench', 'chisel', 'finish'],
    youtubeChannels: [
      { name: 'Rex Krueger', channelId: 'UCj4SLNED1DiNPHComZTCbzw' },
      { name: 'Paul Sellers', channelId: 'UCc3EpWncNq5QL0QhwUNQb7w' },
      { name: 'Steve Ramsey - WWMM', channelId: 'UCBB7sYb14uBtk8UqSQYc9-w' },
    ],
    magazineFeeds: [
      { name: 'Popular Woodworking', url: 'https://www.popularwoodworking.com/feed/' },
      { name: 'Woodsmith Magazine', url: 'https://www.woodsmith.com/feed/' },
    ],
    newsQuery: 'woodworking tools furniture workshop makerspace',
    bookQuery: 'woodworking joinery hand tools furniture making',
  },
  {
    slug: '3d-printing',
    name: '3D Printing',
    description: 'CoreXY printers, engineering filaments, functional CAD enclosures, Klipper tuning, and resin miniatures.',
    icon: 'Box',
    accentColor: '#0F766E',
    keywords: ['3d printing', 'pla', 'petg', 'filament', 'bambu', 'prusa', 'corexy', 'nozzle', 'resin', 'cad', 'klipper', 'filament dryer'],
    youtubeChannels: [
      { name: 'CNC Kitchen', channelId: 'UCiczXOhGpvoQGhOL16EZiTg' },
      { name: "Maker's Muse", channelId: 'UCxQbYGpbdrh-b2ND-AfIybg' },
      { name: 'Teaching Tech', channelId: 'UCbgBDBrwsikmtoLqtpc59Bw' },
    ],
    magazineFeeds: [
      { name: 'Prusa 3D Blog', url: 'https://blog.prusa3d.com/feed/' },
      { name: 'Hackaday 3D Printing', url: 'https://hackaday.com/category/3d-printer-hacks/feed/' },
    ],
    newsQuery: '3D printing filament Bambu Lab Prusa additive manufacturing',
    bookQuery: '3D printing additive manufacturing CAD design',
  },
  {
    slug: 'crafting',
    name: 'Crafting & DIY',
    description: 'Epoxy resin casting, vinyl cutting, bookbinding, textile arts, and studio organization.',
    icon: 'Scissors',
    accentColor: '#BE185D',
    keywords: ['crafting', 'cricut', 'vinyl', 'epoxy', 'resin casting', 'sewing', 'quilting', 'bookbinding', 'sublimation', 'silicone mold'],
    youtubeChannels: [
      { name: 'Make: Magazine', channelId: 'UChtY6O8Ahw2cz05PS2GhUbg' },
    ],
    magazineFeeds: [
      { name: 'Make: Magazine', url: 'https://makezine.com/feed/' },
    ],
    newsQuery: 'DIY crafting makerspace epoxy resin vinyl cutting',
    bookQuery: 'bookbinding papercraft resin crafting textile studio',
  },
  {
    slug: 'cnc-laser',
    name: 'CNC & Laser Cutting',
    description: 'Desktop CNC routers, diode & CO2 laser engraving, LightBurn workflows, and Baltic birch production.',
    icon: 'Cpu',
    accentColor: '#1D4ED8',
    keywords: ['cnc', 'laser', 'laser engraving', 'lightburn', 'xtool', 'shapeoko', 'end mill', 'baltic birch', 'spindle', 'v-carve'],
    youtubeChannels: [
      { name: 'Make: Magazine', channelId: 'UChtY6O8Ahw2cz05PS2GhUbg' },
    ],
    magazineFeeds: [
      { name: 'Hackaday CNC & Shop Hacks', url: 'https://hackaday.com/category/cnc-hacks/feed/' },
      { name: 'Make: Magazine', url: 'https://makezine.com/feed/' },
    ],
    newsQuery: 'CNC router desktop laser cutter engraving makerspace',
    bookQuery: 'CNC machining laser cutting digital fabrication',
  },
  {
    slug: 'electronics',
    name: 'Electronics & Robotics',
    description: 'Arduino & ESP32 workshop automation, LED & NeoPixel craft lighting, 3D-printed enclosures, CNC/Klipper firmware, and bench soldering for makers.',
    icon: 'Zap',
    accentColor: '#6D28D9',
    keywords: ['maker electronics', 'ESP32 workshop', 'Arduino craft', '3D printed enclosure', 'LED lamp craft', 'CNC firmware', 'soldering', 'DIY PCB', 'stepper motor', 'shop automation'],
    youtubeChannels: [
      { name: 'Stuff Made Here', channelId: 'UCj1VqrHhDte54oLgPG4xpuQ' },
      { name: 'Teaching Tech', channelId: 'UCbgBDBrwsikmtoLqtpc59Bw' },
      { name: 'GreatScott!', channelId: 'UC6mIxFTvXkWQVEHPsEdflzQ' },
    ],
    magazineFeeds: [
      { name: 'Hackaday LED & Craft Builds', url: 'https://hackaday.com/category/led-hacks/feed/' },
      { name: 'Hackaday Shop Tool Hacks', url: 'https://hackaday.com/category/tool-hacks/feed/' },
      { name: 'Adafruit 3D Printing & Enclosures', url: 'https://blog.adafruit.com/category/3d-printing/feed/' },
    ],
    newsQuery: '("Arduino" OR "ESP32" OR "3D printed electronics" OR "CNC controller" OR "LED craft") (woodworking OR "3d printing" OR workshop OR makerspace OR crafting OR enclosure) -mars -nasa -satellite -orbiter -hacker -breach -cyber -merger -acquisition -equity -stock -lawsuit',
    bookQuery: 'Arduino ESP32 maker electronics workshop projects crafting',
  },
  {
    slug: 'metal-leather',
    name: 'Metal & Leathercraft',
    description: 'Veg-tan leather goods, saddle stitching, blacksmithing, MIG/TIG fabrication, and knife making.',
    icon: 'Wrench',
    accentColor: '#9A3412',
    keywords: ['leather', 'leathercraft', 'veg-tan', 'saddle stitch', 'welding', 'mig', 'blacksmith', 'forge', 'metalworking', 'knife making'],
    youtubeChannels: [
      { name: 'Alec Steele', channelId: 'UCWizIdwZdmr43zfxlCktmNw' },
    ],
    magazineFeeds: [
      { name: 'Make: Magazine', url: 'https://makezine.com/feed/' },
    ],
    newsQuery: 'leathercraft metalworking blacksmithing workshop makerspace',
    bookQuery: 'leatherworking handbook blacksmithing metalworking craft',
  },
];

interface SeedContentItem {
  externalId: string;
  topicSlug: string;
  contentType: ContentType;
  title: string;
  summary: string;
  excerpt: string | null;
  url: string;
  embedUrl: string | null;
  thumbnailUrl: string | null;
  author: string;
  publisher: string;
  publishedAt: string;
  isbn: string | null;
  duration: string | null;
  viewCount: number;
}

const now = Date.now();
const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();

const SEED_CONTENT: SeedContentItem[] = [
  // Woodworking
  {
    externalId: 'seed-ww-yt-1',
    topicSlug: 'woodworking',
    contentType: 'youtube',
    title: 'Hand-Cut Dovetail Joinery Without Expensive Jigs: Japanese Pull Saw & Chisel Guide',
    summary: 'Step-by-step bench demonstration showing how to lay out crisp 1:7 walnut dovetails using a wheel marking gauge, Ryoba pull saw, and sharp bevel-edge bench chisels.',
    excerpt: null,
    url: 'https://www.youtube.com/results?search_query=hand+cut+dovetail+joinery+japanese+pull+saw+woodworking',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Benchwork & Joinery Lab',
    publisher: 'YouTube',
    publishedAt: hoursAgo(5),
    isbn: null,
    duration: '18:42',
    viewCount: 342,
  },
  {
    externalId: 'seed-ww-book-1',
    topicSlug: 'woodworking',
    contentType: 'book',
    title: 'The Anarchist’s Tool Chest: Hand Planes, Chisels & Traditional Joinery',
    summary: 'A modern woodworking classic detailing how a concise kit of well-tuned hand planes, saws, and chisels builds heirloom furniture from rough hardwood lumber.',
    excerpt: '“When you strip away the marketing noise of the modern tool catalog, forty-eight thoughtful hand tools—anchored by a smoothing plane, a pair of back saws, and six bench chisels—will take any rough walnut board from timber yard to dining room.”',
    url: 'https://www.amazon.com/s?k=anarchists+tool+chest+woodworking&tag=benchcraft20-20',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Christopher Schwarz',
    publisher: 'Lost Art Press',
    publishedAt: hoursAgo(72),
    isbn: '9780578084138',
    duration: null,
    viewCount: 215,
  },
  {
    externalId: 'seed-ww-mag-1',
    topicSlug: 'woodworking',
    contentType: 'magazine',
    title: 'Hardwax Oil vs. Lacquer: 90-Day Shop Wear Test on Walnut & White Oak',
    summary: 'Fine shop finishing shootout comparing Rubio Monocoat, polymerized tung oil, and waterborne polyurethane across coffee rings, UV ambering, and repairability.',
    excerpt: 'After ninety days of direct sunlit sill testing and daily shop-mug abuse, two-component hardwax oil delivered the fastest single-coat turnaround and effortless spot repairs on figured black walnut without plasticky film buildup.',
    url: 'https://www.popularwoodworking.com/finishing/',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Clara Whitfield',
    publisher: 'Popular Woodworking',
    publishedAt: hoursAgo(19),
    isbn: null,
    duration: null,
    viewCount: 184,
  },
  {
    externalId: 'seed-ww-news-1',
    topicSlug: 'woodworking',
    contentType: 'news',
    title: 'Community Makerspaces Report 34% Surge in Small-Shop Router Table & Table Saw Classes',
    summary: 'Regional craft guilds and urban woodshops are expanding evening certification workshops focused on crosscut sled safety, dust collection, and hardwood panel glue-ups.',
    excerpt: null,
    url: 'https://news.google.com/search?q=woodworking+makerspace+shop+classes',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Workshop Wire Desk',
    publisher: 'Woodshop Industry Brief',
    publishedAt: hoursAgo(9),
    isbn: null,
    duration: null,
    viewCount: 129,
  },

  // 3D Printing
  {
    externalId: 'seed-3dp-yt-1',
    topicSlug: '3d-printing',
    contentType: 'youtube',
    title: 'Testing Matte PLA vs. PETG Strength at 300mm/s on CoreXY Printers + Filament Dryer Results',
    summary: 'Mechanical tensile & layer-adhesion test comparing dried vs. damp PETG and high-speed matte PLA with hardened steel 0.4mm and 0.6mm nozzles.',
    excerpt: null,
    url: 'https://www.youtube.com/results?search_query=matte+pla+vs+petg+strength+corexy+3d+printing',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Additive Bench Lab',
    publisher: 'YouTube',
    publishedAt: hoursAgo(4),
    isbn: null,
    duration: '15:18',
    viewCount: 418,
  },
  {
    externalId: 'seed-3dp-mag-1',
    topicSlug: '3d-printing',
    contentType: 'magazine',
    title: 'Designing Functional Enclosures: Exact Tolerance Rules for Heat-Set Threaded Inserts',
    summary: 'Engineering guide for parametric CAD brackets and electronics housings covering wall loops, digital caliper clearance offsets, and M3 brass heat-set boss geometry.',
    excerpt: 'Leave 0.15 mm radial clearance on snap-fit lids and size M3 brass heat-set bosses to 4.0 mm ID with four perimeter walls; your enclosures will survive hundreds of assembly cycles without stripping.',
    url: 'https://all3dp.com/',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Devon Sato',
    publisher: 'All3DP Magazine',
    publishedAt: hoursAgo(14),
    isbn: null,
    duration: null,
    viewCount: 276,
  },
  {
    externalId: 'seed-3dp-book-1',
    topicSlug: '3d-printing',
    contentType: 'book',
    title: 'Functional Design for 3D Printing: Designing Printed Things for Everyday Use',
    summary: 'Deep practical reference on anisotropic part strength, print orientation, overhangs, snap-fits, and multi-material tolerances for desktop FFF printers.',
    excerpt: '“A well-designed 3D printed bracket never fights layer lines—it aligns shear loads along continuous extrusion paths and turns nozzle width into a structural advantage.”',
    url: 'https://www.amazon.com/s?k=functional+design+3d+printing&tag=benchcraft20-20',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Clifford Smyth',
    publisher: 'Maker Engineering Press',
    publishedAt: hoursAgo(120),
    isbn: '9781511572026',
    duration: null,
    viewCount: 192,
  },
  {
    externalId: 'seed-3dp-news-1',
    topicSlug: '3d-printing',
    contentType: 'news',
    title: 'High-Flow Carbon Fiber PETG & Multi-Spool Drying Systems Lead 2026 Desktop Print Upgrades',
    summary: 'Desktop printer manufacturers are rolling out quick-swap hardened nozzles and active 65°C dry boxes aimed at makers printing structural shop fixtures.',
    excerpt: null,
    url: 'https://news.google.com/search?q=3D+printing+filament+nozzle+desktop',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Additive Wire',
    publisher: 'FabTech Daily',
    publishedAt: hoursAgo(8),
    isbn: null,
    duration: null,
    viewCount: 164,
  },

  // Crafting & DIY
  {
    externalId: 'seed-cr-yt-1',
    topicSlug: 'crafting',
    contentType: 'youtube',
    title: 'Bubble-Free Deep-Pour Epoxy Resin Coasters & Walnut Serving Trays with Mica Pigments',
    summary: 'How to seal porous hardwood edges, calculate catalyst ratios, and layer metallic mica swirls inside silicone molds without clouding or exothermic cracking.',
    excerpt: null,
    url: 'https://www.youtube.com/results?search_query=deep+pour+epoxy+resin+walnut+tray+mica+pigment',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Studio Resin & Craft',
    publisher: 'YouTube',
    publishedAt: hoursAgo(11),
    isbn: null,
    duration: '12:54',
    viewCount: 238,
  },
  {
    externalId: 'seed-cr-book-1',
    topicSlug: 'crafting',
    contentType: 'book',
    title: 'Making Handmade Books: 100+ Bindings, Structures & Papercraft Forms',
    summary: 'Studio manual covering Japanese stab bindings, Coptic stitched sketchbooks, cutting mat safety, and archival linen thread craft.',
    excerpt: '“Before folding your first signature, test grain direction by gently bowing the sheet between thumb and forefinger; paper that folds with the grain lies flat for a century.”',
    url: 'https://www.amazon.com/s?k=making+handmade+books+alisa+golden&tag=benchcraft20-20',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Alisa Golden',
    publisher: 'Lark Crafts',
    publishedAt: hoursAgo(180),
    isbn: '9781600595875',
    duration: null,
    viewCount: 151,
  },
  {
    externalId: 'seed-cr-mag-1',
    topicSlug: 'crafting',
    contentType: 'magazine',
    title: 'Smart Vinyl Cutters vs. Laser Cutters for Small-Batch Craft Shops',
    summary: 'Side-by-side workflow cost analysis comparing Cricut heat-transfer vinyl decals, sublimation mugs, and basswood signage for Etsy and craft fair sellers.',
    excerpt: 'For apparel and multi-layer adhesive vinyl runs under 50 pieces, a smart blade cutter beats laser setup overhead—while diode lasers pull ahead the moment you shift into Baltic birch ornaments and leather patches.',
    url: 'https://makezine.com/',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Maya Lin-Park',
    publisher: 'Make: Magazine',
    publishedAt: hoursAgo(27),
    isbn: null,
    duration: null,
    viewCount: 198,
  },

  // CNC & Laser Cutting
  {
    externalId: 'seed-cnc-yt-1',
    topicSlug: 'cnc-laser',
    contentType: 'youtube',
    title: 'LightBurn Kerf Calibration & Baltic Birch Box Finger Joints on a 20W Diode Laser',
    summary: 'Dialing in exact 0.08mm kerf offsets with air assist to cut tight press-fit tool organizers out of 3mm Baltic birch plywood with zero char.',
    excerpt: null,
    url: 'https://www.youtube.com/results?search_query=lightburn+kerf+calibration+baltic+birch+diode+laser',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Digital Fab Workshop',
    publisher: 'YouTube',
    publishedAt: hoursAgo(16),
    isbn: null,
    duration: '16:10',
    viewCount: 287,
  },
  {
    externalId: 'seed-cnc-mag-1',
    topicSlug: 'cnc-laser',
    contentType: 'magazine',
    title: 'Feeds, Speeds & Carbide End Mills: Eliminating Tear-Out in Hardwood CNC Inlays',
    summary: 'Why compression and down-cut solid carbide bits outperform generic straight flutes when V-carving maple and walnut end-grain cutting boards.',
    excerpt: 'Switching to a 1/4-inch solid carbide down-cut spiral bit at 16,000 RPM and 95 IPM eliminated top-edge fuzz completely, cutting hand-sanding time on walnut inlay pockets by 70 percent.',
    url: 'https://hackaday.com/',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Garrett Vance',
    publisher: 'Hackaday',
    publishedAt: hoursAgo(33),
    isbn: null,
    duration: null,
    viewCount: 211,
  },
  {
    externalId: 'seed-cnc-news-1',
    topicSlug: 'cnc-laser',
    contentType: 'news',
    title: 'Enclosed Desktop Laser Engravers Add Automated Camera Alignment & Inline Fume Scrubbing',
    summary: 'New Class-1 enclosed diode and infrared hybrid machines make multi-material wood, slate, and anodized aluminum engraving viable in garage workshops.',
    excerpt: null,
    url: 'https://news.google.com/search?q=desktop+laser+engraver+CNC+router+makerspace',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Fab Industry Desk',
    publisher: 'Maker Hardware News',
    publishedAt: hoursAgo(22),
    isbn: null,
    duration: null,
    viewCount: 143,
  },

  // Electronics & Robotics
  {
    externalId: 'seed-el-yt-1',
    topicSlug: 'electronics',
    contentType: 'youtube',
    title: 'Build an ESP32 Automatic Dust Collector Switch & Shop Air Quality Monitor',
    summary: 'Complete wiring schematic, PCB soldering walkthrough, and Home Assistant YAML for auto-starting your shop vacuum whenever your table saw or miter saw draws current.',
    excerpt: null,
    url: 'https://www.youtube.com/results?search_query=esp32+automatic+dust+collector+switch+workshop',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Smart Shop Electronics',
    publisher: 'YouTube',
    publishedAt: hoursAgo(7),
    isbn: null,
    duration: '21:05',
    viewCount: 312,
  },
  {
    externalId: 'seed-el-book-1',
    topicSlug: 'electronics',
    contentType: 'book',
    title: 'Make: Electronics — Learning by Discovery Through Circuits, Sensors & Microcontrollers',
    summary: 'Hands-on workbench classic guiding makers from breadboards and soldering stations to Arduino and ESP32 sensor builds.',
    excerpt: '“Touch the resistor, measure the voltage drop across the LED, and see how Ohm’s Law behaves on a real breadboard—theory sticks permanently once your soldering iron warms up.”',
    url: 'https://www.amazon.com/s?k=make+electronics+charles+platt&tag=benchcraft20-20',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Charles Platt',
    publisher: 'Make Community',
    publishedAt: hoursAgo(210),
    isbn: '9781680456875',
    duration: null,
    viewCount: 174,
  },

  // Metal & Leathercraft
  {
    externalId: 'seed-ml-mag-1',
    topicSlug: 'metal-leather',
    contentType: 'magazine',
    title: 'Saddle Stitching Veg-Tan Leather Tool Rolls: Pricking Irons, Edge Beveling & Burnishing',
    summary: 'How to pattern, punch, and hand-stitch a heavy-duty vegetable-tanned leather chisel roll that protects bench tools for decades.',
    excerpt: 'A crisp 3.85 mm French pricking iron paired with waxed linen thread produces a locked saddle stitch that will never unravel—even if a stray chisel nick severs a loop.',
    url: 'https://makezine.com/',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Hannah Kowalski',
    publisher: 'Craft & Hide Quarterly',
    publishedAt: hoursAgo(29),
    isbn: null,
    duration: null,
    viewCount: 166,
  },
  {
    externalId: 'seed-ml-news-1',
    topicSlug: 'metal-leather',
    contentType: 'news',
    title: 'Compact 120V/240V Inverter MIG Welders Bring Steel Furniture Bases to Home Woodshops',
    summary: 'Hybrid wood-and-steel furniture makers are pairing compact flux-core/MIG inverter welders with walnut tabletops for modern industrial builds.',
    excerpt: null,
    url: 'https://news.google.com/search?q=inverter+MIG+welder+wood+steel+furniture+makerspace',
    embedUrl: null,
    thumbnailUrl: null,
    author: 'Shop Fab Desk',
    publisher: 'Metal & Bench News',
    publishedAt: hoursAgo(18),
    isbn: null,
    duration: null,
    viewCount: 135,
  },
];

interface SeedThirdPartyCampaign {
  name: string;
  advertiser: string;
  adType: 'third_party_display' | 'third_party_native' | 'direct_sponsor';
  network: string;
  slotType: 'leaderboard' | 'sidebar' | 'in_feed' | 'under_video' | 'inline_article';
  headline: string;
  body: string;
  ctaText: string;
  badgeText: string;
  destinationUrl: string;
  trackingSlug: string;
  topicSlug: string | null;
  keywords: string[];
  matchScope: 'specific' | 'topic_general' | 'network_wide';
  pricingModel: 'cpm' | 'cpc' | 'cpa';
  rateUsd: number;
  impressions: number;
  clicks: number;
  estimatedRevenue: number;
  weight: number;
}

const SEED_THIRD_PARTY_CAMPAIGNS: SeedThirdPartyCampaign[] = [
  {
    name: 'Google AdSense / Maker Network — Workshop Leaderboard',
    advertiser: 'Maker Ad Network (AdSense)',
    adType: 'third_party_display',
    network: 'Google AdSense / Programmatic',
    slotType: 'leaderboard',
    headline: 'Save Up to 25% on Shop Dust Collection, Precision Clamps & Bench Hardware',
    body: 'Contextual third-party programmatic display placement — automatically serves maker tools, lumber suppliers, and workshop insurance sponsors.',
    ctaText: 'Explore Shop Deals',
    badgeText: 'Ad • Third-Party',
    destinationUrl: 'https://www.rockler.com/?utm_source=benchcraft&utm_medium=display',
    trackingSlug: 'tp-leaderboard-maker-deals',
    topicSlug: null,
    keywords: ['woodworking', 'makerspace', 'workshop', 'tools', 'clamp', 'dust', 'bench'],
    matchScope: 'network_wide',
    pricingModel: 'cpm',
    rateUsd: 14.5,
    impressions: 1240,
    clicks: 38,
    estimatedRevenue: 17.98,
    weight: 1.25,
  },
  {
    name: 'Direct Sponsor — Sawmill Hardwood Lumber Direct',
    advertiser: 'Heartwood Kiln Lumber Co.',
    adType: 'direct_sponsor',
    network: 'Direct Makerspace Sponsor',
    slotType: 'in_feed',
    headline: 'Kiln-Dried FAS Black Walnut, White Oak & Curly Maple Shipped S4S to Your Shop',
    body: 'Skip the lumberyard cull pile. Hand-selected domestic hardwoods surfaced four sides with moisture-verified guarantee.',
    ctaText: 'Order Project Pack',
    badgeText: 'Sponsored • Woodcraft',
    destinationUrl: 'https://www.woodcraft.com/categories/lumber?utm_source=benchcraft&utm_medium=native',
    trackingSlug: 'sponsor-hardwood-lumber',
    topicSlug: 'woodworking',
    keywords: ['woodworking', 'walnut', 'oak', 'maple', 'hardwood', 'dovetail', 'furniture', 'finish'],
    matchScope: 'topic_general',
    pricingModel: 'cpc',
    rateUsd: 0.95,
    impressions: 860,
    clicks: 44,
    estimatedRevenue: 41.8,
    weight: 1.45,
  },
  {
    name: 'Third-Party Native — Polymaker / Pro Filament Exchange',
    advertiser: 'FilamentLab Pro Supply',
    adType: 'third_party_native',
    network: 'Carbon / Maker Native Ads',
    slotType: 'in_feed',
    headline: 'Engineered Matte PLA, PA6-CF & PETG Spools — Vacuum-Sealed & Diameter Verified (±0.02mm)',
    body: 'Bulk makerspace pricing on 10-spool workshop packs. Engineered for 300mm/s+ CoreXY flow rates.',
    ctaText: 'Claim 15% Maker Code',
    badgeText: 'Sponsored • 3D Printing',
    destinationUrl: 'https://www.matterhackers.com/store/c/3d-printer-filament?utm_source=benchcraft&utm_medium=native',
    trackingSlug: 'tp-native-filament-pro',
    topicSlug: '3d-printing',
    keywords: ['3d printing', 'pla', 'petg', 'filament', 'corexy', 'nozzle', 'bambu', 'prusa', 'resin'],
    matchScope: 'topic_general',
    pricingModel: 'cpc',
    rateUsd: 1.15,
    impressions: 920,
    clicks: 51,
    estimatedRevenue: 58.65,
    weight: 1.55,
  },
  {
    name: 'Third-Party Sidebar — Laser & CNC Sheet Goods Direct',
    advertiser: 'BirchCraft Sheet Supply',
    adType: 'third_party_display',
    network: 'Mediavine / Maker Display',
    slotType: 'sidebar',
    headline: 'Laser-Ready 3mm & 6mm Void-Free Baltic Birch + Cast Acrylic Packs',
    body: 'Flatness-guaranteed craft sheets pre-cut for xTool, Glowforge, and desktop CNC beds.',
    ctaText: 'Shop Laser Sheets',
    badgeText: 'Ad • CNC & Laser',
    destinationUrl: 'https://www.xtool.com/?utm_source=benchcraft&utm_medium=display',
    trackingSlug: 'tp-sidebar-baltic-birch',
    topicSlug: 'cnc-laser',
    keywords: ['cnc', 'laser', 'baltic birch', 'lightburn', 'xtool', 'plywood', 'end mill'],
    matchScope: 'topic_general',
    pricingModel: 'cpm',
    rateUsd: 18.2,
    impressions: 640,
    clicks: 24,
    estimatedRevenue: 11.65,
    weight: 1.18,
  },
  {
    name: 'Third-Party Native — PCB Prototyping & Maker Parts',
    advertiser: 'CircuitFab Express',
    adType: 'third_party_native',
    network: 'Carbon / Maker Native Ads',
    slotType: 'sidebar',
    headline: '2-Layer & 4-Layer Custom PCBs + SMD Assembly Starting at $2 for 5 Boards',
    body: 'Upload your KiCad Gerbers for 48-hour fabrication. Ideal for ESP32 shop sensors and custom robotics.',
    ctaText: 'Instant PCB Quote',
    badgeText: 'Sponsored • Electronics',
    destinationUrl: 'https://www.adafruit.com/?utm_source=benchcraft&utm_medium=native',
    trackingSlug: 'tp-native-pcb-express',
    topicSlug: 'electronics',
    keywords: ['electronics', 'pcb', 'esp32', 'arduino', 'soldering', 'sensor', 'robotics'],
    matchScope: 'topic_general',
    pricingModel: 'cpc',
    rateUsd: 1.35,
    impressions: 510,
    clicks: 29,
    estimatedRevenue: 39.15,
    weight: 1.38,
  },
  {
    name: 'Third-Party Display — Maker Craft Studio Insurance & Tools',
    advertiser: 'CraftGuild Supplies',
    adType: 'third_party_display',
    network: 'Google AdSense / Programmatic',
    slotType: 'in_feed',
    headline: 'Bulk Deep-Pour Epoxy, Silicone Molds & Archival Bookbinding Kits for Makers',
    body: 'Stock your craft table with VOC-free resins, metallic micas, and precision rotary blades.',
    ctaText: 'View Craft Catalog',
    badgeText: 'Ad • Crafting',
    destinationUrl: 'https://www.amazon.com/s?k=craft+studio+epoxy+resin+bookbinding',
    trackingSlug: 'tp-display-craft-guild',
    topicSlug: 'crafting',
    keywords: ['crafting', 'epoxy', 'resin', 'vinyl', 'cricut', 'bookbinding', 'sewing'],
    matchScope: 'topic_general',
    pricingModel: 'cpm',
    rateUsd: 12.8,
    impressions: 580,
    clicks: 19,
    estimatedRevenue: 7.42,
    weight: 1.05,
  },
  {
    name: 'Direct Sponsor — Heritage Leather & Forge Supply',
    advertiser: 'Anvil & Hide Outfitter',
    adType: 'direct_sponsor',
    network: 'Direct Makerspace Sponsor',
    slotType: 'sidebar',
    headline: 'Full-Grain Hermann Oak Veg-Tan Sides & Forged Carbon Steel Tooling',
    body: 'Cut-to-order hides, waxed linen thread, and small-shop fabrication abrasives.',
    ctaText: 'Browse Hide & Steel',
    badgeText: 'Sponsored • Metal & Leather',
    destinationUrl: 'https://www.amazon.com/s?k=vegetable+tanned+leather+blacksmith+tools',
    trackingSlug: 'sponsor-anvil-hide',
    topicSlug: 'metal-leather',
    keywords: ['leather', 'leathercraft', 'veg-tan', 'welding', 'blacksmith', 'forge', 'metalworking'],
    matchScope: 'topic_general',
    pricingModel: 'cpc',
    rateUsd: 0.88,
    impressions: 420,
    clicks: 21,
    estimatedRevenue: 18.48,
    weight: 1.2,
  },
];

export function ensureEditorialArticles(): number {
  const topics = db
    .prepare('SELECT id, slug, name, keywords_json FROM topics')
    .all() as Array<{ id: number; slug: string; name: string; keywords_json: string }>;
  const activeTopics = topics.map((t) => ({
    id: Number(t.id),
    slug: String(t.slug),
    name: String(t.name),
    keywords: (() => {
      try {
        return JSON.parse(t.keywords_json) as string[];
      } catch {
        return [];
      }
    })(),
  }));

  const insertEditorial = db.prepare(`
    INSERT OR IGNORE INTO content_items (
      external_id, topic_id, content_type, title, summary, excerpt,
      url, embed_url, thumbnail_url, author, publisher, published_at,
      isbn, duration, keywords_json, detected_entities_json, affiliate_ready, view_count
    ) VALUES (?, ?, 'magazine', ?, ?, ?, 'https://benchcraft.cloud/', NULL, ?, ?, 'BenchCraft Editorial', ?, NULL, NULL, ?, ?, 0, ?)
  `);

  let inserted = 0;
  for (const art of EDITORIAL_ARTICLES) {
    const topic = resolveBestTopicForItem(
      { topicSlug: art.topicSlug, title: art.title, summary: art.summary },
      activeTopics
    );
    if (!topic) continue;
    const { keywords, entities } = extractKeywordsAndEntities({
      title: art.title,
      summary: art.summary,
      excerpt: art.body,
      topicName: topic.name,
      topicKeywords: topic.keywords,
      contentType: 'magazine',
      author: art.author,
    });
    const res = insertEditorial.run(
      art.externalId,
      topic.id,
      art.title,
      art.summary,
      art.body,
      art.thumbnailUrl,
      art.author,
      art.publishedAt,
      JSON.stringify(keywords),
      JSON.stringify(entities),
      art.viewCount
    );
    if (Number(res.changes || 0) > 0) inserted++;
  }

  if (inserted > 0) {
    runAutoAffiliateCreation();
    recomputeContextualMatches();
  }
  db.prepare(
    `UPDATE content_items SET author = 'BenchCraft Editorial'
     WHERE external_id LIKE 'editorial-%' AND author != 'BenchCraft Editorial'`
  ).run();
  return inserted;
}

export function seedDatabaseIfEmpty(): boolean {
  const existingTopics = (
    db.prepare('SELECT COUNT(*) AS cnt FROM topics').get() as { cnt: number }
  ).cnt;
  if (existingTopics > 0) {
    ensureEditorialArticles();
    ensureNorthSkyAndAmazonMigration();
    return false;
  }

  // Ensure default settings are persisted
  getSettings();

  const insertTopic = db.prepare(`
    INSERT INTO topics (
      slug, name, description, icon, accent_color, keywords_json,
      youtube_channels_json, magazine_feeds_json, news_query, book_query,
      auto_curate, last_curated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
  `);

  const topicIdBySlug = new Map<string, number>();
  for (const t of SEED_TOPICS) {
    const res = insertTopic.run(
      t.slug,
      t.name,
      t.description,
      t.icon,
      t.accentColor,
      JSON.stringify(t.keywords),
      JSON.stringify(t.youtubeChannels),
      JSON.stringify(t.magazineFeeds),
      t.newsQuery,
      t.bookQuery
    );
    topicIdBySlug.set(t.slug, Number(res.lastInsertRowid));
  }

  const insertContent = db.prepare(`
    INSERT INTO content_items (
      external_id, topic_id, content_type, title, summary, excerpt,
      url, embed_url, thumbnail_url, author, publisher, published_at,
      isbn, duration, keywords_json, detected_entities_json, affiliate_ready, view_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  for (const item of SEED_CONTENT) {
    const topicId = topicIdBySlug.get(item.topicSlug);
    const topicMeta = SEED_TOPICS.find((t) => t.slug === item.topicSlug);
    if (!topicId || !topicMeta) continue;
    const { keywords, entities } = extractKeywordsAndEntities({
      title: item.title,
      summary: item.summary,
      excerpt: item.excerpt,
      topicName: topicMeta.name,
      topicKeywords: topicMeta.keywords,
      contentType: item.contentType,
      isbn: item.isbn,
      author: item.author,
    });
    insertContent.run(
      item.externalId,
      topicId,
      item.contentType,
      item.title,
      item.summary,
      item.excerpt,
      item.url,
      item.embedUrl,
      item.thumbnailUrl,
      item.author,
      item.publisher,
      item.publishedAt,
      item.isbn,
      item.duration,
      JSON.stringify(keywords),
      JSON.stringify(entities),
      item.viewCount
    );
  }

  const insertCampaign = db.prepare(`
    INSERT INTO ad_campaigns (
      name, advertiser, ad_type, network, slot_type, headline, body, cta_text, badge_text,
      destination_url, tracking_slug, image_url, topic_id, keywords_json, match_scope,
      pricing_model, rate_usd, daily_budget_usd, spent_today_usd, auto_generated, status,
      weight, impressions, clicks, estimated_revenue
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, 250.0, ?, 0, 'active', ?, ?, ?, ?)
  `);

  for (const c of SEED_THIRD_PARTY_CAMPAIGNS) {
    const topicId = c.topicSlug ? topicIdBySlug.get(c.topicSlug) ?? null : null;
    insertCampaign.run(
      c.name,
      c.advertiser,
      c.adType,
      c.network,
      c.slotType,
      c.headline,
      c.body,
      c.ctaText,
      c.badgeText,
      c.destinationUrl,
      c.trackingSlug,
      topicId,
      JSON.stringify(c.keywords),
      c.matchScope,
      c.pricingModel,
      c.rateUsd,
      Number((c.estimatedRevenue * 0.35).toFixed(2)),
      c.weight,
      c.impressions,
      c.clicks,
      c.estimatedRevenue
    );
  }

  // Insert all 25 original BenchCraft editorial articles & NorthSky/Amazon affiliate setup
  ensureEditorialArticles();
  ensureNorthSkyAndAmazonMigration();

  // Automatically mint affiliate offers for all seeded content & topics, then match contextual ads
  const affResult = runAutoAffiliateCreation();

  // Seed realistic baseline performance metrics on auto-minted affiliate campaigns so analytics are rich immediately
  const autoCamps = db
    .prepare(`SELECT id, offer_id, rate_usd FROM ad_campaigns WHERE ad_type = 'affiliate'`)
    .all() as Array<{ id: number; offer_id: number | null; rate_usd: number }>;

  const updateSeedCampPerf = db.prepare(
    `UPDATE ad_campaigns SET status = 'active', impressions = ?, clicks = ?, estimated_revenue = ?, spent_today_usd = ?, weight = ? WHERE id = ?`
  );
  const updateSeedOfferPerf = db.prepare(
    `UPDATE affiliate_offers SET impressions = ?, clicks = ?, estimated_revenue = ?, weight = ? WHERE id = ?`
  );

  autoCamps.forEach((ac, idx) => {
    const impressions = 160 + ((idx * 53) % 340);
    const clicks = Math.max(6, Math.round(impressions * (0.032 + (idx % 5) * 0.009)));
    const rev = Number((clicks * ac.rate_usd * 0.085).toFixed(2));
    const weight = Number((0.92 + (idx % 6) * 0.11).toFixed(2));
    updateSeedCampPerf.run(impressions, clicks, rev, Number((rev * 0.4).toFixed(2)), weight, ac.id);
    if (ac.offer_id) {
      updateSeedOfferPerf.run(impressions, clicks, rev, weight, ac.offer_id);
    }
  });

  const matchResult = recomputeContextualMatches();

  // Log the initial automated bootstrap run
  db.prepare(`
    INSERT INTO automation_runs (
      trigger_type, status, topics_processed, items_curated, affiliates_minted,
      matches_updated, optimizer_actions, summary_log_json, started_at, completed_at
    ) VALUES ('scheduled', 'completed', ?, ?, ?, ?, 1, ?, datetime('now', '-2 minutes'), datetime('now'))
  `).run(
    SEED_TOPICS.length,
    SEED_CONTENT.length,
    affResult.affiliatesMinted,
    matchResult.matchesUpdated,
    JSON.stringify([
      `Bootstrapped ${SEED_TOPICS.length} makerspace topics with ${SEED_CONTENT.length} multi-format content items (YouTube, News, Books, Magazines).`,
      ...affResult.notes,
      ...matchResult.notes,
      'Initial bandit weights calibrated across affiliate and third-party ad campaigns.',
    ])
  );

  return true;
}
