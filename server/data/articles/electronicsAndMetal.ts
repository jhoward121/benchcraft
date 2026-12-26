import type { EditorialArticleSeed } from './woodworking.js';

export const ELECTRONICS_AND_METAL_ARTICLES: EditorialArticleSeed[] = [
  {
    externalId: 'editorial-el-01',
    topicSlug: 'electronics',
    title: 'An ESP32 Current-Sensing Blast Gate Trigger for Automatic Dust Collection',
    summary:
      'Forget walking across the shop to flip the collector switch before every ten-second miter cut. A clip-on SCT-013 CT clamp, an ESP32, and a solid-state relay handle it safely without cutting tool cords.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-19T11:15:00.000Z',
    thumbnailUrl: '/editorial/electronics.svg',
    viewCount: 256,
    body: `The honest truth about shop dust collection is that if turning it on takes fifteen extra steps around the workbench, you won't bother for quick cuts. You'll trim one piece of MDF on the miter saw dry, inhale a faint cloud of formaldehyde dust, and promise yourself you'll hook up an automated switch next weekend.

Commercial autoswitches work fine for single 120V shop vacs, yet once you want a 3-second shutoff delay so the hoses actually clear (plus motorized blast gates opening only for the active tool), rolling your own controller around an **ESP32** and a non-invasive current transformer costs under $40 and keeps mains wiring neatly boxed away from your logic board.

## Sense Current Without Splicing Your Saw Cord

Never strip live tool cords if you don't have to. Clip a split-core **SCT-013-030** (30A / 1V output) current transformer clamp around *one single conductor*, either the hot (black) or neutral (white) wire, inside a short heavy-duty splitter box or dedicated outlet junction box. Clamping around the whole outer rubber power cord cancels the magnetic fields of hot and neutral and reads zero every time!

Because the SCT-013 outputs a small AC voltage swinging positive and negative around ground, bias one leg of the sensor to mid-rail (**1.65V** via two matched 10k ohm resistors between 3.3V and GND, stabilized with a 10 uF decoupling capacitor) before feeding the other leg into an ESP32 ADC pin (stick to ADC1 pins like GPIO32 to GPIO35 so Wi-Fi doesn't conflict). Sample 200 readings over roughly 40 milliseconds and compute the peak-to-peak or RMS spread. Idle line noise stays tiny; spinning up a 12-amp miter saw spikes the reading unmistakably.

## Isolate the Collector Switch Properly

Do not drive a heavy 1.5 HP dust collector motor through a cheap blue 10A hobby relay board meant for desk lamps. Inductive motor startups pull 3x to 5x running current for half a second and weld tiny relay contacts shut within a week.

Instead, let the ESP32 drive a properly rated **25A or 40A zero-crossing Solid State Relay (SSR)** bolted to an aluminum heatsink. Even better, have a small 5V relay trigger a genuine 24V/120V mechanical **contactor** mounted inside a grounded metal NEMA enclosure. Put a 15-amp breaker or fuse upstream and check local electrical rules whenever wiring 120V/240V shop loads.

## Add Startup Stagger and Run-On Delay in Firmware

Two small software habits turn a noisy prototype into gear you forget exists:

- **1.5-second startup delay:** Wait 1,500 ms after detecting saw current before firing the dust collector relay. That keeps both motors' high inrush surges from hitting the same garage breaker simultaneously and popping it in the dark.
- **5-second run-on timer:** Keep the collector running five full seconds after the saw coasts down so suspended dust finishes clearing the 4-inch duct before the impeller stops.

If you add hobby metal-gear servos (MG996R on a separate 5V 3A buck converter, never powered off the ESP32 5V pin!) to plastic 4-inch blast gates, open the active tool's gate first, close unused gates second, and only then energize the collector so you never dead-head the blower against closed gates.`,
  },
  {
    externalId: 'editorial-el-02',
    topicSlug: 'electronics',
    title: 'Why Cheap Lead-Free Solder Makes Cold Joints (and How Flux Fixes Half of It)',
    summary:
      'Dull, grainy solder blobs that won\'t wet copper pads usually come from cooked-off rosin cores and dirty tips, not bad hands. Switch alloy, add tacky flux, and turn your iron down from 450 C.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-25T18:30:00.000Z',
    thumbnailUrl: '/editorial/electronics.svg',
    viewCount: 244,
    body: `Almost everyone learning electronics picks up a bargain $12 hardware-store soldering kit, tries assembling their first ESP32 sensor board, and ends up staring at dull grey meatballs refusing to stick to the copper pads. Naturally they assume they just have shaky hands.

Half the time, it isn't the builder. It's the cheap spool of mystery lead-free wire that came tucked inside the blister pack. Unbranded lead-free alloys often skip silver completely (plain Sn99/Cu1 with a higher 227 C melting point and sluggish wetting) and carry a weak rosin core that burns away to brown crust within two seconds of touching the iron.

## Grab Proper Alloy and a Chisel Tip

If you want lead-free for RoHS compliance or simply prefer keeping lead off your bench, buy name-brand **SAC305 (Sn96.5 / Ag3.0 / Cu0.5)** from Kester, MG Chemicals, or Chip Quik in **0.6 mm or 0.8 mm** diameter. That 3 percent silver drops the melting range slightly and transforms how smoothly the alloy flows across plated through-holes.

Equally huge: ditch the needle-thin conical tip that shipped on your iron. Conical tips have practically zero thermal mass right at the point, so the instant you touch a thick ground plane on a PCB, heat drains out of the tip and the solder freezes into a crumbly lump. Swap in a **2.4 mm chisel (screwdriver) tip** (like a Hakko T18-D24 or Pinecil BC2/D24). The flat face transfers three times the heat immediately, cutting joint time down to two clean seconds.

## Stop Cranking Temperature to Compensate for Missing Flux

When solder refuses to flow, beginners instinctively twist the temperature dial up to 420 C or 450 C. That backfires immediately. Extreme heat scorches the rosin flux core into carbon before it can strip copper oxide off the pad, oxidizes your plated iron tip black in minutes, and lifts delicate copper PCB traces straight off the fiberglass.

Set a decent temperature-controlled iron to **345–360 C** for SAC305 lead-free (or **315–330 C** if using classic 63/37 leaded eutectic solder). Then keep a syringe of **no-clean tacky gel flux** (like Amtech NC-559 or MG Chemicals 8341) right beside your iron.

## The Two-Second Joint Habit

1. Wipe the hot tip in brass wool instead of a dripping wet kitchen sponge that thermally shocks the plating, then tin the flat face with a tiny shiny dot of fresh solder. That wet solder bridge conducts heat into the joint ten times faster than dry metal.
2. Put a tiny dab of gel flux on stubborn ground pads or reworked headers.
3. Rest the chisel face simultaneously against **both** the copper pad and the component leg for one full second.
4. Feed solder wire into the heated pad/leg junction (never directly onto the iron tip alone!), watch it flash smoothly into a concave little Hershey's Kiss fillet, pull the wire away, then lift the iron half a second later.

Clean leftover sticky flux residue afterward with 99 percent isopropyl alcohol and an old ESD toothbrush. The difference between fighting oxidized wire and soldering with good flux feels like switching from a dull handsaw to a razor.`,
  },
  {
    externalId: 'editorial-el-03',
    topicSlug: 'electronics',
    title: 'Crimping JST-XH and Dupont Connectors Without Mangling the Strain Relief Tabs',
    summary:
      'Tiny 2.54 mm pins crush sideways whenever you feed them into the wrong ratcheting jaw or strip too much insulation. Here is how to get factory-tight crimps every time.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-12-01T21:05:00.000Z',
    thumbnailUrl: '/editorial/electronics.svg',
    viewCount: 205,
    body: `If you build 3D printers, CNC limit-switch harnesses, or custom shop controllers, you will eventually face a plastic organizer full of microscopic JST-XH and 2.54 mm Dupont crimp terminals. Most people mangle their first fifteen pins, swear loudly, grab their soldering iron to tack the wire directly onto the tabs, and wonder why the connector refuses to click into the plastic housing afterward.

Don't solder crimp pins. Solder wicks up the copper strands, turns the flexible wire brittle right behind the housing, and bloats the metal barrel so it jams halfway into the shell. A good mechanical crimp takes ten seconds once you fix three small setup mistakes.

## Buy the Right Tool (Ratcheting Isn't Always Better Here)

Inexpensive generic SN-28B ratcheting crimpers are famous for crushing tiny 2.5 mm JST-XH pins into unrecognizable bananas. Their jaws are often 4.5 mm wide (wider than the entire terminal), so they flatten the front locking tang while trying to curl the rear wings.

For small hobby connectors (22 to 28 AWG), an open-barrel precision non-ratcheting crimper like the **Engineer PA-09** (or its close cousins) beats bulky ratcheters hands down. Yes, you crimp the wire barrel and insulation barrel in two separate quick squeezes instead of one, yet you can actually *see* the pin sitting square in the die before closing your hand, and your scrap rate drops to nearly zero.

## Strip Exactly 2.5 to 3.0 mm and Never Twist Too Hard

Look closely at any open-barrel crimp pin: it has two pairs of U-shaped wings.

- **Front (smaller) wings:** Grip bare copper strands tightly for electrical contact.
- **Rear (wider) wings:** Wrap snugly around the **plastic wire insulation** for mechanical strain relief.

Strip too long (5 mm) and bare copper pokes forward into the box contact so the male header pin can't seat. Strip too short and the front wings clamp onto plastic insulation, giving you an intermittent dead circuit that only fails after you bolt the enclosure closed. Use a calibrated wire stripper and leave roughly **2.5 mm to 3.0 mm of bare copper** showing. Keep the strands neatly parallel; twisting them into a hard rope doubles the wire diameter.

## Load the Pin First, Then Slide the Wire In

Trying to hold a 26 AWG wire steady inside a 6 mm metal terminal with one hand while closing crimper jaws with the other is a recipe for dropped pins on the shop floor.

Instead, seat the empty terminal into the right jaw slot first (open U-wings facing UP toward the curved heart-shaped top die!) and close the handles gently by one click, just enough to hold the pin captive without crushing it. Now feed your stripped wire smoothly in from the rear until the edge of the plastic insulation sits squarely between the back strain-relief wings and the copper tips stop right behind the front box. Squeeze smoothly all the way closed.

Give the finished wire a firm tug test (about 3 to 4 pounds of pull). If it pulls free, snip it off and adjust one jaw size smaller. When inserting into the plastic JST or Dupont shell, orient the raised silver locking tab toward the small rectangular window on the housing and push until you feel a faint crisp *click*.`,
  },
  {
    externalId: 'editorial-ml-01',
    topicSlug: 'metal-leather',
    title: 'Burnishing Veg-Tan Leather Edges With Canvas, Water, and Gum Tragacanth',
    summary:
      'Glass-smooth, dark rounded leather edges do not require electric burnishing machines or thick edge paint. Sharp beveling, progressive sanding, and friction on scrap denim do the real work.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-17T20:50:00.000Z',
    thumbnailUrl: '/editorial/metal-leather.svg',
    viewCount: 233,
    body: `You can spot a rushed leather project from across the table just by looking at the edges. Fuzzy brown suede hanging off a belt strap or wallet pocket screams amateur work even when the saddle stitching is ruler-straight. Conversely, a tightly compressed, glossy, glass-smooth burnished edge makes a simple veg-tan sheath look like it belongs in a museum case.

First rule before you waste twenty minutes rubbing frantically: **only vegetable-tanned leather truly burnishes**. Chrome-tanned upholstery leather and oil-tanned pull-up hides stay spongy and fuzzy no matter how hard you rub them; those need edge paint instead. On honest 4 to 9 oz veg-tan, friction, moisture, and heat lay the fibers flat permanently.

## Start With Flush Glue-Ups and a Sharp Edge Beveler

Burnishing never hides a crooked cut or a 1 mm step between two glued layers. After contact-cementing and stitching your seam, trim the combined edge dead flush in one confident pass using a fresh utility blade or freshly stropped skiving knife, or true it straight on a 180-grit sanding block.

Next, knock the sharp 90-degree corners off both faces with a **Size 1 or Size 2 edge beveler** (Size 1 for thin 3–4 oz wallet pockets, Size 2 for 6–9 oz belts and tool rolls). If the beveler catches and chatters instead of peeling a continuous ribbon like an apple skin, stop and pull the curved groove over a piece of 2000-grit sandpaper wrapped around a thin wire or cord. A dull beveler chews ragged gouges that take forever to sand out.

## Sanding Does 80 Percent of the Work

Most beginners skip straight to gum tragacanth and wonder why the edge still looks bumpy under the shine. Sand the dry edge smoothly in **one direction** (pulling back and forth lifts fibers) starting at 220 grit, then 400 grit, then 600 grit. Look closely under a lamp: the seam line where two layers meet should practically disappear into one unified pale surface before any liquid touches it.

## Water First, Gum Tragacanth or Tokonole Second

Lightly dampen the sanded edge with plain tap water on a fingertip or wool dauber—damp, never dripping wet, or soft soaked leather mushrooms outward under pressure. Rub briskly with a grooved hardwood slicker or simply fold a scrap of **10-ounce heavy cotton duck canvas** (old stiff Carhartt denim works great too) over the edge and buff rapidly back and forth. Let speed, not crushing downward force, build heat.

Once the first water pass lays the fuzz flat, swipe a whisper-thin coat of **gum tragacanth** or **Tokonole** across the edge, wait ten seconds for it to lose its wet gloss, and polish hard with clean dry canvas. Finish with a light rub of plain **beeswax** or paraffin block buffed in fast with fresh canvas to lock moisture out. Touch it with your thumb—it should feel cool and slick like lacquered walnut.`,
  },
  {
    externalId: 'editorial-ml-02',
    topicSlug: 'metal-leather',
    title: "Saddle Stitching a 4-Pocket Chisel Roll That Won't Tear at the Corners",
    summary:
      'Sharp bevel-edge bench chisels slice straight through thin upholstery leather and weak lockstitches. Pair 4–5 oz veg-tan with 3.85 mm pricking irons, back-stitches, and copper rivets at stress corners.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-26T14:15:00.000Z',
    thumbnailUrl: '/editorial/metal-leather.svg',
    viewCount: 219,
    body: `A leather tool roll sounds like an easy Sunday afternoon starter project until six months later when your 1/2-inch bench chisel pokes cleanly through the bottom seam and slices your knuckle inside the toolbox. Most DIY chisel rolls fail in two exact spots: the top corners of each pocket opening where handles wedge outward every time you pull a tool out, and the bottom pocket seam where razor-sharp bevels rub against exposed thread.

Fixing both weak points adds maybe twenty minutes to the build and turns a scrap-hide pouch into shop gear you'll hand down.

## Pick the Right Leather Weight (Don't Go Too Stiff)

Skip thick 9 oz saddle skirting, because you'll fight rolling it shut like a vinyl floor mat. Also skip floppy 2 oz garment suede unless you plan on adding wooden blade guards to every chisel. The sweet spot for a four- to six-pocket roll is **4 to 5 oz (1.6 to 2.0 mm) firm vegetable-tanned shoulder** or a slightly oiled 5 oz pull-up leather for the main body, paired with a slightly firmer 5 oz pocket panel.

Allow **12 mm extra width per pocket** beyond the physical width of each chisel blade so the flat pocket leather can actually puff upward into a 3D tube around the steel ferrule and handle shoulder. Flat-patterning pockets to the exact width of your chisels guarantees they'll bind tight the moment you stitch them down.

## Protect the Bottom Seam With a Folded Edge or Welt

Never drop bare sharp chisel blades straight down onto exposed linen stitching along the bottom edge. Either cut your roll body and pocket panel out of **one continuous piece of leather** folded upward from the bottom so the blades rest on solid folded hide with zero bottom thread to cut, or glue a narrow **6 mm leather welt strip** between the layers along the bottom stitch line just like a knife sheath.

## Stitch Spacing, Thread Tension, and Corner Rivets

Mark your stitch lines 4 mm in from the edges with a wing divider and punch evenly through both layers using **3.85 mm or 4.0 mm French pricking irons** backed by a dense HDPE punching board (never punch straight onto bare workbench wood or your prongs bend).

Use **0.6 mm or 0.8 mm waxed braided polyester (Ritza Tiger Thread)** or waxed linen with two blunt harness needles. Pull thread length roughly four times the length of each seam line. Keep your hand motion identical on every single hole (left needle through first, right needle over or under consistently) so both sides show crisp slanted stitches rather than wandering zigzags.

At the top mouth of every divider seam where chisels jam sideways on insertion:

- **Back-stitch three full holes** firmly at the top of every divider line before snipping and melting polyester thread ends flush on the back side.
- Even better, set a small **No. 12 solid copper burr rivet** right at the top corner of each pocket divider, leaving at least 6 mm of margin from the raw pocket rim.

Rub a thin coat of neatsfoot oil or leather balm over the finished roll, tie on a 5/8-inch veg-tan strap with a brass roller buckle, and your chisels will travel silently without ever nicking an edge.`,
  },
  {
    externalId: 'editorial-ml-03',
    topicSlug: 'metal-leather',
    title: 'Prepping 1/8-Inch Hot-Rolled Flat Bar for Clean MIG Tack Welds on Bench Frames',
    summary:
      'Black mill scale is iron oxide—basically ceramic slag—and welding straight through it causes spatter, wormhole porosity, and weak joints. Ten minutes with a flap disc transforms garage MIG welds.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-12-05T13:10:00.000Z',
    thumbnailUrl: '/editorial/metal-leather.svg',
    viewCount: 147,
    body: `More woodworkers are bolting 120V MIG welders onto their shop carts to fabricate heavy steel table bases and outfeed frames out of 1/8-inch (11-gauge) hot-rolled flat bar and square tubing. Then they strike their first arc straight onto dark blue-grey steel off the supply rack, hear angry popcorn snapping instead of a steady bacon sizzle, and end up grinding down tall, porous lumps full of pinholes.

On a hobby 120V welder, especially if you are running **ER70S-6 solid wire with 75/25 Argon/CO2 shielding gas**, metal prep does more for weld quality than turning knobs on the front panel.

## Strip Mill Scale Completely Back to Bright Silver

Hot-rolled steel leaves the steel mill coated in a hard, flaky dark layer called mill scale. That scale melts at a much higher temperature than the clean steel beneath it, insulates your ground clamp, and pumps oxygen straight into your molten weld pool.

Before laying a single tack, chuck a **40-grit or 60-grit zirconia flap disc** onto a 4-1/2-inch angle grinder (face shield, hearing protection, and gloves on; never just safety glasses when sparks are flying). Grind every joint edge and roughly **3/4 inch back from every weld zone** until the steel flashes uniform bright silver. Don't forget to grind a clean silver patch wherever your copper work clamp bites onto the frame; a crusty ground clamp makes even an industrial welder sputter unpredictably.

Wipe the freshly ground joint down with a rag dampened in **acetone** to lift cutting oil off the steel. Warning: never, ever use chlorinated brake cleaner near a welding arc, because UV light converts trace chlorinated vapors into lethal phosgene gas. Plain hardware-store acetone evaporates cleanly and safely once dry.

## Leave Zero Gap on 1/8-Inch Butt Joints, Bevel Slightly Only if Grinding Flush

For 1/8-inch (3.1 mm) flat bar or square tubing on a 120V machine running 0.030-inch solid wire, fit your miter cuts tight. Gaps wider than 1 mm drop through fast when you are learning heat control. If you plan to grind an outside corner dead flush and paint the table legs afterward, kiss both mating edges lightly with the flap disc to create a shallow 1.5 mm chamfer so weld metal actually sits *inside* the joint after you blend the top smooth.

## Tack All Four Corners and Check Diagonals Before Running Beads

Steel pulls hard toward whichever side cools last. Weld a full 2-inch bead across the inside corner of a 90-degree square tube frame before tacking the opposite outside edge, and the leg will yank inward two full degrees out of square.

Clamp your frame flat on a welding table (or heavy steel beam), drop tight **1/4-inch tack welds** on the outside corners first, then immediately measure both diagonals corner-to-corner with a steel tape measure. If the diagonals differ by more than 1/16 inch, give the longer diagonal a light rap with a dead-blow hammer until they match dead even. Tack the remaining faces, verify square one last time, and only then stitch short alternating welds around opposite sides of the frame so heat stays balanced.`,
  },
];
