# Spectrum

Continuous field of tilted, hollow and rounded cells, exposed as `grammars.spectrum`. A **rule grammar**: it resolves to [`Envelope`](../../envelope/README.md) rules whose leaves are `spectrum` parts, and the renderer sweeps them into one indexed mesh. Eleven coordinates span the field, `lerp()` blends any two presets and `sample(seed)` rolls such a blend. Live uniform: `chroma`. Interactive lab: [`/lab/spectrum`](../../../../../preview/lab/spectrum/).

## Usage

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const { spectrum } = grammars;
const scene = new CityScene({ seed: 42 });
const shell = new Envelope({
	name: 'shell',
	volume: { width: 14, height: 14, depth: 14 },
	roofs: true,
	...spectrum.resolve('porthole-shell')
});
scene.add(shell);

const { presets } = spectrum;
shell.setValues(
	spectrum.resolve(spectrum.lerp(presets['porthole-shell'], presets['bent-pods'], 0.5))
);
shell.setValues(spectrum.resolve({ ...presets['bent-pods'], bend: 0.5 }));
```

## Parameters

`resolve()` accepts a partial set and fills the rest from the defaults, which equal `monolith-pods`.

| Parameter   | Type / Range         | Default | Cadence (A8) | Meaning                                                                  |
| ----------- | -------------------- | ------- | ------------ | ------------------------------------------------------------------------ |
| `bayWidth`  | number in [1.2, 4.5] | `3.2`   | `layout`     | Bay width and floor height in meters                                     |
| `stagger`   | number in [0, 1]     | `0.82`  | `layout`     | Offset of odd rows as a share of half a bay                              |
| `relief`    | number in [-1, 1]    | `0.86`  | `geometry`   | Signed cell relief: negative recesses, positive projects                 |
| `taper`     | number in [0, 1]     | `0.48`  | `geometry`   | Lip contraction or cove curvature                                        |
| `hollow`    | number in [0, 1]     | `0`     | `geometry`   | Slit and aperture opening                                                |
| `round`     | number in [0, 1]     | `0`     | `geometry`   | Contour from square to round                                             |
| `turn`      | number in [0, 1]     | `0.32`  | `geometry`   | Yaw as a share of 78 degrees                                             |
| `bend`      | number in [-1, 1]    | `0`     | `geometry`   | Pitch as a share of 38 degrees, positive down                            |
| `gap`       | number in [0, 0.35]  | `0.035` | `geometry`   | Footprint inset as a share of the cell radius                            |
| `variation` | number in [0, 1]     | `0.28`  | `geometry`   | Seeded drift of pose and tone from cell to cell                          |
| `chroma`    | number in [0, 1]     | `0.04`  | `uniform`    | Saturation of the mineral and lining colors, live via `overrides.chroma` |

## Presets

- `monolith-pods`: Large closed stone pods in staggered rows.
- `carved-pastel`: Deep turned coves in strong pastel colors.
- `angled-hoods`: Open hoods with wide gaps and mixed angles.
- `spike-skin`: Fine field of closed pointed cells without variation.
- `slit-coffers`: Shallow recessed coffers with slit openings.
- `radial-tubes`: Thin projecting tubes with wide gaps and vivid linings.
- `porthole-shell`: Regular recessed cells with round openings.
- `wedge-balconies`: Strongly turned open wedges in straight rows.
- `bent-pods`: Rounded open pods that bend downward.

## Module Map

| File                    | Responsibility                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| `index.ts`              | Entry point of the Spectrum grammar. The renderer reads the geometry modules directly          |
| `spectrum-clearance.ts` | Seeded cell contexts (A6) and the room toward neighboring faces and the ground                 |
| `spectrum-emit.ts`      | Positions, normals and packed tone and cell attributes                                         |
| `spectrum-geometry.ts`  | Reusable buffers and the index strips of all cells                                             |
| `spectrum-grammar.ts`   | Public namespace: `resolve`, `lerp`, `sample`, `extract`, `validate`, `sphereRings`, `presets` |
| `spectrum-params.ts`    | Style coordinates of the Spectrum grammar and their defaults                                   |
| `spectrum-pose.ts`      | Fits a tilted lip to the cell and chooses the number of sweep stations                         |
| `spectrum-presets.ts`   | Nine reference facades of the Spectrum grammar as complete coordinate sets                     |
| `spectrum-schema.ts`    | Parameter descriptors (A8 cadence), validation and interpolation of Spectrum coordinates       |
| `spectrum-sweep.ts`     | Contours and stations in the local `(u, v, w)` frame of a cell without allocations (A9)        |
| `spectrum-types.ts`     | Shared contracts and packing constants of the Spectrum geometry and its shader                 |

Access `grammars.spectrum` through the [package entry point](../../../index.ts). The renderer uses [envelope-spectrum.ts](../../../gpu/envelope-spectrum.ts) for cell geometry and [envelope-mass-geometry.ts](../../../gpu/envelope-mass-geometry.ts) for core clearance.

## Rendering & Invariants

- **GPU:** `envelope-spectrum.ts` keeps one reusable indexed mesh per Envelope. `envelopeStyle.mass` and `depth` apply, LOD tiers do not.
- **A3:** the Envelope stores `params`, `rules` and `floorHeight`. Cells are derived.
- **A6:** cell drift hashes `envelope.seed` with stable scope keys. Parameters never carry a seed.
- **A8:** `layout` parameters derive new scopes, `geometry` parameters rewrite the active buffers, `chroma` and `renderer.envelopeStyle.overrides.chroma` only write a uniform.
- **Edit via `resolve()`:** `floorHeight` follows `bayWidth`, and the rules read a row offset derived from `stagger`. Patching `params` directly leaves both stale.
- **Volumes:** `roofs: true` also covers closed quadrilateral caps. `sphereRings(radius, bayWidth)` matches the rings of a sphere to the cells.
- **Party walls:** the rules cover every wall, party edges included.
- **Switching:** a plan clears the mesh grammar of the Envelope. Its `floorHeight` stays set after a switch to another grammar.
- **Sets:** an `EnvelopeSet` instances mesh grammars and bare volumes, not rules, so Spectrum facades need their own Envelope.
