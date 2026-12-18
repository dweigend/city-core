# city-core

[![CI](https://github.com/dweigend/city-core/actions/workflows/ci.yml/badge.svg)](https://github.com/dweigend/city-core/actions/workflows/ci.yml)

A lean core for a procedural city-builder sandbox: deterministic headless simulations plus a three.js WebGPU renderer.

## Overview

`city-core` keeps the truth of a city on the CPU and its appearance on the GPU:

- **`src/lib/sim/`** — headless, deterministic simulations in plain TypeScript. Data in, plain objects and typed arrays out. Construction, `add`, `setValues`, `tick` and `toJSON` run in Bun without a canvas.
- **`src/lib/gpu/`** — `CityRenderer`, built on three.js (WebGPU + TSL). It owns the three.js scene and meshes and only reads simulation data.
- **`preview/`** — a SvelteKit playground with a live TypeScript editor next to a WebGPU viewport, plus one interactive lab per module.

![Valley-first terrain composition: sine-generated meander guide, asymmetric valley terraces, elliptical massif uplifts with a valley gate, and priority-flood drainage with side lakes](docs/assets/terrain-valley-first.png)

![Procedural noise fields compared as contour maps and cross-sections: simplex fBm, ridged noise, domain warping and droplet erosion](docs/assets/terrain-noise-and-erosion.png)

_Terrain building blocks. See [docs/terrain-principles.md](docs/terrain-principles.md)._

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
src/lib/sim/    Headless simulations (pure TypeScript, Bun-runnable)
src/lib/gpu/    three.js WebGPU renderer and TSL shaders
src/lib/index.ts  The single public entry point
preview/        SvelteKit playground and lab pages
docs/           Architecture, syntax, standards and design notes
```

## Documentation

- [Repository structure](docs/structure.md) — folder boundaries and module map
- [Library syntax](docs/syntax.md) — the public API with examples
- [Coding standards](docs/coding-standards.md) — TypeScript style, naming and documentation
- [Grid](docs/grid.md) — grid topology, queries and stages
- [Terrain principles](docs/terrain-principles.md) — how the terrain is shaped
- [Skyways plan](docs/skyways-plan.md) — design of the multi-level connections

## License

[Apache-2.0](LICENSE) — Copyright 2026 David Weigend. See [NOTICE](NOTICE) for attribution details.
