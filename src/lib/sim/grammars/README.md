# Grammars

Facade grammar sets above [`envelope/`](../envelope/README.md) (A1). A grammar resolves authored inputs for an `Envelope`. `recipes` and `spectrum` return Envelope rules. `brutalist`, `eco`, `historic`, `industrial` and `tube` build indexed facade meshes. All seven share the contract in `facade-types.ts` and the validation in `facade-schema.ts`. Historic builds from `envelope.roots` using `Surface` and `MeshWriter`. Industrial reads `envelope.volume.tiers` and writes through `IndustrialMeshWriter`. Brutalist fits seventeen cast-concrete systems to every Envelope volume, including stepped tiers, angled rings, drums, pyramids and spheres, using `BrutalistWriter`. Eco fits twenty timber, earth, terrace, solar, kinetic and exoskeleton systems to vertical tiers and drums, using `EcoMeshWriter`. Tube solves exposed frames and services with `TubeMeshWriter`. All five writers extend `FacadeStream`. The Envelope layer is style-independent.

| Grammar                              | Kind                          | Live uniforms                     | Lab                                                      |
| ------------------------------------ | ----------------------------- | --------------------------------- | -------------------------------------------------------- |
| [`brutalist`](brutalist/README.md)   | Mesh, continuous coordinates  | `finish`, `tone`, `glow`, `glass` | [`/lab/brutalist`](../../../../preview/lab/brutalist/)   |
| [`eco`](eco/README.md)               | Mesh, continuous coordinates  | `finish`, `tone`, `glow`          | [`/lab/eco`](../../../../preview/lab/eco/)               |
| [`tube`](tube/README.md)             | Mesh, continuous coordinates  | `palette`, `finish`, `glow`       | [`/lab/tube`](../../../../preview/lab/tube/)             |
| [`historic`](historic/README.md)     | Mesh, continuous coordinates  | `warmth`                          | [`/lab/historic`](../../../../preview/lab/historic/)     |
| [`industrial`](industrial/README.md) | Mesh, discrete menus          | `cladding`, `palette`, seed       | [`/lab/industrial`](../../../../preview/lab/industrial/) |
| [`spectrum`](spectrum/README.md)     | Rules, continuous coordinates | `chroma`                          | [`/lab/spectrum`](../../../../preview/lab/spectrum/)     |
| [`recipes`](recipes/README.md)       | Rules, five discrete slots    | `palette`                         | [`/lab/recipes`](../../../../preview/lab/recipes/)       |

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

## Exploration Status & Target Architecture

**Temporary exploration state (deliberate).** The current implementation diversity across `historic`, `industrial`, `brutalist`, `eco`, `tube`, `recipes` and `spectrum` — separate mesh writers, wall frames, material instances and differing lighting or tone-mapping setups — is an intentional intermediate state during style exploration. Do **not** force premature piecemeal refactors across existing grammars yet.

