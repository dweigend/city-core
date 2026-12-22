# Grammars

Facade grammar sets above [`envelope/`](../envelope/README.md) (A1). A grammar resolves authored inputs for an `Envelope`. `recipes` and `spectrum` return Envelope rules, `historic` and `industrial` build indexed facade meshes. All four share the contract in `facade-types.ts` and the validation in `facade-schema.ts`. Historic builds from `envelope.roots` using `Surface` and `MeshWriter`. Industrial reads `envelope.volume.tiers` directly and uses its own `IndustrialMeshWriter`. The Envelope layer is style-independent.

```ts
import { Envelope, grammars } from 'city-core';

const house = new Envelope({
	name: 'house',
	volume,
	...grammars.historic.resolve('haussmann-boulevard')
});
const { opaque, glass, stats } = grammars.historic.build(house, { lod: 0 });
```

## What Lives Here

| Folder        | Files                                                                            | Responsibility                                                                                                       |
| ------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Entry         | `index.ts`                                                                       | `grammars` namespace plus the public types of every grammar                                                          |
| every grammar | `<name>-grammar.ts`                                                              | Public `grammars.<name>` object and `resolve()`                                                                      |
| every grammar | `<name>-params.ts`                                                               | `<Name>Params` with units and ranges, literal defaults                                                               |
| every grammar | `<name>-schema.ts`                                                               | Name, defaults and A8 descriptors in one schema; validation built on `facade-schema.ts`                              |
| every grammar | `<name>-presets.ts`                                                              | Named complete parameter sets and `<Name>PresetName`                                                                 |
| `facade/`     | `facade-types.ts`                                                                | `GrammarDefinition`, `CoordinateGrammar`, `FacadeGrammar`, plans, descriptors, `MaterialRole` slots, LODs and meshes |
| `facade/`     | `facade-schema.ts`                                                               | Descriptor constructors, `validateCoordinates`, `extractCoordinates`, `resolvePresetOrPatch`, `lerpCoordinates`      |
| `facade/`     | `facade-appearance.ts`                                                           | Shared cladding identifiers and facade appearance contract                                                           |
| `facade/`     | `surface-frame.ts`, `mesh-writer.ts`, `corner-profile.ts`                        | Metric local wall frame (A9), growable indexed writer with unit normals, corner-mitred profile sweeps                |
| `recipes/`    | `recipe-{library,catalog,resolve,palettes,types}.ts`, `recipe-rules-*.ts`        | Discrete 5-slot catalog, weighted seeded picks, rules and palettes                                                   |
| `spectrum/`   | see [spectrum/README.md](spectrum/README.md)                                     | Continuous field of parametric cells                                                                                 |
| `historic/`   | `historic-topology.ts`, `historic-build.ts`, `historic-bay-relief.ts`            | Symmetric bays, weighted stories, party walls, LOD 0/1/2 assembly                                                    |
| `historic/`   | `historic-{arch,surround,portal,window,balcony,moldings,crown,mansard,gable}.ts` | Shape modules in the wall frame                                                                                      |
| `industrial/` | `industrial-{topology,build,hull,openings}.ts` and component builders            | Tier and bay layout, glazing, party-wall clearance and LOD assembly                                                  |

## Grammar Contract

Every grammar satisfies `GrammarDefinition`: `name`, `defaults`, `parameters`, `presets`, `validate(patch)` and `resolve(presetOrPatch)`. `parameters` is the only source of labels, ranges, steps, `choice` options and cadence (`layout | geometry | uniform`).

| Grammar      | Adds                                                                                    |
| ------------ | --------------------------------------------------------------------------------------- |
| `historic`   | `extract`, `lerp`, `build(envelope, { lod, params }) -> FacadeMesh`                     |
| `industrial` | `extract`, `sample(roll)`, `build(envelope, { lod, params }) -> FacadeMesh`             |
| `spectrum`   | `extract`, `lerp`, `sphereRings(radius, bayWidth)`                                      |
| `recipes`    | `library`, `pick(input, options) -> { seed, picked, tags, palette }`, `resolve` options |

`recipes.resolve(input, options)` and `recipes.pick(input, options)` take the same `{ seed, tags, library, overrides, rules, palette }`. A slot accepts a recipe name, a tag or `'auto'`. Its `parameters` list the recipe names of the built-in catalog.

```ts
const options = { seed: house.seed };
house.setValues(grammars.recipes.resolve('timber-screen', options));
renderer.envelopeStyle.palette = grammars.recipes.pick('timber-screen', options).palette;
```

- **Switching:** every plan carries `facade`, `params` and `rules`, so `setValues(plan)` replaces the previous grammar of the same Envelope. Mesh grammars return empty `rules`. Only `spectrum` prescribes a `floorHeight`; it stays set after a switch.
- **A3:** a plan holds Envelope inputs only. `Envelope.toJSON()` stores them and omits empty `rules`.
- **A6/A8:** grammar params never carry a seed. Historic uses the default geometry `seedCadence` and hashes `envelope.seed` with stable scope and bay keys. Industrial declares `seedCadence: 'uniform'` and uses the derived seed for shader detail only.
- **Party walls:** root walls with `edgeRole: 'party'` stay blank, without openings, balconies or quoins past the wall plane.
- **Output:** `opaque` and `glass` streams of world-space positions, unit normals, UVs, `matMeta` (role and grammar-specific shading data) and `Uint32` indices. Panes and LOD 2 wall cells carry normalized UVs. Industrial emits parallax panes in `opaque` and clear panes in `glass`.
