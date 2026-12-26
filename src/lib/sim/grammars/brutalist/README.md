# Brutalist

`grammars.brutalist` builds six cast-concrete designs on any Envelope volume, from boxes and angled courts to setback towers, drums, pyramids and spheres. Geometry is derived headlessly from an Envelope's authored volume, floor height, design and seed. The same grammar works on a single Envelope and on prototypes in an EnvelopeSet.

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

The six reference presets select their namesake system and store a full design. All preset keys can be passed directly to `resolve()`.

| Preset      | System                                                              | Built-in design                                      |
| ----------- | ------------------------------------------------------------------- | ---------------------------------------------------- |
| `monolith`  | Carved walls with deep chamfered apertures and a corner cut         | Battered plinth, smooth concrete, one roof core      |
| `pleat`     | Vertical concrete ridges with curved valleys and a folded crown     | Arcade base, hammered concrete, six-storey order     |
| `hypar`     | Mirrored doubly ruled panels, leaning supports and a zigzag parapet | Piers, board-marked concrete, wide bays              |
| `continua`  | A nodal-field concrete curtain with recessed floor glazing          | Piers, cool smooth concrete, two-storey order        |
| `overhang`  | Cantilevered courses with recessed terrace ribbons and cast coffers | Piers, board-marked concrete, one-storey order       |
| `isostatic` | Two principal stress-line families form a perforated concrete shell | Arcade base, board-marked concrete, two-storey order |

Three named studies per system vary its proportions, base, finish and glazing:

| System      | Studies                                                 |
| ----------- | ------------------------------------------------------- |
| `monolith`  | `coastal-bunker`, `civic-archive`, `textile-block`      |
| `pleat`     | `fluted-bank`, `organ-tower`, `pilgrim-hall`            |
| `hypar`     | `shell-market`, `saddle-institute`, `kite-pavilion`     |
| `continua`  | `cloister-screen`, `coral-laboratory`, `lunar-embassy`  |
| `overhang`  | `terrace-housing`, `inverted-townhall`, `harbour-decks` |
| `isostatic` | `stress-library`, `ribbed-terminal`, `basket-tower`     |

`lerp(a, b, t)` blends two complete designs. It clamps `t` to [0, 1], rounds `order`, `cores` and `cut`, and switches the menu parameters at `t = 0.5`. A non-finite `t` throws `RangeError`. `sample(seed)` returns the same design for the same unsigned 32-bit integer: a blend of two presets of one system with the surface of any preset. Adding or reordering presets changes what a seed returns, so store the sampled design rather than its seed.

On drums, Monolith, Pleat, Hypar and Overhang use their corresponding circumferential relief and glazing profiles. Continua and Isostatic build their curtain and rib fields on the periodic chart. On tapered tiers each system keeps its signature: sparse deep slots (Monolith), continuous vertical ribs (Pleat), alternating ruled bays (Hypar), octagonal openings (Continua), projecting floor trays (Overhang) and triangulated bracing (Isostatic).

## Parameters

Layout and geometry edits rebuild the affected facade mesh. Uniform edits update shading on a live renderer without rewriting the geometry buffers. All ranges include their endpoints.

| Parameter  | Type or range                       | Default    | Cadence (A8) | Meaning                                                      |
| ---------- | ----------------------------------- | ---------- | ------------ | ------------------------------------------------------------ |
| `system`   | One of the six systems              | `monolith` | layout       | Architectural system                                         |
| `bay`      | [3.2, 9.6] m                        | 3.6        | layout       | Target bay span                                              |
| `order`    | Integer [1, 6]                      | 1          | layout       | Giant-order height in storeys                                |
| `depth`    | [0.4, 2.4] m                        | 1.85       | geometry     | Nominal reveal depth                                         |
| `solid`    | [0.35, 0.85]                        | 0.72       | geometry     | Target share of calm concrete                                |
| `gradient` | [−1, 1]                             | 0.3        | geometry     | Variation in openings or form with height                    |
| `base`     | `battered`, `piers`, `arcade`       | `battered` | layout       | Ground-storey construction                                   |
| `crown`    | [1.2, 6] m                          | 1.2        | layout       | Crown height                                                 |
| `cores`    | Integer 0, 1 or 2                   | 1          | layout       | Number of windowless roof cores                              |
| `cut`      | Integer [0, 3]                      | 1          | layout       | Architectural cuts; the six systems read any count as on     |
| `latitude` | [−60, 60]°                          | 52         | geometry     | Site latitude; no effect on the six systems                  |
| `azimuth`  | [0, 360]°                           | 0          | geometry     | Lot rotation against the site; no effect on the six systems  |
| `pattern`  | `auto`, `root`, `funnel`, `capsule` | `auto`     | layout       | Aperture pattern; the six systems always build their own law |
| `finish`   | One of six finishes, below          | `smooth`   | uniform      | Cast-concrete texture                                        |
| `tone`     | [0, 1]                              | 0.35       | uniform      | Concrete tint from cool gray to warm buff                    |
| `glow`     | [0, 0.3]                            | 0.1        | uniform      | Fraction of lit storeys, or mixed rooms                      |
| `glass`    | `opaque`, `mixed`                   | `opaque`   | uniform      | Glazing optics                                               |

