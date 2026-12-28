# SKU 2 — Hidden-Latch Keepsake Box (`7 × 5 × 3 in`)

**Role:** Premium · Low–medium batch  
**Retail Band:** \$48–\$72  
**3D Model:** [`hidden_latch_box.sc`](./hidden_latch_box.sc) | **STEP:** [`hidden_latch_box.step`](./exports/hidden_latch_box.step)

---

## 1. Exported Files

| File | Format | Purpose |
| :--- | :--- | :--- |
| [`lid_crest_inlay_1.6mm.dxf`](./exports/lid_crest_inlay_1.6mm.dxf) | DXF (mm, closed spline) | 1/16″ basswood heart crest inlay (~`58.5 × 52.8 mm`) |
| [`lid_panel_4.5mm.dxf`](./exports/lid_panel_4.5mm.dxf) | DXF (mm, closed LWPOLYLINE) | Exact `6.5 × 4.5 in` (`165.1 × 114.3 mm`) maple bottom & lid panel |
| [`snap_latch_body.stl`](./exports/snap_latch_body.stl) | STL (print-face oriented) | Flashforge 5M `0.4 mm` — compliant spring-jaw latch body |
| [`snap_latch_keeper.stl`](./exports/snap_latch_keeper.stl) | STL (print-face oriented) | Flashforge 5M `0.4 mm` — chamfered catch keeper |
| [`tpu_tray_liner.stl`](./exports/tpu_tray_liner.stl) | STL (print-face oriented) | Flashforge 5M `0.4 mm` — dry 95A TPU floor liner w/ finger notch |
| [`tpu_bumper.stl`](./exports/tpu_bumper.stl) | STL (print-face oriented) | Flashforge 5M `0.4 mm` — Ø6 × 1.6 mm corner bumper (print ×4) |

---

## 2. Parametric Dimensions

| Parameter | Expression / Value | Metric (mm) | Imperial (in) | Notes |
| :--- | :--- | :---: | :---: | :--- |
| `box_l × box_w × box_h` | `7 × 5 × 3 in` | `177.8 × 127.0 × 76.2` | `7.00 × 5.00 × 3.00` | Closed outer box |
| `wall_t` | `9 mm` | `9.0` | `0.354` | Mitered hardwood walls |
| `base_h` / lid height | `54.0` / `22.2` | `54.0` / `22.2` | `2.13` / `0.87` | Split on table saw after glue-up |
| `dado_d × dado_w` | `3.0 × 4.8 mm` | `3.0 × 4.8` | `0.118 × 0.189` | Gives **exact `6.5 × 4.5 in`** panels |
| `reveal_h` | `6.0 mm` | `6.0` | `0.236` | Skirt below bottom / rim above lid |
| `panel_l × panel_w` | `box - 2*wall + 2*dado - 0.7` | **`165.1 × 114.3`** | **`6.50 × 4.50`** | Maple ply bottom & lid |
| **Interior cavity (XY)** | `box - 2*wall` | `159.8 × 109.0` | `6.29 × 4.29` | Clear interior opening |
| **Usable interior height** | `above liner → under lid` | `52.2` (`40.5` base) | `2.06` (`1.59` base) | With `3.0 mm` TPU liner installed |
| `mortise_d` | `4.0 mm` | `4.0` | `0.157` | Leaves `5.0 mm` solid outer front wall |
| `inlay_t` | `1.6 mm` | `1.6` | `0.063` (`1/16″`) | Flush recessed basswood heart crest |
| `liner_t` | `3.0 mm` | `3.0` | `0.118` | `158.8 × 108.0 mm` (0.5 mm fit/side) |

---

## 3. Complete Cut List (Per Box)

| Part | Material | Qty | Cut Size (mm) | Cut Size (in) | Notes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| Front / Back Walls | 9 mm hardwood | 2 | `177.8 × 76.2 × 9.0` | `7.00 × 3.00 × 0.35` | 45° miter both ends (long point = 7″) |
| Left / Right Walls | 9 mm hardwood | 2 | `127.0 × 76.2 × 9.0` | `5.00 × 3.00 × 0.35` | 45° miter both ends (long point = 5″) |
| Bottom & Lid Panels | 4.5 mm maple ply | 2 | `165.1 × 114.3 × 4.5` | `6.50 × 4.50 × 0.18` | Cut from `lid_panel_4.5mm.dxf` |
| Lid Crest Inlay | 1/16″ basswood | 1 | `58.5 × 52.8 × 1.6` | `2.30 × 2.08 × 0.06` | `+0.08 mm` kerf offset for press fit |
| Snap Latch Body | PLA / PETG (0.4 mm) | 1 | `28.0 × 14.0 × 7.5` | `1.10 × 0.55 × 0.30` | `snap_latch_body.stl` |
| Snap Latch Keeper | PLA / PETG (0.4 mm) | 1 | `22.0 × 11.0 × 6.9` | `0.87 × 0.43 × 0.27` | `snap_latch_keeper.stl` |
| Tray Floor Liner | Dry 95A TPU (0.4 mm) | 1 | `158.8 × 108.0 × 3.0` | `6.25 × 4.25 × 0.12` | `tpu_tray_liner.stl` |
| Corner Bumpers | Dry 95A TPU (0.4 mm) | 4 | `Ø6.0 × 1.6` | `Ø0.24 × 0.06` | `tpu_bumper.stl` |
| Hardware | #4 × 3/8″ pan/flat screws | 4 | — | — | Optional backup with CA/epoxy |
| Rear Hinges (optional) | Brass mini box hinges | 2 | ~`16 × 13 mm` | — | If building hinged rather than lift-off |

