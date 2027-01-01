# Brutalist

`grammars.brutalist` builds seventeen cast-concrete systems on any Envelope volume, from boxes and angled courts to setback towers, drums, pyramids and spheres. Geometry is derived headlessly from an Envelope's authored volume, floor height, design and seed. The same grammar works on a single Envelope and on prototypes in an EnvelopeSet.

## Usage

Run this example with Bun in a project that resolves `city-core`.

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const scene = new CityScene({ seed: 42 });
const { brutalist } = grammars;
const building = new Envelope({
	name: 'library',
	volume: { width: 24, depth: 17, height: 20.4 },
	floorHeight: 3.4,
	...brutalist.resolve('monolith')
});
scene.add(building);

building.setValues(brutalist.resolve({ ...brutalist.presets.monolith, finish: 'board' }));
const restored = CityScene.fromJSON(scene.toJSON());
const library = restored.children.find((node) => node.name === 'library');
if (library instanceof Envelope) {
	const { opaque, glass, stats } = brutalist.build(library, { lod: 1 });
	console.log(opaque.indices.length / 3, glass.indices.length / 3, stats);
}
```

`resolve()` returns `{ facade: 'brutalist', params, rules: {} }`. It accepts a preset name or a patch over the Monolith defaults. Spread a preset before a patch to keep that preset's other values. `validate()` rejects unknown coordinates and invalid values with `RangeError`. `build()` accepts LOD 0 (full relief, the default), 1 (reduced relief) or 2 (coarse shell) and an optional `params` patch over the Envelope's design.

## Systems and presets

The 60 presets include 17 reference designs named after their systems and 43 further studies. Each preset stores a complete design. Pass its key directly to `resolve()`.

| Preset         | System                                                               | Built-in design                                     |
| -------------- | -------------------------------------------------------------------- | --------------------------------------------------- |
| `monolith`     | Carved walls with deep chamfered apertures and a corner cut          | Battered plinth, smooth concrete, one roof core     |
| `pleat`        | Vertical concrete ridges with curved valleys and a folded crown      | Arcade base, hammered concrete, six-story order     |
| `hypar`        | Mirrored doubly ruled panels, leaning supports and a zigzag parapet  | Piers, board-marked concrete, wide bays             |
| `continua`     | A nodal-field concrete curtain with recessed floor glazing           | Piers, cool smooth concrete, two-story order        |
| `overhang`     | Cantilevered courses with balconies on consoles and cast coffers     | Piers, board-marked concrete, one-story order       |
| `isostatic`    | Two principal stress-line families form a perforated concrete shell  | Arcade base, board-marked concrete, two-story order |
| `cobogo`       | One cassette repeated two by two per bay and order as a deep screen  | Piers, smooth concrete, 7.2 m bays, two-story order |
| `fabric`       | Hydrostatic formwork pillows between tied story windows              | Piers, woven formwork finish, one-story order       |
| `acoustic`     | Vertical wells whose depths follow a Schroeder diffuser sequence     | Piers, board-marked concrete, two-story order       |
| `origami`      | Upright Miura-ori with creases that zigzag at half stories           | Piers, smooth concrete, one-story order             |
| `quasicrystal` | Aperiodic Penrose or Ammann–Beenker rhombs as a ribbed shell         | Battered plinth, smooth concrete, 3.2 m tile edges  |
| `foam`         | Cells of a relaxed or crystalline foam between even ribs             | Piers, smooth concrete, 3.6 m cells                 |
| `trabecular`   | Winding pores between struts grown along the stresses of each wall   | Piers, exposed aggregate, 1.4 m deep struts         |
| `solar`        | Fins and hoods sized by the summer noon, terraces by the winter noon | Piers, smooth concrete, 1.4 m hoods at 52° north    |
| `carved`       | Solid body with disjoint oblique voids at corners and roof edges     | Battered plinth, board marks, two voids             |
| `ziggurat`     | Bay trays that step back or widen by a parallel ring rewrite         | Piers, exposed aggregate, 4.8 m bays                |
| `metabolist`   | Free capsules and bridges in front of a recessed shaft               | Piers, smooth concrete, two roof cores              |

Forty-three named studies, two or three per system, vary proportions, base, finish, glazing, pattern and reveals:

| System         | Studies                                                          |
| -------------- | ---------------------------------------------------------------- |
| `monolith`     | `coastal-bunker`, `civic-archive`, `textile-block`               |
| `pleat`        | `fluted-bank`, `organ-tower`, `pilgrim-hall`                     |
| `hypar`        | `shell-market`, `saddle-institute`, `kite-pavilion`              |
| `continua`     | `cloister-screen`, `coral-laboratory`, `lunar-embassy`           |
| `overhang`     | `terrace-housing`, `inverted-townhall`, `harbour-decks`          |
| `isostatic`    | `stress-library`, `ribbed-terminal`, `basket-tower`              |
| `cobogo`       | `honeycomb-library`, `composition-house`, `hooded-ministry`      |
| `fabric`       | `pillow-conservatory`, `quilted-depot`                           |
| `acoustic`     | `broadcast-house`, `recital-hall`                                |
| `origami`      | `folded-chapel`, `crease-tower`                                  |
| `quasicrystal` | `penrose-observatory`, `octagonal-mint`, `prismatic-observatory` |
| `foam`         | `crystal-exchange`, `pumice-baths`, `crystal-consulate`          |
| `trabecular`   | `bone-archive`, `marrow-clinic`                                  |
| `solar`        | `noon-ministry`, `polar-institute`                               |
| `carved`       | `quarry-museum`, `split-courthouse`                              |
| `ziggurat`     | `terraced-campus`, `inverted-granary`                            |
| `metabolist`   | `capsule-hotel`, `plug-in-laboratory`                            |

`lerp(a, b, t)` blends two complete designs. It clamps `t` to [0, 1], rounds `order`, `cores` and `cut`, and switches the menu parameters at `t = 0.5`. A non-finite `t` throws `RangeError`. `sample(seed)` returns the same design for the same unsigned 32-bit integer: a blend of two presets of one system with the surface of any preset. Adding or reordering presets changes what a seed returns, so store the sampled design rather than its seed.

On drums, Monolith, Pleat, Hypar and Overhang use their corresponding circumferential relief and glazing profiles. Continua, Isostatic, Cobogo, Quasicrystal, Foam and Trabecular build their curtain, rib and cell fields on the periodic chart, and Fabric and Acoustic wrap their straight-wall relief around it. Origami buckles a drum into Yoshimura rings: inscribed polygons, alternately turned by half a pitch, whose downward-facing triangles hold the windows. Solar, Ziggurat and Metabolist divide a drum into one straight chord per bay and step it along its radii between a round base story and a round crown. Carved facets a drum into 24 to 48 flat walls and cuts up to three wedges toward its axis, each one within its own third of the plan; the first one opens the roof. On tapered tiers each system keeps its signature: sparse deep slots (Monolith), continuous vertical ribs (Pleat), alternating ruled bays (Hypar), octagonal openings (Continua), projecting floor trays (Overhang), triangulated bracing (Isostatic, Origami and Quasicrystal), square cassettes (Cobogo), octagonal pillow mouths (Fabric), octagonal cells (Foam and Trabecular), narrow slots (Acoustic), wide openings (Solar), upright windows (Carved and Ziggurat) and octagonal portholes (Metabolist).

### Floor grid of the glazing

Fifteen systems cut their glazing on the authored story grid `datum + k · floorHeight`, at LOD 0 and LOD 1; on very large screen walls, LOD 1 caps the hole count (`450`, `300`, `150`, and on measured budget retries down through `96`, `72`, `48`, `24`, `12`, `8`, `4`, `0`) and LOD 0 caps at `400` in its last rung to keep every slab band within budget. Overhang and Continua fit whole courses evenly between base and crown, so their glazing follows those fitted courses and can cross an authored floor level. Two cases among the fifteen also leave a pane undivided: the straight walls of Monolith at LOD 1, and an Isostatic tower so tall that only its plain last-resort shell fits the budget (for example a 200 m drum at LOD 1).

### Laws of the newer systems

- **Cobogo:** `solid` insets the cassette until its open share is `1 - solid`. `pattern` selects a rectangle (`auto`), an octagon (`funnel`) or a story-high stadium (`capsule`). `cut: 0` closes every cassette with a blind concrete back. Distant or very large walls join neighboring cassettes instead of dropping some.
- **Fabric:** the pillow section is `y (H - y)(2H - y)` with its belly at 0.423 H, multiplied by `4x (1 - x)` across. The ties lie at `depth`. Every pillow draws its own width, swells over 50 % to 96 % of the depth, leans its crest and may be dimpled by one tie anchor; anchors need at least four samples across. `order` sets the pillow height, `solid` the width of the window slots.
- **Acoustic:** well `n` has the depth `depth · s / max(s)` with `s = n² mod p`, or the powers of the smallest primitive root for `pattern: 'root'`. `p` is the largest of 5, 7 and 11 whose wells are at least 0.45 m wide in a regular bay. The deepest wells carry the windows; `gradient` calms the relief toward the crown or the ground. Every bay multiplies the sequence by its own seeded factor modulo `p`. At LOD 0 and 1 groups of `order` stories alternate between deep and shallow wells, with a deep group below the crown, and the wells of the ground story run at least 70 % deep behind the piers.
- **Origami:** crease rows follow half stories of the `order`. Odd rows move along the wall by `0.35 · bay / 2 · |gradient|`, and the sign of `gradient` mirrors the lean. Flat valley strips keep the glass plumb. Every bay draws the depth of its valley, and inner bays also move it sideways, so that the facets tilt anew from bay to bay. On drums, `depth` sets the number of polygon sides and `gradient` has no effect.
- **Quasicrystal:** the tiles are the dual of a de Bruijn multigrid with five line families (`auto`, Penrose P3) or four (`octagonal`, Ammann–Beenker). `bay` is the tile edge and `solid` sets the rib width, which varies by up to 15 % per tile. Tiles keep their place when a wall grows. `gradient` has no effect.
- **Foam:** `auto` relaxes one weighted site per bay square twice and cuts the wall into power cells. `gradient` spreads the weights, and with them the cell sizes, more toward the crown or the ground. `a15` is a plane section of the Weaire–Phelan crystal with a period of two bays and ignores `gradient`.
- **Trabecular:** a Gray–Scott reaction starts from about one seeded spot per bay and story and spreads along the first principal stress line of the wall into a labyrinth of stripes. The dense stripes become winding pores, the struts between them branch. `solid` sets the opening level, and `gradient` lets the pores grow toward the crown or the ground. Pores that merge until fewer than one per five bay-stories remain shrink again, and a wall that still has too few gets a foam whose ribs follow the same field. Wide walls and large drums repeat one solved part.
- **Curated Cobogo patterns:** thirteen further values of `pattern` replace the cassettes. `mondrian` and the first group keep their module and drop their smallest apertures on large walls; all others join modules instead.
  - `voronoi`, `karst` and `crystal` cut plain cells, rounded craters of uneven size and upright cleaved crystals. `gradient` grades the crater size and the crystal ribs.
  - `chladni`, `moire` and `braid` trace the plates between nodal lines, the beats of two bar screens and the eyes between plaited strands.
  - `cairo`, `girih` and `weave` lay pentagons, eight-pointed stars with crosses, and a basket weave.
  - `hexagon` staggers two rows of upright hexagons per `order` group, each half a bay wide, adding row pairs at high aspect ratios and skipping residual walls below 0.2 m usable width.
  - `mondrian` divides every two bays and two orders anew into upright and level spans between ribs of one width.
  - `truchet` and `meander` cut ribbons and keys, with a bridge before every channel could split the wall.
- **Splayed reveals and hoods:** `splay` shapes the reveals of Cobogo, Quasicrystal, Foam and Trabecular; other systems ignore it.
  - A positive value narrows the reveal toward the glass or the blind back. A corner moves inward by at most `splay · depth` and by half of the way to its center. Winding apertures take a shallower funnel, and ones without room for any keep a straight reveal. The mouth in the wall plane never changes.
  - A negative value sets the whole field back and lets a prismatic hood grow around every convex aperture, up to the wall plane and no further. Other apertures keep plain reveals in the recessed field.
  - Sloped tiers tilt the pane forward at the sill instead of adding a hood, and their LOD 2 has no reveals.
  - Panes behind hoods keep their slab bands at LOD 2, so distant walls carry fewer of them than plain ones.
  - `mondrian` divides its large panes by a regular lattice of mullions and transoms.
- **Concrete stays in one piece:** every aperture is simply connected and keeps a rib to its neighbors. In traced fields, small solid islands vanish and larger ones get a strut to the concrete below.
- **Quasicrystal, Foam, Trabecular and the curated patterns:** walls of equal size in one tier share one plan. Distant or very large Quasicrystal and Foam walls keep the largest apertures instead of changing the module. On drums, parts that a chord edge would cut narrower than a 0.3 m slot stay concrete.
- **Solar:** a wall with outward normal `n` gets hoods of `window height · (s · n) / s.y` for the summer noon sun `s`, capped by `depth`. Slender bodies and small drums cast shallower shades instead of none. The lateral part of `s` leans the fins. The wall itself steps back by the depth of its shades, so story-wide hood plates and fins end at the authored wall plane under an overhanging crown. Walls with `s · n ≤ 0.04` get neither and stay flush. A positive `gradient` steps walls that face the winter sun back, a negative one those that turn away. `azimuth` turns the lot like `rotateY`, so a placement or prototype turned by an angle needs the same `azimuth`; one prototype cannot serve two orientations. On a drum every bay answers the sun with its own normal.
- **Overhang:** each course is a cantilevered tray. At LOD 0 and 1 its windows stand behind a balcony with a solid parapet. On straight walls, consoles grow out of the piers between two windows and carry the slab edge where at least 0.5 m lie between sill and slab; drums have balconies without consoles. Balconies give way before stories merge.
- **Ground story:** `piers` and `arcade` set the glass of a glazed ground story into a loggia up to 1.7 m deep, limited to 28 % of the wall clearance and by the loggias around the corners. Drums of the pillow, buckled, curtain and cell systems keep a solid plinth, and so does LOD 2.
- **Carved:** `cut` is the largest number of voids. Each one takes a corner between two free walls, or a free wall without such a corner, and stays within its own share of the plan, so voids never meet. Lots with few free walls hold fewer. The first void opens the roof. Upright cut faces carry floor-aligned windows, oblique ones stay concrete, both darken with their depth behind the mouth, and LOD 2 keeps the voids without windows.
- **Ziggurat:** once per `order` stories, a bay recedes by one step of `depth` when no neighbor stands further out and its seeded draw allows it. The amount of `gradient` sets how readily that happens, and a negative one widens the body upward instead. Every third bay is then a flush buttress (at most three bays apart around a drum), and the longest overhangs shrink until a moment estimate balances. Solid parapets line the open edges of the terraces. A drum is one closed run of bays, so trays and buttresses continue across its seam.
- **Metabolist:** each bay and group of `order` stories becomes a shaft bay, a pod or a void, and no pod hangs over a void. At LOD 0 and 1 the pods are free capsules in front of a recessed shaft, each with a gap on all sides and a large window with clipped corners. Closed bridges join two capsules across a single shaft bay. Where the budget or the plan has no room for capsules, and at LOD 2, pods are projecting bays of one shell. `solid` is the probability of a shaft bay, and `cut: 0` leaves out the voids. On a drum the first and last bay are neighbors under the same rules. Across all three stepped drum systems (`solar`, `ziggurat`, `metabolist`), very large drums first thin fins and windows and then merge stories at LOD 1 and 2 to stay within budget while preserving floor-aligned glazing and neighbor rules.

A `pattern` that a system does not know builds its `auto` law.

## Parameters

Layout and geometry edits rebuild the affected facade mesh. Uniform edits update shading on a live renderer without rewriting the geometry buffers. All ranges include their endpoints.

| Parameter  | Type or range                   | Default    | Cadence (A8) | Meaning                                                                       |
| ---------- | ------------------------------- | ---------- | ------------ | ----------------------------------------------------------------------------- |
| `system`   | One of the seventeen systems    | `monolith` | layout       | Architectural system                                                          |
| `bay`      | [3.2, 9.6] m                    | 3.6        | layout       | Target bay span                                                               |
| `order`    | Integer [1, 6]                  | 1          | layout       | Giant-order height in stories                                                 |
| `depth`    | [0.4, 2.4] m                    | 1.85       | geometry     | Nominal reveal depth                                                          |
| `solid`    | [0.35, 0.85]                    | 0.72       | geometry     | Target share of calm concrete                                                 |
| `gradient` | [−1, 1]                         | 0.3        | geometry     | Variation in openings or form with height                                     |
| `base`     | `battered`, `piers`, `arcade`   | `battered` | layout       | Ground-story construction                                                     |
| `crown`    | [1.2, 6] m                      | 1.2        | layout       | Crown height                                                                  |
| `cores`    | Integer 0, 1 or 2               | 1          | layout       | Number of windowless roof cores                                               |
| `cut`      | Integer [0, 3]                  | 1          | layout       | Carved voids; Cobogo is blind and Metabolist has no voids at 0                |
| `latitude` | [−60, 60]°                      | 52         | geometry     | Site latitude of Solar                                                        |
| `azimuth`  | [0, 360]°                       | 0          | geometry     | Rotation of a Solar lot against the site                                      |
| `pattern`  | One of nineteen patterns, below | `auto`     | layout       | Aperture pattern of Cobogo, Acoustic, Quasicrystal and Foam; others ignore it |
| `splay`    | [−1, 1.5]                       | 0          | geometry     | Hoods (below 0) or funnels (above 0) on the reveals of the four cell systems  |
| `finish`   | One of six finishes, below      | `smooth`   | uniform      | Cast-concrete texture                                                         |
| `tone`     | [0, 1]                          | 0.35       | uniform      | Concrete tint from cool gray to warm buff                                     |
| `glow`     | [0, 0.3]                        | 0.1        | uniform      | Fraction of lit stories, or mixed rooms                                       |
| `glass`    | `opaque`, `mixed`               | `opaque`   | uniform      | Glazing optics                                                                |

Cobogo knows `funnel`, `capsule`, `chladni`, `moire`, `voronoi`, `karst`, `crystal`, `cairo`, `girih`, `truchet`, `weave`, `braid`, `meander`, `hexagon` and `mondrian`; Acoustic knows `root`, Quasicrystal `octagonal` and Foam `a15`.

The finishes are `smooth` panels, `board` marks, `hammered` flutes, basket `weave`, exposed `aggregate` and rain-streaked `weathering`. They share one texture array. `opaque` glazing is a dark reflective pane. `mixed` glazing gives each bay and story either a bright sky reflection or a recessed dark or lit room whose walls, floor and ceiling shift with the view, behind mullions and transoms that fade to their average with distance. Both modes write depth.

Fractional values for `order`, `cores` and `cut` throw `RangeError`. Monolith's principal openings keep a minimum of three stories where available, and its secondary openings keep a minimum of two. On the default Monolith block, `order: 1` and `order: 2` produce the same geometry. The authored value is preserved in JSON in both cases.

## Volumes and rendering

Every Envelope volume builds in all seventeen systems at every LOD. The builder checks a mesh budget and enforces the party-wall constraints below. Every LOD has its own, summed over all tiers and both streams, and `build()` throws `RangeError` at any LOD whose total exceeds it. LOD 2 is usually the first to do so, for a non-circular ring at about 400 walls.

| LOD | Vertices | Triangles |
| --- | -------- | --------- |
| 0   | 60,000   | 48,000    |
| 1   | 20,000   | 14,000    |
| 2   | 3,200    | 1,600     |

| Volume                                      | Result                                                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Box or ring of three or more vertical walls | Full system relief with exact corner miters: triangles, trapezoids, prisms, L-, U- and C-courts                  |
| Regular circular ring, at least 25 segments | Drum with periodic relief or steps                                                                               |
| `tiers`                                     | Every tier as its own closed shell on the shared datum, floor height and seed: setbacks, podium and tower, wings |
| Pyramid, frustum, cone or sphere            | Floor-aligned loft with the ribs and apertures of the system                                                     |

- Tiers on the ground get the authored `base`. A tier that stands on another one starts flush with its footprint. A tier that carries another one closes level at its top, without parapet or cores, and limits its crown to 1.2 m. Covered Overhang tiers use the absolute `gradient`, so their top reaches the full footprint.
- Half the budget is divided equally among tiers. The rest is weighted by wall area. If a vertical tier exceeds its share, the builder tries coarser LODs and finally a profile shell. Tapered and curved profiles use the profile builder directly.
- Party walls stay blank and nothing crosses their planes, also at angled corners. A party wall on a drum throws `RangeError`. Acute corners reduce the reveal depth, and roof cores shrink or disappear where the deck cannot hold them.
- The architectural `cut` of Monolith needs a right-angled outside corner.
- Each LOD returns indexed opaque and glazing streams with world-space positions in meters and story-relative glazing UVs. Brutalist instances merge the two streams per prototype and LOD. Placement `tone` gives each copy its own concrete tint.
- The renderer's Brutalist style uses a LOD-2 geometry shadow proxy for placements outside LOD 0, so a drum or L-court retains its footprint in shadow. LOD 0 casts with its detailed geometry.
- The [Brutalist lab](../../../../../preview/lab/brutalist/brutalist-script.txt) includes nine single volumes, a party-wall row and `campus-100`. Its Scene folder rolls designs with `sample()` and morphs toward a preset with `lerp()`, and its View folder switches to the analytic view. The campus uses four fixed prototypes with a seeded placement plan and offers overview and street cameras.

## Analytic view

Use the `scene` from [Usage](#usage) with an [initialized renderer and perspective camera](../../../../../docs/syntax-world.md#render-and-save). The preview resets `Mode` to `standard` and locks that control while `analytic` is selected, including during a mesh fallback.

`renderer.envelopeStyle.view = 'analytic'` replaces the mesh of one free-standing box building with a relief that the GPU marches per pixel. It is off by default (`'mesh'`) and is a renderer setting only: `view` and `analyticField` are no grammar parameters and never enter `toJSON()` (A5, A7). `build()` returns the same mesh in both views.

```ts
renderer.envelopeStyle.view = 'analytic';
renderer.envelopeStyle.analyticField = 'twist';
renderer.render(scene, camera);
renderer.envelopeStyle.analyticFallback; // null, or why the mesh is still drawn.
```

| `analyticField` | Relief                                                            | Pixel cap |
| --------------- | ----------------------------------------------------------------- | --------- |
| `fillet`        | Rounded openings with set-back slab bands (default)               | 0.40 MP   |
| `menger`        | Three sponge levels on the story grid, always one story high      | 0.40 MP   |
| `twist`         | Filleted stories that stay level and turn inside the authored box | 0.30 MP   |

- The relief reads the authored bays, orders, depth, solid share, base, crown and surface parameters. It has its own form, so `system`, `pattern`, `cut` and `cores` have no effect. `menger` also ignores `bay`, `order` and `gradient`. For `twist`, the sign of `gradient` sets the direction of the turn.
- The first supported Envelope in scene order is drawn. It needs the Brutalist facade, a single upright axis-aligned box without party walls or own `surfaces`, room for one story and one bay, and a perspective camera. Members of an `EnvelopeSet` keep their mesh. Every other case draws the mesh, and `analyticFallback` names the reason after the next render.
- `finish`, `tone`, `glow` and `glass` are live uniforms (A8): editing them on the Envelope updates the shader table with zero hull or shadow-proxy rebuilds.
- The marched pass renders at most the listed number of pixels and is upsampled with its depth, so silhouettes look coarser than the mesh. A coarse shell casts the shadow.
- Each field is its own program, compiled on its first frame. Changing the field or returning to `'mesh'` releases it.

## Module map

Use `grammars.brutalist` through the [package entry point](../../../index.ts). The files below are internal.

- [`brutalist-grammar.ts`](brutalist-grammar.ts) exposes the grammar and sampling. [`brutalist-params.ts`](brutalist-params.ts) and [`brutalist-schema.ts`](brutalist-schema.ts) define coordinates, defaults and validation.
- [`brutalist-presets.ts`](brutalist-presets.ts) combines reference designs with [`brutalist-studies.ts`](brutalist-studies.ts) and [`brutalist-skin-studies.ts`](brutalist-skin-studies.ts).
- [`brutalist-build.ts`](brutalist-build.ts) dispatches each tier, retries oversized relief at lower detail and checks the combined mesh budget.
- [Core](core/) owns tier plans, shared `fitsMesh()` budgets (`brutalist-limits.ts`), metric frames, indexed mesh streams, profiles, folds, drums, shared chord geometry (`drum-chords.ts`), apertures, glazing and stepped shells (including round drum caps in `step-drum.ts`, step returns in `step-returns.ts` and terrace parapets in `step-parapets.ts`). `cell-field.ts` plans the perforated field of a wall, `aperture-pane.ts` its panes and hoods, and `cast-block.ts` writes the closed solids of parapets, shades, consoles, capsules and bridges. The [analytic box](core/analytic-spec.ts) checks the volume and derives whole floor orders headlessly.
- [Systems](systems/) assembles the seventeen architectural designs. `solar-shades.ts`, `overhang-consoles.ts` and `metabolist-capsules.ts` place the cast parts in front of a recessed wall, `carved-drum.ts` and `carved-faces.ts` carve faceted drums and void faces, and `acoustic-wells.ts` generates seeded Schroeder diffuser sequences. The [skin plates](systems/brutalist-skin-plates.ts) supply additional reference designs.
- [Patterns](patterns/) supplies tilings, fields and cell generators to the perforated systems.
- In the renderer, `src/lib/gpu/facades/brutalist-{material,finish,glass,distant}.ts` shade the mesh, and the [analytic view](../../../gpu/facades/analytic/index.ts) owns the fillet, Menger and twist relief. Its [uniform layout](../../../gpu/facades/analytic/analytic-spec.ts) packs the face grids only when the structure changes.

## Sources

- `systems/continua-field.ts` ports the primitive nodal field from Gandy et al. through `city-reference/surface-sample-primitive-nodal-field.ts`. [Gandy et al.](https://doi.org/10.1016/S0009-2614(00)01418-4)
- `systems/isostatic-field.ts` uses Airy stress and isostatic line tracing from the continuum mechanics references. [Continuum Mechanics for Engineers, §7.6.1](https://ocw.camins.upc.edu/repositori/ocw/materials/250952/2025/Continuum_Mechanics_for_Engineers_Second_Edition.pdf#page=368), [Applied Mechanics of Solids, §5.2](https://solidmechanics.org/Text/Chapter5_2/Chapter5_2.htm)
- `core/simplify-ring.ts` adapts Vladimir Agafonkin's Simplify.js under BSD-2-Clause. [Simplify.js source](https://github.com/mourner/simplify-js/blob/master/simplify.js)
- `systems/acoustic-wells.ts` adapts `city-reference/surface-residue-diffuser.ts` after Schroeder. [Schroeder 1979](https://doi.org/10.1121/1.382601), [Schroeder 1980](https://doi.org/10.1063/1.2913787)
- `systems/origami.ts` adapts `city-reference/geometry-fold-miura-ori.ts` after Schenk and Guest. [Schenk and Guest 2013](https://doi.org/10.1073/pnas.1217998110)
- `systems/solar.ts` adapts `city-reference/geometry-sun-direction.ts` after Spencer 1971, "Fourier series representation of the position of the sun", Search 2(5), 172.
- `patterns/multigrid.ts` adapts `city-reference/grid-dual-multigrid.ts` after de Bruijn, and Beenker (EUT Report 82-WSK-04) for four directions. [de Bruijn 1981](https://doi.org/10.1016/1385-7258(81)90016-0)
- [`facade/power-cells.ts`](../facade/power-cells.ts) adapts `city-reference/geometry-power-cell.ts` after Aurenhammer. [Aurenhammer 1987](https://doi.org/10.1137/0216006)
- `src/lib/gpu/facades/brutalist-glass.ts` adapts `city-reference/surface-interior-map.ts` after van Dongen 2008, "Interior Mapping: A new technique for rendering realistic buildings".
- `core/convex-solid.ts` adapts `city-reference/geometry-clip-polyhedron.ts` after Rycroft's Voro++ under BSD-3-Clause. [Rycroft 2009](https://doi.org/10.1063/1.3215722)
- `patterns/gray-scott.ts` adapts `city-reference/growth-step-gray-scott.ts` after Pearson. [Pearson 1993](https://arxiv.org/abs/patt-sol/9304003)
- `patterns/contour-rings.ts` adapts `city-reference/grid-trace-contour-rings.ts` after Mike Bostock's d3-contour under ISC. [d3-contour source](https://github.com/d3/d3-contour/blob/main/src/contours.js#L83)
- `patterns/field-holes.ts` adapts `city-reference/graph-disjoint-set.ts` after NetworkX under BSD-3-Clause. [NetworkX source](https://github.com/networkx/networkx/blob/main/networkx/utils/union_find.py)