Before the single consolidation refactor, the remaining style families and parallel systems are finished first via [`Experiments first`](../../../../AGENTS.md#experiments-first):

- **Eco-building (`eco`)** and **Vegetation (`flora`)** — shipped in `src/lib/`, pending shared `PlanterSocket` integration during consolidation
- **Avant-garde / Utopian architecture**
- **Sculptural architecture**
- Parallel **House / Vertical Old+New Architecture** system

**Rule until consolidation:** avoid premature cross-grammar refactors, and do not harden unnecessary new silos or dependencies. Every new grammar must follow `GrammarDefinition` / `FacadeGrammar` and align with the target architecture below.

**Final target architecture (one clean consolidation pass):**

- **Core Grammar System vs. Style Grammars:** separate shared foundations (volume/stratum/cell context, wall frames, party-wall guards, opening/roof/balcony primitives, `Port` respect, `PlanterSocket` contracts, mesh writers, LOD budgets) from lean, extensible style grammars (style rules, parameters and presets following clear architectural guidelines and recipes).
- **Five orthogonal layers:**
  1. **Architecture / Massing** — blocks, parcels, vertical strata (old+new layering), structural cores/connectors, ports.
  2. **Classical Grammar** — bay rhythm, openings, relief rules, roofs, planter sockets.
  3. **Geometry / Vertex Shaders** — folding, bending, wind sway, instancing.
  4. **Unified Shader Families** — harmonized lighting, tone mapping and shared reusable TSL material cores instead of per-style silos.
  5. **Textures & Surfaces** — procedural and texture-array libraries for concrete, timber, earth/clay, brick, metal and foliage.

See [`docs/facade-grammars.md`](../../../../docs/facade-grammars.md#exploration-status-and-target-architecture) for the full architectural overview.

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

| Grammar      | Adds                                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `brutalist`  | `extract`, `lerp(a, b, t)`, `sample(seed)`, `geometryKey(params, lod)`, `build(envelope, { lod, params }) -> FacadeMesh`     |
| `eco`        | `extract`, `lerp(a, b, t)`, `sample(seed)`, `geometryKey(params, lod)`, `build(envelope, { lod, params }) -> FacadeMesh`     |
| `tube`       | `extract`, `lerp(a, b, t)`, `sample(seed)`, `geometryKey(params, lod)`, `plan(envelope)`, `build(envelope, { lod, params })` |
| `historic`   | `extract`, `lerp`, `build(envelope, { lod, params }) -> FacadeMesh`                                                          |
| `industrial` | `extract`, `sample(roll)`, `geometryKey(params, lod)`, `build(envelope, { lod, params }) -> FacadeMesh`                      |
| `spectrum`   | `extract`, `lerp`, `sphereRings(radius, bayWidth)`                                                                           |
| `recipes`    | `library`, `parametersFor(library)`, `pick(input, options)` and `resolve` options                                            |

`recipes.resolve(input, options)` and `recipes.pick(input, options)` take the same `{ seed, tags, library, overrides, rules, palette }`. A slot accepts a recipe name, a tag or `'auto'`. Its `parameters` list the recipe names of the built-in catalog. To switch the `house` from the first example, resolve the new rules and select the palette with the same seed.

```ts
const options = { seed: house.seed };
house.setValues(grammars.recipes.resolve('timber-screen', options));
const { palette } = grammars.recipes.pick('timber-screen', options);
```

Assign the picked palette to `renderer.envelopeStyle.palette` in a [browser view](../../../../docs/syntax-world.md#render-and-save).

- **Switching:** every plan carries `facade`, `params` and `rules`, so `setValues(plan)` replaces the previous grammar of the same Envelope. Mesh grammars return empty `rules`. Only `spectrum` prescribes a `floorHeight`; it stays set after a switch. Edit Spectrum through `resolve()`, because `floorHeight` and the row offset follow its parameters.
- **A3:** a plan holds Envelope inputs only. `Envelope.toJSON()` stores them and omits empty `rules`.
- **A6/A8:** grammar params never carry a seed. Historic, Brutalist, Eco and Tube use the default geometry `seedCadence` and derive variation from `envelope.seed` and stable keys. Industrial declares `seedCadence: 'uniform'` and uses the derived seed for shader detail only.
- **Renderer views:** `renderer.envelopeStyle.view = 'analytic'` marches one Brutalist box instead of drawing its mesh. The view is renderer-only and leaves plans, `build()` and scene JSON unchanged. See the [Brutalist README](brutalist/README.md#analytic-view).
- **Mesh reuse:** renderers rebuild a LOD when its geometry key changes. The key defaults to the seed and every non-uniform parameter. `geometryKey` narrows it, so `detailLevel` steps within one tier keep the industrial meshes. A `build()` call can supply `params`. Historic and Industrial read those instead of the Envelope parameters. Brutalist, Eco and Tube merge the patch over them.
- **Shared overlays:** `EnvelopeSet` params reach every prototype. A `bayWidth` shared by historic and industrial prototypes has to stay within [2.2, 4.5].
- **Party walls:** in mesh grammars, root walls with `edgeRole: 'party'` stay blank, without openings, balconies or quoins past the wall plane.
- **Output:** `opaque` and `glass` streams of world-space positions, unit normals, UVs, `matMeta` (role and grammar-specific shading data) and `Uint32` indices. UV conventions vary by grammar. Brutalist glazing uses a metric horizontal coordinate and a vertical coordinate in stories. Industrial emits parallax panes in `opaque` and clear panes in `glass`.
