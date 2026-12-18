# city-core

[![CI](https://github.com/dweigend/city-core/actions/workflows/ci.yml/badge.svg)](https://github.com/dweigend/city-core/actions/workflows/ci.yml)

A lean core for a procedural city-builder sandbox: deterministic headless simulations plus a three.js WebGPU renderer.

> [!WARNING]
> **Work in progress.** `city-core` is under active construction and still early in development. APIs, modules and file layout are evolving and may change without notice between commits. Do not rely on it for production use yet.

## Live screenshots

### Closed-loop city simulation & elevated spine

![Closed-loop city-library and city-core simulation with translucent buildings, 3D organic space grid and live load-colored skyway flows](docs/assets/preview-live-loop.png)

_Closed-loop `city-library` ↔ `city-core` simulation: translucent massing, 3D organic space grid and live load-colored skyway flows._

![Continuous elevated high-line spine snaking through a river city with facade shortcuts and green-roof buildings](docs/assets/preview-highline-spine.png)

_Elevated high-line spine snaking through the river city with facade shortcuts and stepped green-roof buildings._

### Topography & landscape

| Meandering watershed                                                                                                         | Braided highlands                                                                                                         | Terraced uplands                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| ![Expansive 1 km meandering river watershed with mountain massifs and contour lines](docs/assets/preview-terrain-valley.png) | ![Braided highland river splitting around alluvial islands between steep ridges](docs/assets/preview-terrain-braided.png) | ![Steep terraced alpine uplands flanking a winding floodplain valley](docs/assets/preview-terrain-terraces.png) |
| Meandering watershed with sculpted massifs and elevation contours.                                                           | Braided multi-channel river splitting around alluvial islands.                                                            | Steep terraced uplands flanking a winding floodplain valley.                                                    |

### Adaptive grid & 3D space

| Multi-pattern adaptive grid                                                                                                                | 3D space cell complex                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| ![Multi-pattern adaptive grid combining quad, hex, Voronoi and organic polygon districts clipped to a river](docs/assets/preview-grid.png) | ![3D space cell complex with stacked translucent volumes, district seams and ceiling elevation contours](docs/assets/preview-space.png) |
| Adaptive grid combining `quad`, `hex`, `voronoi` and `polygons` districts draped on terrain and clipped to the river.                      | 3D `Space` cell complex with stacked volumes, district seams and ceiling elevation contours.                                            |

## Vision and concept

### Cities of the future

The goal is an open ecosystem for urban simulation, focused on sustainable, livable cities of the future. It should make concepts like these tangible, buildable and visible:

- **Circular economy** — closed-loop material, energy and water cycles.
- **Decarbonization** — climate-neutral infrastructure and energy.
- **15-minute city** — daily needs within a short walk or bike ride.
- **Sponge city** — water-sensitive terrain, retention and green roofs.
- **Urban food production** — local food growing woven into the urban fabric.
- **Renovation and adaptive reuse** — transforming and upgrading existing buildings instead of demolishing them.
- **Car-free mobility** — public transit, walking and cycling everywhere, no private cars in the city.

### Separation of responsibilities: `city-core` and `city-library`

The ecosystem is split into two partner libraries:

- **`city-core` (this repository) is purely the spatial foundation and visualization layer.** It builds terrain, grid, 3D space, paths, building massing and skyways, and renders them with three.js WebGPU and TSL. It intentionally contains **no domain, economic, ecological or gameplay simulation logic**.
- **`city-library` is the partner library for domain and sustainability logic.** All sustainable-city rules live there: circular economy, carbon accounting, mobility demand, food production, renovation lifecycles, and citizen and resource dynamics. `city-library` drives `city-core` through its public inputs to build and visualize the city.

```mermaid
flowchart LR
    subgraph LIB["city-library: domain and sustainability logic"]
        direction TB
        L1["Circular economy"]
        L2["Decarbonization"]
        L3["15-minute city"]
        L4["Sponge city"]
        L5["Urban food production"]
        L6["Adaptive reuse"]
        L7["Car-free transit"]
    end

    subgraph CORE["city-core: src/lib/sim/ (spatial layers)"]
        direction TB
        S1["CityScene"] --> S2["Terrain"] --> S3["Grid"] --> S4["Space"] --> S5["Paths"] --> S6["City"] --> S7["Skyways"]
    end

    subgraph GPU["city-core: src/lib/gpu/"]
        R["CityRenderer (three.js WebGPU + TSL)"]
    end

    LIB -- "inputs and state updates (add, setValues, tick)" --> CORE
    CORE -- "plain data and typed arrays" --> GPU
    GPU --> V["Real-time 3D visualization"]
```

## Overview

`city-core` keeps the truth of a city on the CPU and its appearance on the GPU:

- **`src/lib/sim/`** — headless, deterministic simulations in plain TypeScript. Data in, plain objects and typed arrays out. Construction, `add`, `setValues`, `tick` and `toJSON` run in Bun without a canvas.
- **`src/lib/gpu/`** — `CityRenderer`, built on three.js (WebGPU + TSL). It owns the three.js scene and meshes and only reads simulation data.
- **`preview/`** — a SvelteKit playground with a live TypeScript editor next to a WebGPU viewport, plus one interactive lab per module.

## Architecture

Layers build on each other in dependency order:

```text
CityScene → Terrain → Grid → Space → Paths → City → Skyways
```

| Layer       | Owns                                                                              |
| ----------- | --------------------------------------------------------------------------------- |
| `CityScene` | Seed, clock and scene tree                                                        |
| `Terrain`   | Ground, water and the river valley                                                |
| `Grid`      | Cell addresses and shared edges (square, hex, Voronoi, polar, organic parcels, …) |
| `Space`     | 3D cells, district seams, portals and an optional ceiling                         |
| `Paths`     | Streets, bridges and walking connections                                          |
| `City`      | Blocks, squares and optional stepped building massing                             |
| `Skyways`   | Composable multi-level connections between buildings                              |

Key principles:

- **Dependencies point down, changes flow up.** A house knows the grid, never the reverse; `terrain.setValues()` re-derives everything above it.
- **Only inputs are state.** `toJSON()` stores what the user set; everything else is derived. `CityScene.fromJSON(json)` rebuilds the identical scene.
- **Truth on the CPU, appearance on the GPU.** Everything `tick`, collision or pathfinding needs is computed on the CPU. The GPU never reads back.
- **Deterministic randomness.** Every object derives its seed from its parent seed, kind and stable key via `hashSeed`, so adding one object never changes another.
- **three.js conventions.** Options objects, `scene.add(...)`, `setValues(patch)` and `renderer.render(scene, camera)`. Domain classes never extend three.js classes.

## Usage

```ts
import { City, CityRenderer, CityScene, Grid, Paths, Terrain } from 'city-core';

const scene = new CityScene({ seed: 42 });
const grid = new Grid({
	cellSize: 24,
	region: [
		[-120, -100],
		[120, -100],
		[120, 100],
		[-120, 100]
	],
	adapt: { terrain: 'height', shore: 'clip' }
});
const paths = new Paths({ laneWidth: 3.2, maxWidth: 10, bridgeSpan: 60, maxGrade: 0.08 });
const city = new City({ massing: { floorHeight: 4, minFloors: 2, maxFloors: 12, setbacks: true } });
scene.add(
	new Terrain({ size: 256, spacing: 4, relief: 28, sea: 3.5, runoff: 0.65 }),
	grid,
	paths,
	city
);

console.log(paths.network.edges.length, paths.plan.bridges.length, city.snapshot.blocks.length);

// Rendering is separate from the simulation.
const renderer = new CityRenderer({ canvas });
await renderer.init();
renderer.render(scene, camera);

// Inputs only: serialize and rebuild the identical scene.
const restored = CityScene.fromJSON(scene.toJSON());
```

The full public syntax, including Space, ceilings, Skyways and renderer styles, is in [docs/syntax.md](docs/syntax.md).

## Quick start

Requires [Bun](https://bun.sh) and a browser with WebGPU for the preview.

```sh
bun install
bun run dev                     # start the preview playground
bun run lint && bun run check   # Biome + svelte-check
bun run build                   # production build of the preview app
```

## Interactive labs

Every page mounts the same split view: an editable TypeScript scene script on the left, the live WebGPU viewport with a `lil-gui` panel on the right.

| Route               | Shows                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------- |
| `/`                 | Starter playground: a valley city with Terrain, Grid, Paths, City massing and Skyways |
| `/lab/terrain`      | Terrain relief, rivers and grid readouts                                              |
| `/lab/grid`         | Grid patterns, district seams and terrain adaptation                                  |
| `/lab/space`        | 3D Space zones, portals and ceiling profiles                                          |
| `/lab/space/simple` | A minimal Space introduction                                                          |
| `/lab/city-flow`    | Automatic streets, bridges, blocks and local edits                                    |
| `/lab/city-ports`   | Stepped building massing and derived docking ports                                    |
| `/lab/skyways`      | Composable Skyways patterns, clearance checks and live loads                          |
| `/lab/skyways-live` | A closed-loop host demo driving live Skyways loads                                    |

## Project layout

```text
src/lib/sim/      Headless simulations (pure TypeScript, Bun-runnable)
src/lib/gpu/      three.js WebGPU renderer and TSL shaders
src/lib/index.ts  The single public entry point
preview/          SvelteKit playground and lab pages
docs/             Architecture, syntax, standards and design notes
```

Each area has its own overview: [docs/README.md](docs/README.md), [preview/README.md](preview/README.md) and [src/lib/README.md](src/lib/README.md).

## Documentation

- [Repository structure](docs/structure.md) — folder boundaries and module map
- [Library syntax](docs/syntax.md) — the public API with examples
- [Coding standards](docs/coding-standards.md) — TypeScript style, naming and documentation
- [Grid](docs/grid.md) — grid topology, queries and stages
- [Terrain principles](docs/terrain-principles.md) — how the terrain is shaped
- [Skyways plan](docs/skyways-plan.md) — design of the multi-level connections

## License

[Apache-2.0](LICENSE) — Copyright 2026 David Weigend. See [NOTICE](NOTICE) for attribution details.
