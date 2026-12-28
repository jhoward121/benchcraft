# SKU 4 — Couple's Wall Key Rack (`8.5 × 4.5 in`)

**Role:** Mid-tier · Medium batch · Matching duo  
**Retail Band:** \$36–\$54  
**3D Model:** [`couples_key_rack.sc`](./couples_key_rack.sc) | **STEP:** [`couples_key_rack.step`](./exports/couples_key_rack.step)

---

## 1. Exported Files

| File | Format | Purpose |
| :--- | :--- | :--- |
| [`maple_faceplate_4.5mm.dxf`](./exports/maple_faceplate_4.5mm.dxf) | DXF (mm, closed loops) | Complete `7.75 × 3.75 in` faceplate **with `+0.35 mm` heart pocket cutout** |
| [`heart_pocket_only.dxf`](./exports/heart_pocket_only.dxf) | DXF (mm, closed spline) | Pocket vector only (for cutting onto pre-milled faceplate blanks in a jig) |
| [`keychain_left.stl`](./exports/keychain_left.stl) / [`.3mf`](./exports/keychain_left.3mf) | STL / 3MF (print-face oriented) | Left half-heart w/ interlocking puzzle tab & split-ring hole |
| [`keychain_right.stl`](./exports/keychain_right.stl) / [`.3mf`](./exports/keychain_right.3mf) | STL / 3MF (print-face oriented) | Right half-heart w/ matching puzzle socket (`0.30 mm` fit clearance) |

---

## 2. Parametric Dimensions

| Parameter | Expression / Value | Metric (mm) | Imperial (in) | Notes |
| :--- | :--- | :---: | :---: | :--- |
| `plaque_w × plaque_h × plaque_t` | `8.5 × 4.5 in × 9 mm` | `215.9 × 114.3 × 9.0` | `8.50 × 4.50 × 0.35` | Chamfered hardwood wall plaque |
| **Front edge chamfer** | `3.0 mm × 45°` | `3.0` | `0.118` | All 4 front edges |
| `kh_spacing` | **`6.00 in` exact** | **`152.4`** | **`6.00`** | Center-to-center rear keyholes |
| `face_w × face_h × face_t` | `7.75 × 3.75 in × 4.5 mm` | `196.85 × 95.25 × 4.5` | `7.75 × 3.75 × 0.18` | Maple ply face plate |
| `kc_clear` | `+0.35 mm` / side | **`+0.35`** | `0.014` | Pocket clearance over printed heart |
| **Keychain heart span** | Assembled pair | `58.0 × 48.5` | `2.28 × 1.91` | Interlocked pair |
| **Pocket cutout span** | `heart + 2 × kc_clear` | `58.7 × 49.2` | `2.31 × 1.94` | Drop-in gravity fit |
| `kc_t` | `5.2 mm` | **`5.2`** | `0.205` | Stands **0.7 mm proud** for easy grab! |
| **Puzzle tab / socket** | `Ø10.4` into `Ø11.0` | `0.30 mm` radial gap | — | Satisfying snap/slide lock |
| `ring_d` | `Ø4.6 mm` | `4.6` | `0.181` | Fits 25 mm stainless split rings |

---

## 3. Complete Cut List (Per Key Rack)

| Part | Material | Qty | Cut Size (mm) | Cut Size (in) | Notes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| Wall Plaque | 9 mm hardwood (walnut/cherry/oak) | 1 | `215.9 × 114.3 × 9.0` | `8.50 × 4.50 × 0.35` | 45° chamfer (`3 mm`), 2 keyholes |
| Face Plate | 4.5 mm maple ply | 1 | `196.85 × 95.25 × 4.5` | `7.75 × 3.75 × 0.18` | `maple_faceplate_4.5mm.dxf` |
| Left Keychain | PETG or PLA+ (`0.4 mm`, Color A) | 1 | `38.7 × 48.5 × 5.2` | `1.52 × 1.91 × 0.20` | `keychain_left.stl` |
| Right Keychain | PETG or PLA+ (`0.4 mm`, Color B) | 1 | `29.0 × 48.5 × 5.2` | `1.14 × 1.91 × 0.20` | `keychain_right.stl` |
| Split Rings | Stainless steel | 2 | `Ø25 mm` (~1″) | `1.00` | Heavy-duty flat or round split rings |
| Wall Screws/Anchors (opt.) | #6 drywall anchors + pan screws | 2 | — | — | Include paper drill template (`6.0 in` apart!) |

