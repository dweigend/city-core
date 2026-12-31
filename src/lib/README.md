# city-core Library

The core library behind city-core: headless city simulations plus a WebGPU renderer that draws them. For the project overview see the [root README](../../README.md); folder rules live in [docs/structure.md](../../docs/structure.md) and the public API in [docs/syntax.md](../../docs/syntax.md).

## Public Entry Point

[index.ts](index.ts) is the only public entry point. `package.json` exports it as the package root (`"exports": { ".": ... }`), and the preview app imports it as `#lib`. The entry point re-exports the public API. Loading it also runs each node module’s `defineKind` registration so `CityScene.fromJSON()` can restore the full tree. Other import paths are internal.

## Strict Split: `sim/` vs `gpu/`

### [sim/](sim/) — the truth

Headless, deterministic CPU simulations. Data in, plain objects and typed arrays out. Everything runs in Bun without a canvas; three.js is used only from the [B2 allow-list](../../AGENTS.md#boundary-to-threejs) for math, curves, `ShapeUtils` and `Earcut`, and all randomness comes from seeded keys.

| Path                                                                             | Holds                                                                                     |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [terrain/](sim/terrain/)                                                         | `Terrain`: height field, valleys, rivers, waterline                                       |
| [grid/](sim/grid/)                                                               | `Grid`: cell layouts (square, hex, Voronoi, contour, …) and cell lookup                   |
| [space/](sim/space/)                                                             | `Space`: 3D occupancy, zones, ceiling and cell complex                                    |
| [paths/](sim/paths/)                                                             | `Paths`: street graph, bridges, traffic and widths                                        |
| [city/](sim/city/)                                                               | `City`: blocks, massing and unit ports                                                    |
| [skyways/](sim/skyways/)                                                         | `Skyways`: elevated links, patterns, clearance and audit                                  |
| [envelope/](sim/envelope/)                                                       | `Envelope` & `EnvelopeSet`: volumes, scopes, rules and placements                         |
| [grammars/](sim/grammars/)                                                       | `grammars` with Recipes, Spectrum, Historic, Industrial, Brutalist, Eco and Tube facades  |
| [flora/](sim/flora/)                                                             | `Flora`: hydrology, 30-year succession, five plant growers, eco-hardware and wind physics |
| [city-scene.ts](sim/city-scene.ts)                                               | `CityScene`, the root node                                                                |
| [city-node.ts](sim/city-node.ts)                                                 | `CityNode` base: inputs, children, change events                                          |
| [ports.ts](sim/ports.ts)                                                         | Shared port, link and vector types                                                        |
| [seeded-random.ts](sim/seeded-random.ts)                                         | `hashSeed`, `resolveSeed`, `rng`                                                          |
| [node-json.ts](sim/node-json.ts), [value-validation.ts](sim/value-validation.ts) | Input validation and JSON restore                                                         |

### [gpu/](gpu/) — the appearance

The three.js WebGPU + TSL renderer. `CityRenderer` ([city-renderer.ts](gpu/city-renderer.ts)) owns the scene and mounts one overlay per layer (`terrain-*`, `grid-*`, `space-*`, `flow-*`/`paving-*` for paths and city, `skyway-*`, `envelope-*`, [flora/](gpu/flora/)), using instanced meshes, replaceable triangle batches and TSL materials. Layer styles expose uniforms, visibility switches and structural settings. [facades/](gpu/facades/) owns the five mesh grammars’ shading and the optional analytic Brutalist view. The renderer reads truth from `sim/` and holds no simulation state. Asynchronous readback serves picking and diagnostics only (A7).

## Layer Dependency Flow

```
CityScene → Terrain → Grid → Paths → City → Skyways
                         ↘ Space ↗
CityScene → Envelope or EnvelopeSet → facade grammars
                                   ↘ Flora
```

- **Dependencies point down.** Paths reads Grid. City also reads an optional Space. Skyways reads the street network, massing and clearance constraints.
- **Changes flow up.** `terrain.setValues()` invalidates the dependent Grid and Space snapshots. Authored Envelopes use their own volumes.
- **Only inputs are stored.** Each node keeps what was set; everything else is derived, and `toJSON()` holds inputs only.
