# BenchCraft User Guide & Plain-English Handbook

Welcome to **BenchCraft** (`https://benchcraft.cloud`)!  
This handbook explains every part of the site in plain, everyday workshop English — no programming or engineering jargon required.

> **Interactive Version Online:** You can also search, browse, and print every guide live on the site at **https://benchcraft.cloud/docs** (or click **Docs** in the top navigation bar).

---

## Quick Map of BenchCraft

| What You Want to Do | Where to Go |
| --- | --- |
| Browse woodworking, 3D printing, laser & craft news + saved YouTube releases | **Homepage** (`/`) |
| Design a 3D-printable part (Gridfinity, bolts, signs, enclosures) & export STL/3MF | **3D CAD Studio** (`/cad`) |
| Plan plywood sheet cut lists, 2×4 lumber, Boxes.py laser boxes, or photo engraving | **Cut & Laser Studio** (`/cut`) |
| Calculate board feet, epoxy resin pours, 3D filament cost, or fraction ↔ mm conversions | **Maker Calculators** (`/tools`) |
| Watch live streams, browse 68+ creator hubs, or suggest a new YouTube channel | **Live & Creators** (`/live` or `/suggest-channel`) |
| Claim or customize your Crafter Profile (including multiple co-owners!) | **Crafter Profile** (`/creator/@yourhandle`) |
| Join craft chat rooms synced with Discord or find US/Canada craft fairs to vend at | **Community & Events** (`/community`, `/community/events`) |
| Approve channel suggestions, creator claims, co-owners, affiliates & site settings | **Admin Studio** (`/studio`) |

---

## 1. Getting Around the Homepage & Channel Spotlight (`/`)

1. **Top Navigation Bar:** Jump straight to **3D CAD**, **Cut & Laser**, **Tools**, **Live & Creators** (turns red when a tracked maker is live!), **Community**, **Docs**, **+ Add Topic**, or **Admin Studio**.
2. **Channel Spotlight (Top of Page):** Shows live streams, scheduled upcoming streams, and new uploads from BenchCraft's saved YouTube creators.
   - Click any video to play it right on the page.
   - Click any creator's name to open their full Crafter Profile (`/creator/@handle`).
   - Click **Suggest a Channel** to recommend your favorite maker (or your own channel!).
   - Creators with a blue/indigo **Verified Maker** checkmark have verified their Discord account and manage their own profile.
3. **Current News & High-Traffic Feed (Below Spotlight):** Filter by **Latest Mix**, **High-Traffic Videos**, **Current News & Press**, or **Original Guides**, or switch craft categories across the topic bar (**For You**, **Wood & Traditional Craft**, **Digital Fabrication**, **Electronics, Robotics & Code**, etc.).

---

## 2. BenchCraft 3D CAD Studio (`/cad`)

Design 3D-printable parts directly in your web browser — no downloads or paid CAD licenses needed.

### Moving Around
- **Rotate view:** Hold Left-Click on empty space and drag.
- **Zoom:** Mouse scroll wheel (or trackpad pinch).
- **Pan sideways:** Hold Right-Click (or `Shift` + Left-Click) and drag.
- **Move / Rotate / Scale a selected part:** Press `W` (Move), `E` (Rotate), or `R` (Scale), or click the toolbar icons.
- **Drop to Bed:** Snaps a floating shape cleanly down to `Z = 0 mm` on the build plate.

### Carving Holes (Tinkercad Style)
1. Drop your main shape (e.g., **Box** or **Enclosure**) onto the bed.
2. Add a second shape (e.g., **Cylinder**) and change its Operation from **Solid** to **Hole** in the right Inspector panel.
3. Move the translucent Hole where you want the cutout (make it ~2 mm taller than the Solid so it punches cleanly all the way through). BenchCraft automatically subtracts Holes when previewing and exporting!

### Ready-Made 3D Print Generators
Pick from 20+ parametric makerspace shapes in the left catalog and tweak sliders:
- **Gridfinity Bins & Baseplates** (standard 42 mm grid with optional scoops/magnets)
- **Metric Bolts, Nuts & Brass Heat-Set Insert Bosses** (M3–M12 with print clearances)
- **IKEA Skadis Pegboard Hooks, Dust-Port Adapters, Project Enclosures, Gears & Hinges**
- **3D Name Signs & Scannable QR Code Plaques** (great for shop Wi-Fi or booth PayPal/Etsy links!)

