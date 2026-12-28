# SKU 3 — "Reasons I Love You" Token Stand (`6 × 2.25 × 0.71 in`)

**Role:** Fast-batch entry item  
**Retail Band:** \$24–\$38  
**3D Model:** [`token_stand.sc`](./token_stand.sc) | **STEP:** [`token_stand.step`](./exports/token_stand.step)

---

## 1. Exported Files

| File | Format | Purpose |
| :--- | :--- | :--- |
| [`heart_token_single.dxf`](./exports/heart_token_single.dxf) | DXF (mm, closed spline) | Single heart token reference (scale `96.5%` if matching jar slot) |
| [`heart_token_nest_24.dxf`](./exports/heart_token_nest_24.dxf) | DXF (mm, layered) | **24-up LightBurn batch nest** (`6 × 4`, exact `3.0 mm` gap, `50.80 × 45.72 mm` tokens + `ENGRAVE_ZONE` boxes!) |
| [`accent_heart_1.6mm.dxf`](./exports/accent_heart_1.6mm.dxf) | DXF (mm, closed spline) | Optional 1/16″ basswood front accent heart (`24.7 × 19.4 mm`) |
| [`jar_lid_threaded.stl`](./exports/jar_lid_threaded.stl) / [`.3mf`](./exports/jar_lid_threaded.3mf) | STL / 3MF (print-face upside down!) | Optional 0.6 mm Regular-Mouth Mason Jar lid w/ drop slot & internal coil thread |

---

## 2. Parametric Dimensions

| Parameter | Expression / Value | Metric (mm) | Imperial (in) | Notes |
| :--- | :--- | :---: | :---: | :--- |
| `base_l × base_w` | `6 × 2.25 in` | `152.4 × 57.15` | `6.00 × 2.25` | Pre-batch hardwood stand blank |
| `base_h` | `2 × 9 mm` | `18.0` | `0.709` (~`0.75″`) | Doubled 9 mm stock laminated flat |
| `slot_w × slot_d` | `5.0 × 10.0 mm` | `5.0 × 10.0` | `0.197 × 0.394` | Fits `4.5 mm` maple tokens cleanly |
| `slot_tilt` | `10°` backward | — | — | Holds heart token upright & readable |
| `slot_length` | `116 mm` | `116.0` | `4.57` | Display 1–2 featured tokens side by side |
| `token_w × token_h` | `2.00 × 1.80 in` | **`50.80 × 45.72`** | **`2.00 × 1.80`** | Exact normalized size in `heart_token_nest_24.dxf` |
| `token_t` | `4.5 mm` | `4.5` | `0.177` | Maple ply tokens (10–25 per order) |
| **Nest sheet bbox (24-up)** | `6 × 4`, `3 mm` gap, `5 mm` margin | `329.8 × 201.9` | `12.98 × 7.95` | Fits standard `16 × 12 in` maple ply sheet |
| **Jar lid OD / bore** | `Ø76.0` / `Ø69.0 mm` | `76.0 / 69.0` | `2.99 / 2.72` | Standard Regular-Mouth Mason Jar (`4.23 mm` pitch) |
| **Jar lid token slot** | `54.0 × 6.5 mm` | `54.0 × 6.5` | `2.13 × 0.26` | `1.6 mm` width / `1.0 mm` thick clearance per side |

---

## 3. Complete Cut List (Per Order)

| Part | Material | Qty | Cut Size (mm) | Cut Size (in) | Notes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| Base Blank (×2 layers) | 9 mm hardwood | 2 | `152.4 × 57.15 × 9.0` | `6.00 × 2.25 × 0.35` | Face-glued to `18 mm` block |
| Heart Tokens | 4.5 mm maple ply | 10–25 | `50.80 × 45.72 × 4.5` | `2.00 × 1.80 × 0.18` | Batch-nested (`heart_token_nest_24.dxf`) |
| Accent Heart (opt.) | 1/16″ basswood | 1 | `24.7 × 19.4 × 1.6` | `0.97 × 0.76 × 0.06` | Front decorative emblem on base |
| Threaded Jar Lid (opt.) | PLA / PETG (`0.6 mm`) | 1 | `Ø76.0 × 18.5` | `Ø2.99 × 0.73` | Upside-down, **no supports** |
| Presentation Bundle | Jute twine / linen pouch | 1 | — | — | Holds remaining tokens neatly |

