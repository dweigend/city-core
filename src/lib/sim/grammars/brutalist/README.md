# Brutalist

`grammars.brutalist` builds seventeen cast-concrete designs on any Envelope volume, from boxes and angled courts to setback towers, drums, pyramids and spheres. Geometry is derived headlessly from an Envelope's authored volume, floor height, design and seed. The same grammar works on a single Envelope and on prototypes in an EnvelopeSet.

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

The seventeen reference presets select their namesake system and store a full design. All preset keys can be passed directly to `resolve()`.

| Preset         | System                                                               | Built-in design                                      |
| -------------- | -------------------------------------------------------------------- | ---------------------------------------------------- |
| `monolith`     | Carved walls with deep chamfered apertures and a corner cut          | Battered plinth, smooth concrete, one roof core      |
| `pleat`        | Vertical concrete ridges with curved valleys and a folded crown      | Arcade base, hammered concrete, six-storey order     |
| `hypar`        | Mirrored doubly ruled panels, leaning supports and a zigzag parapet  | Piers, board-marked concrete, wide bays              |
| `continua`     | A nodal-field concrete curtain with recessed floor glazing           | Piers, cool smooth concrete, two-storey order        |
| `overhang`     | Cantilevered courses with recessed terrace ribbons and cast coffers  | Piers, board-marked concrete, one-storey order       |
| `isostatic`    | Two principal stress-line families form a perforated concrete shell  | Arcade base, board-marked concrete, two-storey order |
| `cobogo`       | One cassette repeated two by two per bay and storey as a deep screen | Piers, smooth concrete, one-storey order             |
| `fabric`       | Hydrostatic formwork pillows between tied storey windows             | Piers, woven formwork finish, one-storey order       |
| `acoustic`     | Vertical wells whose depths follow a Schroeder diffuser sequence     | Piers, board-marked concrete, two-storey order       |
| `origami`      | Upright Miura-ori with creases that zigzag at half storeys           | Piers, smooth concrete, one-storey order             |
| `quasicrystal` | Aperiodic Penrose or Ammann–Beenker rhombs as a ribbed shell         | Battered plinth, smooth concrete, 3.2 m tile edges   |
| `foam`         | Cells of a relaxed or crystalline foam between even ribs             | Piers, smooth concrete, 3.6 m cells                  |
| `trabecular`   | Bone-like pores grown along the principal stresses of each wall      | Piers, exposed aggregate, one pore per bay-storey    |
| `solar`        | Fins and hoods sized by the summer noon, terraces by the winter noon | Piers, smooth concrete, 1.4 m hoods at 52° north     |
| `carved`       | Solid body with disjoint oblique voids at corners and roof edges     | Battered plinth, board marks, two voids              |
| `ziggurat`     | Bay trays that step back or widen by a parallel ring rewrite         | Piers, exposed aggregate, 4.8 m bays                 |
| `metabolist`   | Capsules and loggias plugged into a flush bearing frame              | Piers, smooth concrete, two roof cores               |

Three named studies of each of the first six systems vary its proportions, base, finish and glazing:

| System      | Studies                                                 |
| ----------- | ------------------------------------------------------- |
| `monolith`  | `coastal-bunker`, `civic-archive`, `textile-block`      |
| `pleat`     | `fluted-bank`, `organ-tower`, `pilgrim-hall`            |
| `hypar`     | `shell-market`, `saddle-institute`, `kite-pavilion`     |
| `continua`  | `cloister-screen`, `coral-laboratory`, `lunar-embassy`  |
| `overhang`  | `terrace-housing`, `inverted-townhall`, `harbour-decks` |
| `isostatic` | `stress-library`, `ribbed-terminal`, `basket-tower`     |

