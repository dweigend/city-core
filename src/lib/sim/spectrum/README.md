# Style Spectrum

Continuous parametric facade grammar set built on top of [`Envelope`](../envelope/README.md). Maps 11 continuous coordinates (`cellScale`, `stagger`, `relief`, `taper`, `hollow`, `round`, `turn`, `bend`, `gap`, `variation`, `chroma`) and 9 pure-coordinate presets to zero-allocation indexed cell sweeps and TSL-ready shading metadata (A5–A9, B2, B4, B7).

Interactive verification lab: `/lab/style-spectrum` ([preview/lab/style-spectrum/](../../../../preview/lab/style-spectrum/)).
Architecture roadmap: [docs/facade-grammars.md](../../../../docs/facade-grammars.md).

## What Lives Here

| File                    | Responsibility                                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`              | Public module API: `createSpectrumBuffers`, `writeSpectrumGeometry` (index strips, exact zero-area triangle filter), and re-exports                                             |
| `spectrum-types.ts`     | 11 coordinates, 9 `SPECTRUM_PRESETS`, `SPECTRUM_RULES`, `resolveSpectrum`, `sphereRings`, packing constants                                                                     |
| `spectrum-clearance.ts` | Signed inward/outward clearance (convex neighbors bound `w < 0` only; ground overhang & reflex corners bound `w > 0`), slope-first corner reduction, `prepareCellContexts` (A6) |
| `spectrum-pose.ts`      | Analytic symmetric `fitAxis`, `solveCellPose`, `stationWeights`, adaptive `activeStations` (`1` planar vs. `5` curved)                                                          |
| `spectrum-sweep.ts`     | Zero-allocation contour & station sweep in the cell's local `(u, v, w)` frame                                                                                                   |
| `spectrum-emit.ts`      | Float32 positions, per-surface inline scalar normals, `toneMeta`/`cellMeta` packing for live TSL `chroma`                                                                       |

## Architecture Target

- Split **generic sweep geometry** (`sweep-{clearance,pose,sweep,emit}` → `sim/envelope/parts/`) from **Style Spectrum authoring** (presets, parameter schema, rules → `sim/grammars/style-spectrum/`).
- Pass sweep parameters explicitly on the terminal `part` instead of reading global `Envelope.params`, enabling multiple distinct sweep configurations on one building.
- Hide low-level buffer/context helpers (`createSpectrumBuffers`, `writeSpectrumGeometry`, `prepareCellContexts`) behind internal module imports so `src/lib/index.ts` exposes only the clean `grammars.spectrum` authoring API.

## Next Steps

1. Keep this module stable while Gründerzeit and Postmodern experiments test the shared grammar core.
2. During the `sim/grammars/` consolidation, extract the sweep primitive into `sim/envelope/parts/`, move presets/schema/resolver into `sim/grammars/style-spectrum/`, and align its return shape with `FacadePlan`.
3. Expose a uniform `parameters` descriptor (`label`, `unit`, `range`, `cadence`) for host UIs and switch `chroma` / mineral tones to per-`Envelope` palette tokens.
