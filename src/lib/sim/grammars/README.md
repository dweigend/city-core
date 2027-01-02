# Grammars

Facade grammar sets above [`envelope/`](../envelope/README.md) (A1). A grammar resolves authored inputs for an `Envelope`. `recipes` and `spectrum` return Envelope rules. `brutalist`, `eco`, `historic`, `industrial` and `tube` build indexed facade meshes. All seven share the contract in `facade-types.ts` and the validation in `facade-schema.ts`. Historic builds from `envelope.roots` using `Surface` and `MeshWriter`. Industrial reads `envelope.volume.tiers` and writes through `IndustrialMeshWriter`. Brutalist fits seventeen cast-concrete systems to every Envelope volume, including stepped tiers, angled rings, drums, pyramids and spheres, using `BrutalistWriter`. Eco fits twenty timber, earth, terrace, solar, kinetic and exoskeleton systems to vertical tiers and drums, using `EcoMeshWriter`. Tube solves exposed frames and services with `TubeMeshWriter`. All five writers extend `FacadeStream`. The Envelope layer is style-independent.

| Grammar                              | Kind                          | Live uniforms                     | Demo                                                                 |
| ------------------------------------ | ----------------------------- | --------------------------------- | -------------------------------------------------------------------- |
| [`brutalist`](brutalist/README.md)   | Mesh, continuous coordinates  | `finish`, `tone`, `glow`, `glass` | [`/demos/facade_brutalist`](../../../../demos/facade_brutalist.ts)   |
| [`eco`](eco/README.md)               | Mesh, continuous coordinates  | `finish`, `tone`, `glow`          | [`/demos/facade_eco`](../../../../demos/facade_eco.ts)               |
| [`tube`](tube/README.md)             | Mesh, continuous coordinates  | `palette`, `finish`, `glow`       | [`/demos/facade_tube`](../../../../demos/facade_tube.ts)             |
| [`historic`](historic/README.md)     | Mesh, continuous coordinates  | `warmth`                          | [`/demos/facade_historic`](../../../../demos/facade_historic.ts)     |
| [`industrial`](industrial/README.md) | Mesh, discrete menus          | `cladding`, `palette`, seed       | [`/demos/facade_industrial`](../../../../demos/facade_industrial.ts) |
| [`spectrum`](spectrum/README.md)     | Rules, continuous coordinates | `chroma`                          | [`/demos/facade_spectrum`](../../../../demos/facade_spectrum.ts)     |
| [`recipes`](recipes/README.md)       | Rules, five discrete slots    | `palette`                         | [`/demos/facade_recipes`](../../../../demos/facade_recipes.ts)       |

