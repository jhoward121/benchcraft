/**
 * BenchCraft Layman User Guide & Component Documentation Catalog.
 * Written in plain, everyday workshop English so anyone — from a first-time visitor
 * to a woodworker, laser crafter, 3D printer, YouTube creator, or site admin — can
 * immediately use every tool and component on BenchCraft.
 *
 * Zero Node-only imports so React frontend, Express, and Cloudflare Worker Edge SEO
 * share identical slugs, titles, and guide metadata.
 */

export type DocGuideSlug =
  | 'getting-started'
  | 'cad-studio'
  | 'cut-laser-studio'
  | 'maker-calculators'
  | 'live-directory-suggest'
  | 'creator-profiles-claims'
  | 'community-chat-events'
  | 'admin-studio-guide';

export type DocAudienceTrack = 'visitors' | 'studios' | 'creators' | 'owners';

export interface DocStep {
  title: string;
  body: string;
  tip?: string;
}

export interface DocGlossaryItem {
  term: string;
  plainMeaning: string;
}

export interface DocSection {
  id: string;
  heading: string;
  intro: string;
  steps?: DocStep[];
  bullets?: Array<{ label: string; detail: string }>;
  callout?: {
    kind: 'tip' | 'warning' | 'example';
    title: string;
    text: string;
  };
}

export interface DocGuide {
  slug: DocGuideSlug;
  track: DocAudienceTrack;
  trackLabel: string;
  shortTitle: string;
  title: string;
  subtitle: string;
  seoTitle: string;
  seoDescription: string;
  readMinutes: number;
  badge: string;
  accentColor: string;
  launchPath: string;
  launchLabel: string;
  quickSummary: string;
  tryFirstRecipe: {
    title: string;
    goal: string;
    steps: string[];
  };
  sections: DocSection[];
  glossary?: DocGlossaryItem[];
  faqs: Array<{ q: string; a: string }>;
}

export const DOC_TRACKS: Array<{
  id: 'all' | DocAudienceTrack;
  label: string;
  desc: string;
}> = [
  { id: 'all', label: 'All Guides', desc: 'Complete BenchCraft handbook' },
  { id: 'visitors', label: 'Getting Started', desc: 'Browsing feeds, videos & topics' },
  { id: 'studios', label: 'Tools & Studios', desc: '3D CAD, Cut Lists, Lasers & Calculators' },
  { id: 'creators', label: 'Creators & Community', desc: 'Profiles, Claims, Discord & Events' },
  { id: 'owners', label: 'Admin Studio', desc: 'Site owner & moderation handbook' },
];