`lerp(a, b, t)` blends two complete designs. It clamps `t` to [0, 1], rounds `order`, `cores` and `cut`, and switches the menu parameters at `t = 0.5`. A non-finite `t` throws `RangeError`. `sample(seed)` returns the same design for the same unsigned 32-bit integer: a blend of two presets of one system with the surface of any preset. Adding or reordering presets changes what a seed returns, so store the sampled design rather than its seed.

On drums, Monolith, Pleat, Hypar and Overhang use their corresponding circumferential relief and glazing profiles. Continua, Isostatic, Cobogo, Quasicrystal, Foam and Trabecular build their curtain, rib and cell fields on the periodic chart, and Fabric and Acoustic wrap their straight-wall relief around it. Origami buckles a drum into Yoshimura rings: inscribed polygons, alternately turned by half a pitch, whose downward-facing triangles hold the windows. Solar, Carved, Ziggurat and Metabolist have no drum law of their own and build the Monolith profile there. On tapered tiers each system keeps its signature: sparse deep slots (Monolith), continuous vertical ribs (Pleat), alternating ruled bays (Hypar), octagonal openings (Continua), projecting floor trays (Overhang), triangulated bracing (Isostatic, Origami and Quasicrystal), square cassettes (Cobogo), octagonal pillow mouths (Fabric), octagonal cells (Foam and Trabecular), narrow slots (Acoustic), wide openings (Solar), upright windows (Carved and Ziggurat) and octagonal portholes (Metabolist).

### Laws of the newer systems

- **Cobogo:** `solid` insets the cassette until its open share is `1 - solid`. `pattern` selects a rectangle (`auto`), an octagon (`funnel`) or a storey-high stadium (`capsule`). `cut: 0` closes every cassette with a blind concrete back. Distant or very large walls join neighboring cassettes instead of dropping some.
- **Fabric:** the pillow section is `y (H - y)(2H - y)` with its belly at 0.423 H, multiplied by `4x (1 - x)` across. The belly touches the wall plane and the ties lie at `depth`. `order` sets the pillow height, `solid` the width of the window slots.
- **Acoustic:** well `n` has the depth `depth · s / max(s)` with `s = n² mod p`, or the powers of the smallest primitive root for `pattern: 'root'`. `p` is the largest of 5, 7 and 11 whose wells are at least 0.45 m wide in a regular bay. The deepest wells carry the windows; `gradient` calms the relief toward the crown or the ground.
- **Origami:** crease rows follow half storeys of the `order`. Odd rows move along the wall by `0.35 · bay / 2 · |gradient|`, and the sign of `gradient` mirrors the lean. Flat valley strips keep the glass plumb. On drums, `depth` sets the number of polygon sides and `gradient` has no effect.
- **Quasicrystal:** the tiles are the dual of a de Bruijn multigrid with five line families (`auto`, Penrose P3) or four (`octagonal`, Ammann–Beenker). `bay` is the tile edge and `solid` sets the rib width, which varies by up to 15 % per tile. Tiles keep their place when a wall grows. `gradient` has no effect.
- **Foam:** `auto` relaxes one weighted site per bay square twice and cuts the wall into power cells. `gradient` spreads the weights, and with them the cell sizes, more toward the crown or the ground. `a15` is a plane section of the Weaire–Phelan crystal with a period of two bays and ignores `gradient`.
- **Trabecular:** a Gray–Scott reaction starts from about one seeded spot per bay and storey and spreads along the first principal stress line of the wall. The dense spots become pores. `solid` sets the opening level, and `gradient` lets the pores grow toward the crown or the ground. Pores that merge until fewer than one per two bay-storeys remain shrink again, and a wall that still has too few gets a foam whose ribs follow the same field. Wide walls and large drums repeat one solved part.
- **Curated Cobogo patterns:** eleven further values of `pattern` replace the cassettes. The first group keeps its module and drops its smallest apertures on large walls; all others join modules instead.
  - `voronoi`, `karst` and `crystal` cut plain cells, rounded craters of uneven size and upright cleaved crystals. `gradient` grades the crater size and the crystal ribs.
  - `chladni`, `moire` and `braid` trace the plates between nodal lines, the beats of two bar screens and the eyes between plaited strands.
  - `cairo`, `girih` and `weave` lay pentagons, eight-pointed stars with crosses, and a basket weave.
  - `truchet` and `meander` cut ribbons and keys, with a bridge before every channel could split the wall.
