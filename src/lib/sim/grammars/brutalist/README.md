# Brutalist

`grammars.brutalist` builds six cast-concrete designs on closed orthogonal buildings and circular drums. Geometry is derived headlessly from an Envelope's authored volume, floor height, design and seed. The same grammar works on a single Envelope and on prototypes in an EnvelopeSet.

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

Each preset selects its namesake system and stores a full design. The preset keys below can be passed directly to `resolve()`.

| Preset      | System                                                              | Built-in design                                      |
| ----------- | ------------------------------------------------------------------- | ---------------------------------------------------- |
| `monolith`  | Carved walls with deep chamfered apertures and a corner cut         | Battered plinth, smooth concrete, one roof core      |
| `pleat`     | Vertical concrete ridges with curved valleys and a folded crown     | Arcade base, hammered concrete, six-storey order     |
| `hypar`     | Mirrored doubly ruled panels, leaning supports and a zigzag parapet | Piers, board-marked concrete, wide bays              |
| `continua`  | A nodal-field concrete curtain with recessed floor glazing          | Piers, cool smooth concrete, two-storey order        |
| `overhang`  | Cantilevered courses with recessed terrace ribbons and cast coffers | Piers, board-marked concrete, one-storey order       |
| `isostatic` | Two principal stress-line families form a perforated concrete shell | Arcade base, board-marked concrete, two-storey order |

On drums, Monolith, Pleat, Hypar and Overhang use their corresponding circumferential relief and glazing profiles. Continua and Isostatic build their curtain and rib fields on the periodic chart.

## Parameters

Layout and geometry edits rebuild the affected facade mesh. Uniform edits update shading on a live renderer without rewriting the geometry buffers. All ranges include their endpoints.

| Parameter  | Type or range                 | Default    | Cadence (A8) | Meaning                                   |
| ---------- | ----------------------------- | ---------- | ------------ | ----------------------------------------- |
| `system`   | One of the six preset keys    | `monolith` | layout       | Architectural system                      |
| `bay`      | [3.6, 9.6] m                  | 3.6        | layout       | Target bay span                           |
| `order`    | Integer [1, 6]                | 1          | layout       | Giant-order height in storeys             |
| `depth`    | [0.4, 2.4] m                  | 1.85       | geometry     | Nominal reveal depth                      |
| `solid`    | [0.35, 0.85]                  | 0.72       | geometry     | Target share of calm concrete             |
| `gradient` | [−1, 1]                       | 0.3        | geometry     | Variation in openings or form with height |
| `base`     | `battered`, `piers`, `arcade` | `battered` | layout       | Ground-storey construction                |
| `crown`    | [1.2, 6] m                    | 1.2        | layout       | Crown height                              |
| `cores`    | Integer 0, 1 or 2             | 1          | layout       | Number of windowless roof cores           |
| `cut`      | Integer 0 or 1                | 1          | layout       | Architectural cut switch                  |
| `finish`   | `smooth`, `board`, `hammered` | `smooth`   | uniform      | Cast-concrete texture                     |
| `tone`     | [0, 1]                        | 0.35       | uniform      | Concrete tint from cool gray to warm buff |
| `glow`     | [0, 0.3]                      | 0.1        | uniform      | Fraction of illuminated storeys           |

Fractional values for `order`, `cores` and `cut` throw `RangeError`. Monolith's principal openings keep a minimum of three storeys where available, and its secondary openings keep a minimum of two. On the default Monolith block, `order: 1` and `order: 2` produce the same geometry. The authored value is preserved in JSON in both cases.

## Volumes and rendering