export const DOC_GUIDES: DocGuide[] = [
  // =========================================================================
  // 1. GETTING STARTED — HOMEPAGE, CHANNEL SPOTLIGHT & TOPICS
  // =========================================================================
  {
    slug: 'getting-started',
    track: 'visitors',
    trackLabel: 'Getting Started',
    shortTitle: 'Homepage & Feeds',
    title: 'Getting Around BenchCraft (Homepage, Topics & Channel Spotlight)',
    subtitle: 'A 3-minute tour of the front page, craft categories, live maker streams, and search bar.',
    seoTitle: 'How to Use BenchCraft — Beginner Tour of Homepage, Topics & Channel Spotlight',
    seoDescription:
      'Plain-English beginner guide to browsing BenchCraft woodworking, 3D printing, laser, and craft news, watching saved YouTube creators, and using topic filters.',
    readMinutes: 3,
    badge: 'Start Here',
    accentColor: '#B45309',
    launchPath: '/',
    launchLabel: 'Go to Homepage',
    quickSummary:
      'BenchCraft brings together your favorite woodworking, 3D printing, laser, CNC, and maker channels, free browser design studios, workshop calculators, and a live craft community in one clean place — no account required to browse or use any tool.',
    tryFirstRecipe: {
      title: '60-Second First Visit Tour',
      goal: 'Find a craft topic you love and watch a build video right on the page.',
      steps: [
        'Click any craft pill across the top topic bar (such as "Wood & Traditional Craft" or "Digital Fabrication").',
        'Scroll to Channel Spotlight to see the latest uploads from tracked maker YouTube channels — click any video thumbnail to watch right in the pop-up player.',
        'Click any creator name to open their full Crafter Profile page with their shop info, website, and recent builds.',
      ],
    },
    sections: [
      {
        id: 'top-navigation',
        heading: 'What Each Button in the Top Bar Does',
        intro: 'Every major feature on BenchCraft is one click away in the top navigation bar:',
        bullets: [
          {
            label: 'Tools (All 4 Workshop Tool Categories in One Place)',
            detail: 'Opens the unified BenchCraft Tools page with 4 clear boxes: Calculators (board foot, epoxy resin, 3D filament, shop conversions), 3D CAD (browser 3D modeling & STL/3MF export), Cut and Cost Planning (2D plywood sheets, 1D linear lumber, shop offcuts), and Laser Tools (Boxes.py finger-joint boxes & Atomm photo engraving). Click any tool inside any box to expand it right on the page!',
          },
          {
            label: 'Live & Creators',
            detail: 'Shows who is streaming live right now, a separate schedule of upcoming livestreams, and the searchable directory of 69+ maker YouTube channels (turns red when someone is live!). You can also click "Expand / App" to open the standalone installable Live Feed monitor.',
          },
          {
            label: 'Community',
            detail: 'Opens live topic chat rooms synced with the BenchCraft Discord server, plus the US & Canada Maker Vendor Events Calendar with real booth fees.',
          },
          {
            label: 'Built-In FAQs & ? Tooltips on Every Page',
            detail: 'Hover or tap any "?" icon right next to a tool or control for an instant plain-English tip, or open the FAQs & Tips panel at the bottom of any tool, Live Feed, Community room, Creator Profile, or Admin Studio without leaving what you are working on.',
          },
          {
            label: '+ Add Topic & Admin Studio',
            detail: 'Add or customize craft topics on the topic bar, or sign in to Admin Studio if you are the site owner.',
          },
        ],
      },
      {
        id: 'channel-spotlight-vs-news',
        heading: 'Live Broadcasts, Upcoming Schedule, Channel Spotlight & News Feed',
        intro: 'The front page is organized into clean, easy-to-scan sections so nothing feels crowded:',
        steps: [
          {
            title: 'Live Now vs. Scheduled Upcoming (Two Separate Sections)',
            body: 'At the top, actual active livestreams appear in "Live Makerspace Broadcasts" with live thumbnails and viewer counts. Directly underneath, "Upcoming Maker Livestreams" shows scheduled future streams as clean, compact cards without thumbnails — just the title, creator, countdown, and local start time.',
            tip: 'Click "Expand / App" on either section to open the standalone full-screen Live Feed (/live-feed) that you can install as a desktop or phone app and leave open in your shop.',
          },
          {
            title: 'Smart Video Pop-Up Player ("Open on YouTube" Pause & Resume)',
            body: 'Click any live stream or Channel Spotlight video to watch right inside BenchCraft. If you decide to jump over to YouTube, click "Open on YouTube" — BenchCraft automatically pauses the video on the page (no double sound!) and resumes playback on YouTube right where you left off.',
          },
          {
            title: 'Channel Spotlight (New Releases From Saved Channels)',
            body: 'Browse the newest uploads from BenchCraft’s 69+ tracked maker channels. Use the topic pills or search box inside Spotlight to filter to a specific creator, or click "Suggest a Channel" to nominate someone new. Blue checkmarks mark Verified Makers who manage their own Crafter Profile.',
          },
          {
            title: 'Current Maker News, High-Traffic Videos & Original Guides',
            body: 'Below Spotlight, read fresh workshop news, craft tutorials, and BenchCraft Original Guides from around the maker world using the format filter buttons.',
          },
        ],
      },
      {
        id: 'search-and-topics',
        heading: 'Searching & Switching Craft Topics',
        intro: 'Looking for a specific technique like "dovetails", "resin", or "Klipper"?',
        steps: [
          {
            title: 'Use the Search Box in the Header',
            body: 'Type any tool, material, or project word in the search bar at the top of the page. Results filter automatically across videos, articles, and guides.',
          },
          {
            title: 'Switch Topics Across the Topic Bar',
            body: 'Click "For You" for everything, or click a dedicated craft lane (Wood & Traditional Craft, Digital Fabrication, Textiles & Casting, Electronics & Maker Tech, etc.). Every electronics & coding item is filtered strictly to hands-on crafting, CNC, 3D printing, and workshop projects.',
          },
        ],
      },
    ],
    faqs: [
      {
        q: 'Do I need to create an account or pay to use BenchCraft?',
        a: 'No! Browsing, watching videos, using the 3D CAD Studio, Cut & Laser Studio, and all Maker Calculators are 100% free and work right in your browser without signing in. You only need a free Discord sign-in if you want to post in Community chat, add a craft fair event, or claim a Creator Profile.',
      },
      {
        q: 'Why do some tool recommendations say "Check Price on Amazon" or link to NorthSky Supply / Creality / Qidi?',
        a: 'BenchCraft is supported by affiliate partnerships. Clicking those links lets us earn a small commission at zero extra cost to you, which keeps every CAD studio and calculator completely free.',
      },
    ],
  },

  // =========================================================================
  // 2. 3D CAD STUDIO (/cad)
  // =========================================================================
  {
    slug: 'cad-studio',
    track: 'studios',
    trackLabel: 'Tools & Studios',
    shortTitle: '3D CAD Studio',
    title: 'How to Use BenchCraft 3D CAD Studio (Beginner 3D Printing Guide)',
    subtitle: 'Design 3D-printable brackets, organizers, threads, signs, and QR plaques right in your web browser — zero CAD experience needed.',
    seoTitle: 'How to Use BenchCraft 3D CAD Studio — Plain-English Beginner Guide for 3D Printing',
    seoDescription:
      'Step-by-step layman guide to BenchCraft 3D CAD Studio: Solid/Hole cutouts, Gridfinity, threads, gears, 2D Sketch-to-3D, Prompt-to-CAD, overhang check, and STL/3MF export.',
    readMinutes: 6,
    badge: '3D Printing',
    accentColor: '#0F766E',
    launchPath: '/cad',
    launchLabel: 'Open 3D CAD Studio',
    quickSummary:
      'Think of BenchCraft 3D CAD Studio as Tinkercad’s simple building-blocks combined with ready-made 3D printing generators (Gridfinity bins, metric bolts, Skadis pegboard hooks, gears, 3D name signs, QR plaques) and plain-English Prompt-to-CAD. Everything runs inside your browser and exports ready-to-slice STL and 3MF files.',
    tryFirstRecipe: {
      title: 'Your First 2-Minute Print: Custom Desk Name Sign or Gridfinity Bin',
      goal: 'Create a custom 3D model and download a print-ready STL file in under 2 minutes.',
      steps: [
        'Click "Tools" in the top bar, find the "3D CAD" box, and click "BenchCraft 3D CAD Studio" to expand it (or jump straight to /cad).',
        'Look at the left Shape Catalog panel and click "3D Name Sign" (or "Gridfinity Bin") to drop it right onto the virtual printer bed.',
        'In the right-hand Inspector panel, type your own text (or change the X/Y grid size) — watch the 3D preview update live.',
        'Check the Printability bar at the bottom (no red overhang warning means no supports needed!), then click Export → STL or 3MF and open that file in Bambu Studio, OrcaSlicer, Cura, or PrusaSlicer.',
      ],
    },
    sections: [
      {
        id: 'moving-around-viewport',
        heading: '1. Moving Around the 3D Viewport (Mouse & Shortcuts)',
        intro: 'Before building, learn the 3 easy camera controls and 3 move tools:',
        bullets: [
          { label: 'Rotate Camera', detail: 'Hold Left-Click on empty background and drag to orbit around your model.' },
          { label: 'Zoom In / Out', detail: 'Scroll your mouse wheel (or pinch on a trackpad).' },
          { label: 'Pan Sideways', detail: 'Hold Right-Click (or Shift + Left-Click) and drag to slide the view.' },
          { label: 'Select a Part', detail: 'Click directly on any 3D shape or click its name in the Feature Tree on the left.' },
          { label: 'Move / Rotate / Scale', detail: 'Press W (Move arrows), E (Rotate rings), or R (Scale handles) — or click the toolbar icons above the 3D viewport.' },
          { label: 'Drop to Bed', detail: 'If a part floats above the printer build plate, click "Drop to Bed" so it sits flat at Z = 0 mm for clean 3D printing.' },
        ],
      },
      {
        id: 'solid-and-hole',
        heading: '2. Carving Holes & Combining Shapes (Tinkercad Style)',
        intro: 'Want to put a screw hole, cable slot, or recessed pocket inside any shape? You don’t need complicated menus — just use Solid + Hole:',
        steps: [
          {
            title: 'Add Your Main Solid Part',
            body: 'Click a shape like "Box" or "Project Enclosure" from the left catalog. Resize its Width, Depth, and Height in the right Inspector panel.',
          },
          {
            title: 'Add a Second Shape and Switch It to "Hole"',
            body: 'Add a "Cylinder" (for a round hole) or "Box" (for a square cutout). In the right Inspector panel, click the Operation toggle from Solid to Hole — it turns translucent red/striped so you can see where it will cut.',
          },
          {
            title: 'Position the Hole Where You Want It',
            body: 'Drag the colored arrows (or type exact X, Y, Z millimeter numbers) so the Hole passes through your Solid part. BenchCraft automatically subtracts every Hole from your Solids when you preview or export!',
            tip: 'Make your Hole 2 mm taller than the Solid part so it punches cleanly all the way through with no thin paper-like skin left behind.',
          },
        ],
      },
      {
        id: 'smart-generators',
        heading: '3. One-Click 3D Printing Generators (No Modeling Required)',
        intro: 'Instead of building tricky parts from scratch, pick from 20+ pre-engineered parametric parts in the left catalog and just adjust the sliders:',
        bullets: [
          { label: 'Gridfinity Bins & Baseplates', detail: 'Pick X×Y grid units (42 mm standard), bin height, magnets, and finger scoops for instant drawer organization.' },
          { label: 'Metric Bolts, Nuts & Heat-Set Bosses', detail: 'Generate real M3–M12 threaded bolts/nuts and brass heat-set insert standoffs with built-in 3D-printing tolerance.' },
          { label: 'Shop & Home Organizers', detail: 'IKEA Skadis pegboard hooks, dust-collector hose adapters (stepped diameters), electronics enclosures with lid lips, cable clips, and phone stands.' },
          { label: 'Mechanical Parts', detail: 'Involute spur gears (set tooth count and module) and print-in-place hinges.' },
          { label: 'Signs & Scannable QR Plaques', detail: 'Type your shop name, Wi-Fi login, or website URL to generate a crisp 3D-printable sign or raised QR code plaque — swap filament color at the top layer for high contrast!' },
        ],
      },
      {
        id: 'prompt-sketch-variables',
        heading: '4. Prompt-to-CAD, 2D Sketch Pad & #Variables',
        intro: 'Three power features that stay friendly even for beginners:',
        steps: [
          {
            title: 'Type What You Want (Prompt-to-CAD)',
            body: 'Open the Prompt-to-CAD bar and type plain English like "Make a 2x2 Gridfinity bin 42mm tall" or "Create a QR plaque for https://benchcraft.cloud". Click Generate and it builds the part automatically. (Works 100% free locally — optional Bring-Your-Own-Key AI is also supported if you want it.)',
          },
          {
            title: 'Draw Flat Shapes on the 2D Sketch Pad',
            body: 'Click "2D Sketch" to trace a custom outline with clicks (great for odd-shaped brackets or custom tool holders). Choose Extrude (pulls your drawing straight up into 3D) or Revolve (spins it like a wood lathe into knobs, vases, or bushings!).',
          },
          {
            title: 'Use #Variables to Resize Everything Together',
            body: 'In the Variables tab, define a named measurement like #wall = 3 or #bolt_dia = 5.2. Type #wall into any shape’s size box — later, changing #wall once updates every part that uses it.',
          },
        ],
      },
      {
        id: 'print-check-and-export',
        heading: '5. Checking Overhangs, Filament Cost & Exporting to Your Slicer',
        intro: 'Before you hit download, use the built-in 3D Printability checker:',
        steps: [
          {
            title: 'Select Your Printer Build Plate & Filament',
            body: 'Choose your printer (e.g., Qidi Plus 4, Creality K1C, Bambu A1/P1S, Prusa MK4, Ender 3) so you immediately see if your part fits on your actual bed. Pick PLA, PETG, ABS, or TPU to estimate weight (grams), filament cost, and print time.',
          },
          {
            title: 'Toggle the Overhang Heatmap',
            body: 'Turn on the Overhang Heatmap to highlight steep underside surfaces (>45°) in red. Rotating your part flat on the bed often eliminates red areas so you can print without messy supports.',
          },
          {
            title: 'Export STL, 3MF, OBJ, or 1:1 Laser SVG',
            body: 'Click Export → 3MF (best modern format, preserves exact mm units) or STL (works with every slicer ever made). If you’re making a flat laser-cut template, choose Top-Down SVG for exact 1:1 mm vectors. Selling your print? Open the Seller Listing Helper to auto-draft an Etsy/marketplace title, pricing math, and bullet description!',
          },
        ],
        callout: {
          kind: 'tip',
          title: 'Your Work Auto-Saves in Your Browser',
          text: 'BenchCraft automatically saves your 3D project locally on your computer and keeps version snapshots in the History tab — you can also save/download a project backup file anytime.',
        },
      },
    ],
    glossary: [
      { term: 'STL / 3MF', plainMeaning: 'The 3D file formats you open in your 3D printer slicer (Bambu Studio, OrcaSlicer, Cura, PrusaSlicer) to turn a model into printer instructions.' },
      { term: 'CSG (Solid / Hole)', plainMeaning: 'Adding shapes together (Solid) or carving one shape out of another (Hole), just like cutting dough with a cookie cutter.' },
      { term: 'Overhang', plainMeaning: 'Part of a 3D print sticking out into mid-air without material underneath. Angles steeper than 45° usually need temporary support material.' },
      { term: 'Tolerance / Clearance', plainMeaning: 'A tiny extra gap (usually 0.2–0.4 mm) left between moving or mating 3D-printed parts so they actually fit together off the printer.' },
    ],
    faqs: [
      {
        q: 'Can I import an existing STL file to edit or add holes to it?',
        a: 'Yes! Click Import STL in the top toolbar to bring any downloaded STL mesh onto the bed, then position Hole shapes or add 3D text onto it before exporting again.',
      },
      {
        q: 'My printed hole came out slightly tighter than the bolt — what should I do?',
        a: '3D printers slightly squish filament inward on small circles. Increase your hole diameter by +0.2 mm to +0.4 mm (for example, use 5.3 mm for an M5 bolt) for an easy slip fit.',
      },
    ],
  },

  // =========================================================================
  // 3. CUT & LASER STUDIO (/cut)
  // =========================================================================
  {
    slug: 'cut-laser-studio',
    track: 'studios',
    trackLabel: 'Tools & Studios',
    shortTitle: 'Cut Planning & Laser Tools',
    title: 'How to Use Cut & Cost Planning and Laser Tools (Wood & Laser Guide)',
    subtitle: 'Found inside the Tools page under "Cut and Cost Planning" (2D sheets, 1D lumber, offcuts) and "Laser Tools" (Boxes.py & Atomm photo engraving).',
    seoTitle: 'How to Use BenchCraft Cut & Cost Planning and Laser Tools — Plywood Cut Lists, Boxes.py & Photo Engraving',
    seoDescription:
      'Plain-English guide to Cut and Cost Planning (2D plywood sheet optimizer, 1D linear lumber, shop offcuts) and Laser Tools (Boxes.py laser boxes and Atomm photo dithering).',
    readMinutes: 7,
    badge: 'Wood & Laser',
    accentColor: '#9A3412',
    launchPath: '/tools',
    launchLabel: 'Open Workshop Tools',
    quickSummary:
      'Click "Tools" in the top bar and you will find two dedicated boxes for wood and laser projects: "Cut and Cost Planning" (2D Sheet Optimizer, 1D Linear Lumber, and Offcuts & Shopping) and "Laser Tools" (Boxes.py Laser Box and Atomm Craft & Laser). Click any tool to expand it right on the page.',
    tryFirstRecipe: {
      title: 'Two Quick First Projects to Try Right Now',
      goal: 'See how much plywood you can save — or generate a custom press-fit laser box.',
      steps: [
        'Click "Tools" in the top bar. Inside the "Cut and Cost Planning" box, click "2D Sheet Optimizer" to expand it.',
        'Switch between Inches (in) and Metric (mm) in the dark bar, click "4×8 vs 5×5 Size Test" to compare sheet prices, and click any numbered step under "Table-Saw Guillotine Cut Sequence" to watch that cut light up in red.',
        'Next, scroll up to the "Laser Tools" box, click "Boxes.py Laser Box", pick "Grid Divider Tray" or "Living-Hinge Flex", adjust the sliders, and click "1:1 mm SVG" (or "Send Panels to 2D Sheet Optimizer" to nest the box panels on a plywood sheet!).',
      ],
    },
    sections: [
      {
        id: 'sheet-optimizer-2d',
        heading: 'Cut & Cost Planning #1 — 2D Sheet Optimizer (Plywood, MDF & Laser Sheets)',
        intro: 'Use this whenever you are cutting rectangles out of flat sheets like 4×8 plywood, 5×5 Baltic Birch, or 24"×12" laser plywood:',
        steps: [
          {
            title: 'Choose Inches or Millimeters & Set Your Saw Blade Kerf',
            body: 'Toggle Inches (in) or Metric (mm) in the dark top banner. You can type tape-measure fractions directly — like "24 3/4" or "34 3/8" — and BenchCraft understands them automatically. Pick your blade thickness chip (1/8" table saw, 3/32" thin-kerf, track saw, CNC bit, or 0.2 mm laser) so every cut accounts for the wood turned into sawdust.',
          },
          {
            title: 'Enter Your Parts, Grain Locks & Edge Banding',
            body: 'Add each part’s name, Length, Width, and Quantity. Click the Lock icon (Grain) if the wood grain must run lengthwise (never rotated 90°), or unlock it (Rot) to let BenchCraft rotate parts for tighter packing. Toggle T / B / L / R edge-banding buttons on exposed edges to automatically calculate how many feet of iron-on veneer tape to buy.',
          },
          {
            title: 'Follow the Numbered Table-Saw Cut Steps',
            body: 'BenchCraft uses true guillotine (edge-to-edge) cuts that you can actually make safely on a table saw or track saw. Click any numbered step below the diagram to highlight that exact rip or crosscut line and see the exact fence measurement.',
          },
          {
            title: 'Compare Sheet Sizes & Save Leftover Offcuts',
            body: 'Click "4×8 vs 5×5 Size Test" to compare total material cost across 5 common sheet sizes side-by-side. When you finish a cut plan, click "Save Offcuts to Shop Rack" — any large usable leftovers (outlined in green dashes) are saved into your Shop Rack and automatically reused FIRST on future projects!',
          },
        ],
      },
      {
        id: 'linear-lumber-1d',
        heading: 'Cut & Cost Planning #2 — 1D Linear Lumber, Trim, Pipe & Extrusions',
        intro: 'Building a 2×4 workbench, face frames, baseboards, or an aluminum extrusion frame?',
        steps: [
          {
            title: 'List Every Length You Need',
            body: 'Enter each piece’s name, length, and quantity (for example: 4× Bench Legs at 34", 4× Aprons at 58"). Set your miter-saw blade kerf and end-trim (e.g., 1/4" to square factory ends).',
          },
          {
            title: 'Add All Stock Lengths Your Store Carries',
            body: 'List 8 ft, 10 ft, and 12 ft boards with their store prices. BenchCraft automatically mixes the best lengths (and any leftover drops in your Lumber Rack!) to give you the lowest total bill and least waste.',
          },
        ],
      },
      {
        id: 'boxespy-laser-studio',
        heading: 'Laser Tools #1 — Boxes.py Parametric Laser Box Studio',
        intro: 'Design snap-together finger-joint boxes, divider trays, and bendable wood boxes in exact 1:1 millimeters — ready for LightBurn, xTool Creative Space / Atomm, or Glowforge:',
        steps: [
          {
            title: 'Step 1 (Pro Tip): Cut the "Kerf Burn Comb" First!',
            body: 'Every laser beam vaporizes a tiny sliver of wood (called "burn" or kerf, usually 0.10–0.20 mm), and real 1/8" birch varies from 2.9 mm to 3.3 mm thick. Measure your sheet with digital calipers, pick "Kerf Burn Comb", cut it on scrap, and test which numbered slot gives your favorite snug press-fit. Type that number into the "Laser Burn (mm)" slider!',
          },
          {
            title: 'Step 2: Pick Your Box Style & Size',
            body: 'Choose Closed Box, Open Crate, Sliding Lid (auto-lowers the front wall and cuts side guide rails + a thumb hole), Grid Divider Tray (custom X×Y interlocking dividers), or Living-Hinge Flex Box (adds staggered bendable kerf slits around curved corners!).',
          },
          {
            title: 'Step 3: Export 1:1 SVG / DXF or Nest on a Sheet',
            body: 'Download 1:1 mm SVG or AutoCAD R12 DXF. Color layers import cleanly: Red = Through Cut, Blue = Score (note: for Living-Hinge Flex Boxes, set the Blue slit layer to Through Cut and run it BEFORE the Red outer cut!), Teal = Assembly Labels. Or click "Send Panels to 2D Sheet Optimizer" to see how many boxes fit on a full sheet.',
          },
        ],
      },
      {
        id: 'atomm-craft-lab',
        heading: 'Laser Tools #2 — Atomm Craft & Laser (Photo Engraving, Wizards & Settings)',
        intro: 'Prepare photos, batch coasters/signs/tags, and look up tested laser speeds & powers:',
        bullets: [
          {
            label: 'Photo-to-Laser Dithering & Live Mockup',
            detail: 'Upload any JPG/PNG photo (or test the 3 built-in emblems). Pick "Atkinson" for Baltic Birch/Basswood (prevents dark charring!) or "Floyd-Steinberg" for Slate and Acrylic. Click material swatches to preview the real engraved look — clicking Slate or Black Anodized Aluminum automatically turns on "Invert Image" because those materials engrave bright light-gray on a dark surface!',
          },
          {
            label: 'Craft Project Wizards',
            detail: 'Instantly generate 1:1 mm SVG & DXF files for 2-Layer Mandala Coasters (solid base + filigree top ring), Name Plaques / Cake Toppers (with kerf-matched slotted stand or cake stem), Keychain Tags, and Workshop Drawer Labels.',
          },
          {
            label: 'Tested Laser Settings & Red Safety List',
            detail: 'Filter 24 starting cut/score/engrave presets across 10W/20W/40W Diode, 40W/60W CO2, and 20W Fiber lasers — and always check the Red Safety Banner at the bottom.',
          },
        ],
        callout: {
          kind: 'warning',
          title: 'NEVER Laser Cut Hazardous Materials',
          text: 'Never put PVC, vinyl, faux leather (pleather), polycarbonate (Lexan), ABS plastic, fiberglass, or chrome-tanned leather in any laser. They release toxic chlorine/cyanide fumes and permanently corrode laser optics.',
        },
      },
      {
        id: 'offcuts-and-print',
        heading: 'Cut & Cost Planning #3 — Offcuts & Shopping (Shop Scrap Rack & Printable PDF)',
        intro: 'Take your plan straight to the lumber aisle and workshop bench:',
        steps: [
          {
            title: 'Track Your Shop Scrap Rack',
            body: 'Add leftover plywood drops or 2×4 pieces manually — or auto-save them from 2D Sheet Optimizer and 1D Linear Lumber. Keep the checkbox checked on any scrap you want BenchCraft to reuse before buying new stock.',
          },
          {
            title: 'Print a Clean Workshop PDF or Export CSV',
            body: 'Click "Print Workshop PDF" in the top right banner to generate an ink-friendly, white-background packet with your Shopping List, every 2D sheet layout, and numbered saw cut steps. Or click "CSV" to open your full cut list in Excel or Google Sheets.',
          },
        ],
      },
    ],
    glossary: [
      { term: 'Kerf', plainMeaning: 'The width of wood removed by your saw blade (usually 1/8" = 3.18 mm on a table saw) or melted away by a laser beam (~0.14 mm).' },
      { term: 'Guillotine Cut', plainMeaning: 'A straight cut going all the way from one edge of a panel to the other — required for safe, repeatable cuts on a table saw or panel saw.' },
      { term: 'Dithering', plainMeaning: 'Turning shades of gray in a photograph into tiny black-and-white laser dots (like a newspaper photo) so a laser can shade realistic portraits onto wood or slate.' },
      { term: 'DXF (R12) / 1:1 SVG', plainMeaning: 'Exact physical-scale 2D line drawings that open at real-world millimeter dimensions in LightBurn, xTool Creative Space, Glowforge, VCarve, and Fusion.' },
    ],
    faqs: [
      {
        q: 'Why does the Living-Hinge Flex Box say to cut the Blue slits before the Red outline?',
        a: 'If you cut the outer Red outline first, the piece can shift slightly or drop on the honeycomb bed before the hinge slits finish. Cutting interior slits first keeps everything locked in place!',
      },
      {
        q: 'Does BenchCraft upload my photos or cut lists to a server?',
        a: 'No! All photo dithering, cut optimization, SVG/DXF generation, and your Shop Offcut Rack run 100% locally inside your browser and save privately to your device.',
      },
    ],
  },

  // =========================================================================
  // 4. FREE MAKER CALCULATORS (/tools)
  // =========================================================================
  {
    slug: 'maker-calculators',
    track: 'studios',
    trackLabel: 'Tools & Studios',
    shortTitle: 'Maker Calculators',
    title: 'How to Use BenchCraft Free Workshop Calculators',
    subtitle: 'Quick, mistake-proof math for hardwood board feet, epoxy resin pours, 3D filament pricing, and tape-measure fractions.',
    seoTitle: 'How to Use BenchCraft Workshop Calculators — Board Foot, Epoxy Resin, Filament & Conversions',
    seoDescription:
      'Plain-English instructions for BenchCraft’s 4 free workshop calculators: Board Foot lumber pricing, Epoxy Resin volume & mix ratios, 3D Filament cost, and Fraction to MM conversions.',
    readMinutes: 4,
    badge: 'Shop Math',
    accentColor: '#D97706',
    launchPath: '/tools',
    launchLabel: 'Open Maker Calculators',
    quickSummary:
      'Skip scratch-paper errors before buying expensive walnut, mixing a 2-gallon epoxy pour, or quoting a 3D-printed commission. All four calculators update live as you type and include a 1-click Copy Quote button.',
    tryFirstRecipe: {
      title: 'Price a Hardwood Tabletop or Epoxy Pour in 30 Seconds',
      goal: 'Calculate exact material quantities with built-in shop waste buffers.',
      steps: [
        'Click "Tools" in the top bar, look inside the "Calculators" box, and click whichever calculator you need to expand it.',
        'Enter your real project dimensions (or add multiple board rows in the Board Foot calculator).',
        'Leave the recommended Waste / Overpour buffer on (15–20% for lumber, 10% for resin) so you never run short mid-build.',
        'Click "Copy Summary" to paste the breakdown directly into a customer quote, note, or shopping list.',
      ],
    },
    sections: [
      {
        id: 'four-calculators',
        heading: 'What Each of the 4 Calculators Solves',
        intro: 'Pick whichever calculator matches your current bench project:',
        bullets: [
          {
            label: '1. Board Foot & Hardwood Lumber Calculator',
            detail: 'Hardwood dealers sell rough wood in "quarters" (4/4 = 1" rough, 6/4 = 1.5" rough, 8/4 = 2" rough) priced per board foot. Add every board in your project, choose your waste percentage (15% for clean FAS wood, 20–25% for knotty/rustic boards), enter the yard’s price per board foot, and get the exact board feet and dollar total.',
          },
          {
            label: '2. Epoxy Resin Volume & Mix Ratio Calculator',
            detail: 'Switch between Rectangular pours (river tables, charcuterie boards, tabletop flood coats) and Round molds (coasters, clocks, lazy Susans). Pick your resin’s mix ratio (1:1 tabletop for thin pours up to 1/4", or 2:1 deep-pour for thick river channels up to 2") to get exact Part A + Part B measurements in fluid ounces, milliliters, and gallons — including a 10% overpour buffer for resin stuck to mixing cups.',
          },
          {
            label: '3. 3D Printing Filament & Shop Pricing Calculator',
            detail: 'Convert filament grams ↔ meters for PLA, PETG, ABS, ASA, TPU, and Carbon-Fiber Nylon. Factor in spool price, electricity watts, extra hardware (magnets/bolts), print failure buffer, and retail markup (typically 3×–5× direct cost) to quote custom 3D prints profitably.',
          },
          {
            label: '4. Workshop Conversions, Drill Bits & Kerf Chart',
            detail: 'Instantly convert tape-measure fractions (like 13/32") to decimal inches and exact millimeters, check standard fractional/metric drill bit clearances, and compare common saw blade kerf widths.',
          },
        ],
      },
    ],
    faqs: [
      {
        q: 'Why does the Board Foot calculator ask for 4/4 (1 inch) if my finished board will be 3/4 inch thick?',
        a: 'Lumber yards always charge you for the rough-sawn thickness BEFORE you plane it smooth! Always enter the rough thickness you are buying (4/4 = 1", 8/4 = 2") so your lumber-yard bill matches.',
      },
    ],
  },

  // =========================================================================
  // 5. LIVE DIRECTORY & SUGGEST A CHANNEL (/live, /suggest-channel)
  // =========================================================================
  {
    slug: 'live-directory-suggest',
    track: 'creators',
    trackLabel: 'Creators & Community',
    shortTitle: 'Live Feed App & Suggest',
    title: 'Using Live Streams, Standalone Live Feed App (PWA) & Suggest a Channel',
    subtitle: 'Catch live workshop builds, install BenchCraft Live Feed as a standalone monitor app, browse 69+ craft channels, and suggest new makers.',
    seoTitle: 'How to Use BenchCraft Live Maker Streams, Standalone Live Feed PWA App & Suggest a Channel',
    seoDescription:
      'Learn how to watch live woodworking and 3D printing streams, install the standalone Live Feed PWA monitor, pause-and-resume on YouTube, and suggest new YouTube channels.',
    readMinutes: 4,
    badge: 'Live & PWA',
    accentColor: '#DC2626',
    launchPath: '/live-feed',
    launchLabel: 'Open Live Feed App',
    quickSummary:
      'BenchCraft monitors 69+ maker YouTube channels and cleanly separates actual current livestreams from scheduled upcoming streams. You can even expand the Live Feed onto its own distraction-free page (/live-feed) and install it as a standalone app (PWA) to leave open on a second monitor, shop tablet, or phone.',
    tryFirstRecipe: {
      title: 'Open the Standalone Live Feed Monitor (or Suggest a Channel)',
      goal: 'Pin the Live Feed to your workshop screen or nominate a YouTube maker channel.',
      steps: [
        'Click "Expand / App" on the Homepage Live section (or visit /live-feed directly) to open the dark, distraction-free Live Feed Monitor.',
        'Choose how often it auto-refreshes (3m is default), optionally turn on "Keep Awake" (so your tablet stays lit) or "Alerts" (plays a gentle chime when someone goes live), and click "Install App" to pin it as a standalone app.',
        'Want to nominate a maker channel? Click "Suggest a Channel" on the homepage, /live, or /live-feed, paste their YouTube URL or @handle, pick a topic, and click Submit.',
      ],
    },
    sections: [
      {
        id: 'watching-live-and-directory',
        heading: '1. Live Now vs. Scheduled Upcoming + Smart YouTube Player',
        intro: 'Live broadcasts and future schedules are split cleanly into two separate sections on the Homepage, /live, and /live-feed:',
        bullets: [
          { label: 'Live Makerspace Broadcasts (Live Now)', detail: 'Shows only channels actively streaming right this second, complete with live thumbnails, pulsing red LIVE badges, and viewer counts.' },
          { label: 'Upcoming Maker Livestreams (No-Clutter Schedule Cards)', detail: 'Displayed in its own separate section using crisp, compact cards without thumbnails — just the title, creator, countdown & local start time, a quick "YouTube" reminder button, and "Preview →".' },
          { label: 'Pause & Resume "Open on YouTube" Button', detail: 'When watching a stream or video inside the BenchCraft pop-up player, clicking "Open on YouTube" automatically pauses the in-page player (so audio never plays twice!) and opens YouTube right at the timestamp you were watching.' },
          { label: 'Red LIVE Pill & Indigo Verified Maker Checkmark', detail: 'The "Live" button in the top navigation bar turns red whenever a tracked maker is live. A blue/indigo checkmark next to a creator’s name means the channel owner has verified their Discord account and actively maintains their Crafter Profile.' },
        ],
      },
      {
        id: 'standalone-live-pwa',
        heading: '2. Installing BenchCraft Live Feed as a Standalone Workshop App (PWA)',
        intro: 'Want a clean live-stream board you can leave up on a second monitor, garage iPad, or phone and glance at while working?',
        steps: [
          {
            title: 'Open the Expandable Live Feed Page (/live-feed)',
            body: 'Click the amber "Expand / App" button on the Homepage Live section or "Expand Live Feed (App)" on /live. It opens a dedicated dark-mode monitor with zero site navigation bars or ads.',
          },
          {
            title: 'Customize Auto-Refresh, Keep Awake, Alerts & Topic Filter',
            body: 'Pick an auto-refresh timer (2m, 3m, 5m, 10m, or Off), filter to just your favorite craft category (your choice saves automatically), toggle "Keep Awake" so your screen won’t go to sleep, or turn on "Alerts" to get a gentle notification chime the moment a maker goes live.',
          },
          {
            title: 'Install as a Standalone App (Windows, Mac, Android, or iPhone/iPad)',
            body: 'Click the amber "Install App" button in the top right of /live-feed. On Chrome or Edge it launches the one-click Install dialog; on iPhone/iPad Safari tap Share → "Add to Home Screen". Once installed, BenchCraft Live opens in its own app window with its own icon!',
          },
        ],
      },
      {
        id: 'suggest-channel-flow',
        heading: '3. Suggesting a New Maker YouTube Channel',
        intro: 'Whether you are recommending a channel you love or adding your own workshop:',
        steps: [
          {
            title: 'Instant Duplicate Check',
            body: 'As soon as you submit, BenchCraft checks if the channel is already in the directory — if it is, you get a one-click button straight to their existing Crafter Profile.',
          },
          {
            title: 'Fast Admin Review & Automatic Sync',
            body: 'New suggestions go straight into the BenchCraft admin inbox. Once approved, the channel is automatically added to the Live Monitor, Homepage Spotlight, and gets its own public /creator/@handle page immediately.',
          },
        ],
      },
    ],
    faqs: [
      {
        q: 'Can small or brand-new maker YouTube channels be suggested?',
        a: 'Absolutely! BenchCraft loves spotlighting emerging woodworkers, 3D printers, laser crafters, and garage makers of every channel size.',
      },
    ],
  },

  // =========================================================================
  // 6. CREATOR PROFILES, CLAIMS & CO-OWNERS (/creator/@handle)
  // =========================================================================
  {
    slug: 'creator-profiles-claims',
    track: 'creators',
    trackLabel: 'Creators & Community',
    shortTitle: 'Crafter Profiles & Claims',
    title: 'For Creators: Claiming & Customizing Your Crafter Profile (Including Co-Owners!)',
    subtitle: 'Turn your BenchCraft creator page into a full workshop profile with your bio, local info, shop links, featured builds, wall posts, and multi-owner Discord access.',
    seoTitle: 'Creator Guide: How to Claim & Manage Your BenchCraft Crafter Profile (Multi-Owner Support)',
    seoDescription:
      'Step-by-step guide for YouTube makers to claim their BenchCraft Crafter Profile with Discord, add co-owners/partners, customize local shop details, and publish wall posts.',
    readMinutes: 5,
    badge: 'For Creators',
    accentColor: '#5865F2',
    launchPath: '/live',
    launchLabel: 'Find Your Creator Profile',
    quickSummary:
      'Every tracked YouTube channel automatically gets its own shareable Crafter Profile page at benchcraft.cloud/creator/@yourhandle. Once you verify ownership with Discord, you (and any co-owners or workshop partners!) can customize your entire page anytime — like a craft-focused Facebook profile for your workshop.',
    tryFirstRecipe: {
      title: 'Claim Your Channel in 3 Simple Steps',
      goal: 'Link your Discord account to your BenchCraft profile and earn the Verified Maker checkmark.',
      steps: [
        'Find your channel in the Live & Creators Directory (/live) and click it to open your /creator/@handle page.',
        'Click "Claim This Profile" (or "Request Co-Owner Access" if a partner already claimed the channel) and click "Continue with Discord" to sign in.',
        'Enter your contact email and a short note (plus optionally paste your BC-XXXXXX verification code in your YouTube About section or mention it in our Discord) and submit!',
      ],
    },
    sections: [
      {
        id: 'what-you-can-customize',
        heading: 'What You Unlock Once Verified',
        intro: 'As soon as your Discord account is linked, a dark "Manage Profile" button appears at the top of your profile page. You can edit:',
        bullets: [
          { label: 'Cover Theme, Banner & Bio', detail: 'Pick a workshop color theme or paste a custom banner image, add your shop name, tagline, and full story.' },
          { label: 'Local Workshop & Availability Badges', detail: 'List your City, State/Province, Country, Business Hours, and toggle "Open for Custom Commissions" or "Local Pickup / Studio Visits" badges.' },
          { label: 'Website, Store & Social Links', detail: 'Add clickable buttons for your Etsy/Shopify store, website, contact email, phone, Instagram, TikTok, Facebook, Patreon, Printables, and GitHub.' },
          { label: 'Craft Specialties, Tools & Featured Projects', detail: 'Tag your craft skills, list the favorite shop tools you use, and showcase your top builds with photos, links, and pricing/status.' },
          { label: 'Studio Wall Posts', detail: 'Publish text updates, project photos, upcoming craft-fair appearances, or for-sale pieces directly to your profile timeline — and delete or update them anytime.' },
        ],
      },
      {
        id: 'multiple-owners',
        heading: 'Adding Multiple Owners / Co-Hosts to One Channel',
        intro: 'Run your YouTube channel or shop with a spouse, co-host, or studio manager? BenchCraft supports multiple verified Discord owners on the same channel!',
        steps: [
          {
            title: 'Partner Signs In With Their Own Discord Account',
            body: 'Even after the first owner is verified, your partner can visit the exact same /creator/@handle page and click "Request Co-Owner Access".',
          },
          {
            title: 'Admin Approves Co-Owner Without Replacing Anyone',
            body: 'Approving a co-owner request adds their Discord account alongside existing owners. Every linked co-owner gets full Manage Profile and Studio Wall posting access immediately.',
          },
        ],
        callout: {
          kind: 'tip',
          title: 'Channel Not Listed Yet?',
          text: 'Click "Suggest a Channel" on /live (check "I am the creator / owner") — once added, your /creator/@handle page is ready to claim right away!',
        },
      },
    ],
    faqs: [
      {
        q: 'Do my YouTube videos and live streams still update automatically after I customize my profile?',
        a: 'Yes! BenchCraft continues syncing your latest YouTube uploads, live streams, and scheduled premieres automatically alongside your custom bio, links, projects, and studio wall posts.',
      },
      {
        q: 'Can one Discord user own more than one channel profile?',
        a: 'Yes! If you run a main channel and a second shop/podcast channel, your single Discord account can be linked as a verified owner on both.',
      },
    ],
  },

  // =========================================================================
  // 7. COMMUNITY CHAT, DISCORD & VENDOR EVENTS (/community)
  // =========================================================================
  {
    slug: 'community-chat-events',
    track: 'creators',
    trackLabel: 'Creators & Community',
    shortTitle: 'Community & Events',
    title: 'Using Community Chat Rooms, Discord Sign-In & Vendor Events Calendar',
    subtitle: 'Chat live with fellow makers synced directly to Discord, find US & Canada craft fairs to sell your work, and submit local maker events.',
    seoTitle: 'How to Use BenchCraft Community Chat, Discord Bridge & US/Canada Craft Vendor Events Calendar',
    seoDescription:
      'Plain-English guide to joining BenchCraft topic chat rooms with Discord, browsing US and Canada craft fair vending fees, and submitting new maker vendor events.',
    readMinutes: 4,
    badge: 'Community',
    accentColor: '#4F46E5',
    launchPath: '/community',
    launchLabel: 'Open Community & Events',
    quickSummary:
      'BenchCraft Community bridges web chat rooms with the BenchCraft Discord server and hosts a searchable US & Canada Craft Vendor Events Calendar complete with booth costs, application fees, and jury deadlines.',
    tryFirstRecipe: {
      title: 'Explore Craft Fairs & Say Hello in Chat',
      goal: 'Find upcoming places to sell your handmade work and connect your Discord account.',
      steps: [
        'Click "Community" in the top bar (or jump straight to /community/events for the Events Calendar).',
        'In the Events Calendar, filter by US or Canada, search your state/province, and expand any event to view booth fee ranges, application fees, and the vendor apply link.',
        'Click "Sign in with Discord" to chat inside any craft topic room (messages sync live with Discord!) or click "Submit an Event" to add a local craft show.',
      ],
    },
    sections: [
      {
        id: 'discord-chat-rooms',
        heading: '1. Live Topic Chat Rooms (Synced With Discord)',
        intro: 'Every craft category on BenchCraft has its own dedicated Community room:',
        bullets: [
          { label: 'Sign In With Discord Once', detail: 'Click "Sign in with Discord" to authenticate safely via official Discord OAuth. Your Discord display name and avatar automatically appear on your messages.' },
          { label: 'Two-Way Sync', detail: 'Messages posted on BenchCraft appear in the matching Discord channel, and replies from Discord sync right back into the web room so nobody misses the conversation.' },
          { label: 'Share Build Photos & GIFs', detail: 'Attach work-in-progress shop photos or drop GIF links straight into chat while troubleshooting a cut, print, or finish.' },
        ],
      },
      {
        id: 'vendor-events-calendar',
        heading: '2. US & Canada Craft Vendor Events Calendar',
        intro: 'Looking for juried craft shows, indie maker markets, holiday bazaars, or Maker Faires where you can rent a booth and sell your creations?',
        steps: [
          {
            title: 'Filter by Country, State/Province & Event Type',
            body: 'Switch between All, United States, and Canada, pick a craft-show category (Juried Fine Craft, Indie Craft Market, Maker Faire, Holiday Market, Art & Craft Festival), or search by city.',
          },
          {
            title: 'Check Real Vending Costs Before Applying',
            body: 'Every event card shows estimated booth fee ranges, non-refundable jury/application fees, tent/electricity inclusions, emerging-artist discounts, expected attendance, and direct links to the organizer’s official vendor application.',
          },
          {
            title: 'Submit a Local Craft Show (Discord Members)',
            body: 'Signed in with Discord? Click "Submit an Event" inside the Events tab to share a craft market or maker fair in your area — include dates, city, booth cost details, and application URL so fellow makers can vend there too!',
          },
        ],
      },
    ],
    faqs: [
      {
        q: 'Do I have to join the Discord server to read Community chat or browse the Events Calendar?',
        a: 'No — anyone can read public chat rooms and browse all US & Canada craft vendor events without signing in. Discord sign-in is only required when posting messages or submitting new events.',
      },
    ],
  },

  // =========================================================================
  // 8. ADMIN STUDIO OWNER HANDBOOK (/studio)
  // =========================================================================
  {
    slug: 'admin-studio-guide',
    track: 'owners',
    trackLabel: 'Admin Studio',
    shortTitle: 'Admin Studio Playbook',
    title: 'Site Owner Handbook: Running BenchCraft From Admin Studio',
    subtitle: 'A plain-English daily operations guide for approving channel suggestions, linking creator Discord co-owners, running curation, and managing affiliates & ads.',
    seoTitle: 'BenchCraft Admin Studio Guide — Managing Channels, Claims, Affiliates, Discord & Automation',
    seoDescription:
      'Step-by-step operations manual for BenchCraft site owners covering Spotlight channel suggestions, multi-owner creator claims, Discord bridge setup, affiliate offers, and automation.',
    readMinutes: 6,
    badge: 'Site Owners',
    accentColor: '#1C1917',
    launchPath: '/studio',
    launchLabel: 'Open Admin Studio',
    quickSummary:
      'Admin Studio (/studio) is your password-protected control room. You never need to edit code to add YouTube channels, approve creator claims, link co-owners, approve community events, manage affiliate links, or update site settings.',
    tryFirstRecipe: {
      title: 'Your 5-Minute Weekly Owner Routine',
      goal: 'Keep the directory growing, creators verified, and fresh craft content flowing.',
      steps: [
        'Click "Admin Studio" in the top right and sign in with your owner credentials.',
        'Open the "Spotlight & Live" tab: approve any pending Community Channel Suggestions (1 click!) and review any Creator Ownership / Co-Owner Claims.',
        'Open "Discord Bridge" to check any newly submitted Community Vendor Events.',
        'Check "Revenue & Analytics" to see which calculators, articles, and affiliate gear cards are getting the most clicks.',
      ],
    },
    sections: [
      {
        id: 'spotlight-inbox',
        heading: '1. Spotlight & Live Tab (Channel Suggestions, Claims & Multi-Owner Linking)',
        intro: 'This tab controls every YouTube creator shown on the Homepage Spotlight and /live directory:',
        steps: [
          {
            title: 'Approve Community Channel Suggestions',
            body: 'At the top of Spotlight & Live, open "Community Channel Suggestions Inbox". You can tweak the pasted YouTube URL/@handle or choose a Topic Category inline, then click "Approve & Add" — BenchCraft automatically fetches the channel, adds it to the directory, and pulls its latest videos!',
          },
          {
            title: 'Approve Creator Ownership & Co-Owner Claims',
            body: 'In the "Creator Ownership Claims Inbox", verify the creator’s note or BC-XXXXXX verification code, then click Approve. Approving adds that Discord user as a verified owner WITHOUT removing any existing co-owners.',
          },
          {
            title: 'Manually Add or Remove Multiple Discord Owners',
            body: 'Next to any channel in the roster, click "Link Discord" / "Manage Owners". Pick a signed-in Discord member from the dropdown (or paste a Discord User ID) and click "Add Discord Owner". Click the × next to any individual owner chip to remove just that person.',
          },
          {
            title: 'Add a Channel Directly or Pause/Remove One',
            body: 'Paste any YouTube URL, @handle, Channel ID, or video URL into the top Add Channel box to add it immediately. Click "Active on Frontpage" to pause a channel without deleting it, or "Sync Channels & Live Feed" to refresh everyone on demand.',
          },
        ],
      },
      {
        id: 'pipeline-affiliates-ads',
        heading: '2. Automation Pipeline, Visitor Analytics, Status Banner & Affiliates',
        intro: 'How BenchCraft keeps content fresh, tracks visitors cleanly, communicates site issues, and stays monetized:',
        bullets: [
          { label: 'Automation Pipeline (Every 3 Hours + On-Demand)', detail: 'A Cloudflare scheduled job runs automatically every 3 hours to curate new craft news/videos, sync Discord rooms, check live channels, and match contextual tool cards. Click "Run Full Automation Cycle" or "Sync Channels & Live Feed" anytime for an immediate refresh.' },
          { label: 'Audience Intelligence & Visitor Analytics', detail: 'Open the "Revenue & Analytics" tab to see privacy-first visitor numbers: pageviews, unique daily visitors, most-visited pages (Tools, CAD, Cut & Laser, Creators, etc.), traffic sources & UTM links (like your YouTube video links), countries/regions, and device/browser split. Search bots and your own signed-in admin visits are automatically excluded, and you can click "Reset Analytics Data" whenever you want a fresh baseline.' },
          { label: 'Hidden Site Issue & Maintenance Banner', detail: 'Working on a site bug or temporary hiccup? Open the "Settings" tab (or click the "Site Issue Banner" pill at the top of Admin Studio), turn on "Show Banner on Live Site", pick a style (Investigating Issue, Planned Maintenance, or Info Notice), optionally tag the affected area, write a short plain-English message, and click Save. It appears immediately at the very top of benchcraft.cloud — and disappears completely (0 px) the moment you toggle it back off!' },
          { label: 'Affiliate Factory & Ad Manager', detail: 'View, add, edit, or toggle every tracked /go/ affiliate link across your approved NorthSky Supply, Qidi Tech, Creality US, and Amazon Associates programs, or manage direct sponsor slots.' },
          { label: 'IDs, Networks & Compliance (Settings)', detail: 'Update your Amazon Associate Tag, Awin Affiliate ID, YouTube Data API v3 Key (enables live concurrent viewer counts & scheduled countdowns), and optional Google AdSense ID — plus check the green Launch Readiness indicators.' },
        ],
      },
      {
        id: 'discord-and-topics',
        heading: '3. Discord Bridge, Community Events & Topic Management',
        intro: 'Keep your community rooms and craft categories organized:',
        bullets: [
          { label: 'Discord Bridge Tab', detail: 'Configure your Discord invite link, Guild ID, sync mode (two-way vs. outbound), posting policy (Discord OAuth vs. public nickname), and map each BenchCraft room to its matching Discord channel or webhook.' },
          { label: 'Events Moderation', detail: 'Review or delete community-submitted US & Canada vendor events right from the Events section.' },
          { label: 'Add / Manage Topics', detail: 'Click "+ Add Topic" in the main header (or "Manage Topics" on the topic bar) to create new makerspace categories with custom accent colors and RSS/YouTube keywords, or remove topics you no longer need.' },
        ],
      },
    ],
    faqs: [
      {
        q: 'Why do I see "RSS Mode" next to YouTube in Spotlight & Live?',
        a: 'BenchCraft automatically syncs every channel’s latest videos and live detection using free YouTube feeds even without an API key. Adding a free YouTube Data API v3 key in Settings unlocks exact live viewer counts and scheduled premiere countdowns.',
      },
      {
        q: 'Will deleting a channel suggestion delete an already-added channel?',
        a: 'No! Deleting a reviewed suggestion only cleans up the old history line inside the Suggestions Inbox — the channel itself stays live in your Spotlight roster.',
      },
    ],
  },
];

export const DOC_GUIDE_BY_SLUG = new Map<DocGuideSlug, DocGuide>(
  DOC_GUIDES.map((g) => [g.slug, g])
);
