# Spectrum

Continuous facade grammar of tilted, hollow and rounded cells, exposed as `grammars.spectrum`. Eleven coordinates and nine presets resolve to [`Envelope`](../../envelope/README.md) rules whose leaves are `spectrum` parts. The renderer turns those leaves into one indexed mesh with live `chroma`.

Interactive lab: `/lab/style-spectrum` ([preview/lab/style-spectrum/](../../../../../preview/lab/style-spectrum/)).

| File                    | Responsibility                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `spectrum-grammar.ts`   | Public namespace: `resolve`, `lerp`, `extract`, `validate`, `presets`, `sphereRings` |
| `spectrum-params.ts`    | Coordinates with units and the default set                                           |
| `spectrum-schema.ts`    | Label, bounds and A8 cadence per coordinate, validation and interpolation            |
| `spectrum-presets.ts`   | Nine named reference facades                                                         |
| `spectrum-clearance.ts` | Seeded cell contexts (A6) and the room toward neighboring faces and the ground       |
| `spectrum-pose.ts`      | Fits a tilted lip to the cell and chooses the number of sweep stations               |
| `spectrum-sweep.ts`     | Contours and stations in the cell's local `(u, v, w)` frame without allocations      |
| `spectrum-emit.ts`      | Positions, normals and packed tone and cell attributes                               |
| `spectrum-geometry.ts`  | Reusable buffers and the index strips of all cells                                   |

Only `index.ts` is public. The renderer (`gpu/envelope-spectrum.ts`) is the one other reader of the geometry modules.