- **Concrete stays in one piece:** every aperture is simply connected and keeps a rib to its neighbors. In traced fields, small solid islands vanish and larger ones get a strut to the concrete below.
- **Quasicrystal, Foam, Trabecular and the curated patterns:** walls of equal size in one tier share one plan. Distant or very large Quasicrystal and Foam walls keep the largest apertures instead of changing the module.
- **Solar:** a wall with outward normal `n` gets hoods of `window height · (s · n) / s.y` for the summer noon sun `s`, capped by `depth`. The lateral part of `s` leans the fins. Walls with `s · n ≤ 0.04` get neither. A positive `gradient` steps walls that face the winter sun back, a negative one those that turn away. `azimuth` turns the lot like `rotateY`, so a placement or prototype turned by an angle needs the same `azimuth`; one prototype cannot serve two orientations.
- **Carved:** `cut` is the largest number of voids. Each one takes a corner between two free walls, or a free wall without such a corner, and stays within its own share of the plan, so voids never meet. Lots with few free walls hold fewer. The first void opens the roof. Upright cut faces carry floor-aligned windows, oblique ones stay concrete, and LOD 2 keeps the voids without windows.
- **Ziggurat:** once per `order` storeys, a bay recedes by one step of `depth` when no neighbor stands further out and its seeded draw allows it. The amount of `gradient` sets how readily that happens, and a negative one widens the body upward instead. Every third bay is then a flush buttress, and the longest overhangs shrink until a moment estimate balances.
- **Metabolist:** each bay and group of `order` storeys collapses to a flush wall, a pod or a void. Bearing strips flank every pod and void, and no pod hangs over a void. `solid` is the probability of a flush bay, and `cut: 0` leaves out the voids.

A `pattern` that a system does not know builds its `auto` law.

## Parameters

Layout and geometry edits rebuild the affected facade mesh. Uniform edits update shading on a live renderer without rewriting the geometry buffers. All ranges include their endpoints.

| Parameter  | Type or range                    | Default    | Cadence (A8) | Meaning                                                                       |
| ---------- | -------------------------------- | ---------- | ------------ | ----------------------------------------------------------------------------- |
| `system`   | One of the seventeen systems     | `monolith` | layout       | Architectural system                                                          |
| `bay`      | [3.2, 9.6] m                     | 3.6        | layout       | Target bay span                                                               |
| `order`    | Integer [1, 6]                   | 1          | layout       | Giant-order height in storeys                                                 |
| `depth`    | [0.4, 2.4] m                     | 1.85       | geometry     | Nominal reveal depth                                                          |
| `solid`    | [0.35, 0.85]                     | 0.72       | geometry     | Target share of calm concrete                                                 |
| `gradient` | [−1, 1]                          | 0.3        | geometry     | Variation in openings or form with height                                     |
| `base`     | `battered`, `piers`, `arcade`    | `battered` | layout       | Ground-storey construction                                                    |
| `crown`    | [1.2, 6] m                       | 1.2        | layout       | Crown height                                                                  |
| `cores`    | Integer 0, 1 or 2                | 1          | layout       | Number of windowless roof cores                                               |
| `cut`      | Integer [0, 3]                   | 1          | layout       | Carved voids; Cobogo is blind and Metabolist has no voids at 0                |
| `latitude` | [−60, 60]°                       | 52         | geometry     | Site latitude of Solar                                                        |
| `azimuth`  | [0, 360]°                        | 0          | geometry     | Rotation of a Solar lot against the site                                      |
| `pattern`  | One of seventeen patterns, below | `auto`     | layout       | Aperture pattern of Cobogo, Acoustic, Quasicrystal and Foam; others ignore it |
| `finish`   | One of six finishes, below       | `smooth`   | uniform      | Cast-concrete texture                                                         |
| `tone`     | [0, 1]                           | 0.35       | uniform      | Concrete tint from cool gray to warm buff                                     |
| `glow`     | [0, 0.3]                         | 0.1        | uniform      | Fraction of lit storeys, or mixed rooms                                       |
| `glass`    | `opaque`, `mixed`                | `opaque`   | uniform      | Glazing optics                                                                |

