# Tube

High-tech facades with an exposed steel frame, ducts, stairs and plant, exposed as `grammars.tube`. A **mesh grammar**: it solves the whole [`Envelope`](../../envelope/README.md) once and emits it at LOD 0, 1 and 2. Six sliders span one continuous design space with 6 presets. `lerp()` blends two designs and `sample(seed)` rolls a complete one. Live uniforms: `palette`, `finish` and `glow`. The Tube demo at [`/demos/facade_tube`](../../../../../demos/facade_tube.ts) shows three shapes. Compare [`/demos/envelope_instancing`](../../../../../demos/envelope_instancing.ts) for instancing.

## Usage

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const { tube } = grammars;
const scene = new CityScene({ seed: 7 });
const house = new Envelope({
	name: 'house',
	volume: { width: 24, height: 18, depth: 24 },
	floorHeight: 3,
	...tube.resolve('pompidou')
});
scene.add(house);

const { presets } = tube;
house.setValues(tube.resolve(tube.lerp(presets.pompidou, presets['space-frame'], 0.4)));
house.setValues(tube.resolve({ ...tube.sample(42), palette: 'crimson' }));

const { opaque, glass, stats } = tube.build(house, { lod: 1 });
```

`resolve()` takes a preset name or a patch over the defaults and returns `{ facade: 'tube', params, rules: {} }`. `validate()` throws `RangeError` for unknown keys and values out of range. A `params` patch passed to `build()` is merged over the Envelope's design. `plan()` returns the solved `TubePlan` without meshing it.

## Presets

| Preset             | Character                                                           |
| ------------------ | ------------------------------------------------------------------- |
| `pompidou`         | Braced bay frame, colored risers and an escalator before dark glass |
| `fluted-ducts`     | Few bold trunks on milky flutes, no frame                           |
| `service-tower`    | Stainless drums and risers on dark glass                            |
| `braced-tower`     | Mega-braced cage with few ducts                                     |
| `corrugated-ducts` | Mitred trunks and zigzag stairs on creased pleats                   |
| `space-frame`      | Cage filled with projecting rooms                                   |

## Parameters

| Parameter    | Type / Range                                                                          | Default    | Cadence (A8) | Meaning                                                                  |
| ------------ | ------------------------------------------------------------------------------------- | ---------- | ------------ | ------------------------------------------------------------------------ |
| `frame`      | number in [0, 1]                                                                      | `0.6`      | `geometry`   | None, braced bay frame (`0.6`), mega-braced cage (`1`)                   |
| `ducts`      | number in [0, 1]                                                                      | `0.6`      | `geometry`   | None, many risers (`0.6`), few bold trunks (`1`)                         |
| `skin`       | number in [0, 1]                                                                      | `0.04`     | `geometry`   | Dark glass, milky flutes (`0.45`), pleats (`0.8`), color bays (`1`)      |
| `transit`    | number in [0, 1]                                                                      | `1`        | `geometry`   | None, drums (`0.3`), zigzag stairs (`0.65`), escalator (`1`)             |
| `cantilever` | number in [0, 1]                                                                      | `0.2`      | `geometry`   | Flat, rich roofscape (`0.35`), projecting rooms (`1`)                    |
| `bay`        | number in [2.8, 6]                                                                    | `4`        | `geometry`   | Target structural bay in meters                                          |
| `palette`    | `pompidou`, `crimson`, `yellow-steel`, `industrial-navy`, `monochrome`, `ochre-steel` | `pompidou` | `uniform`    | Color scheme of the semantic slots; switches at the midpoint of `lerp()` |
| `finish`     | number in [0, 1]                                                                      | `0.35`     | `uniform`    | Matte to weathered satin metal                                           |
| `glow`       | number in [0, 1]                                                                      | `0.35`     | `uniform`    | Interior light of windows and capsules                                   |

## Module Map

Use `grammars.tube` through the [package entry point](../../../index.ts). The files below are internal.

- [`tube-grammar.ts`](tube-grammar.ts) exposes the public methods; `tube-params.ts`, `tube-schema.ts`, `tube-presets.ts` and `tube-sample.ts` hold the design space. [`tube-surfaces.ts`](tube-surfaces.ts) is the reference for the `matMeta` and UV channels shared with the shader.
- [Plan](plan/) solves the building. `tube-axes.ts` turns sliders, size and seed into solver axes. [`tube-plan.ts`](plan/tube-plan.ts) runs five stages per tier: space (`space-program.ts`), load and people (`frame-plan.ts`, `transit-plan.ts`), flow (`service-plan.ts`), roof and skin, emission (`emit-plan.ts`). `space-reservations.ts` keeps parts from colliding: a blocked part shifts, shrinks or drops.
- [Kit](kit/) draws single components such as pipes, trusses, stairs and cowls in wall-local meters.
- [Core](core/) owns wall frames, tiers, the loft map of pyramids and spheres, party-wall clipping and the mesh stream. Bays, storeys and walls come from the shared [facade kit](../facade/).

## Rendering & Invariants

- **Flow:** ducts follow shortest-path trees over half-bay lanes and storeys. Air and smoke extraction rise to the roof, power and water run to the ground. Cross-sections grow with the flow, and heavy trunks split into bundles.
- **A3:** the plan sets `facade: 'tube'` and `params`. Meshes are derived from the Envelope's inputs.
- **A6:** variation hashes `envelope.seed` with stable tier, bay and part keys. Parameters never carry a seed.
- **A8:** `palette`, `finish` and `glow` keep `geometryKey()`. Every other parameter rebuilds the streams. `surfaces` are uniforms too: `roof` is the roof slab, `accent` the ducts, `plinth` other concrete, `spandrel` the louvers, and `metal` frames, hardware and grates.
- **Shading:** [TubeShading](../../../gpu/facades/tube-material.ts) draws opaque glazing with room depth. Instances combine both streams, with a separate procedural wall shader at LOD 2.
- **LOD:** `build()` enforces budgets of 48,000, 14,000 and 2,000 triangles. `part-budget.ts` sheds joints, pipe sides and minor steel first, and columns last. When the bare walls exceed the budget, a dense sphere gets a coarser closed shell and an upright tier one distant panel per wall. A volume that still does not fit throws `RangeError`, as does a storey grid with more than 2,000 storeys per tier.
- **Volumes:** boxes, rings, `tiers`, prisms, drums, pyramids and spheres. Profiled volumes are solved on an upright reference prism and lofted onto the true surface.
- **Party walls:** edges with `edgeRole: 'party'` stay blank, and no part crosses their plane by more than 0.1 mm.
