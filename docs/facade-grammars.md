# Facade grammars

An [Envelope](../src/lib/sim/envelope/README.md) owns a volume and its authored inputs. A [grammar](../src/lib/sim/grammars/README.md) turns a design into those inputs. The renderer chooses how to draw the result. Import `Envelope`, `EnvelopeSet` and `grammars` from `'city-core'`.

## Choose a grammar

| Grammar | What it produces | Live shading | Demo |
| --- | --- | --- | --- |
| [Recipes](../src/lib/sim/grammars/recipes/README.md) | Five presets or a combination of typology, construction, detail, layer and palette | Built-in palette | [`/demos/facade_recipes`](../demos/facade_recipes.ts) |
| [Spectrum](../src/lib/sim/grammars/spectrum/README.md) | Nine presets over 11 coordinates for a continuous field of cells | `chroma` | [`/demos/facade_spectrum`](../demos/facade_spectrum.ts) |
| [Historic](../src/lib/sim/grammars/historic/README.md) | 14 historicist presets with bays, ornaments and party walls | `warmth` | [`/demos/facade_historic`](../demos/facade_historic.ts) |
| [Industrial](../src/lib/sim/grammars/industrial/README.md) | Six presets with selectable frames, glazing and service components | `cladding`, `palette` and seed | [`/demos/facade_industrial`](../demos/facade_industrial.ts) |
| [Brutalist](../src/lib/sim/grammars/brutalist/README.md) | 17 cast-concrete systems and 43 additional studies, 60 presets in all | `finish`, `tone`, `glow` and `glass` | [`/demos/facade_brutalist`](../demos/facade_brutalist.ts) |
| [Eco](../src/lib/sim/grammars/eco/README.md) | 20 timber, earth, terrace, solar, kinetic and exoskeleton systems and 40 studies, 60 presets in all | `finish`, `tone` and `glow` | [`/demos/facade_eco`](../demos/facade_eco.ts) |
| [Tube](../src/lib/sim/grammars/tube/README.md) | Six high-tech presets with exposed frames, ducts and circulation | `palette`, `finish` and `glow` | [`/demos/facade_tube`](../demos/facade_tube.ts) |

Every grammar exposes `name`, `defaults`, `presets`, `parameters`, `validate()` and `resolve()`. All but Recipes add `extract()`, `lerp()` and `sample()`. Mesh grammars add `geometryKey()` and `build(envelope, { lod, params })`. The [shared types](../src/lib/sim/grammars/facade/facade-types.ts) describe the public contract. Parameter descriptors supply labels, ranges, choices and update cadence. The preview owns the controls and their grouping.

## From design to drawing

