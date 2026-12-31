# Facade grammars

An [Envelope](../src/lib/sim/envelope/README.md) owns a volume and its authored inputs. A [grammar](../src/lib/sim/grammars/README.md) turns a design into those inputs. The renderer chooses how to draw the result. Import `Envelope`, `EnvelopeSet` and `grammars` from `'city-core'`.

## Choose a grammar

| Grammar | What it produces | Live shading | Lab |
| --- | --- | --- | --- |
| [Recipes](../src/lib/sim/grammars/recipes/README.md) | Five presets or a combination of typology, construction, detail, layer and palette | Built-in palette | [`/lab/recipes`](../preview/lab/recipes/) |
| [Spectrum](../src/lib/sim/grammars/spectrum/README.md) | Nine presets over 11 coordinates for a continuous field of cells | `chroma` | [`/lab/spectrum`](../preview/lab/spectrum/) |
| [Historic](../src/lib/sim/grammars/historic/README.md) | 14 historicist presets with bays, ornaments and party walls | `warmth` | [`/lab/historic`](../preview/lab/historic/) |
| [Industrial](../src/lib/sim/grammars/industrial/README.md) | Six presets with selectable frames, glazing and service components | `cladding`, `palette` and seed | [`/lab/industrial`](../preview/lab/industrial/) |
| [Brutalist](../src/lib/sim/grammars/brutalist/README.md) | 17 cast-concrete systems and 43 additional studies, 60 presets in all | `finish`, `tone`, `glow` and `glass` | [`/lab/brutalist`](../preview/lab/brutalist/) |
| [Eco](../src/lib/sim/grammars/eco/README.md) | 20 timber, earth, terrace, solar, kinetic and exoskeleton systems and 40 studies, 60 presets in all | `finish`, `tone` and `glow` | [`/lab/eco`](../preview/lab/eco/) |
| [Tube](../src/lib/sim/grammars/tube/README.md) | Six high-tech presets with exposed frames, ducts and circulation | `palette`, `finish` and `glow` | [`/lab/tube`](../preview/lab/tube/) |

Every grammar exposes `name`, `defaults`, `presets`, `parameters`, `validate()` and `resolve()`. The [shared types](../src/lib/sim/grammars/facade/facade-types.ts) describe the public contract. Parameter descriptors supply labels, ranges, choices and update cadence. The preview owns the controls and their grouping.

## From design to drawing

1. **Resolve a design.** `resolve(presetOrPatch)` returns `facade`, `params` and `rules`. Passing the plan to `setValues()` replaces the previous grammar. To edit a preset, spread its values into the patch first. Spectrum sets `floorHeight` to `bayWidth`. Set a new height explicitly when switching away if the next grammar needs different spacing.
2. **Derive the facade.** Recipes and Spectrum use the Envelope rule evaluator. Historic, Industrial, Brutalist, Eco and Tube implement `FacadeGrammar.build()` and return indexed opaque and glass streams. They can supply prototypes to an [EnvelopeSet](syntax.md#instanced-envelope-sets). Mesh grammars keep party walls blank. The built-in rule grammars cover all walls.
3. **Draw and update.** [EnvelopeDraw](../src/lib/gpu/envelope-draw.ts) draws rule parts and mass. [FacadeDraw](../src/lib/gpu/facade-draw.ts) draws an individual mesh facade. [EnvelopeSetDraw](../src/lib/gpu/envelope-set-draw.ts) groups visible placements by prototype and level of detail. Layout and geometry changes can rebuild buffers. Uniform edits update shading. Only authored inputs enter scene JSON.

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
house.setValues({ ...grammars.recipes.resolve(slots, options), floorHeight: 3.2 });
const { palette } = grammars.recipes.pick(slots, options);
```

In a [browser view](syntax-world.md#render-and-save), assign `renderer.envelopeStyle.palette = palette`. One renderer shares its palette across discrete parts. The Spectrum shader has its own colors. `renderer.envelopeStyle.overrides` supports `warmth` and `chroma`. Assign `null` to restore the authored value.

### Brutalist, Eco and Tube rendering

The [analytic view](../src/lib/sim/grammars/brutalist/README.md#analytic-view) draws the first supported standalone Brutalist box with a `fillet`, `menger` or `twist` relief. The [headless specification](../src/lib/sim/grammars/brutalist/core/analytic-spec.ts) checks the volume and floor grid. The [GPU view](../src/lib/gpu/facades/analytic/) owns the rendering pass and its shadow proxy. Unsupported buildings keep their meshes.

Instanced Brutalist, Eco and Tube buildings cast detailed shadows at LOD 0. Other placements use the prototype's LOD 2 geometry for shadows. Historic and Industrial use box proxies. Standalone Eco buildings draw the `glass` stream in a separate pass, where only the geodesic bio-bubbles are translucent, except in the `clay` finish. Architectural panes, membranes and algae reactors render opaque. Instances shade both streams, including bio-bubbles, in one opaque pass. These are renderer policies, independent of the scene inputs and `StageSpec`.

Tube shades the steelwork, service pipes and glazing in metric UVs. Standalone buildings use separate opaque and glazing draws. Instances merge both streams into one opaque draw per prototype and LOD. At LOD 2 the shader reads bay and storey counts to reconstruct windows, flutes and grilles.

## Exploration status and target architecture

### Temporary exploration status

The current architectural diversity across `historic`, `industrial`, `brutalist`, `eco`, `tube`, `recipes` and `spectrum` — including grammar-specific mesh writers, wall frames, material instances and differing lighting or tone-mapping setups — is a **deliberate temporary intermediate state** during style exploration.

Before running one clean consolidation refactor, the remaining style families and parallel systems are worked out end-to-end under [Experiments first](../AGENTS.md#experiments-first):

- **Eco-building (`eco`)** and **Vegetation (`flora`)** — shipped in `src/lib/`, pending shared `PlanterSocket` integration during consolidation
- **Avant-garde / Utopian architecture**
- **Sculptural architecture**
- Parallel **House / Vertical Old+New Architecture** system

**Rule until consolidation:** do not force premature partial refactors across existing grammars, and do not introduce unnecessary new silos or cross-grammar dependencies. New grammars must satisfy `GrammarDefinition` / `FacadeGrammar` and align with the target architecture below. Known interim couplings (such as `part: 'spectrum'` and the renderer-wide palette) remain deferred to the consolidation pass rather than being patched piecemeal.

### Final target architecture

Once all style families are proven, a single consolidation refactor will split the library along two axes:

1. **Core Grammar System vs. Style Grammars.** Shared foundational machinery — volume/stratum/cell context, wall frames, party-wall guards, opening/roof/balcony primitives, `Port` respect, `PlanterSocket` contracts, mesh writers and LOD budgets — moves into the Core Grammar System. Individual style grammars stay lean, extensible sets of style rules, parameters and presets built from clear architectural guidelines and recipes so new styles can be added continuously.
2. **Five orthogonal layers** separating currently mixed responsibilities:
   1. **Architecture / Massing** — blocks, parcels, vertical strata / old+new layering, structural cores/connectors and ports.
   2. **Classical Grammar** — bay rhythm, openings, relief rules, roofs and planter sockets.
   3. **Geometry / Vertex Shaders** — folding, bending, wind sway and instancing.
   4. **Unified Shader Families** — harmonized lighting, tone mapping and shared reusable TSL material cores instead of per-style silos.
   5. **Textures & Surfaces** — procedural and texture-array libraries for concrete, timber, earth/clay, brick, metal and foliage.
