# city-core

[![CI](https://github.com/dweigend/city-core/actions/workflows/ci.yml/badge.svg)](https://github.com/dweigend/city-core/actions/workflows/ci.yml)

A lean core for a procedural city-builder sandbox: deterministic headless simulations plus a three.js WebGPU renderer.

> [!WARNING]
> **Work in progress.** `city-core` is under active construction and still early in development. APIs, modules and file layout are evolving and may change without notice between commits. Do not rely on it for production use yet.

## Live screenshots

![Translucent buildings, a 3D space grid and skyways colored by live load](docs/assets/preview-live-loop.png)

_The Skyways Live preview models the `city-library` boundary. A local host routes trips and colors skyways by load._

| Topography & landscape                                                                                                    | Adaptive grid                                                                                                                              | 3D space                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| ![Braided highland river splitting around alluvial islands between steep ridges](docs/assets/preview-terrain-braided.png) | ![Multi-pattern adaptive grid combining quad, hex, Voronoi and organic polygon districts clipped to a river](docs/assets/preview-grid.png) | ![3D space cell complex with stacked translucent volumes, district seams and ceiling elevation contours](docs/assets/preview-space.png) |
| Braided highland river splitting around alluvial islands between steep ridges.                                            | Multi-pattern grid (`quad`, `hex`, `voronoi`, `polygons`) draped on terrain and clipped to the river.                                      | 3D `Space` cell complex with stacked volumes, district seams and ceiling contours.                                                      |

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

- **`city-core` (this repository) is purely the spatial foundation and visualization layer.** It derives terrain, parcels, 3D cells, paths, building massing, skyways and architectural envelopes. The renderer draws these layers with three.js WebGPU and TSL.
- **`city-library` is the partner library for domain and sustainability logic.** It is intended to own circular economy, carbon accounting, mobility demand, food production, renovation lifecycles, and citizen and resource dynamics. `city-library` drives `city-core` through its public inputs to build and visualize the city.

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
        S1["CityScene"] --> S2["Terrain"] --> S3["Grid"] --> S4["Space"]
        S3 --> S5["Paths"] --> S6["City"] --> S7["Skyways"]
        S4 --> S6
        S5 --> S7
        S1 --> S8["Envelope / EnvelopeSet"] --> S9["Facade grammars"]
        S1 --> S10["Flora"]
        S8 --> S10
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
- **`preview/`** — a SvelteKit playground with a live TypeScript editor next to a WebGPU viewport, plus 17 interactive labs.

## Architecture

The world layers share a scene. Paths can run without Space. Envelopes can stand alone or serve as prototypes in an EnvelopeSet.

```text
CityScene → Terrain → Grid → Paths → City → Skyways
                         ↘ Space ↗
CityScene → Envelope or EnvelopeSet → facade grammars
                                   ↘ Flora
```

| Layer         | Owns                                                                              |
| ------------- | --------------------------------------------------------------------------------- |
| `CityScene`   | Seed, clock and scene tree                                                        |
| `Terrain`     | Ground, water and the river valley                                                |
| `Grid`        | Cell addresses and shared edges (square, hex, Voronoi, polar, organic parcels, …) |
| `Space`       | 3D cells, district seams, portals and an optional ceiling                         |
| `Paths`       | Streets, bridges and walking connections                                          |
| `City`        | Blocks, squares and optional stepped building massing                             |
| `Skyways`     | Composable multi-level connections between buildings                              |
| `Envelope`    | An authored building volume, its local scopes, rules and optional facade grammar  |
| `EnvelopeSet` | Named prototypes, placements and shared parameter overrides                       |
| `Flora`       | Climbers, roof beds, trees and water on buildings, or a meadow on its own ground  |

Key principles:

- **Dependencies point down, changes flow up.** A terrain edit invalidates dependent snapshots. The next read derives them from the new ground.
- **Only inputs are state.** `CityScene.fromJSON(scene.toJSON())` restores the inputs and resolved seed. Playback starts paused at step zero. Replay elapsed ticks to restore a moving river.
- **Truth on the CPU, appearance on the GPU.** Everything `tick`, collision or pathfinding needs is computed on the CPU. Picking and diagnostics may use asynchronous GPU readback.
- **Deterministic randomness.** Use stable names for siblings you plan to reorder. Unnamed nodes derive their seeds from their position among siblings of the same kind.
- **three.js conventions.** Options objects, `scene.add(...)`, `setValues(patch)` and `renderer.render(scene, camera)`. Domain classes never extend three.js classes.

## Usage

```ts
import { City, CityScene, Grid, Paths, Terrain } from 'city-core';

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

// Rebuild the scene from its authored inputs, without a canvas.
const restored = CityScene.fromJSON(scene.toJSON());
```

Run this example in Bun from the repository root. See [Render and save](docs/syntax-world.md#render-and-save) for the browser setup and [Library syntax](docs/syntax.md) for Skyways, facades and instancing.

## Quick start

Install [Bun](https://bun.sh). Use a WebGPU browser for the full preview. `CityRenderer` can fall back to WebGL2. The Grid and Terrain labs require WebGPU.

```sh
bun install
bun run dev                     # start the preview playground
bun run lint && bun run check   # Biome + svelte-check
bun run test                    # scene, Brutalist, Eco, Tube and Flora contracts
bun run build                   # production build of the preview app
```

## Interactive labs

Every page mounts the same playground. On desktop, an editable TypeScript scene script sits beside a live viewport with a `lil-gui` panel. At 820 CSS pixels or less, the editor opens over the viewport.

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
| `/lab/skyways-live` | A preview host that routes trips and feeds loads back into Skyways                    |
| `/lab/historic`     | Historicist facades: 14 presets, morphing, live warmth and a 1,000-house LOD city     |
| `/lab/industrial`   | Six industrial presets, components, party walls and a 1,000-building LOD campus       |
| `/lab/brutalist`    | 17 Brutalist systems, 60 presets, 11 scenarios, morphing and an analytic view         |
| `/lab/eco`          | 20 Eco systems, 60 presets, five views and an instanced 100-building district         |
| `/lab/tube`         | Six high-tech presets with exposed frames, ducts, circulation and volume morphing     |
| `/lab/spectrum`     | Continuous parametric cell facades: nine presets, morphing and live chroma            |
| `/lab/recipes`      | Five recipe presets, five slots and five volumes with live palettes                   |
| `/lab/flora`        | Greened buildings with live style, season, succession year and wind                   |
| `/lab/sdk`          | Seven minimal scenes that use single layers without a City                            |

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
- [Library syntax](docs/syntax.md) — core public API, `Envelope`, `EnvelopeSet`, `grammars`, `Paths`, `City` and `Skyways`
- [World & rendering syntax](docs/syntax-world.md) — `Grid`, `Space`, `Terrain` and `CityRenderer`
- [Facade grammars](docs/facade-grammars.md) — facade grammar architecture and evolution notes
- [Coding standards](docs/coding-standards.md) — TypeScript style, naming and documentation
- [Grid](docs/grid.md) — grid topology, queries and stages
- [Terrain principles](docs/terrain-principles.md) — how the terrain is shaped
- [Skyways plan](docs/skyways-plan.md) — design of the multi-level connections

## License

[Apache-2.0](LICENSE) — Copyright 2026 David Weigend. See [NOTICE](NOTICE) for attribution details.