1. **Resolve a design.** `resolve(presetOrPatch)` returns `facade`, `params`, `rules` and `surfaces`. Passing the plan to `setValues()` replaces the previous grammar with its finishes. To edit a preset, spread its values into the patch first, or merge single params with `envelope.setParams()`. No plan sets `floorHeight`, so the Envelope keeps its own. An Envelope checks the facade name, its params and its surface roles at once, without a renderer.
2. **Derive the facade.** Recipes and Spectrum use the Envelope rule evaluator. Historic, Industrial, Brutalist, Eco and Tube implement `FacadeGrammar.build()` and return indexed opaque and glass streams. They can supply prototypes to an [EnvelopeSet](syntax.md#instanced-envelope-sets). Mesh grammars keep party walls blank and end flush at a [`capRole` or `baseRole`](syntax.md#place-and-stack-envelopes) of `'joint'`, so different grammars can stack. The built-in rule grammars cover all walls.
3. **Draw and update.** [EnvelopeDraw](../src/lib/gpu/envelope-draw.ts) draws rule parts and mass. [FacadeDraw](../src/lib/gpu/facade-draw.ts) draws an individual mesh facade. A [Buildings](syntax.md#dress-a-city-with-buildings) node supplies one facade Envelope per City unit. [EnvelopeSetDraw](../src/lib/gpu/envelope-set-draw.ts) groups visible placements by prototype and level of detail. Layout and geometry changes can rebuild buffers. Uniform edits update shading. Only authored inputs enter scene JSON.

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const scene = new CityScene({ seed: 42 });
const house = new Envelope({
	name: 'west',
	volume: { width: 15, depth: 14, height: 13.6 },
	...grammars.spectrum.resolve('bent-pods')
});
scene.add(house);

const slots = { typology: 'residential', palette: 'limestone' };
const options = { seed: house.seed };
house.setValues(grammars.recipes.resolve(slots, options)); // Carries its palette as `surfaces`.
```

[`Envelope.surfaces`](syntax.md#surfaces-per-envelope) styles one building and is saved with it. Bare volumes, rule parts and all five mesh grammars read it with lowercase keys such as `wall` and `roof`. In a [browser view](syntax-world.md#render-and-save), `renderer.envelopeStyle.palette` supplies the tokens of volumes and rule parts that `surfaces` leaves open. Spectrum cells keep their own colors. `renderer.envelopeStyle.overrides` supports `warmth` and `chroma`. Assign `null` to restore the authored value.

### Brutalist, Eco and Tube rendering

The [analytic view](../src/lib/sim/grammars/brutalist/README.md#analytic-view) draws the first supported standalone Brutalist box at the origin with a `fillet`, `menger` or `twist` relief. The [headless specification](../src/lib/sim/grammars/brutalist/core/analytic-spec.ts) checks the volume and floor grid. The [GPU view](../src/lib/gpu/facades/analytic/) owns the rendering pass and its shadow proxy. Unsupported buildings keep their meshes.

Instanced Brutalist, Eco and Tube buildings cast detailed shadows at LOD 0. Other placements use the prototype's LOD 2 geometry for shadows. Historic and Industrial use box proxies. Bare volumes have a single level of detail, so one batch casts for all their placements. Standalone Eco buildings draw the `glass` stream in a separate pass, where only the geodesic bio-bubbles are translucent, except in the `clay` finish. Architectural panes, membranes and algae reactors render opaque. Instances shade both streams, including bio-bubbles, in one opaque pass. These are renderer policies, independent of the scene inputs and `StageSpec`.

Tube shades the steelwork, service pipes and glazing in metric UVs. Standalone buildings use separate opaque and glazing draws. Instances merge both streams into one opaque draw per prototype and LOD. At LOD 2 the shader reads bay and storey counts to reconstruct windows, flutes and grilles.

## Exploration status and target architecture

### What M0 consolidated

Milestone M0 unified the contracts around the seven grammars and left their looks alone:

- **One grammar contract.** Validation, `extract()`, `lerp()`, `sample()`, `geometryKey()` and the `params` merge of `build()` come from the shared kit in `facade/`.
- **Savable surfaces.** `Envelope.surfaces` stores finishes per building, and edits of their values only write uniforms.
- **Independent layers.** `steppedVolume()` builds a house without a City, an `EnvelopeSet` accepts bare volumes, and `Flora` grows on its own ground. See [`/demos/envelope_stepped`](../demos/envelope_stepped.ts), [`/demos/grid_volumes`](../demos/grid_volumes.ts), [`/demos/flora_meadow`](../demos/flora_meadow.ts).
- **Live stage.** `renderer.setStage()` edits sun, background, fog and exposure, and `renderer.shadowReceiver` serves custom materials.

Mesh writers, wall frames and materials still differ between the grammars. This is deliberate while styles are explored. New grammars must satisfy `GrammarDefinition` or `FacadeGrammar` and add no cross-grammar dependencies. Known interim couplings such as `part: 'spectrum'` stay until the work below replaces them.

### Roadmap after M0

These modules are local [experiments](../AGENTS.md#experiments-first) and not part of the library API. Each one passes the refactor and transfer stages before it lands in `src/lib/`.

| Work | Goal |
| --- | --- |
| Lit Terrain and `surface-lab` | Terrain that receives the stage lights, and shared procedural surfaces for ground, walls and volumes |
| `vertical-houses` | Houses that stack old and new architecture in vertical strata |
| `modular-assets` | A library of modular bricks to dress `Envelope`, `City` and `Skyways` data |

Still open from the exploration are avant-garde, utopian and sculptural style families and a shared `PlanterSocket` contract between `eco` and `flora`.

### Target architecture

1. **Core Grammar System and style grammars.** Shared foundations (volume, stratum and cell context, wall frames, party-wall guards, opening, roof and balcony primitives, `Port` and `PlanterSocket` contracts, mesh writers, LOD budgets) stay apart from lean style grammars that hold only rules, parameters and presets.
2. **Five orthogonal layers:**
   1. **Architecture and massing:** blocks, parcels, vertical strata, cores, connectors and ports.
   2. **Classical grammar:** bay rhythm, openings, relief rules, roofs and planter sockets.
   3. **Geometry and vertex shaders:** folding, bending, wind sway and instancing.
   4. **Unified shader families:** harmonized lighting, tone mapping and reusable TSL material cores.
   5. **Textures and surfaces:** procedural and texture-array libraries for concrete, timber, earth, brick, metal and foliage.