Each grammar guide covers usage, parameters, presets, module layout and rendering. The [Brutalist guide](brutalist/README.md#analytic-view) also describes the optional analytic view.

```ts
import { Envelope, grammars } from 'city-core';

const house = new Envelope({
	name: 'house',
	volume: { width: 10, depth: 12, height: 17.2 },
	...grammars.historic.resolve('haussmann-boulevard')
});
const { opaque, glass, stats } = grammars.historic.build(house, { lod: 0 });
```

## Status After M0

M0 unified the grammar contract: `facade/` owns validation, `extract()`, `lerp()`, `sample()`, geometry keys and the `params` merge of `build()`. Mesh writers, wall frames and materials still differ per grammar. That is deliberate while styles are explored, so avoid piecemeal cross-grammar refactors. A new grammar follows `GrammarDefinition` or `FacadeGrammar` and adds no dependency on another grammar.

Lit Terrain with `surface-lab`, `vertical-houses` and `modular-assets` come next. They are experiments and export nothing yet. See the [roadmap and target architecture](../../../../docs/facade-grammars.md#roadmap-after-m0).

## What Lives Here

| Folder        | Files                                                     | Responsibility                                                                                                       |
| ------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Entry         | `index.ts`                                                | `grammars` namespace plus the public types of every grammar                                                          |
| every grammar | `<name>-grammar.ts`                                       | Public `grammars.<name>` object and `resolve()`                                                                      |
| every grammar | `<name>-params.ts`                                        | `<Name>Params` with units and ranges, literal defaults                                                               |
| every grammar | `<name>-schema.ts`                                        | Name, defaults and A8 descriptors in one schema; validation built on `facade-schema.ts`                              |
| every grammar | `<name>-presets.ts`                                       | Named complete parameter sets and `<Name>PresetName`                                                                 |
| `facade/`     | `facade-types.ts`                                         | `GrammarDefinition`, `CoordinateGrammar`, `FacadeGrammar`, plans, descriptors, `MaterialRole` slots, LODs and meshes |
| `facade/`     | `facade-schema.ts`                                        | Descriptor constructors, `coordinateFunctions`, `validateCoordinates`, `resolveFacade`, `facadeBuilder`              |
| `facade/`     | `facade-geometry-key.ts`, `preset-sample.ts`              | Shared geometry keys (A8) and seeded blends of two presets (A6)                                                      |
| `facade/`     | `seam-trim.ts`, `seam-cap.ts`, `seam-stream.ts`           | Cut of every built mesh at `capRole` and `baseRole` joints, with a flush cap                                         |
| `facade/`     | `facade-appearance.ts`                                    | Shared cladding identifiers and facade appearance contract                                                           |
| `facade/`     | `surface-frame.ts`, `mesh-writer.ts`, `corner-profile.ts` | Metric local wall frame (A9), growable indexed writer with unit normals, corner-mitered profile sweeps               |
| `brutalist/`  | `core/`, `systems/`, `patterns/`                          | Shared geometry and budgets, one design per system, aperture patterns of the perforated systems                      |
| `facade/`     | `convex-cell.ts`, `power-cells.ts`                        | Convex cells of a metric wall chart and weighted cell diagrams, shared by Brutalist and Eco                          |
| `facade/`     | `facade-site.ts`, `facade-wall.ts`, `storey-bays.ts`      | Shared tier-site, wall and storey-bay planning helpers                                                               |
| `eco/`        | `core/`, `systems/`, `patterns/`, `presets/`              | Shared walls, organs and roofs, one design per system, clipped tilings and the presets of every family               |
| `tube/`       | `core/`, `kit/`, `plan/`                                  | Profile mapping, component geometry and planning of the frame, services and skin                                     |
| `<name>/`     | see the README of each grammar                            | Rules, geometry and presets of one grammar                                                                           |

## Grammar Contract

Every grammar satisfies `GrammarDefinition`: `name`, `defaults`, `parameters`, `presets`, `validate(patch)` and `resolve(presetOrPatch)`. `parameters` is the only source of labels, ranges, steps, `choice` options and cadence (`layout | geometry | uniform`).

| Grammar           | Adds                                                                              |
| ----------------- | --------------------------------------------------------------------------------- |
| all but `recipes` | `extract(attrs)`, `lerp(a, b, t)`, `sample(seed)`                                 |
| mesh grammars     | `geometryKey(params, lod)`, `build(envelope, { lod, params }) -> FacadeMesh`      |
| `tube`            | `plan(envelope)`                                                                  |
| `spectrum`        | `sphereRings(radius, bayWidth)`                                                   |
| `recipes`         | `library`, `parametersFor(library)`, `pick(input, options)` and `resolve` options |

`lerp()` clamps `t` to [0, 1] and switches menus and booleans at the midpoint. `sample()` takes an unsigned 32-bit integer and always returns the same complete design for it. `recipes` has no continuous space: its slots stay on `'auto'` and follow `options.seed`. `build()` validates `params` and merges it over `envelope.params`, so unknown keys throw `RangeError`. Use `extract()` to drop the keys of other grammars first.

`recipes.resolve(input, options)` and `recipes.pick(input, options)` take the same `{ seed, tags, library, overrides, rules, palette }`. A slot accepts a recipe name, a tag or `'auto'`. Its `parameters` list the recipe names of the built-in catalog. To switch the `house` from the first example, resolve the new design with its seed.

```ts
const options = { seed: house.seed };
house.setValues(grammars.recipes.resolve('timber-screen', options));
```

The plan carries the picked palette as `surfaces`, so every Envelope keeps and saves its own colors.

- **Switching:** every plan carries `facade`, `params`, `rules` and `surfaces`, so `setValues(plan)` replaces the previous grammar of the same Envelope. Mesh grammars return empty `rules`. No plan sets `floorHeight`, so the Envelope keeps its own. Edit Spectrum through `resolve()`, because its row offset follows the parameters.
- **A3:** a plan holds Envelope inputs only. `Envelope.toJSON()` stores them and omits empty `rules`.
- **Surfaces:** a plan replaces `Envelope.surfaces` as well: recipes return their palette, all other grammars `{}`. Add own finishes in one step with `{ ...grammar.resolve(name), surfaces }`. Every mesh grammar accepts `wall`, `roof`, `trim`, `glass`, `metal`, `accent`, `plinth` and `spandrel`. Historic, Industrial and Eco add `door`, Historic and Eco `timber`. Any other key throws `RangeError`. Edits only write uniforms (A8). Historic and Eco replace the whole look of a role, while Industrial cladding, Brutalist casting and Tube relief stay unless the finish has a `pattern`. Brutalist concrete has no gloss, so it ignores `roughness` and `metalness`. Spectrum cells ignore `surfaces`.
- **A6/A8:** grammar params never carry a seed. Historic, Brutalist, Eco and Tube use the default geometry `seedCadence` and derive variation from `envelope.seed` and stable keys. Industrial declares `seedCadence: 'uniform'` and uses the derived seed for shader detail only.
- **Renderer views:** `renderer.envelopeStyle.view = 'analytic'` marches one Brutalist box instead of drawing its mesh. The view is renderer-only and leaves plans, `build()` and scene JSON unchanged. See the [Brutalist README](brutalist/README.md#analytic-view).
- **Mesh reuse:** renderers rebuild a LOD when its geometry key changes. `facade-geometry-key.ts` joins the seed, the LOD and every non-uniform parameter for the renderer and `flora`. Industrial keys its detail tier instead of the LOD, so `detailLevel` steps within one tier keep the meshes.
- **Shared overlays:** `EnvelopeSet` params reach every prototype. A `bayWidth` shared by historic and industrial prototypes has to stay within [2.2, 4.5].
- **Party walls:** in mesh grammars, root walls with `edgeRole: 'party'` stay blank, without openings, balconies or quoins past the wall plane.
- **Output:** `opaque` and `glass` streams of world-space positions, unit normals, UVs, `matMeta` (role and grammar-specific shading data) and `Uint32` indices. UV conventions vary by grammar. Brutalist glazing uses a metric horizontal coordinate and a vertical coordinate in stories. Industrial emits parallax panes in `opaque` and clear panes in `glass`.