### Power Features Made Easy
- **Prompt-to-CAD:** Type plain English like *"Make a 2x3 Gridfinity bin 42mm tall"* to generate parts automatically.
- **2D Sketch Pad:** Draw a flat custom outline and **Extrude** it up into 3D or **Revolve** it like a lathe into knobs/bushings.
- **Named `#Variables`:** Define `#wall = 3` once and type `#wall` into multiple dimensions so one edit resizes everything together.
- **Overhang Check & Export:** Pick your printer bed (Bambu, Creality, Qidi, Prusa, Ender) and filament to check red overhang warnings, weight, and cost — then click **Export → 3MF** or **STL** to open in your slicer (or **SVG** for flat laser templates).

---

## 3. BenchCraft Cut & Laser Studio (`/cut`)

An all-in-one workshop planner uniting **5 tools** with instant **Inches (including tape-measure fractions like `24 3/4`) ↔ Metric (`mm`)** switching and 100% local auto-save:

### Tab 1 — 2D Sheet Optimizer (Plywood, MDF & Laser Sheets)
1. Pick your **Saw Blade Kerf** (e.g., `1/8"` table saw, `3/32"` thin-kerf, track saw, CNC bit, or `0.2 mm` laser) and factory edge trim.
2. Enter your parts with Length, Width, and Quantity.
   - Click the **Grain Lock** icon (`Grain`) if veneer grain must run lengthwise, or unlock (`Rot`) to allow 90° rotation.
   - Toggle `[T][B][L][R]` **Edge Banding** buttons on exposed edges to calculate exact tape roll footage.
3. Click any numbered step under **Table-Saw Guillotine Cut Sequence** to illuminate that exact edge-to-edge rip or crosscut on the sheet diagram with the exact fence setting.
4. Click **4×8 vs 5×5 Size Test** to compare total sheet cost and waste across 5 standard sheet sizes side-by-side and apply the cheapest winner in 1 click.
5. Click **Save Offcuts to Shop Rack** so reusable drops (green dashed boxes) are automatically used FIRST on future projects!

### Tab 2 — 1D Linear Lumber (2×4s, Trim, Pipe & Aluminum Extrusions)
- Enter all cut lengths and list every board length your store sells (8 ft, 10 ft, 12 ft, or metric extrusions) with prices.
- BenchCraft automatically mixes stock lengths + your saved shop lumber drops for minimum waste and prints exact saw-stop marks.

### Tab 3 — Boxes.py Laser Box Studio
- Choose from **6 parametric laser designs**: **Closed Box**, **Open Crate**, **Sliding Lid** (grooved rails + finger pull), **Grid Divider Tray** (interlocking X×Y dividers), **Living-Hinge Flex Box** (staggered kerf-bend curves), and **Kerf Burn Comb**.
- **First-time tip:** Measure your plywood with calipers, cut the **Kerf Burn Comb** on scrap, test which numbered slot gives your favorite snap fit, and enter that number as your **Laser Burn (mm)**.
- Export exact **1:1 mm SVG** or **AutoCAD R12 DXF** (`Red` = Cut, `Blue` = Score/Flex — cut Blue slits BEFORE Red perimeter on Flex Boxes!, `Teal` = Labels), or click **Send Panels to 2D Sheet Optimizer** to pack multiple boxes onto a sheet!

### Tab 4 — Atomm Laser & Craft Lab
- **Photo-to-Laser Dithering & Live Mockups:** Upload any photo (or test 3 sample emblems), pick **Atkinson** (best for birch/basswood!) or **Floyd-Steinberg** (slate/acrylic), preview it live on wood, walnut, slate, leather, or anodized aluminum (remember **Invert Image** is auto-enabled for light-engraving dark slate/aluminum!), and download 1-bit PNG or 1:1 SVG.
- **Craft Project Wizards:** Generate instant 1:1 SVG/DXF files for **2-Layer Mandala Coasters**, **Name Plaques / Cake Toppers**, **Keychain Tags**, and **Workshop Drawer Labels**.
- **Tested Laser Material Settings:** Filter 24 starting speed/power/pass presets across Diode, CO2, and Fiber lasers — and ALWAYS observe the **NEVER LASER CUT** safety list (no PVC, vinyl, pleather, polycarbonate, ABS, fiberglass, or chrome-tanned leather!).