---

## 4. Woodshop Steps

1. **Cut Plaque Blanks:** Mill 9 mm hardwood flat; rip to `4.50 in` (`114.3 mm`), crosscut to `8.50 in` (`215.9 mm`).
2. **Chamfer Front Edges:** Run a clean **`3.0 mm` × 45° chamfer** on all 4 top edges at the router table (end grain first, then long grain to prevent tear-out).
3. **Drill Level Keyholes:** On the back face, mark exact **`6.00 in` (`152.4 mm`)** center-to-center spacing (`X = ±76.2 mm`, `Y = +26 mm` from centerline). Plunge **`5.5 mm` deep** (leaving `3.5 mm` front wall!) with a T-slot keyhole bit so the rack hangs dead level against drywall.
   - *(Note: Only use scroll saw/jigsaw if making a thicker wall-plaque recess for heavy car fobs.)*
4. **Pre-Oil Plaque:** Sand `180 → 220` grit and apply hardwax oil or matte wipe-on poly **before gluing** the maple face plate! Tape off the glue zone if using heavy wax oil so wood glue bonds directly to raw grain.

---

## 5. LightBurn (12W Diode) Settings & Workflow

| Order | Layer | Material | Mode | Suggested Starting Point (12W Diode) | Notes |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **1st** | `INITIALS_DATE` | 4.5 mm maple | Fill (`0.08 mm`) | `2600 mm/min · 30% · 1 pass` | Top band centered at `Y = +24 mm` |
| **2nd** | `HEART_POCKET` | 4.5 mm maple | Line (Cut) | `240 mm/min · 95% · 4–5 passes` | Exact **`+0.35 mm` clearance** built into DXF |
| **3rd** | `OUTER_FACE` | 4.5 mm maple | Line (Cut) | `240 mm/min · 95% · 4–5 passes` | Skip if using pre-cut `7.75 × 3.75 in` blank |

> **Fit Test Rule:** Print 1 test keychain pair in your production PETG/PLA+ profile and confirm it **drops into the heart pocket freely under its own weight** (and pulls back out effortlessly by its `0.7 mm` proud edge). If tight, adjust LightBurn outward kerf offset by `+0.05 mm` on the heart cutout only.

---

## 6. Flashforge Adventurer 5M Print Profiles (`0.4 mm` Nozzle)

- **Files:** [`keychain_left.3mf`](./exports/keychain_left.3mf) + [`keychain_right.3mf`](./exports/keychain_right.3mf) (flat on Z = 0)
- **Nozzle:** **`0.4 mm`** (use **`0.25 mm`** nozzle only if embossing customer micro-text/initials directly onto the keychain faces!)
- **Material:** **PETG or PLA+** (stronger pocket wear & key abrasion resistance than standard brittle PLA)
- **Settings:** **`0.16 mm` layer height** · **`4 walls`** · **`40% gyroid infill`** · Ironing top layer ON for heirloom look (optional)
- **Est. Print Time / Mass:** ~`22 min` · ~`11 g` per matched pair (batch 12 lefts in Color A, 12 rights in Color B!)

---

## 7. Assembly, Hardware & QC

1. **Glue Face Plate:** Center `Faceplate_Maple` on oiled `Plaque_Hardwood` (`9.5 mm` border margin all around). Clamp using flat **cauls** and wax paper so clamping pressure is even across the maple perimeter without cracking the thin bridge below the heart tip.
2. **Add Hardware:** Attach `Ø25 mm` stainless split rings through the `Ø4.6 mm` holes on both keychains using split-ring pliers (avoid scratching printed finish).
3. **Gravity Hang Check:** Interlock the two half-hearts, drop them straight into the maple pocket, tilt plaque slightly backward (5° wall lean), and lift each half straight out one-handed. Confirm zero sticking and zero snagging!
4. **Bonus Include:** Slip a printed `6.0 in` hole-spacing paper strip into the shipping box so customers can mount both screws level in 60 seconds.
5. **QC Checklist:**
   - [ ] Initials, date, and keychain color pair match checkout form
   - [ ] Keychains interlock smoothly (puzzle tab isn't forced or floppy)
   - [ ] Both halves drop cleanly into pocket and hang flat by gravity
   - [ ] Both rear keyholes are level & exact `6.00 in` apart
   - [ ] Split rings close tightly with zero spring-back gap
