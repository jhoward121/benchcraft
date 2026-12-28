# SKU 1 — Layered Keepsake Name Sign (`11 × 7 in`)

**Role:** Flagship · Medium batch · **Margin leader**  
**Retail Band:** \$55–\$85  
**3D Model:** [`layered_name_sign.sc`](./layered_name_sign.sc) | **STEP:** [`layered_name_sign.step`](./exports/layered_name_sign.step)

---

## 1. Exported Files

| File | Format | Purpose |
| :--- | :--- | :--- |
| [`backer_maple_4.5mm.dxf`](./exports/backer_maple_4.5mm.dxf) | DXF (mm, closed LWPOLYLINE) | Exact maple backer outer profile (`252.4 × 150.8 mm`) |
| [`banner_basswood_1.6mm.dxf`](./exports/banner_basswood_1.6mm.dxf) | DXF (mm, closed LWPOLYLINE) | Swallowtail ribbon banner (`190 × 22 mm`) |
| [`names_guide_1.6mm.dxf`](./exports/names_guide_1.6mm.dxf) | DXF (mm) | Reference vector placement guide for raised names |
| [`keyhole_jig.stl`](./exports/keyhole_jig.stl) / [`.3mf`](./exports/keyhole_jig.3mf) | STL / 3MF (print-face oriented) | Optional 0.4 mm PLA top-rail keyhole drill jig |

---

## 2. Parametric Dimensions & CAD Reconciliation

| Parameter | Expression / Value | Metric (mm) | Imperial (in) | Notes |
| :--- | :--- | :---: | :---: | :--- |
| `outer_w × outer_h` | `11 in × 7 in` | `279.4 × 177.8` | `11.00 × 7.00` | Finished outer frame |
| `frame_t` | `9 mm` | `9.0` | `0.354` | Stock thickness |
| `frame_w` | `0.75 in` | `19.05` | `0.750` | Ripped rail width |
| `rabbet_w × rabbet_d` | `0.25 in × 0.25 in` | `6.35 × 6.35` | `0.250 × 0.250` | Rear rabbet cut |
| `face_w` | `frame_w - rabbet_w` | `12.70` | `0.500` | Visible front frame border |
| `lip_t` | `frame_t - rabbet_d` | `2.65` | `0.104` | Front lip shadowbox reveal |
| **Sightline opening** | `outer - 2 × frame_w` | `241.3 × 139.7` | `9.50 × 5.50` | Visible artwork area |
| **Rabbet opening** | `outer - 2 × face_w` | `254.0 × 152.4` | `10.00 × 6.00` | Actual pocket inside rabbet |
| `exp_gap` | `0.8 mm` / side | `0.8` | `0.031` (`1/32″`) | Expansion clearance |
| `backer_w × backer_h` | `rabbet - 2 × exp_gap` | **`252.4 × 150.8`** | **`9.94 × 5.94`** | **Actual cut size for 11 × 7 in frame** |
| `backer_t` | `4.5 mm` | `4.5` | `0.177` | Maple ply backer |
| `bass_t` | `1.6 mm` | `1.6` | `0.063` (`1/16″`) | Banner & raised names |

> **⚠️ Dimension Reconciliation Check:** The initial rough note listed `10.5 × 6.5 in` for the maple backer. On an `11 × 7 in` outer frame with a `0.50 in` visible face on **both** left and right (`2 × 0.50 = 1.00 in`), the rabbet opening is **`10.0 × 6.0 in`**, so the backer must be **`252.4 × 150.8 mm` (`9.94 × 5.94 in`)** to include the 1/32″ expansion gap. (If you prefer a `10.5 × 6.5 in` backer, increase outer frame cuts to `11.5 × 7.5 in`.)

---

## 3. Complete Cut List (Per Sign)

| Part | Material | Qty | Cut Size (mm) | Cut Size (in) | Notes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| Top / Bottom Rails | 9 mm hardwood (walnut/cherry/oak) | 2 | `279.4 × 19.05 × 9.0` | `11.00 × 0.75 × 0.35` | 45° miter both ends (long point = 11″) |
| Left / Right Rails | 9 mm hardwood | 2 | `177.8 × 19.05 × 9.0` | `7.00 × 0.75 × 0.35` | 45° miter both ends (long point = 7″) |
| Backer Panel | 4.5 mm maple ply | 1 | `252.4 × 150.8 × 4.5` | `9.94 × 5.94 × 0.18` | Laser cut from `backer_maple_4.5mm.dxf` |
| Banner Ribbon | 1/16″ (1.6 mm) basswood | 1 | `190.0 × 22.0 × 1.6` | `7.48 × 0.87 × 0.06` | Laser cut from `banner_basswood_1.6mm.dxf` |
| Raised Names | 1/16″ (1.6 mm) basswood | 1 set | Fits `220 × 45 mm` zone | ~`8.7 × 1.8` | Custom welded script per order |
| Keyhole Drill Jig (opt.) | PLA (0.4 mm nozzle) | 1 (shop) | `76 × 30 × 12 mm` | `3.0 × 1.18 × 0.47` | Print once, reuse for whole batch |

---

## 4. Woodshop Steps