### Tab 5 — Shop Offcuts Rack, Shopping List & Printable PDF
- Manage your 2D sheet scrap rack and 1D lumber drop rack, see your combined store Shopping List + dollar estimate, and click **Print Workshop PDF** in the top banner for a clean, white-background shop binder packet.

---

## 4. Free Workshop Calculators (`/tools`)

- **Board Foot & Hardwood Lumber (`/tools/board-foot-calculator`):** Enter rough quarter thickness (`4/4` = 1", `6/4` = 1.5", `8/4` = 2"), board widths/lengths, waste % (15–25%), and price per board foot.
- **Epoxy Resin Volume (`/tools/epoxy-resin-calculator`):** Switch Rectangular vs. Round molds and 1:1 tabletop vs. 2:1 deep-pour mix ratios with an automatic 10% overpour buffer.
- **3D Printing Filament & Cost (`/tools/filament-cost-calculator`):** Convert meters ↔ grams across PLA/PETG/ABS/TPU/PA-CF and compute true print cost + suggested retail pricing.
- **Workshop Conversions & Kerf (`/tools/workshop-conversions`):** Instant fraction ↔ decimal ↔ mm conversions, drill bit sizes, and saw kerf clearances.

---

## 5. Live Streams, Creator Directory & Suggesting a Channel (`/live`)

- Check who is **LIVE right now** or has **Upcoming** scheduled streams across 68+ curated makers.
- Search by creator name or `@handle`, filter by craft topic, and spot verified creators by their indigo **Verified Maker** checkmark.
- Click **Suggest a Channel** (available on the homepage Channel Spotlight, `/live`, the footer, or directly at `/suggest-channel`) to nominate any YouTube maker or submit your own channel.

---

## 6. For Creators: Claiming & Managing Your Crafter Profile (`/creator/@handle`)

1. Open your channel's page from `/live` (e.g., `/creator/@yourhandle`).
2. Click **Claim This Profile** (or **Request Co-Owner Access** if your partner/co-host already claimed it!) and sign in with **Discord**.
3. Submit your contact email and short verification note (optionally drop the `BC-XXXXXX` code in your YouTube About section or Discord for fastest approval).
4. Once approved, click **Manage Profile** to customize your banner, bio, local city/state, **Open for Commissions** / **Local Pickup** badges, shop/website/social links, favorite tools, featured builds, and publish **Studio Wall Posts**.
5. **Multiple Owners Supported:** Two or more partners can each link their own Discord accounts to the same channel profile with full edit access.

---

## 7. Community Chat Rooms, Discord & US/Canada Craft Vendor Events (`/community`)

- **Chat Rooms:** Sign in with Discord to chat in craft-aligned rooms synced two-way with the BenchCraft Discord server (supports photo attachments and GIFs).
- **Vendor Events Calendar (`/community/events`):** Filter juried craft shows, indie markets, holiday markets, and Maker Faires across the **United States and Canada**, inspect real booth fee ranges, jury/application fees, and direct apply links.
- **Add Your Own Event:** Signed-in Discord community members can click **Submit an Event** to share local craft fairs and vending opportunities.

---

## 8. Site Owner Guide — Admin Studio (`/studio`)

Sign in at `/studio` to operate BenchCraft without touching code:
- **Spotlight & Live (Your Daily Inbox):**
  - **Community Channel Suggestions Inbox:** Edit handle/category if needed and click **Approve & Add** to resolve YouTube, add the channel, and sync videos in 1 click.
  - **Creator Ownership Claims Inbox:** Approve ownership or co-owner claims in 1 click (never overwrites existing owners!).
  - **Manage Owners (`N`):** Directly add multiple Discord accounts to any channel or remove individual co-owners (`×`).
- **Automation Pipeline:** Runs automatically every 30 minutes; click **Run Pipeline Now** for an instant refresh.
- **Affiliate Factory & Ad Manager:** Manage approved **NorthSky Supply**, **Qidi Tech**, **Creality US**, and **Amazon Associates** links and sponsor slots.
- **Discord Bridge & Settings:** Configure Discord channels/webhooks, YouTube Data API v3 key, affiliate IDs, and check Launch Readiness indicators.