- Use a single closed tier with vertical walls and no profile. This includes boxes and orthogonal concave footprints such as L-courts. Open tops, multiple tiers, sloping walls and non-orthogonal rings outside the drum case throw `RangeError` when built.
- Use a regular circular ring with 25 or more segments for a drum. It must also be a single closed, vertical tier. A party wall on a drum throws `RangeError`. Orthogonal sites support blank party walls and keep relief off their shared planes.
- Each LOD returns indexed opaque and glazing streams with world-space positions in meters and storey-relative glazing UVs. Brutalist instances merge the two streams per prototype and LOD. Placement `tone` gives each copy its own concrete tint.
- The renderer's Brutalist style uses a LOD-2 geometry shadow proxy for placements outside LOD 0, so a drum or L-court retains its footprint in shadow. LOD 0 casts with its detailed geometry.
- The [Brutalist lab](../../../../../preview/lab/brutalist/brutalist-script.txt) includes four single volumes, a party-wall row and `campus-100`. The campus uses four fixed prototypes with a seeded placement plan and offers overview and street cameras.

## Module map

| File                    | Responsibility                                                          |
| ----------------------- | ----------------------------------------------------------------------- |
| `index.ts`              | Public grammar and input types                                          |
| `brutalist-grammar.ts`  | Public plans, parameter extraction, geometry keys and build entry point |
| `brutalist-params.ts`   | Authored design types and units                                         |
| `brutalist-schema.ts`   | Parameter descriptions, A8 cadences and validation                      |
| `brutalist-presets.ts`  | Six complete frozen designs                                             |
| `brutalist-build.ts`    | System dispatch and drum selection                                      |
| `brutalist-frame.ts`    | Orthogonal volume validation and straight or circular metric charts     |
| `brutalist-patch.ts`    | Planar triangulation preserving opening and course seams                |
| `brutalist-writer.ts`   | Indexed stream writer and geometry budgets                              |
| `monolith.ts`           | Assembly of the three Monolith relief profiles                          |
| `monolith-layout.ts`    | Proportioned apertures, base and corner-room layout                     |
| `monolith-walls.ts`     | Ground courses, perforated walls and perimeter stations                 |
| `monolith-reveal.ts`    | Chamfers, concrete reveals and floor glazing                            |
| `monolith-corner.ts`    | Connected two-face corner opening                                       |
| `monolith-roof.ts`      | Parapet, roof deck and integrated core openings                         |
| `pleat.ts`              | Pleated ridges, curved valleys and hollow crown                         |
| `hypar.ts`              | Mirrored ruled fields, piers and zigzag parapet                         |
| `fold-body.ts`          | Fold layout, ground courses, wall assembly and roof connection          |
| `fold-wall.ts`          | Closed fold profiles and recessed storey glass                          |
| `fold-roof.ts`          | Ground and crown closure for folded and level shells                    |
| `continua.ts`           | Nodal-field curtain, floor glazing and supporting shell                 |
| `continua-field.ts`     | Primitive nodal field and its derivatives                               |
| `overhang.ts`           | Mitred cantilever shell, terrace ribbons and coffers                    |
| `overhang-courses.ts`   | Harmonic cantilever profiles and fold budget                            |
| `isostatic.ts`          | Grounded rib shell and per-LOD perforation detail                       |
| `isostatic-field.ts`    | Principal-line tracing, offsets and simplification                      |
| `isostatic-openings.ts` | Closed apertures between the two ribbon families                        |
| `isostatic-panel.ts`    | Perforated concrete panels and floor-aligned glazing                    |
| `drum-shell.ts`         | Periodic chart validation and drum caps                                 |
| `drum.ts`               | Circumferential relief and glazing                                      |

## Sources

- `continua-field.ts` ports the primitive nodal field from Gandy et al. through `city-reference/surface-sample-primitive-nodal-field.ts`. [Gandy et al.](https://doi.org/10.1016/S0009-2614(00)01418-4)
- `isostatic-field.ts` uses Airy stress and isostatic line tracing from the continuum mechanics references. [Continuum Mechanics for Engineers, §7.6.1](https://ocw.camins.upc.edu/repositori/ocw/materials/250952/2025/Continuum_Mechanics_for_Engineers_Second_Edition.pdf#page=368), [Applied Mechanics of Solids, §5.2](https://solidmechanics.org/Text/Chapter5_2/Chapter5_2.htm)
- `isostatic-field.ts` also adapts Vladimir Agafonkin's Simplify.js under BSD-2-Clause. [Simplify.js source](https://github.com/mourner/simplify-js/blob/master/simplify.js)