Cobogo knows `funnel`, `capsule`, `chladni`, `moire`, `voronoi`, `karst`, `crystal`, `cairo`, `girih`, `truchet`, `weave`, `braid` and `meander`; Acoustic knows `root`, Quasicrystal `octagonal` and Foam `a15`.

The finishes are `smooth` panels, `board` marks, `hammered` flutes, basket `weave`, exposed `aggregate` and rain-streaked `weathering`. They share one texture array. `opaque` glazing is a dark reflective pane. `mixed` glazing gives each bay and storey either a bright sky reflection or a recessed dark or lit room, behind mullions and transoms that fade to their average with distance. Both modes write depth.

Fractional values for `order`, `cores` and `cut` throw `RangeError`. Monolith's principal openings keep a minimum of three storeys where available, and its secondary openings keep a minimum of two. On the default Monolith block, `order: 1` and `order: 2` produce the same geometry. The authored value is preserved in JSON in both cases.

## Volumes and rendering

Every Envelope volume builds in all seventeen systems at every LOD. The one limit is the LOD 2 budget, which a non-circular ring exceeds at about 400 walls; `build()` then throws `RangeError`.

| Volume                                      | Result                                                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Box or ring of three or more vertical walls | Full system relief with exact corner mitres: triangles, trapezoids, prisms, L-, U- and C-courts                  |
| Regular circular ring, 25 or more segments  | Drum with periodic relief                                                                                        |
| `tiers`                                     | Every tier as its own closed shell on the shared datum, floor height and seed: setbacks, podium and tower, wings |
| Pyramid, frustum, cone or sphere            | Floor-aligned loft with the ribs and apertures of the system                                                     |

- Tiers on the ground get the authored `base`. A tier that stands on another one starts flush with its footprint. A tier that carries another one closes level at its top, without parapet or cores, and limits its crown to 1.2 m. Covered Overhang tiers use the absolute `gradient`, so their top reaches the full footprint.
- Tiers share the mesh budget by wall area. A tier that exceeds its share uses the relief of the next LOD, and in the last resort a plain shell.
- Party walls stay blank and nothing crosses their planes, also at angled corners. A party wall on a drum throws `RangeError`. Acute corners reduce the reveal depth, and roof cores shrink or disappear where the deck cannot hold them.
- The architectural `cut` of Monolith needs a right-angled outside corner.
- Each LOD returns indexed opaque and glazing streams with world-space positions in meters and storey-relative glazing UVs. Brutalist instances merge the two streams per prototype and LOD. Placement `tone` gives each copy its own concrete tint.
- The renderer's Brutalist style uses a LOD-2 geometry shadow proxy for placements outside LOD 0, so a drum or L-court retains its footprint in shadow. LOD 0 casts with its detailed geometry.
- The [Brutalist lab](../../../../../preview/lab/brutalist/brutalist-script.txt) includes nine single volumes, a party-wall row and `campus-100`. Its Scene folder rolls designs with `sample()` and morphs toward a preset with `lerp()`. The campus uses four fixed prototypes with a seeded placement plan and offers overview and street cameras.

## Module map

