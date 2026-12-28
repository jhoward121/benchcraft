# Valentine's Day Batch Production Playbook

Master shop reference for all four Valentine's Day SKUs — linking every parametric SolidCraft model (`.sc`), CAD exchange file (`.step`), LightBurn-ready laser vector (`.dxf`), Flashforge Adventurer 5M print file (`.stl`/`.3mf`), and step-by-step build/cut guide.

---

## 1. SKU Lineup & Margin Matrix

| # | SKU | Role & Batch | Personalization | Nozzle · Retail Band | Model & Guide |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Layered Keepsake Name Sign** | Flagship · Med (Margin leader) | Names, date, tagline | Laser only (opt. 0.4 mm jig) · **\$55–\$85** | [BUILD_GUIDE.md](./01-layered-name-sign/BUILD_GUIDE.md) · [`layered_name_sign.sc`](./01-layered-name-sign/layered_name_sign.sc) |
| **2** | **Hidden-Latch Keepsake Box** | Premium · Low–med | Lid initials, inner note (≤60 chars) | 0.4 mm (PLA/PETG + TPU) · **\$48–\$72** | [BUILD_GUIDE.md](./02-hidden-latch-box/BUILD_GUIDE.md) · [`hidden_latch_box.sc`](./02-hidden-latch-box/hidden_latch_box.sc) |
| **3** | **Reasons I Love You Token Stand** | Entry · Fast | Base text, 10–25 notes | No print (opt. 0.6 mm jar lid) · **\$24–\$38** | [BUILD_GUIDE.md](./03-token-stand/BUILD_GUIDE.md) · [`token_stand.sc`](./03-token-stand/token_stand.sc) |
| **4** | **Couple's Wall Key Rack** | Mid-tier · Med | Initials, date, keychain color pair | 0.4 mm (0.25 mm micro-text) · **\$36–\$54** | [BUILD_GUIDE.md](./04-couples-key-rack/BUILD_GUIDE.md) · [`couples_key_rack.sc`](./04-couples-key-rack/couples_key_rack.sc) |

> **Costing Note:** Retail bands assume local lumber/plywood, Sunlu/Elegoo filament, small hardware, shop time, and storefront fees. Re-benchmark COGS and labor minutes after completing Week 1 prototype runs using the tracking table in §6 below.

---

## 2. Critical Engineering Reconciliations Caught in CAD

Modeling all four SKUs parametrically in SolidCraft surfaced four dimensional subtleties **before** cutting production lumber or printing parts:

1. **SKU 1 Frame vs. Backer Width (`10.5 × 6.5 in` vs. `10.0 × 6.0 in`):**
   - If you keep exact **11 × 7 in** outer frame dimensions, rip 9 mm stock to **0.75 in (19.05 mm)**, and cut a **0.25 × 0.25 in (6.35 × 6.35 mm)** rabbet, the front face is **0.50 in (12.7 mm)** wide, the sightline is **9.5 × 5.5 in**, and the rabbet opening is **10.0 × 6.0 in (254.0 × 152.4 mm)**.
   - With a 1/32″ (0.8 mm) expansion gap per side, the maple backer MUST be cut to **`252.4 × 150.8 mm` (`9.94 × 5.94 in`)** — **not** `10.5 × 6.5 in`. (To use a `10.5 × 6.5 in` backer, either build the outer frame to `11.5 × 7.5 in`, or narrow the rail stock to `0.50 in` total.)
2. **SKU 1 Rear Rabbet Depth & Keyhole Clearance:**
   - A `0.25 in` (`6.35 mm`) deep rabbet in `9 mm` stock leaves a `2.65 mm` front shadowbox lip and `1.85 mm` recess behind the `4.5 mm` maple backer.
   - The full-thickness `12.7 mm` (`0.50 in`) top frame rail is tight for a standard keyhole bit. Model includes a compact `Ø7.5 mm / 4.2 mm` slot pocket (`5.5 mm` deep); recommended shop alternative is a flush brass sawtooth/keyhole plate or reducing rabbet depth to `4.5 mm`.
3. **SKU 2 Dado Depth Sets Exact `6.5 × 4.5 in` Panel Size:**
   - On `9 mm` walls (`177.8 × 127.0 mm` outer → `159.8 × 109.0 mm` inner cavity), cutting **`3.0 mm` deep × `4.8 mm` wide** dadoes yields an exact **`6.5 × 4.5 in` (`165.1 × 114.3 mm`)** maple bottom and lid panel with `~0.35 mm` slip/expansion gap per side.
4. **SKU 3 Heart Token vs. Jar Lid Slot Clearance:**
   - Raw spline tokens exported from CAD measured `52.66 × 46.80 mm`, which would be tight in a `54.0 mm` jar-lid slot on a 0.6 mm nozzle. The generated [`heart_token_nest_24.dxf`](./03-token-stand/exports/heart_token_nest_24.dxf) normalizes every token to **exact `2.00 × 1.80 in` (`50.80 × 45.72 mm`)** with a **3.0 mm** nest gap so they drop effortlessly through the `54.0 × 6.5 mm` slot. (If cutting directly from `heart_token_single.dxf`, scale to `96.5%` in LightBurn or widen the lid slot in CAD.)

---

## 3. Checkout Personalization Schema