---

## 4. Woodshop Steps

1. **Laminate Base Blanks:** Face-glue paired `9 mm` hardwood strips into `2.25 in`-wide slabs (press flat with clamps/cauls). Once cured, rip/crosscut to **`6.00 in` (`152.4 mm`)** lengths.
2. **Cut Angled Slot:** Tilt table saw blade to **`10°`** (or use router table jig), set height to **`10.0 mm`**, and cut a **`5.0 mm` wide** display slot centered slightly behind midline (`Y = +6 mm` leaves generous front room for base engraving + accent heart). Stop-kerf to `116 mm` OR run through-slot for even faster batch milling!
3. **Chamfer Edges:** Run a crisp **`2.0 mm` × 45° chamfer** along all four top edges using router table or hand block plane.
4. **Finish:** Sand `180 → 220` grit, blow clean, wipe **1–2 coats hardwax oil or satin wipe-on poly on base only** (leave tokens natural/raw or lightly sealed).

---

## 5. LightBurn (12W Diode) Batch Nesting Workflow

The nested DXF [`heart_token_nest_24.dxf`](./exports/heart_token_nest_24.dxf) has three clean layers:
- **`SHEET_OUTLINE` (Cyan):** Framing/output **OFF** — visual guide showing `329.8 × 201.9 mm` sheet fit.
- **`ENGRAVE_ZONE` (Blue):** Tool/output **OFF** — centered `30 × 18 mm` safe text boxes for rapid **LightBurn Variable Text (CSV)** drop-in!
- **`CUT` (Red):** Output **ON** — 24 heart token perimeters spaced with exact **`3.0 mm` gap**.

| Order | Layer | Mode | Suggested Starting Point (12W Diode) | Notes |
| :---: | :--- | :--- | :--- | :--- |
| **1st** | `TEXT_NOTES` (custom CSV) | Fill (`0.08 mm`) | `2800 mm/min · 30% · 1 pass` | **ALWAYS engrave before cutting** so sheet stays flat & registered! |
| **2nd** | `BASE_TEXT` (on stand) | Fill (`0.08 mm`) | `2600 mm/min · 32% · 1 pass` | Run on pre-finished base dropped in L-stop jig |
| **3rd** | `CUT` | Line (Cut) | `240 mm/min · 95% · 4–5 passes` | Air assist **ON (High)**; add tiny tabs if tokens shift |

> **Masking Trick:** Cover the top face of your maple ply sheet with **medium-tack paper transfer tape** before nesting. Peel tape immediately after cutting = **zero smoke sanding** across 25 tokens (saves ~10 min per order!).

---

## 6. Optional 3D Print — Regular-Mouth Jar Lid (Flashforge 5M, `0.6 mm` Nozzle)

- **File:** [`jar_lid_threaded.3mf`](./exports/jar_lid_threaded.3mf) (pre-oriented **top-face down on Z = 0**)
- **Nozzle / Layer:** **`0.6 mm` nozzle** · **`0.28 mm` layer height** · **`3 walls`** · **`20%` gyroid** · **NO supports**
- **Material:** PLA or PETG (~`28 g`, ~`32 min` on Flashforge 5M!)
- **Fit Check:** Thread directly onto a real Ball/Kerr Regular-Mouth Mason Jar first (different glass mold lots vary ±0.3 mm; adjust XY Hole Compensation `+0.15 mm` in OrcaSlicer/FlashPrint if tight). Verify a `50.8 × 4.5 mm` heart token drops cleanly through the top slot.

---

## 7. Assembly & QC

1. Remove masking tape (or sand faces lightly at `220 grit` if cut unmasked).
2. Test-seat 1–2 featured heart tokens in the base's 10° slot; confirm upright balance and readable angle.
3. Glue optional `1/16″` basswood front accent heart onto oiled base with two tiny CA gel dots.
4. Tie remaining tokens neatly with jute twine or slip into linen drawstring pouch (or load into jar if jar-lid upgrade ordered).
5. **QC Checklist:**
   - [ ] Exact token count matches order (`10`, `15`, `20`, or `25`) — count twice!
   - [ ] Every custom note proofread against checkout list; zero duplicate/missing lines
   - [ ] Hero token sits securely at 10° tilt with zero wobble
   - [ ] If jar lid ordered: spins smoothly onto glass jar & tokens drop freely through slot