| File                           | Responsibility                                                          |
| ------------------------------ | ----------------------------------------------------------------------- |
| `index.ts`                     | Public grammar and input types                                          |
| `brutalist-grammar.ts`         | Public plans, parameter extraction, geometry keys and build entry point |
| `brutalist-params.ts`          | Authored design types, units and the Monolith plate                     |
| `brutalist-schema.ts`          | Parameter descriptions, A8 cadences, validation and interpolation       |
| `brutalist-skin-plates.ts`     | Reference plates of the perforated, cast and folded skins               |
| `brutalist-presets.ts`         | Reference plates and the frozen preset table                            |
| `brutalist-studies.ts`         | Named designs of the first six systems                                  |
| `brutalist-sample.ts`          | Deterministic design sampling                                           |
| `brutalist-build.ts`           | System dispatch per tier, LOD fallback and stream merging               |
| `brutalist-tier.ts`            | Tier contacts, ground and crown rules, budget shares                    |
| `brutalist-frame.ts`           | Straight or circular metric charts, party planes and floor bounds       |
| `brutalist-ring.ts`            | Wall charts of a ring, corner mitres and clearances                     |
| `brutalist-profile.ts`         | Tapered, conical and spherical tiers; plain shells for oversized ones   |
| `profile-rows.ts`              | Floor-aligned courses of a tapered tier                                 |
| `profile-sections.ts`          | Mitred horizontal sections with ribs and ruled bays                     |
| `profile-cells.ts`             | Apertures of each system on sloped cells                                |
| `brutalist-patch.ts`           | Planar triangulation preserving opening and course seams                |
| `brutalist-writer.ts`          | Indexed stream writer and geometry limits                               |
| `monolith.ts`                  | Assembly of the three Monolith relief profiles                          |
| `monolith-layout.ts`           | Proportioned apertures, base and corner-room layout                     |
| `monolith-walls.ts`            | Ground courses, perforated walls and perimeter stations                 |
| `monolith-reveal.ts`           | Chamfers, concrete reveals and floor glazing                            |
| `monolith-corner.ts`           | Connected two-face corner opening                                       |
| `monolith-roof.ts`             | Parapet, roof deck and integrated core openings                         |
| `core-footprint.ts`            | Placement of service cores inside any roof outline                      |
| `pleat.ts`                     | Pleated ridges, curved valleys and hollow crown                         |
| `hypar.ts`                     | Mirrored ruled fields, piers and zigzag parapet                         |
| `fold-body.ts`                 | Ground courses, wall assembly and roof connection of fold shells        |
| `fold-fit.ts`                  | Bays, stations and storeys of a fold shell within its mesh budget       |
| `fold-wall.ts`                 | Closed fold profiles, optionally leaning along the wall                 |
| `fold-pane.ts`                 | Recessed storey glass between the rails of a fold bay                   |
| `fold-roof.ts`                 | Ground and crown closure for folded and level shells                    |
| `continua.ts`                  | Nodal-field curtain, floor glazing and supporting shell                 |
| `continua-field.ts`            | Primitive nodal field and its derivatives                               |
| `overhang.ts`                  | Mitred cantilever shell, terrace ribbons and coffers                    |
| `overhang-courses.ts`          | Harmonic cantilever profiles and fold budget                            |
| `isostatic.ts`                 | Grounded rib shell and per-LOD perforation detail                       |
| `isostatic-field.ts`           | Principal stress directions, line tracing and offsets                   |
| `core/planar-holes.ts`         | Chart clipping and closed apertures between solid ribbons               |
| `core/aperture-panel.ts`       | Perforated concrete panels with floor-aligned glass or a blind back     |
| `core/aperture-budget.ts`      | Aperture costs, glazing detail and hole caps per LOD                    |
| `core/carved-contour.ts`       | Contour of a face around the mouths of voids                            |
| `core/convex-solid.ts`         | Convex polyhedra clipped by planes                                      |
| `core/convex-cell.ts`          | Half-plane clip, inset, area and centroid of convex cells               |
| `core/cell-facade.ts`          | Closed shell of any `WallPattern`, on straight walls and drums          |
| `core/bevel-seat.ts`           | Chamfer seats and even insets of aperture rings                         |
| `core/ring-clip.ts`            | Clips aperture rings, also into several parts                           |
| `core/ring-clearance.ts`       | Crossing and rib tests of aperture rings                                |
| `core/simplify-ring.ts`        | Metric simplification of lines and disjoint rings                       |
| `core/panel-triangles.ts`      | Checked triangulation of panels and panes                               |
| `core/disjoint-set.ts`         | Connected parts of a raster                                             |
| `core/recent-values.ts`        | Bounded store of costly solves                                          |
| `core/podium.ts`               | Grounded base storey of cell and step shells                            |
| `core/step-lattice.ts`         | Bay and storey lattice with the step limit of each bay                  |
| `core/step-map.ts`             | Inward steps, corner joins, support check and merged rectangles         |
| `core/step-chart.ts`           | Shared stations of stepped walls and party edges                        |
| `core/step-fronts.ts`          | Merged fronts and floor-owned windows of a step map                     |
| `core/step-shell.ts`           | Closed shell of a step map: terraces, soffits, cheeks and crown         |
| `patterns/pattern-types.ts`    | Contract between aperture patterns and the cell facade                  |
| `patterns/cassette.ts`         | Cobogo cassettes: rectangle, octagon and stadium                        |
| `patterns/multigrid.ts`        | Penrose and Ammann–Beenker rhombs with stable keys                      |
| `patterns/power-cells.ts`      | Power cells of weighted sites with a neighbor index                     |
| `patterns/foam-sites.ts`       | Relaxed sites and the section of the A15 crystal                        |
| `systems/cobogo.ts`            | Cassette screen and its joined modules per LOD                          |
| `patterns/ribbed-cells.ts`     | Rib width of convex cells for a target concrete share                   |
| `patterns/shared-plans.ts`     | One plan for equal walls of a tier                                      |
| `patterns/gray-scott.ts`       | Reaction–diffusion solver on a stress-aligned stencil                   |
| `patterns/bone-field.ts`       | Raster, start spots and stress axes of a trabecular wall                |
| `patterns/trabecular-pores.ts` | Pores of the solved field and the foam fallback                         |
| `patterns/contour-rings.ts`    | Marching squares over at most 96 × 96 samples                           |
| `patterns/field-holes.ts`      | Apertures of a raster with bound or removed islands                     |
| `patterns/registry.ts`         | Names, merges and tolerances of the curated patterns                    |
| `patterns/module-lattice.ts`   | Repeats, clips and insets aperture modules                              |
| `patterns/mineral-cells.ts`    | `voronoi`, `karst` and `crystal`                                        |
| `patterns/fields.ts`           | `chladni`, `moire` and `braid`                                          |
| `patterns/tilings.ts`          | `cairo`, `girih` and `weave`                                            |
| `patterns/strands.ts`          | `truchet` and `meander`                                                 |
| `systems/cell-systems.ts`      | Wall laws of Quasicrystal, Foam and Trabecular                          |
| `systems/fabric.ts`            | Pillow and slot layout, ties, podium and crown                          |
| `systems/fabric-membrane.ts`   | Closed-form hydrostatic pillow and its slopes                           |
| `systems/fabric-rows.ts`       | Pillow, window and sample rows within the mesh budget                   |
| `systems/fabric-wall.ts`       | Smooth pillow grids with analytic normals and window slots              |
| `systems/acoustic.ts`          | Chamfered diffuser wells and their windows                              |
| `systems/residue-wells.ts`     | Quadratic residue and primitive root depth sequences                    |
| `systems/origami.ts`           | Miura-ori walls with flat valley strips                                 |
| `systems/origami-drum.ts`      | Yoshimura rings of an inscribed polygon                                 |
| `systems/origami-facet.ts`     | Floor-aligned window in one leaning triangle                            |
| `systems/solar.ts`             | Hoods, fins and terraces of every wall                                  |
| `systems/solar-rays.ts`        | Solstice suns and the shading proportions of a wall                     |
| `systems/carved.ts`            | Shell of the body around its voids                                      |
| `systems/carved-voids.ts`      | Disjoint zones and planes of the oblique voids                          |
| `systems/carved-windows.ts`    | Floor-owned windows beside mouths and in upright cuts                   |
| `systems/ziggurat.ts`          | Step law of the rewritten trays                                         |
| `systems/tray-rewrite.ts`      | Bay-ring rewrite, buttresses and moment estimate                        |
| `systems/metabolist.ts`        | Step and window law of the capsule states                               |
| `systems/capsule-collapse.ts`  | Arc-consistent collapse to flush, pod and void                          |
| `drum-shell.ts`                | Periodic chart validation and drum caps                                 |
| `drum.ts`                      | Circumferential relief and glazing                                      |

