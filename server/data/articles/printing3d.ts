import type { EditorialArticleSeed } from './woodworking.js';

export const PRINTING3D_ARTICLES: EditorialArticleSeed[] = [
  {
    externalId: 'editorial-3dp-01',
    topicSlug: '3d-printing',
    title: "Designing Snap-Fits in PETG That Don't Crack on the Third Open",
    summary:
      'Cantilever snap latches fail for two predictable reasons: printing them upright across layer lines and skipping the root fillet. Here are the dimensions that actually survive daily use.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-16T11:40:00.000Z',
    thumbnailUrl: '/editorial/3d-printing.svg',
    viewCount: 304,
    body: `Everybody who designs 3D printed enclosures hits the same wall eventually. You model a slick tool-free lid with four crisp snap-fit tabs, print it in PETG because everyone says PETG bends instead of snapping, press the lid shut with a satisfying click, and snap two tabs clean off the first time you open it to swap a battery.

PETG does flex further than standard PLA before yielding, roughly 2 to 3 percent strain if you treat it right. The catch is that FDM parts are nowhere near isotropic. A tab bent across its layer lines fails at a fraction of the filament's datasheet tensile strength, and sharp internal corners concentrate all the stress into one unfortunate extrusion bead.

## Orient the Flex Along the Print Bed

Whenever the geometry allows, lay cantilever snap arms flat on the XY build plate so the nozzle lays continuous perimeter loops straight down the length of the flexing beam. If your enclosure box forces vertical latches on the walls, consider printing separate U-shaped clip inserts flat on the bed and sliding them into dovetail slots on the case body. That five-minute CAD detour turns fragile vertical hooks into parts that easily handle hundreds of cycles.

If you truly have no choice and must print a tab vertically along the Z axis, bump your nozzle temperature up by 8 to 10 C (say 248 C instead of 238 C for standard PETG) and knock part cooling fan speed down to 20 or 30 percent on those layers so the polymer bonds harder between stacked passes.

## Taper the Beam and Fillet the Root

A constant-thickness cantilever puts almost 100 percent of the bending load right at the base where the tab meets the wall. That's why they always break right at the root.

Make three small adjustments in CAD:

- **Taper thickness from base to tip:** Start at roughly 1.6 mm thick at the root and taper down to 0.9 or 1.0 mm near the catch hook. That spreads bending stress along the full arm length instead of one hinge line.
- **Add a generous root fillet:** Put at least a 0.8 mm to 1.2 mm fillet (or tear-drop relief cut) where the beam meets the housing wall. Never leave a sharp 90-degree inside corner.
- **Match wall count to nozzle width:** With a 0.4 mm nozzle, a 1.6 mm arm prints as four clean perimeter lines with zero jittery gap-fill zigzagging down the middle.

## Keep the Undercut Modest and Ramp the Return

New designers almost always oversize the catch hook. You do not need a 2.5 mm overhang to hold an electronics cover closed. For a 14 mm long PETG arm, a 0.8 mm to 1.1 mm undercut with a 30-degree lead-in ramp on the nose and a 45-degree return angle behind it holds firmly while still releasing cleanly when pushed with a thumb.

If you want a permanent, one-way snap, make the back face 90 degrees. If you plan to open the lid again without reaching for a flathead screwdriver, keep that return face sloped at 40 to 50 degrees and give your mating slot 0.25 mm of side clearance so elephant's foot never wedges the tab sideways.`,
  },
  {
    externalId: 'editorial-3dp-02',
    topicSlug: '3d-printing',
    title: 'Heat-Set Brass Inserts: Hole Sizing, Iron Temps, and Pull-Out Failures',
    summary:
      'Stop melting M3 inserts straight into undersized holes with a conical soldering tip. Proper hole tapers, 220 C iron settings, and flush seating double pull-out resistance.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-20T20:12:00.000Z',
    thumbnailUrl: '/editorial/3d-printing.svg',
    viewCount: 341,
    body: `Once you start building shop jigs, CNC dust shoes, or enclosures that get opened more than twice, self-tapping machine screws straight into plastic get old fast. Two assemblies later the threads strip out into white dust. Knurled brass heat-set inserts fix that permanently—until the first time you sink one slightly crooked and ooze melted PETG right up into the internal threads.

Getting repeatable, rock-solid inserts takes zero exotic gear, just the right hole geometry and a little patience with the soldering iron.

## Size the Hole to the Minor Knurl, Not the Outer Diameter

Grab digital calipers and measure the smooth pilot step at the bottom of your brass insert, plus the outer diameter across the knurls. Cheap assortment boxes from online marketplaces vary wildly—two "M3 x 5 mm" inserts from different vendors can differ by 0.6 mm in outer width!

For standard Ruthex or CNC Kitchen-style tapered M3 inserts (roughly 4.6 mm outer knurl), a **4.0 mm straight hole** works nicely in PLA and PETG, with a 0.4 mm chamfer on the top entry edge. If you are using straight-walled cheap cylindrical inserts (often 5.0 mm OD), size the hole to 4.4 mm and make the hole at least 1.5 mm deeper than the insert itself. That empty sump at the bottom catches displaced molten plastic instead of forcing it backward up through the screw hole.

Equally critical: give the boss **at least 4 perimeters (1.6 mm+ of solid wall)** around the hole. If the brass melts straight through two thin shells into sparse 15 percent gyroid infill, there is nothing there to hold it when you torque the bolt down.

## Turn the Iron Down More Than You Think

Running a soldering iron at 350 C because that is where you left it for lead-free solder turns PLA into a smoking crater in half a second. Set the iron roughly **15 to 25 C above your normal print temperature**:

- **PLA:** 210–220 C
- **PETG:** 245–260 C
- **ABS / ASA:** 265–280 C

Use a dedicated brass heat-set tip if you install more than a dozen of these a year. Standard pointed soldering tips jam deep inside the M3 threads and often yank the hot insert back out halfway as you withdraw the iron.

## Let Gravity Push, Then Flatten Flush

Rest the pilot lip of the insert in the hole, set the tip gently inside, and apply light straight-down pressure. Wait two seconds for heat to soak into the brass before pushing. You should feel the insert glide smoothly downward in three to four seconds without muscling it.

Stop pushing about 0.3 mm before it sits completely flush, pull the iron straight up, and immediately press a cold flat steel ruler or scrap aluminum bar across the top face for five seconds. That pushes the insert dead square to the surface and flattens any tiny volcano ridge of melted plastic around the rim so mating parts sit perfectly flush. One last tip: whenever possible, design your joint so the screw pulls the insert *back through* the bulk of the printed part rather than trying to rip it straight out the installation face.`,
  },
  {
    externalId: 'editorial-3dp-03',
    topicSlug: '3d-printing',
    title: "Why Dry PETG Still Strings (And When It's Your Nozzle, Not Moisture)",
    summary:
      'Baking your spool for six hours at 65 C fixes popping bubbles, not every cobweb on your build plate. Check worn brass tips, travel speed, and over-retraction before blaming humidity.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-24T17:50:00.000Z',
    thumbnailUrl: '/editorial/3d-printing.svg',
    viewCount: 263,
    body: `Ask any 3D printing forum why your PETG print looks like it went through a cotton candy machine and twenty replies will immediately tell you to dry your filament. Half the time they're right—PETG drinks ambient humidity off a basement shelf in forty-eight hours.

But what about the days when you just pulled a spool fresh out of a 65 C dryer after eight hours, zero popping or steam puffs come out of the hotend, and yet thin hairs still bridge between every mounting post on your part? At that point, drying it for another day just wastes electricity. Look at three mechanical culprits instead.

## 1. You Are Retracting Too Far on a Direct-Drive Head

Old Bowden-era wisdom (4 to 6 mm retraction) still floats around online profiles. Run 4 mm of retraction on a modern short-path direct-drive extruder and you pull molten PETG up into the cold break, trap tiny air pockets, and lose pressure control right before the next travel move. Those trapped air bubbles expand back out of the nozzle during travel and ooze fine wisps across open gaps.

On a direct-drive printer, keep PETG retraction short—usually **0.6 mm to 1.2 mm** at 30 to 40 mm/s—and pair it with a modest 0.2 mm to 0.4 mm Z-hop (or turn Z-hop completely off during test towers to see if the vertical lift itself is pulling strings up like taffy).

## 2. Check for a Coated or Worn Nozzle Tip

PETG loves sticking to brass. If even a tiny smear of burned black filament clings to the exterior flat around your nozzle orifice, that tacky gunk drags across fresh extrusions, collects tiny boogers, and strings them between towers on every travel move. Heat the hotend to 240 C and scrub the outside of the nozzle clean with a brass wire brush (avoid touching the heater/thermistor wires!).

Also look closely at nozzle hours. If you printed even half a spool of matte PLA, glow-in-the-dark, or carbon-fiber filament through a standard brass 0.4 mm nozzle, the orifice is already worn wider and ragged. A chipped lip never shears molten filament cleanly during a wipe move. Swapping to a fresh $8 hardened steel or nickel-plated copper nozzle fixes "mystery stringing" faster than any slicer tweak.

## 3. Slow Travels and Over-Extrusion

PETG is naturally viscous and sticky. If your non-printing travel speed sits down at 120 mm/s, the hot nozzle lingers in open air long enough for gravity and residual pressure to drool a strand across the gap. Crank non-print travel speeds up to **250–350 mm/s** (or whatever your frame comfortably handles without skipping steps) and enable "Avoid crossing walls" in OrcaSlicer or PrusaSlicer so travel moves stay tucked inside infill whenever possible.

Finally, check your flow ratio. Even 3 percent over-extrusion on PETG builds tiny ridges along top skins that the nozzle plows through on the next pass, picking up fresh plastic to smear elsewhere. Drop flow ratio from 1.00 to 0.96, run a quick two-tower string test, and watch half the cobwebs vanish on the spot.`,
  },
  {
    externalId: 'editorial-3dp-04',
    topicSlug: '3d-printing',
    title: '0.6 mm Nozzles for Functional Shop Parts: Speed Gains vs. Thread Tolerance',
    summary:
      'Switching from 0.4 mm to 0.6 mm cuts tool-holder and bracket print times nearly in half while boosting layer strength, though fine printed threads take a hit.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-29T14:05:00.000Z',
    thumbnailUrl: '/editorial/3d-printing.svg',
    viewCount: 229,
    body: `Almost every desktop printer ships with a 0.4 mm brass nozzle screwed in, so most makers never touch it until a clog forces their hand. That makes total sense if you print tabletop miniatures or intricate multi-color figurines. If your printer mostly cranks out French-cleat holders, router templates, dust-port adapters, and electronics enclosures, sticking with 0.4 mm is leaving hours on the table every week.

I ran a 0.6 mm hardened nozzle exclusively on my shop CoreXY for two months printing jigs and fixtures. The trade-offs are clear once you live with it day to day.

## Where 0.6 mm Pulls Way Ahead

The obvious win is cross-sectional area. A 0.6 mm nozzle extruding 0.65 mm wide by 0.30 mm tall lines lays down more than twice the plastic per millimeter of travel compared to a standard 0.4 mm / 0.20 mm profile. In practice, your hotend's maximum volumetric flow rate becomes the speed cap sooner than stepper motors do, yet real print times on bulky shop parts still drop by **35 to 45 percent**.

Strength goes up too. Two thick 0.65 mm perimeters give you 1.3 mm of wall thickness with fewer seam interfaces between parallel lines, and the wider molten bead holds heat fractionally longer as it lands on the layer below. When I snap-tested identical PETG clamp racks printed with equal total wall thickness, the 0.6 mm parts consistently flexed further before delaminating. Plus, wood-fill PLA, sparkle filaments, and carbon-fiber PETG practically stop clogging altogether.

## Where You Feel the Downside

Sharp corners soften slightly because the minimum outside corner radius grows from 0.2 mm to 0.3 mm, and top-surface text smaller than 8 mm tall turns blurry unless you enable Arachne variable line widths.

The real annoyance is **printed threads and tight snap tolerances**. Standard M6 or M8 modeled threads printed at 0.30 mm layer height look chunky and bind tightly unless you bump thread flank clearances up by 0.15 mm in CAD or drop back down to 0.18 mm layers for threaded sections. For M4 and smaller fasteners, don't bother printing internal plastic threads at all on a 0.6 mm nozzle; design clearance holes for brass heat-set inserts or captive hex nuts instead.

## Tuning Tweaks When You Make the Swap

Don't just pick the default 0.6 mm slicer profile and hit print:

- **Bump hotend temp by 5–10 C** so the melt zone keeps up with higher volumetric flow without under-extruding mid-wall.
- **Check max volumetric speed:** On a standard brass/steel nozzle without high-flow internal channels, cap PETG around 14–16 mm³/s and PLA around 18–22 mm³/s so rapid infill passes don't turn spongy.
- **Turn on Arachne perimeter generation** so thin ribs and fine lettering automatically scale line widths cleanly down to 0.45 mm when needed.

For anyone printing workshop utility parts rather than display models, a 0.6 mm nozzle ends up staying installed permanently.`,
  },
  {
    externalId: 'editorial-3dp-05',
    topicSlug: '3d-printing',
    title: 'Printing Dust-Port Adapters That Actually Fit Ridgid, Festool, and Shop-Vac Hoses',
    summary:
      'Power tool dust ports obey no universal standard, and half of them taper. Measure both ends, add a 1.5-degree friction taper, and print with TPU or thick PETG walls.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-12-03T16:18:00.000Z',
    thumbnailUrl: '/editorial/3d-printing.svg',
    viewCount: 198,
    body: `There is a special kind of shop frustration reserved for owning five power tools from four brands and realizing none of them connect to your shop vac without wrapping half a roll of blue painter's tape around the hose cuff. Tool makers call ports "2-1/4 inch" or "36 mm" casually, yet actual outer diameters wander by 2 to 4 millimeters—and most rigid cuffs taper slightly from mouth to shoulder so they wedge tight.

A 3D printer solves this in forty minutes, provided you don't model two straight cylinders and expect a magic press fit.

## Measure Two Depths, Not Just the Rim

Grab digital calipers and take two measurements on both the tool port and your vacuum hose cuff: one right at the leading edge, and a second one 25 mm deeper along the barrel. You'll almost always find a 0.5 mm to 1.5 mm difference.

Common real-world measurements from my own shop bench (still double-check yours, because revisions change):

- **Ridgid / standard 2-1/2" vac cuff:** ~57.5 mm OD at tip, tapering to ~59.0 mm at 30 mm depth.
- **DeWalt / Bosch 1-1/4" sander ports:** Often ~35 mm OD, though older sanders run closer to 32 mm or ovalized clips.
- **Festool 27 mm antistatic cuff:** Soft rubber ~36 mm OD that stretches over 27 mm ports or plugs inside 36 mm ports.

If you print a straight cylinder matched to the rim diameter, the cuff drops in 4 mm and wobbles right back out the second you tug the hose.

## Build a 1.2-Degree Taper and a 32 mm Engagement Sleeve

In Fusion, FreeCAD, or OpenSCAD, model each end of the adapter as a gentle lofted taper (roughly 1 to 1.5 degrees per side) spanning at least 30 to 35 mm of overlap. Start the opening 0.4 mm oversized relative to the leading edge of the mating cuff and narrow it to 0.4 mm undersized at the back stop. That way, even if your filament shrinks 0.2 percent or your calipers were slightly crooked, the hose still seats deeply and wedges tight halfway down the cone.

Keep the transition cone between the two diameters shallower than **45 degrees from vertical** so you can print the whole adapter upright with zero supports. Supports inside a hollow dust funnel are miserable to pry out and leave rough ridges that catch wood chips.

## Pick the Right Filament and Wall Count

Avoid standard brittle PLA on dust fittings that hang off a vibrating orbital sander or miter saw; one accidental drop onto concrete snaps the flange clean off. **PETG with 4 walls (2.0 mm+ total wall thickness)** handles shop drops and warm garages comfortably.

Better yet, if your printer handles **95A TPU**, print the adapter in flexible TPU with 3 walls and 25 percent gyroid infill. A 95A TPU dust sleeve grips slick ABS tool ports like rubber, absorbs sander vibration, stretches past slight measurement errors, and never cracks when stepped on in the sawdust.`,
  },
];
