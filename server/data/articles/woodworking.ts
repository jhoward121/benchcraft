export interface EditorialArticleSeed {
  externalId: string;
  topicSlug: 'woodworking' | '3d-printing' | 'crafting' | 'cnc-laser' | 'electronics' | 'metal-leather';
  title: string;
  summary: string;
  body: string;
  author: string;
  publishedAt: string;
  thumbnailUrl: string;
  viewCount: number;
}

export const WOODWORKING_ARTICLES: EditorialArticleSeed[] = [
  {
    externalId: 'editorial-ww-01',
    topicSlug: 'woodworking',
    title: 'Why Your Hand Plane Chatters on Curly Maple (and Three Fixes That Actually Work)',
    summary:
      'Skip the 55-degree frog upgrade for a minute. Most smoothing plane chatter in figured maple comes down to chipbreaker placement, a hollow sole, or an iron that lost its edge ten strokes ago.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-15T14:22:00.000Z',
    thumbnailUrl: '/editorial/woodworking.svg',
    viewCount: 318,
    body: `Curly maple has a habit of humbling a woodworker right when a tabletop looks nearly done. You run a freshly honed No. 4 smoothing plane across the flat grain, get two gossamer shavings, hit a strip of tiger stripe, and the iron skips like a stone on pond water. What gets left behind is worse than plain tearout: a washboard of shallow ridges that takes twenty minutes with a card scraper to erase.

Before you go shopping for a high-angle frog or a low-angle bevel-up smoother, check the duller mechanical causes sitting in your hands right now. Nine times out of ten, chatter is vibration, not bedding angle.

## Close the Chipbreaker Until You Barely See Steel

Most people set their cap iron a millimeter or two back from the cutting edge because that is how the plane came out of the box. In straight cherry or pine, you can get away with that all day. In reversing curl, that gap lets the shaving lift out ahead of the bevel before the iron even severs the fibers.

Pull the iron and mate the leading edge of the chipbreaker on a 4000-grit waterstone until zero light leaks between the two pieces when you hold them up to a shop lamp. Then slide the chipbreaker forward until it sits roughly 0.2 mm behind the edge. Yes, it feels ridiculously tight, and yes, pushing the plane will take noticeably more shoulder weight. That extra resistance is the chipbreaker bending the shaving up and snapping the fibers right at the point of cut, before they can split downward into the figure.

If shavings jam between the iron and the cap iron, stop and re-polish the underside of the chipbreaker lip. A microscopic burr there catches maple dust in seconds.

## Check the Frog Bed and Mouth Seating

A vintage Bailey-pattern plane gets chatter-prone when the iron rocks slightly against the machined face of the frog. Take the lever cap off, pull the iron, and lay a machinist's straightedge diagonally across the frog face. Paint flecks, dried paste wax, or a proud screw head will keep the back of the blade from sitting dead flat.

While you have the plane apart, check the sole right in front of the mouth with a feeler gauge on a granite tile or table saw wing. A hollow dead ahead of the throat leaves the wood unsupported right where the iron bites. Five minutes lapping the sole on 120-grit PSA sandpaper stuck to float glass (with the blade retracted and tensioned under the lever cap so the casting flexes the same way it does in use) cures more mystery chatter than any aftermarket blade swap.

## Take Thinner Passes, Skew Slightly, and Stop Pushing Dull Steel

Hard maple eats an edge fast. The silica and dense winter growth dull an O1 or A2 iron well before you notice it on softwood. If your plane starts needing a firm shove just to start a cut, stop and take ten strokes on an 8000-grit stone or a leather strop loaded with green honing compound.

Skewing the plane roughly 15 to 20 degrees lowers the effective cutting angle slightly while shearing across the reversing grain rather than bulldozing it head-on. Keep your shaving thickness under 0.002 inches, basically translucent tissue paper. And if one stubborn patch of birdseye or deep curl still refuses to cooperate, don't fight your plane for an hour out of pride. Pick up a freshly burnished 0.8 mm card scraper, take six clean passes, and move on to finishing.`,
  },
  {
    externalId: 'editorial-ww-02',
    topicSlug: 'woodworking',
    title: 'Stop Over-Clamping Edge-Glued Tabletops',
    summary:
      'Cranking parallel clamps until your knuckles turn white forces glue out of the joint and bows your panel. Here is how to prep spring joints and clamp flat without starving the glue line.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-19T16:45:00.000Z',
    thumbnailUrl: '/editorial/woodworking.svg',
    viewCount: 274,
    body: `Walk into almost any hobby woodworking shop during a dining table glue-up and you will see six bar clamps bent like recurve bows. People crank them down until PVA glue shoots across the bench, convinced that more squeeze equals a stronger panel. Usually it does the opposite.

Excessive clamp pressure bows the panel right across the middle, leaves deep dents on the outside edges where you forgot cauls, and can starve a tight hardwood joint if the boards are milled slightly slick. Worse, if you are relying on steel pipe clamps to pull a 1/16-inch gap closed, that joint is sitting under permanent mechanical tension. Come January when shop humidity drops to 32 percent, that seam will pop right at the ends.

## Test the Dry Fit With Hand Pressure Alone

A well-jointed edge should close completely when you push the two boards together by hand. No clamps, no mallet. Hold the seam up toward a window or overhead LED strip. You want zero gap at the ends, and if you like a slight spring joint on boards over five feet long, at most a hairline of daylight (think the thickness of a dollar bill, around 0.004 inches) right at the midpoint.

That tiny hollow in the center means a single moderate clamp in the middle brings the center home while keeping the ends under gentle compression where seasonal wood movement hits hardest. If your jointer is leaving a slight bevel off 90 degrees, alternate the faces against the fence on mating boards: mark the top faces, put board A's show face against the fence and board B's show face away from the fence. Two complementary 89.5-degree edges still sum to a flat 180-degree panel.

## Skip the Biscuits for Strength, Use Cauls for Flatness

Biscuits and loose tenons do not meaningfully add edge-grain strength to modern yellow PVA glue. The glue line is already stronger than the surrounding lignin in oak or walnut. What alignment aids actually do is save you twenty minutes of hand-planing or drum-sanding misalignment after the glue sets.

If you do not own a Domino or biscuit joiner, two pairs of crowned clamping cauls made from straight 2x3 maple wrapped in clear packing tape work just as well. Put one pair a foot in from each end, clamp them lightly before you tighten your main bar clamps, and alternate your bar clamps above and below the tabletop every 14 to 16 inches.

## How Much Pressure Is Enough?

Spread an even, thin film of Type II PVA across both mating edges with a silicone brush or scrap veneer offcut. Don't run a single thin bead and pray it spreads evenly. Once the boards sit on the clamps, tighten until a continuous row of small, even beads pops along the seam, roughly the size of peppercorns. Stop right there.

Give the squeeze-out 35 to 45 minutes until it turns rubbery like cold candle wax, then lift it clean with a dull putty knife or old paint scraper. Wiping wet glue with a damp rag drives diluted PVA straight into open oak and walnut pores, and you won't discover the pale blotches until your first coat of finish goes on two days later.`,
  },
  {
    externalId: 'editorial-ww-03',
    topicSlug: 'woodworking',
    title: 'Setting Up a Cheap Ryoba Pull Saw for Straight Dovetail Cheeks',
    summary:
      'A $35 Japanese pull saw can cut cleaner dovetails than a pricey brass-backed western saw, provided you stop squeezing the handle and learn to read the reflection on the blade.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-23T13:10:00.000Z',
    thumbnailUrl: '/editorial/woodworking.svg',
    viewCount: 249,
    body: `Plenty of folks buy a 240 mm Ryoba as their first joinery saw, try cutting four tails in poplar, and end up with cheeks wandering two millimeters off their knife line. Then the saw hangs on a pegboard for a year while they eye a $220 Western dovetail saw online.

The problem usually isn't the $35 Ryoba. Those impulse-hardened replaceable blades leave an astonishingly narrow 0.5 mm kerf straight out of the cardboard sleeve. The trouble is that a thin pull blade has no spine to hide sloppy wrist habits. Push even slightly on the return stroke, or strangle the rattan-wrapped handle like a baseball bat, and the plate bends like a fillet knife.

## Pick the Rip Side and Lighten Your Grip

A Ryoba has two tooth patterns: triangular cross-cut teeth on one edge and progressively pitched rip teeth on the other. Always use the rip edge for dovetail cheeks, even though you are cutting at a 1:7 or 1:8 angle across the end grain. Cross-cut teeth grab aggressively along the grain and drift left or right before you catch it.

Hold the handle down near the far back end, with your index finger pointing loosely down the spine or curled lightly underneath. If your knuckles are turning white, loosen up until the saw almost feels like it could slip out of your hand. Let the weight of the blade feed the cut. You only apply gentle tension on the pull stroke; on the push forward, glide the teeth back through the kerf with practically zero downward force.

## Use a Knife Wall and Watch the Reflection

Pencil lines are too wide for tight joinery. Score your baseline with a wheel marking gauge and nick the top edge of the board right where the cheek line meets the end grain using a marking knife or sharp 1/4-inch chisel. Rest the teeth of the Ryoba against your left thumbnail (keep the nail slightly above the teeth) and pull three short, light starter strokes to establish a shallow groove along the end grain first.

Once the top kerf is about 2 mm deep, drop the handle slowly so the teeth engage both the end grain and your front face line. Here is the easiest visual trick in hand-tool woodworking: look at the reflection of the board's edge in the polished steel saw plate. If the reflection continues in a straight unbroken line across the face of the steel, the saw is dead square at 90 degrees to the board face. If the line bends sharply upward or downward in the mirror of the plate, you are leaning the saw. Correct your wrist right there instead of trying to twist the blade mid-cut.

## Know When to Swap the Blade

You cannot sharpen impulse-hardened Japanese teeth with a standard triangular file; the tips are hardened well past 62 HRC and will skate right across your file teeth. When a Ryoba blade starts wandering consistently to one side, inspect the teeth under bright light. One clipped tooth from brushing a steel vise jaw ruins the set on that side and steers every cut off line. Replacement blades cost around fifteen dollars and take two taps on the back of the tang to swap. Keep the old blade around for trimming dowels or rough shop plywood.`,
  },
  {
    externalId: 'editorial-ww-04',
    topicSlug: 'woodworking',
    title: 'Wipe-On Oil-Poly vs. Hardwax Oil on Kitchen Counters After Six Months',
    summary:
      'Both finishes look gorgeous the day you buff them out. Six months of espresso spills, cast-iron pans, and wet dish towels tell a much more practical story.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-11-27T18:05:00.000Z',
    thumbnailUrl: '/editorial/woodworking.svg',
    viewCount: 295,
    body: `Finishing advice online tends to get photographed forty-eight hours after the last coat dries, right when every bottle on the shelf looks like a million bucks. That doesn't tell you much about what happens once real people start making coffee, cutting lemons, and setting wet mugs down next to the sink.

Earlier this spring I split a 9-foot white oak utility counter down the middle—same board batch, sanded identically to 180 grit, vacuumed and wiped down with mineral spirits. The left half got four thin wiped coats of oil-modified polyurethane (thinned roughly 50/50 with mineral spirits). The right half got a single flooded coat of two-component hardwax oil buffed in with a maroon pad and wiped dry after ten minutes. Six months of daily kitchen traffic later, the differences are obvious.

## Water Spots, Coffee Rings, and Heat

Around the espresso machine, the wipe-on polyurethane side held up better against standing puddles left overnight. A wet dish towel left on the oak for eight hours wiped off the poly side without leaving a mark. On the hardwax oil half, an overnight puddle under a damp ceramic bowl left a slight dull halo where the grain raised faintly. It wasn't ruined, and the spot vanished after a five-minute refresh with a dab of maintenance oil, but it does ask you to wipe up standing water sooner.

On heat and grit, the score flipped. Dragging a rough cast-iron skillet across the polyurethane left two pale whitish scratches in the thin plastic film. Touching those up cleanly meant scuff-sanding the whole section with 320 grit and wiping two fresh coats over a large blended area so the sheen matched. On the hardwax oil side, an almost identical scratch disappeared completely after three passes with a 220-grit sanding sponge and a dime-sized drop of oil rubbed in with a white rag.

## Sanding Grit Matters More With Hardwax Oil

One mistake people make with hardwax oils is sanding oak or walnut up to 320 or 400 grit because they want a glass-smooth feel beforehand. Burnishing the wood pores closed at high grits stops the oil from anchoring properly, and the sheen turns patchy after a month of wiping down the counter. Stop at 150 or 180 grit, water-pop lightly if you want the grain raised and knocked back cleanly, and stick strictly to the manufacturer's wipe-off window.

## Which One Belongs on Your Next Top?

- Pick **two-component hardwax oil** for dining tables, desks, and sideboards where you want raw wood texture, low VOC smell indoors, and dead-simple spot repairs three years from now.
- Pick **wipe-on oil-based poly** (four to five thin coats, never brushed thick straight from the can) around wet bar sinks, bathroom vanities, or heavy kids' craft tables where standing water sits unmonitored.

Neither finish is bulletproof. Just pick the failure mode you'd rather maintain: ten minutes of effortless spot oiling once a year, or tougher water resistance with a bigger sanding job down the road.`,
  },
  {
    externalId: 'editorial-ww-05',
    topicSlug: 'woodworking',
    title: 'Building a Torsion-Box Assembly Table Out of Two Sheets of MDF',
    summary:
      'If your garage floor slopes toward the drain, your glue-ups will inherit that twist. A hollow torsion box stays dead flat across a 4x6 foot footprint without weighing 400 pounds.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-12-01T15:30:00.000Z',
    thumbnailUrl: '/editorial/woodworking.svg',
    viewCount: 212,
    body: `Most home shops don't have a flat concrete slab. Mine drops nearly three-quarters of an inch from the back wall to the garage door so rainwater runs out. Put a standard plywood tabletop on four legs over a floor like that, and the whole top settles into a gentle potato-chip twist within a month. Try assembling a cabinet carcass on a twisted surface and you'll chase mysterious out-of-square doors all weekend.

A torsion box solves that problem with geometry instead of sheer mass. Two thin 1/2-inch MDF skins glued and nailed to an internal grid of 3-inch MDF ribs act like an I-beam in every direction. Once both skins cure, the finished 4-by-6-foot top stays flat within a few thousandths of an inch, even if you only support it on two sawhorses.

## Build a Flat Reference Bed First

Here is the catch nobody tells beginners until too late: a torsion box locks in whatever shape it sits on while the glue dries. If you glue it up on a sagging workbench, you just built the world's stiffest ramp.

Set two straight 8-foot lengths of laminated veneer lumber (LVL) or doubled-up 3/4-inch Baltic birch strips on edge across sturdy sawhorses. Level them lengthwise and diagonally using a 6-foot spirit level and wood shims, then double-check for wind by sighting across a pair of straight winding sticks placed at opposite ends. Take an extra twenty minutes here. Everything depends on those two rails sitting dead coplanar.

## Rip the Internal Grid All in One Setup

Buy two 4x8 sheets of 1/2-inch MDF for the skins and one sheet of 3/4-inch MDF for the internal ribs. Don't change your table saw fence once you lock it at 3 inches; rip every single longitudinal and cross rib in one unbroken run so every piece shares the exact same height. Even a 1/32-inch step between ribs creates a telegraph ridge in the skin.

Space the ribs roughly 10 to 12 inches on center. You do not need fancy half-lap notches across every intersection. Run full-length outer perimeter rails and two long internal stringers, then cut uniform spacer blocks to fill the cross-ribs between them, shooting 1-1/4-inch 18-gauge brads straight through the stringers into the ends of the cross-pieces with a dab of PVA on every butt joint.

## Glue the Skins and Seal the Edges

Lay your bottom 1/2-inch MDF skin down on the leveled rails. Roll yellow glue generously over every top edge of the completed grid, flip it onto the skin, align the edges flush, and shoot brads every 6 inches down the center of each rib. Don't skimp on glue—the brads are just clamps while the PVA sets.

Before gluing the top skin, snap chalk lines across the top sheet marking the exact centerline of every rib below so your brad gun never blows out the side of an internal web. Glue, flip, nail, and let it sit untouched overnight. Trim the perimeter with a flush-trim router bit, band the edges in 3/4-inch solid maple or oak so bumped corners don't crumble, and seal the MDF top with two coats of dewaxed shellac followed by paste wax. Dried wood glue pops right off waxed shellac with a plastic scraper.`,
  },
  {
    externalId: 'editorial-ww-06',
    topicSlug: 'woodworking',
    title: 'Buying Rough-Sawn 4/4 Walnut Without Getting Burned on Yield',
    summary:
      'Hardwood yards sell rough lumber by the board foot, not finished thickness. Knowing how to read sapwood ratios, end-checks, and twist saves 25 percent at the register.',
    author: 'BenchCraft Editorial',
    publishedAt: '2026-12-04T19:15:00.000Z',
    thumbnailUrl: '/editorial/woodworking.svg',
    viewCount: 164,
    body: `Your first trip to a proper hardwood lumberyard can feel like walking into an auction where everyone else knows the hand signals. There are no neat S4S planks wrapped in shrink film. Instead you get 12-foot stacks of hairy, grey-brown rough-sawn black walnut covered in chalk numbers, and a yard worker waiting patiently with a forklift.

If you buy exact square footage for a project out of rough 4/4 stock, you will run short before you even glue up the panels. Real hardwood carries waste built into every board: snipe, end checks, knots, waney bark edges, and twist that disappears into sawdust at the jointer.

## Budget 30 to 40 Percent Extra, Not 15

For straight-grained domestic hardwoods like cherry or soft maple, adding 25 percent over your finished cut list is usually safe. Black walnut is a different animal. Most kiln-dried walnut sold in the US is steamed to muddy the creamy white sapwood closer to the heartwood, yet wide boards still frequently carry 1-1/2 to 2 inches of pale sapwood along both edges. Unless you want contrasting sapwood streaks in your furniture, you are ripping that off.

For a tabletop or dresser where you want clean color-matched heartwood, add 35 to 40 percent waste to your board-foot math. Bring a pocket tape measure and a chalk stick or pencil, and remember the board-foot formula: thickness in inches times width in inches times length in feet, divided by 12.

## Sight Down the Board Before Checking the Grain

Pull a board out, rest one end on the floor, and sight down both faces like a pool cue. Look for three things in order:

- **Twist (wind):** The biggest yield killer. A long twisted board loses half its thickness on the jointer unless you plan to crosscut it into short 24-inch drawer fronts first.
- **Cup:** Mild cupping across an 8-inch-wide board is fine if you are ripping it into 3-1/2-inch rails anyway. Rip it down the middle first and most of the cup disappears.
- **End-checks:** Fine hairline splits running 4 to 8 inches into the ends of the board. Almost every rough plank has them; just make sure you aren't paying for 10 feet of lumber when 14 inches of checking turns it into an 8-foot usable board.

Carry a small block plane (or just ask politely if the yard allows a quick scrape) if you are hunting for curly figure, though a damp rag works even faster to preview grain color without angering the yard manager.

## Let It Sit in Your Shop Before Touching the Jointer

Kiln-dried lumber usually leaves the warehouse around 7 to 9 percent moisture content, but your garage might sit at 11 percent in July or 5 percent next to a space heater in December. Stack your walnut flat on stickers inside your shop for at least five to seven days before milling. Even better, rough-cut your pieces 2 inches over length, joint and plane them to 7/8 inch thick, and let them rest another two days before final milling to 3/4 inch. That two-stage milling catches internal stress right before it ruins a finished panel.`,
  },
];