1. **Mill & Rip:** Flatten 9 mm hardwood stock; rip cleanly to **`0.75 in` (`19.05 mm`)** on the table saw with a featherboard and push stick.
2. **Cut Rabbet:** On the router table (or dado stack), mill a **`0.25 in` wide × `0.25 in` deep (`6.35 × 6.35 mm`)** rabbet along the inside rear edge of the full strip length before mitering.
   - *Tip:* Reducing rabbet depth to **`4.5 mm`** makes the maple backer sit dead flush with the rear face (recommended if using a metal sawtooth hanger). Keeping `6.35 mm` leaves a `1.85 mm` rear recess and a `2.65 mm` front shadowbox reveal.
3. **Miter 45°:** Use a dialed 45° miter sled with stop blocks:
   - Cut 2 long rails to **`11.00 in` (`279.4 mm`)** tip-to-tip.
   - Cut 2 short rails to **`7.00 in` (`177.8 mm`)** tip-to-tip.
4. **Dry-Fit:** Tape-wrap all 4 corners and verify the `252.4 × 150.8 mm` maple backer drops in with ~`1/32 in` (`0.8 mm`) play on each side.
5. **Rear Hanging Hardware:** Drill/rout the top-rail keyhole centered at `X = 0` (`5.5 mm` deep, `3.5 mm` front wall left) using `Keyhole_Jig_PLA` — **note:** because `face_w` is `12.7 mm`, drill carefully so the Ø7.5 mm entry does not break into the rabbet shoulder. *(Alternative: screw/mortise a small brass keyhole plate or sawtooth hanger centered on the top rail or rear rabbet.)*

---

## 5. LightBurn (12W Diode) Settings & Workflow

> Always run a quick scrap coupon test per plywood lot — moisture and glue lines vary.

| Layer | Material | Mode | Suggested Starting Point (12W Diode) | Air Assist | Bed Setup |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `01_SCORE_GUIDE` | 1/16″ basswood | Line (Score) | `1800 mm/min · 18% · 1 pass` | Light | Pin / honeycomb bed |
| `02_ENGRAVE_DATE` | 1/16″ basswood | Fill (0.08 mm line) | `2400 mm/min · 32% · 1 pass` | Light | Masking tape optional |
| `03_CUT_BASSWOOD` | 1/16″ basswood | Line (Cut) | `420 mm/min · 85% · 2 passes` | **ON (High)** | **Raise on pins/honeycomb** to avoid flashback |
| `04_CUT_MAPLE` | 4.5 mm maple ply | Line (Cut) | `240 mm/min · 95% · 4–5 passes` | **ON (High)** | Honeycomb + masking tape |

**Layer Sequence (per order):**
1. Import [`banner_basswood_1.6mm.dxf`](./exports/banner_basswood_1.6mm.dxf). **Score the banner outline guide first** so date/tagline placement stays dead center, then **fill-engrave date**, then **cut perimeter**.
2. Cut customer's welded script names (keep letters joined with bridges or export an engraved alignment score on the maple backer!).
3. Pre-batch maple backers (`backer_maple_4.5mm.dxf`) in bulk before orders arrive.

---

## 6. Optional 3D Print — Keyhole Drill Jig (Flashforge 5M)

- **File:** [`keyhole_jig.3mf`](./exports/keyhole_jig.3mf) (already oriented flat on Z = 0)
- **Nozzle / Layer:** `0.4 mm` nozzle · `0.20 mm` layers · `3 walls` · `20%` gyroid
- **Material:** PLA or PETG (~`11 g`, ~`22 min`)
- **Usage:** Hook the rear `6 mm` alignment lip over the top back edge of `Frame_Top`, align center pencil mark, clamp lightly, and plunge router/drill guide.

---

## 7. Assembly, Finishing & QC

1. **Sand:** Progress `180 → 220` grit on frame rails, maple backer, and basswood edges (avoid rounding crisp laser edges).
2. **Contrast Finish:**
   - **Frame rails:** Dark walnut / espresso stain or natural oil finish.
   - **Maple backer:** Stain **darker** than basswood (e.g., Golden Oak / Warm Walnut) and let cure completely before gluing.
   - **Basswood banner & raised names:** Keep **natural** with 1–2 light mist coats of matte clear spray lacquer/poly (never oil-stain before wiping glue).
3. **Glue-Up:**
   - Seat maple backer inside frame rabbet (dry or with tiny corner dabs of silicone/flex caulk — allow expansion). Glue & pin-brad the 45° miter corners (`23 ga` micro-pins or painter's-tape clamp + strap clamp).
   - Use a disposable thin **scoring alignment template** (scrap cardboard/paper cutout) to position raised names & banner dead center.
   - Bond basswood pieces using **dots of wood glue + tiny CA gel dabs** (instant grab while PVA cures permanently). Wipe zero squeeze-out!
4. **QC Checklist:**
   - [ ] Names spelling & date match checkout form **character-for-character**
   - [ ] No laser char/flashback visible on basswood faces or edges
   - [ ] All 4 miter corners tight (no visible light gap)
   - [ ] Sign hangs **plumb & level** from rear hanger on test screw
   - [ ] Back signed/stamped with shop mark + padded corners for shipping
