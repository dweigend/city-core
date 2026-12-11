# Repository structure

`city-core` strictly separates the **core library** (`src/lib/`) from the **browser preview app** (`preview/`). Nothing in the library may depend on Svelte, SvelteKit, CodeMirror, or any preview file.

## Overview

```text
city-core/
├── src/lib/          Core library only (city-core)
│   ├── sim/          Headless simulations (pure TypeScript, Bun-runnable)
│   ├── gpu/          three.js renderer & TSL shaders
│   └── index.ts      Single public entry point of the library
├── preview/          Browser preview & interactive playground (SvelteKit)
│   ├── +layout.svelte
│   ├── +page.svelte  Split-view TypeScript playground (CodeMirror + three.js)
│   ├── lab/<name>/   One focused verification page per core module
│   ├── app.html      HTML shell for the preview app
│   └── app.d.ts      SvelteKit app types
├── static/           Static files served only by the preview app (e.g. favicon.svg)
├── experiments/      Local, git-ignored scratch space for new modules
└── docs/             Architecture, public syntax, structure and reference lists
```

## Folder rules

### `src/lib/sim/` — Headless simulations
- **Belongs here:** domain classes (`CityScene`, `CityNode`, later `Terrain`, `Grid`, `Space`, `House`, ...), pure simulation functions, deterministic RNG/hashing (`rng.ts`), plain data structures and typed arrays.
- **Must NOT go here:** `Object3D`, meshes, renderers, lights, cameras, TSL, `three/addons/*`, `three/webgpu`, `three/tsl`, browser globals (`window`, `document`, `navigator`, `requestAnimationFrame`), `Math.random()`, Svelte files, or imports from `src/lib/gpu/`, `preview/`, or `experiments/`.
- **Allowed three.js imports (B2):** `three/src/math`, `extras/curves`, `Curve.computeFrenetFrames`, `ShapeUtils`, `Earcut`.

### `src/lib/gpu/` — Renderer & shaders
- **Belongs here:** `CityRenderer`, three.js `Scene`/meshes/lights/buffers, one `InstancedMesh` per kind, TSL shader nodes. Reads data from `sim/` and draws it.
- **Must NOT go here:** simulation truth/state, `tick`/`toJSON`/collision logic, GPU-to-CPU readback, Svelte/UI code, CodeMirror, `lil-gui`, `Stats`, or imports from `preview/` or `experiments/`.

### `src/lib/index.ts` — Public library entry point
- **Belongs here:** clean re-exports of the public classes, functions, and types of `city-core`.
- **Must NOT go here:** implementation logic, side effects, or preview-only helpers.

### `preview/` — Preview & playground app
- **Belongs here:** the SvelteKit preview routes (`+layout.svelte`, `+page.svelte`, `lab/<name>/`), playground editor & script runner (`playground.ts`, `default-script.txt`), `app.html`, `app.d.ts`, `OrbitControls`, `Stats`, and `lil-gui` wiring. Imports the library strictly through `#lib` (`src/lib/index.ts`).
- **Must NOT go here:** reusable core simulation or rendering logic (move it to `src/lib/`), or imports from `experiments/`.

### `static/` — Static preview assets
- **Belongs here:** static files served directly by SvelteKit for the preview app (such as `favicon.svg`).
- **Must NOT go here:** library code, runtime simulation data, or assets imported by `src/lib/`.

### `experiments/` — Local sandbox (git-ignored)
- **Belongs here:** quick-and-dirty prototypes for new modules (`experiments/<name>/`), run with `bunx vite experiments/<name>`.
- **Must NOT go here:** anything imported by `src/` or `preview/`, or anything expected to be committed.

### `docs/` — Documentation
- **Belongs here:** `syntax.md`, `structure.md`, `index.html` (verified `city-reference` functions), and `reference.html` (candidates).
- **Must NOT go here:** executable source code imported by the library or preview app.

## Dependencies (`package.json`)

- **`dependencies`** holds only what `city-core` itself needs at runtime (`three`).
- **`devDependencies`** holds everything needed only for the preview app and tooling (Svelte, SvelteKit, Vite, CodeMirror, TypeScript, Biome, `@types/three`).

## Automated enforcement

- `biome.json` enforces that `src/lib/` cannot import from `preview/` or `experiments/`, that `preview/` cannot import from `experiments/`, and that `src/lib/sim/` stays free of `gpu/`, disallowed `three` imports, browser globals, and `Math.random()`.
- `tsconfig.json` enforces strict TypeScript (`strict`, `noImplicitOverride`, `noFallthroughCasesInSwitch`) across both `src/` and `preview/`.
