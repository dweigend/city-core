# Grammars

Facade grammar sets above [`envelope/`](../envelope/README.md) (A1). A grammar resolves authored inputs for an `Envelope`. `recipes` and `spectrum` return Envelope rules, `historic` and `industrial` build indexed facade meshes. The two mesh grammars share `facade-types.ts` and `facade-appearance.ts`. Historic builds from `envelope.roots` using `Surface` and `MeshWriter`. Industrial reads `envelope.volume.tiers` directly and uses its own `IndustrialMeshWriter`. The Envelope layer is style-independent.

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

| Folder        | Files                                                                               | Responsibility                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Entry         | `index.ts`                                                                          | `grammars` namespace plus facade, historic and industrial types                                                     |
| `recipes/`    | `recipe-{grammar,library,resolve,catalog,palettes,types}.ts`, `recipe-rules-*.ts`   | Discrete 5-slot catalog, weighted seeded picks, rules and palettes                                                  |
| `spectrum/`   | see [spectrum/README.md](spectrum/README.md)                                        | Continuous field of parametric cells                                                                                |
| `facade/`     | `facade-types.ts`                                                                   | Neutral `MaterialRole` slots, `FacadeLod`, `FacadePlan`, `FacadeMesh`, `FacadeParameterDescriptor`, `FacadeGrammar` |
| `facade/`     | `facade-appearance.ts`                                                              | Shared cladding identifiers and facade appearance contract                                                          |
| `facade/`     | `surface-frame.ts`, `mesh-writer.ts`, `corner-profile.ts`                           | Metric local wall frame (A9), growable indexed writer with unit normals, corner-mitred profile sweeps               |
| `historic/`   | `historic-params.ts`, `historic-schema.ts`, `historic-presets-{classic,revival}.ts` | 14 continuous coordinates plus global ornament controls, validation, A8 cadence, 14 presets                         |
| `historic/`   | `historic-topology.ts`, `historic-build.ts`, `historic-bay-relief.ts`               | Symmetric bays, weighted stories, party walls, LOD 0/1/2 assembly                                                   |
| `historic/`   | `historic-{arch,surround,portal,window,balcony,moldings,crown,mansard,gable}.ts`    | Shape modules in the wall frame                                                                                     |
| `historic/`   | `historic-grammar.ts`                                                               | Public `grammars.historic` API                                                                                      |
| `industrial/` | `industrial-{grammar,params,schema,presets}.ts`                                     | Public API, six presets, deterministic design sampling and A8 descriptors                                           |
| `industrial/` | `industrial-{topology,build,hull,openings}.ts` and component builders               | Tier and bay layout, glazing, party-wall clearance and LOD assembly                                                 |

## Grammar Contract

`historic` and `industrial` satisfy `FacadeGrammar`: `defaults`, `parameters`, `presets`, `validate`, `extract`, `resolve(presetOrPatch) -> FacadePlan` and `build(envelope, { lod, params }) -> FacadeMesh`. `spectrum` offers the same members except `build`. `recipes` offers `library` and `resolve(query, library?)`. Parameter descriptors carry a label and cadence (`layout | geometry | uniform`), plus ranges and steps or `choice` options. Historic exposes `lerp` for interpolation. Industrial exposes deterministic `sample(roll)` for a complete design.

- **A3:** `resolve()` returns `{ facade, params }` only; `Envelope.toJSON()` stores both as inputs.
- **A6/A8:** grammar params never carry a seed. Historic uses the default geometry `seedCadence` and hashes `envelope.seed` with stable scope and bay keys. Industrial declares `seedCadence: 'uniform'` and uses the derived seed for shader detail only.
- **Party walls:** root walls with `edgeRole: 'party'` stay blank, without openings, balconies or quoins past the wall plane.
- **Output:** `opaque` and `glass` streams of world-space positions, unit normals, UVs, `matMeta` (role and grammar-specific shading data) and `Uint32` indices. Panes and LOD 2 wall cells carry normalized UVs. Industrial emits parallax panes in `opaque` and clear panes in `glass`.