Collect these exact fields at checkout so incoming orders drop straight into LightBurn jig templates with zero back-and-forth:

| Field | Applies To | Constraint / Validation |
| :--- | :--- | :--- |
| `names_spelling` | SKU 1, SKU 4 | Exact capitalization & ampersand (`&` vs `+`) — auto-confirm customer typo check |
| `optional_date` | SKU 1, SKU 4 | Date or `Est. YYYY` (optional blank allowed) |
| `tagline` | SKU 1 | Max 28 chars (fits banner ribbon cleanly at ≥ 8 mm text height) |
| `box_inner_note` | SKU 2 | **Max 60 chars** (single line or 2×30 wrapped inside lid) |
| `token_count` | SKU 3 | `10` / `15` / `20` / `25` |
| `token_notes` | SKU 3 | Numbered list matching `token_count`, **max 26 chars per heart** |
| `keychain_color_pair` | SKU 4 | Two core stocked filament colors (e.g. Crimson + Slate Navy, Blush + Charcoal) |
| `fulfillment_method` | All | `Shipped` vs `Local Pickup` (sets box packaging + shipping cutoff) |

---

## 4. Pre-Batch Neutral Stock & Print Queue (Target: 10–15 Sets)

Batching neutral blanks ahead of the Valentine's rush keeps **active per-order personalization under 25 minutes**:

### Woodshop Pre-Batch (1 Afternoon)
- **SKU 1 (×12):** Rip 9 mm frame stock to `0.75 in`, rabbet `0.25 × 0.25 in`, miter 45° rails (`279.4 mm` & `177.8 mm` long point). Pre-cut & stain `252.4 × 150.8 mm` maple backers. Keep basswood masked for on-demand cuts.
- **SKU 2 (×10):** Mill 9 mm walls (`177.8 × 76.2 mm` ×20, `127.0 × 76.2 mm` ×20), rout `3.0 × 4.8 mm` dadoes, tape-clamp & glue miter boxes, split lids after cure, rout interior latch mortises, sand to 220. Pre-cut `165.1 × 114.3 mm` maple lids & bottoms (hold final engraving until ordered).
- **SKU 3 (×15):** Laminate paired 9 mm hardwood blanks (`152.4 × 57.15 mm`), cut `5.0 × 10.0 mm` 10° slot, chamfer top edges, oil/seal. Pre-cut blank maple heart tokens in 24-up sheets only if doing unengraved backs; normally engrave-first before cutting perimeters!
- **SKU 4 (×12):** Cut `215.9 × 114.3 mm` hardwood plaques, chamfer 45° top edge (`3 mm`), drill twin keyholes `6.0 in` (`152.4 mm`) apart, apply oil finish. Pre-cut `196.85 × 95.25 mm` maple faceplates (leave heart pocket + initials un-lasered or jig-registered).

### Flashforge Adventurer 5M Pre-Print Queue
| Batch Plate | Nozzle | Filament | Parts / Plate | Est. Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Plate A** | `0.4 mm` | Sunlu/Elegoo PLA or PETG | 1× `keyhole_jig.stl` (optional) | One-time shop drill template |
| **Plate B** | `0.4 mm` | PLA+ or PETG (2 core colors) | 12× `snap_latch_body.stl` + 12× `snap_latch_keeper.stl` | SKU 2 hidden latches |
| **Plate C** | `0.4 mm` | **Dry** 95A TPU | 4× `tpu_tray_liner.stl` + 16× `tpu_bumper.stl` (repeat 3×) | SKU 2 silent cushioned interiors |
| **Plate D** | `0.4 mm` | PETG / PLA+ (Color A & Color B) | 12× `keychain_left.stl` (Color A) + 12× `keychain_right.stl` (Color B) | SKU 4 interlocking duos |
| **Plate E** | `0.6 mm` | PLA / PETG (Rose / Matte Red / Cream) | 4–6× `jar_lid_threaded.stl` (upside down, NO supports) | SKU 3 optional jar upgrade |

---

## 5. Fast Custom Drop-In Workflow (< 25 Min Per Order)

1. Save one locked **LightBurn Jig Template (`.lbrn2`)** per SKU with corner L-stop pins taped onto the honeycomb bed.
2. Put **only** the customer-variable text on a dedicated unlocked `TEXT_SWAP` layer (all cut outlines, alignment guides, and score lines stay locked).
3. **Order intake flow:** Pull neutral pre-finished wood blank → drop into honeycomb L-stop jig → import customer text (for SKU 3, use **LightBurn Variable Text / CSV** directly against the 24 `ENGRAVE_ZONE` boxes in `heart_token_nest_24.dxf`) → run Engrave → Cut → peel masking → glue/assemble → QC photo → pack.

---

## 6. Week 1 Prototype Costing Log (Template)

Fill in actuals from Prototype #1 of each SKU to finalize retail pricing:

| SKU | Lumber / Ply (\$) | Filament (g / \$) | Hardware / Packaging (\$) | Laser + Print + Shop Time (min) | Actual COGS (\$) | Target Retail (\$) | Gross Margin (%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1. Name Sign | | — | | | | \$55–\$85 | |
| 2. Hidden-Latch Box | | | | | | \$48–\$72 | |
| 3. Token Stand | | | | | | \$24–\$38 | |
| 4. Couple's Key Rack | | | | | | \$36–\$54 | |