---

## 4. Woodshop Steps

1. **Mill Walls Square:** Plane/resaw hardwood to uniform `9.0 mm` thickness; rip to **`3.00 in` (`76.2 mm`)** height.
2. **Rout Dadoes:** Before cutting miters, run two **`3.0 mm` deep × `4.8 mm` wide** dadoes along the inside face of all four walls:
   - Bottom dado centered at **`8.4 mm`** from bottom edge (`6.0 mm` skirt foot below).
   - Top dado centered at **`8.4 mm`** from top edge (`6.0 mm` top reveal above).
3. **Miter 45° Corners:** Cut 2 long walls (`7.00 in` tip-to-tip) and 2 short walls (`5.00 in` tip-to-tip). Verify corners square against a machinist square.
4. **Glue-Up (Closed-Box Method):** Apply glue to all 4 miters, lay the bottom and lid panels dry inside the dadoes (no glue in panel centers so wood can breathe — tiny glue dots at center only if desired), fold closed using **blue painter's tape hinge method**, clamp gently with corner pads.
5. **Split Lid on Table Saw:** Once cured, set blade fence to **`54.0 mm` (`2.13 in`)** from base bottom and cut all 4 sides cleanly (place thin cardboard shims in the kerf on the 3rd/4th cuts so the lid never pinches!). Sand saw marks flat on 220 grit glass/granite plate.
6. **Rout Hidden Latch Mortises:** On the inside center of the front wall:
   - **Base front wall:** `29.0 mm` wide × `16.0 mm` tall × **`4.0 mm` deep** (leaves `5.0 mm` outer wall).
   - **Lid front wall:** `23.0 mm` wide × `12.0 mm` tall × **`4.0 mm` deep**.

---

## 5. LightBurn (12W Diode) Settings & Workflow

| Layer | Material | Mode | Suggested Starting Point (12W Diode) | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `01_LID_ART_ENGRAVE` | 4.5 mm maple | Fill (`0.08 mm` interval) | `2600 mm/min · 30% · 1 pass` | Lid initials around crest pocket |
| `02_INNER_NOTE` | 4.5 mm maple (underside) | Fill (`0.08 mm` interval) | `2800 mm/min · 28% · 1 pass` | Max **60 chars** — flip & align to jig |
| `03_INLAY_POCKET` | 4.5 mm maple | Fill (multi-pass pocket) | `1800 mm/min · 75% · 3–4 passes` | Measure depth until **exact `1.6 mm`** |
| `04_CREST_CUT` | 1/16″ basswood | Line (Cut) + **`+0.08 mm` Kerf Offset** | `420 mm/min · 85% · 2 passes` | Test-fit dry into pocket; sand lightly if snug |

> **Flush Inlay Tip:** Always laser the `lid_crest_inlay_1.6mm.dxf` **with Kerf Offset set outward (`+0.08 mm` to `+0.10 mm` depending on your diode spot size)** so the crest presses in cleanly without visible gap lines.

---

## 6. Flashforge Adventurer 5M Print Profiles (`0.4 mm` Nozzle)

### PLA / PETG — Snap Latch & Keeper
- **Files:** [`snap_latch_body.stl`](./exports/snap_latch_body.stl) + [`snap_latch_keeper.stl`](./exports/snap_latch_keeper.stl)
- **Settings:** `0.20 mm` layer height · **`3 walls`** · **`25% gyroid infill`** · no supports · print flat (orientations pre-set so layer lines run lengthwise along the compliant flex arms!)
- **Est. Print Time / Mass:** ~`18 min` · ~`4 g` per box set (batch 12 sets per plate!)

### Dry 95A TPU — Tray Liner & Bumpers
- **Files:** [`tpu_tray_liner.stl`](./exports/tpu_tray_liner.stl) + [`tpu_bumper.stl`](./exports/tpu_bumper.stl) (×4)
- **Settings:** **Dry filament first (50°C, 4+ hrs)** · `0.20 mm` layers · `3 walls` · `15% gyroid` · **slow outer walls (`25–35 mm/s`)** · retraction `0.8 mm` @ `25 mm/s` · textured PEI bed + thin glue stick release layer!
- **Est. Print Time / Mass:** ~`42 min` · ~`24 g` per liner + bumpers

---

## 7. Assembly, Finishing & QC

1. **Inlay & Finish Exterior:** Glue basswood crest flush into lid pocket with thin PVA, weight flat under wax paper, sand flush at 220 grit. Wipe **2 coats matte wipe-on poly or hardwax oil** on exterior walls + lid.
2. **Install Hidden Latch:** Test-fit `Snap_Latch_Body` and `Snap_Latch_Keeper` dry inside the mortises to confirm crisp click and clean lid seating. Fasten with small dots of 2-part epoxy + #4 × 3/8″ screws (do NOT over-torque screws into 5 mm hardwood wall).
3. **Bumpers & Liner:** CA-dot the 4 TPU bumpers on the base corner rim so lid closes silently. Press-fit the dry `TPU_Tray_Liner` onto the bottom panel (finger notch toward front or back).
4. **QC Checklist:**
   - [ ] Lid closes flush with an even seam and crisp hidden snap engagement
   - [ ] Crest inlay completely flush to touch (no snagging edge)
   - [ ] Inner lid note spelled accurately, centered, and char-free
   - [ ] Zero wood rattle; TPU liner removable cleanly via finger notch