## Sources

- `continua-field.ts` ports the primitive nodal field from Gandy et al. through `city-reference/surface-sample-primitive-nodal-field.ts`. [Gandy et al.](https://doi.org/10.1016/S0009-2614(00)01418-4)
- `isostatic-field.ts` uses Airy stress and isostatic line tracing from the continuum mechanics references. [Continuum Mechanics for Engineers, §7.6.1](https://ocw.camins.upc.edu/repositori/ocw/materials/250952/2025/Continuum_Mechanics_for_Engineers_Second_Edition.pdf#page=368), [Applied Mechanics of Solids, §5.2](https://solidmechanics.org/Text/Chapter5_2/Chapter5_2.htm)
- `core/simplify-ring.ts` adapts Vladimir Agafonkin's Simplify.js under BSD-2-Clause. [Simplify.js source](https://github.com/mourner/simplify-js/blob/master/simplify.js)
- `systems/residue-wells.ts` adapts `city-reference/surface-residue-diffuser.ts` after Schroeder. [Schroeder 1979](https://doi.org/10.1121/1.382601), [Schroeder 1980](https://doi.org/10.1063/1.2913787)
- `systems/origami.ts` adapts `city-reference/geometry-fold-miura-ori.ts` after Schenk and Guest. [Schenk and Guest 2013](https://doi.org/10.1073/pnas.1217998110)
- `systems/solar-rays.ts` adapts `city-reference/geometry-sun-direction.ts` after Spencer 1971, "Fourier series representation of the position of the sun", Search 2(5), 172.
- `patterns/multigrid.ts` adapts `city-reference/grid-dual-multigrid.ts` after de Bruijn, and Beenker (EUT Report 82-WSK-04) for four directions. [de Bruijn 1981](https://doi.org/10.1016/1385-7258(81)90016-0)
- `patterns/power-cells.ts` adapts `city-reference/geometry-power-cell.ts` after Aurenhammer. [Aurenhammer 1987](https://doi.org/10.1137/0216006)
- `core/convex-solid.ts` adapts `city-reference/geometry-clip-polyhedron.ts` after Rycroft's Voro++ under BSD-3-Clause. [Rycroft 2009](https://doi.org/10.1063/1.3215722)
- `patterns/gray-scott.ts` adapts `city-reference/growth-step-gray-scott.ts` after Pearson. [Pearson 1993](https://arxiv.org/abs/patt-sol/9304003)
- `patterns/contour-rings.ts` adapts `city-reference/grid-trace-contour-rings.ts` after Mike Bostock's d3-contour under ISC. [d3-contour source](https://github.com/d3/d3-contour/blob/main/src/contours.js#L83)
- `core/disjoint-set.ts` adapts `city-reference/graph-disjoint-set.ts` after NetworkX under BSD-3-Clause. [NetworkX source](https://github.com/networkx/networkx/blob/main/networkx/utils/union_find.py)