The finishes are `smooth` panels, `board` marks, `hammered` flutes, basket `weave`, exposed `aggregate` and rain-streaked `weathering`. They share one texture array. `opaque` glazing is a dark reflective pane. `mixed` glazing gives each bay and storey either a bright sky reflection or a recessed dark or lit room, behind mullions and transoms that fade to their average with distance. Both modes write depth.

Fractional values for `order`, `cores` and `cut` throw `RangeError`. Monolith's principal openings keep a minimum of three storeys where available, and its secondary openings keep a minimum of two. On the default Monolith block, `order: 1` and `order: 2` produce the same geometry. The authored value is preserved in JSON in both cases.

## Volumes and rendering

Every Envelope volume builds in all six systems at every LOD. The one limit is the LOD 2 budget, which a non-circular ring exceeds at about 400 walls; `build()` then throws `RangeError`.

| Volume                                      | Result                                                                                                           |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Box or ring of three or more vertical walls | Full system relief with exact corner mitres: triangles, trapezoids, prisms, L-, U- and C-courts                  |
| Regular circular ring, 25 or more segments  | Drum with periodic relief                                                                                        |
| `tiers`                                     | Every tier as its own closed shell on the shared datum, floor height and seed: setbacks, podium and tower, wings |
| Pyramid, frustum, cone or sphere            | Floor-aligned loft with the ribs and apertures of the system                                                     |

- Tiers on the ground get the authored `base`. A tier that stands on another one starts flush with its footprint. A tier that carries another one closes level at its top, without parapet or cores, and limits its crown to 1.2 m. Covered Overhang tiers use the absolute `gradient`, so their top reaches the full footprint.
- Tiers share the mesh budget by wall area. A tier that exceeds its share uses the relief of the next LOD, and in the last resort a plain shell.
- Party walls stay blank and nothing crosses their planes, also at angled corners. A party wall on a drum throws `RangeError`. Acute corners reduce the reveal depth, and roof cores shrink or disappear where the deck cannot hold them.
- The architectural `cut` needs a right-angled outside corner.
- Each LOD returns indexed opaque and glazing streams with world-space positions in meters and storey-relative glazing UVs. Brutalist instances merge the two streams per prototype and LOD. Placement `tone` gives each copy its own concrete tint.
- The renderer's Brutalist style uses a LOD-2 geometry shadow proxy for placements outside LOD 0, so a drum or L-court retains its footprint in shadow. LOD 0 casts with its detailed geometry.
- The [Brutalist lab](../../../../../preview/lab/brutalist/brutalist-script.txt) includes nine single volumes, a party-wall row and `campus-100`. Its Scene folder rolls designs with `sample()` and morphs toward a preset with `lerp()`. The campus uses four fixed prototypes with a seeded placement plan and offers overview and street cameras.

## Module map

