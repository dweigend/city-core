# city-core Library

The core library behind city-core: headless city simulations plus a WebGPU renderer that draws them. For the project overview see the [root README](../../README.md); folder rules live in [docs/structure.md](../../docs/structure.md) and the public API in [docs/syntax.md](../../docs/syntax.md).

## Public Entry Point

[index.ts](index.ts) is the only public entry point. `package.json` exports it as the package root (`"exports": { ".": ... }`), and the preview app imports it as `#lib`. It holds re-exports only: no logic, no side effects. Anything not re-exported there is internal.

## Strict Split: `sim/` vs `gpu/`

### [sim/](sim/) — the truth

Headless, deterministic CPU simulations. Data in, plain objects and typed arrays out. Everything runs in Bun without a canvas; three.js is used only from the math and curve allow-list (no meshes, renderers or TSL), and all randomness comes from seeded keys.

| Path                                                                             | Holds                                                                               |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [terrain/](sim/terrain/)                                                         | `Terrain`: height field, valleys, rivers, waterline                                 |
| [grid/](sim/grid/)                                                               | `Grid`: cell layouts (square, hex, Voronoi, contour, …) and cell lookup             |
| [space/](sim/space/)                                                             | `Space`: 3D occupancy, zones, ceiling and cell complex                              |
| [paths/](sim/paths/)                                                             | `Paths`: street graph, bridges, traffic and widths                                  |
| [city/](sim/city/)                                                               | `City`: blocks, massing and unit ports                                              |
| [skyways/](sim/skyways/)                                                         | `Skyways`: elevated links, patterns, clearance and audit                            |
| [envelope/](sim/envelope/)                                                       | `Envelope`, `EnvelopeSet` & `RecipeLibrary`: volumes, placements, rules and recipes |
| [spectrum/](sim/spectrum/)                                                       | Style Spectrum: continuous parametric cell grammar & indexed sweep                  |
| [grammars/](sim/grammars/)                                                       | Whole-wall facade grammars (`facade/` builder kit, `historic/` 14-preset grammar)   |
| [city-scene.ts](sim/city-scene.ts)                                               | `CityScene`, the root node                                                          |
| [city-node.ts](sim/city-node.ts)                                                 | `CityNode` base: inputs, children, change events                                    |
| [ports.ts](sim/ports.ts)                                                         | Shared port, link and vector types                                                  |
| [seeded-random.ts](sim/seeded-random.ts)                                         | `hashSeed`, `resolveSeed`, `rng`                                                    |
| [node-json.ts](sim/node-json.ts), [value-validation.ts](sim/value-validation.ts) | Input validation and JSON restore                                                   |

### [gpu/](gpu/) — the appearance

The three.js WebGPU + TSL renderer. `CityRenderer` ([city-renderer.ts](gpu/city-renderer.ts)) owns the scene and mounts one overlay per layer (`terrain-*`, `grid-*`, `space-*`, `flow-*`/`paving-*` for paths and city, `skyway-*`, `envelope-*`), using instanced meshes, replaceable triangle batches and TSL materials. Each `*-style.ts` holds the live uniforms for its layer. The renderer reads truth from `sim/` and holds no simulation state. Asynchronous readback serves picking and diagnostics only (A7).

## Layer Dependency Flow

```
CityScene → Terrain → Grid → Space → Paths → City → Skyways
```

- **Dependencies point down.** A layer knows the layers before it, never the ones after.
- **Changes flow up.** `terrain.setValues()` re-derives grid, space and everything built on them.
- **Only inputs are stored.** Each node keeps what was set; everything else is derived, and `toJSON()` holds inputs only.