| File                        | Responsibility                                                          |
| --------------------------- | ----------------------------------------------------------------------- |
| `index.ts`                  | Public grammar and input types                                          |
| `brutalist-grammar.ts`      | Public plans, parameter extraction, geometry keys and build entry point |
| `brutalist-params.ts`       | Authored design types and units                                         |
| `brutalist-schema.ts`       | Parameter descriptions, A8 cadences, validation and interpolation       |
| `brutalist-presets.ts`      | Six reference plates and the frozen preset table                        |
| `brutalist-studies.ts`      | Three named designs per system                                          |
| `brutalist-sample.ts`       | Deterministic design sampling                                           |
| `brutalist-build.ts`        | System dispatch per tier, LOD fallback and stream merging               |
| `brutalist-tier.ts`         | Tier contacts, ground and crown rules, budget shares                    |
| `brutalist-frame.ts`        | Straight or circular metric charts, party planes and floor bounds       |
| `brutalist-ring.ts`         | Wall charts of a ring, corner mitres and clearances                     |
| `brutalist-profile.ts`      | Tapered, conical and spherical tiers; plain shells for oversized ones   |
| `profile-rows.ts`           | Floor-aligned courses of a tapered tier                                 |
| `profile-sections.ts`       | Mitred horizontal sections with ribs and ruled bays                     |
| `profile-cells.ts`          | Apertures of each system on sloped cells                                |
| `brutalist-patch.ts`        | Planar triangulation preserving opening and course seams                |
| `brutalist-writer.ts`       | Indexed stream writer and geometry limits                               |
| `monolith.ts`               | Assembly of the three Monolith relief profiles                          |
| `monolith-layout.ts`        | Proportioned apertures, base and corner-room layout                     |
| `monolith-walls.ts`         | Ground courses, perforated walls and perimeter stations                 |
| `monolith-reveal.ts`        | Chamfers, concrete reveals and floor glazing                            |
| `monolith-corner.ts`        | Connected two-face corner opening                                       |
| `monolith-roof.ts`          | Parapet, roof deck and integrated core openings                         |
| `core-footprint.ts`         | Placement of service cores inside any roof outline                      |
| `pleat.ts`                  | Pleated ridges, curved valleys and hollow crown                         |
| `hypar.ts`                  | Mirrored ruled fields, piers and zigzag parapet                         |
| `fold-body.ts`              | Fold layout, ground courses, wall assembly and roof connection          |
| `fold-wall.ts`              | Closed fold profiles, optionally leaning along the wall                 |
| `fold-pane.ts`              | Recessed storey glass between the rails of a fold bay                   |
| `fold-roof.ts`              | Ground and crown closure for folded and level shells                    |
| `continua.ts`               | Nodal-field curtain, floor glazing and supporting shell                 |
| `continua-field.ts`         | Primitive nodal field and its derivatives                               |
| `overhang.ts`               | Mitred cantilever shell, terrace ribbons and coffers                    |
| `overhang-courses.ts`       | Harmonic cantilever profiles and fold budget                            |
| `isostatic.ts`              | Grounded rib shell and per-LOD perforation detail                       |
| `isostatic-field.ts`        | Principal-line tracing, offsets and simplification                      |
| `core/planar-holes.ts`      | Chart clipping and closed apertures between solid ribbons               |
| `core/aperture-panel.ts`    | Perforated concrete panels with floor-aligned glass or a blind back     |
| `core/aperture-budget.ts`   | Aperture costs, glazing detail and hole caps per LOD                    |
| `core/convex-cell.ts`       | Half-plane clip, inset, area and centroid of convex cells               |
| `core/cell-facade.ts`       | Closed shell of any `WallPattern`, on straight walls and drums          |
| `core/podium.ts`            | Grounded base storey of cell and step shells                            |
| `core/step-lattice.ts`      | Bay and storey lattice with the step limit of each bay                  |
| `core/step-map.ts`          | Inward steps, corner joins, support check and merged rectangles         |
| `core/step-chart.ts`        | Shared stations of stepped walls and party edges                        |
| `core/step-fronts.ts`       | Merged fronts and floor-owned windows of a step map                     |
| `core/step-shell.ts`        | Closed shell of a step map: terraces, soffits, cheeks and crown         |
| `patterns/pattern-types.ts` | Contract between aperture patterns and the cell facade                  |
| `drum-shell.ts`             | Periodic chart validation and drum caps                                 |
| `drum.ts`                   | Circumferential relief and glazing                                      |

## Sources

- `continua-field.ts` ports the primitive nodal field from Gandy et al. through `city-reference/surface-sample-primitive-nodal-field.ts`. [Gandy et al.](https://doi.org/10.1016/S0009-2614(00)01418-4)
- `isostatic-field.ts` uses Airy stress and isostatic line tracing from the continuum mechanics references. [Continuum Mechanics for Engineers, §7.6.1](https://ocw.camins.upc.edu/repositori/ocw/materials/250952/2025/Continuum_Mechanics_for_Engineers_Second_Edition.pdf#page=368), [Applied Mechanics of Solids, §5.2](https://solidmechanics.org/Text/Chapter5_2/Chapter5_2.htm)
- `isostatic-field.ts` also adapts Vladimir Agafonkin's Simplify.js under BSD-2-Clause. [Simplify.js source](https://github.com/mourner/simplify-js/blob/master/simplify.js)
