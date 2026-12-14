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
│   ├── +page.svelte  Main playground demo
│   ├── playground-shell.ts    Shared split-view TypeScript editor and WebGPU viewport
│   ├── playground-shell.css   Shared playground styles
│   ├── viewport-template.ts   Renderer start, camera, controls, GUI, frame loop and one-time teardown for viewers
│   ├── code-editor.ts         CodeMirror TypeScript editor
│   ├── script-imports.ts      TypeScript transpiler and per-run virtual module bindings
│   ├── script-runner.ts       Script runner and cleanup queue
│   ├── default-scene-script.txt Default playground script
│   ├── lab/grid/     Grid verification page, editable script and WebGPU inspection viewer
│   ├── lab/terrain/  Terrain verification page, editable script, WebGPU viewer and grid readouts
│   ├── lab/space/    Space verification page, editable script and perspective WebGPU viewer
│   ├── app.html      HTML shell for the preview app
│   └── app.d.ts      SvelteKit app types
├── static/           Static files served only by the preview app (e.g. favicon.svg)
├── experiments/      Local, git-ignored scratch space for new modules
└── docs/             Architecture, public syntax, structure and reference lists
```

## Folder rules

### `src/lib/sim/` — Headless simulations
- **Belongs here:** domain classes (`CityScene` in `city-scene.ts`, `CityNode` in `city-node.ts`, `Terrain` in `terrain/terrain.ts`, `Grid` in `grid/city-grid.ts`, `Space` in `space/space.ts`, later `House`, ...), JSON boundary validation (`node-json.ts`), pure simulation functions, input validation (`value-validation.ts`), deterministic seeded random/hashing (`seeded-random.ts`), plain data structures and typed arrays.
- **Must NOT go here:** `Object3D`, meshes, renderers, lights, cameras, TSL, `three/addons/*`, `three/webgpu`, `three/tsl`, browser globals (`window`, `document`, `navigator`, `requestAnimationFrame`), `Math.random()`, Svelte files, or imports from `src/lib/gpu/`, `preview/`, or `experiments/`.
- **Allowed three.js imports (B2):** `three/src/math`, `extras/curves`, `Curve.computeFrenetFrames`, `ShapeUtils`, `Earcut`.
- **`terrain/`** owns `Terrain`, its validated inputs and immutable surface snapshots. `terrain-field.ts` combines the plateau in `massif-uplift.ts`, the winding valley frame in `valley-course.ts`, the banks in `valley-profile.ts` and two orders of side valleys in `drainage-network.ts`. `river-channel.ts` carves the active guide from `water-sine-meander.ts`. `terrain-raster.ts` samples the same constant-time world field for finite queries and streamed pages. `terrain-surface.ts` matches the rendered triangles for `heightAt`, `gradeAt`, `waterAt` and `shoreAt`. Siblings resolve terrain through `findSceneTerrain(node)`.
- **`grid/`** owns square, equilateral triangle, regular hexagon, Cartesian, staggered bands, sinusoidal contour, concentric polar, flexible `'quad'` districts (`organic`, `relaxSteps`), Voronoi and polygon districts. The clipped districts supply fitted stops before flexible districts generate their cells. Lattices, warped charts, polar rings, Voronoi cells and authored parcels share the same tile clipper.
  - `rectangular-pattern.ts` supplies square and Cartesian tiles to `lattice-clipping.ts`. `organic-blocks.ts` builds the relaxed blocks used by `quad-pattern.ts` and `organic-polygons.ts`. Each pattern owns its cell addresses. `block-boundary.ts` pairs real contacts into coarse edges and split points for flexible blocks. Two flexible neighbors share one subdivision at the finer spacing.
  - `region-boundary.ts` retains source edges when splitting borders. `border-fitting.ts` fits clipped tiles to the outline. `border-chain.ts` aligns their contacts and stitches the final union after flexible districts are filled. `vertex-snap.ts` validates all incident faces together for a pooled midpoint or a one-sided contraction. `cell-frame.ts` partitions genuine reentrant cuts before fitting and derives frames from the final rings. `constrained-triangulation.ts` restores collinear stops before `triangle-refinement.ts` grades the interior. `mesh-boundary.ts` checks exposed edges and T-junctions before `district-mesh.ts` publishes a snapshot with its key-to-index map.
  - Triangle size measures edge length, hex size measures center spacing in meters, and Cartesian adds an independent rotated Z spacing (`cellDepth`, defaulting to `cellSize`). Bands stagger both rotated axes over a 3-band 0.7 / 1.3 / 1.0 cycle with a one-step phase shift; contour warps a square chart by `1.2 * sin(u / 7)` into straight-edged parallelograms; polar arranges concentric rings (`sectors` in `[3, 64]`) around `origin` with inner triangles to `1.5 * cellSize` and outer ring-sector quads. Voronoi uses `cellSize` as target site spacing, `organic` for seeded jitter and `relaxSteps` for Lloyd iterations inside the visible district.
  - The `'polygons'` pattern generates organic parcels by default (`cellSize` 10 m, `organic` 0.75, `relaxSteps` 4). It relaxes blocks with pinned borders and splits selected interior junctions into short links before stitching. The optional `polygons` array overrides generation with simple rings, including concave ones, with disjoint interiors. Uncovered areas stay empty. Long sides receive stops wherever neighboring parcels meet them.
  - Spatial queries use full rings, including collinear stops and authored concavities. Each cell has a separate four-point XYZ frame for bilinear sampling. Triangles repeat the third corner, convex quads use their true corners and other polygons use a longest-edge-aligned bounding rectangle that can extend outside the ring.
  - The root `Grid` caches the planar `GridMesh` for its district tree. `terrain-adapt.ts` derives a second snapshot on demand from the base mesh and the sibling Terrain surface. `adapt-layout.ts` owns the cached neighborhoods and probes for shore morphing and grade snapping. `terrain-trace.ts` splits edges at raster triangle boundaries for snapping and rendering. `adapted-mesh.ts` packs the snapped vertices into a mesh, reframes only the cells that touch a moved vertex, flags those vertices in `vertexMoved` and samples elevation last. `shore-clip.ts` drops cells that are underwater at their ring center or at half or more of their ring vertices and compacts the rest with rebuilt twins for `adapt.shore: 'clip'`. Only authored inputs and node metadata are serialized.
  - `cell-lookup.ts` owns `locateCell(mesh, x, z)`, the uniform bucket index behind `grid.cellAt(x, z)`. It is built on the first lookup of a planar topology and kept in a `WeakMap`. `edge-classes.ts` owns `meshEdgeClasses(mesh)` and the four `EDGE_CLASS_*` values (border, seam, interior, adapted) shared by the renderer and `/lab/grid`. `grid/index.ts` collects the grid API for the public entry point.
- **`space/`** holds the Space simulation. `space.ts` owns the root's lazy snapshot from its sibling Grid mesh and seed, `space-options.ts` resolves metric inputs, and `space-zones.ts` binds zones to Grid districts. `stack-cells.ts` extrudes Grid rings. `power-sites.ts` places weighted lattice sites, `site-morph.ts` fades volumetric seams and reflects sites at exposed boundaries, and `power-cells.ts` relaxes the global diagram using `power-neighbors.ts` and `polyhedron.ts`. `floor-slices.ts` slices at shared world-Y datums and samples the ground. `polyhedron-metrics.ts` measures cells and faces, `space-packing.ts` links and packs them, `space-complex.ts` defines and validates the snapshot, and `space-queries.ts` answers `cellAt`, `cell` and `neighbors`.

### `src/lib/gpu/` — Renderer & shaders
- `terrain-tiles.ts` shares ground and water materials between the finite raster and the camera window. `terrain-window.ts` maps vertex addresses, derives smooth normals from neighboring heights and fades the horizon. `terrain-material.ts` owns northwest relief lighting, elevation and slope colors, depth tint and 25 m / 5 m contours. `terrain-horizon.ts` owns the fixed array layers and the camera-driven upload queue for `new CityRenderer({ canvas, horizon })`.
- `grid-overlay.ts` batches the edges of all root grids in one `LineSegments` draw and rebuilds only the half that changed. `grid-edges.ts` traces the edges across the terrain lattice into static X/Z positions with an `edgeClass`, `parcel` flag and `edgeLength` per vertex, once per set of planar root snapshots, terrain size and lattice pitch. `grid-drape.ts` reads ground and water under each vertex from the terrain's RG32F height texture on the same triangle split as the terrain draw; both layouts share the terrain texture. Streaming resolves the signed world tile to the same array layer as `terrain-horizon.ts`. `grid-material.ts` lifts the lines toward the eye by a view-scaled clearance, fades parcel-scale lines with distance and submerged segments with depth. `grid-style.ts` holds the live `renderer.gridStyle` settings (`visible`, `opacity`, `borderOpacity`, `seamOpacity`, `interiorOpacity`, `adaptedOpacity`) and a renderer-local ink palette per edge class. Visibility gates the draw. Opacities are uniforms. Elevations never enter the line buffers, so a terrain change that keeps the mesh uploads nothing for the grid.
- `space-overlay.ts` draws the direct `Space` children of a scene in three draws and rebuilds buffers only when a `space.complex` reference changes. `space-geometry.ts` merges all complexes into an indexed lattice (`LineSegments`, ink per face role, copper seams), volumes (boundary faces with flat normals, colored limestone or slate by district, sandstone when cut, umber when buried) and seam portals (one teal side per seam twin); Earcut triangulates concave faces. `space-style.ts` holds `renderer.spaceStyle`: `visible`, `lattice`, `volumes` and `seamPortals` gate the draws, `opacity` and the `sectionX`/`sectionY` planes with explicit active switches are uniforms.
- `renderer-stage.ts` builds the backend, canvas mount, scene, lighting and fallback ground for `city-renderer.ts`. `placeholder-blocks.ts` draws the instanced blocks that illustrate the clock of an empty scene.
- **Belongs here:** `CityRenderer`, three.js `Scene`/meshes/lights/buffers, one `InstancedMesh` per kind, TSL shader nodes. Reads data from `sim/` and draws it.
- **Must NOT go here:** simulation truth/state, `tick`/`toJSON`/collision logic, GPU-to-CPU readback, Svelte/UI code, CodeMirror, `lil-gui`, `Stats`, or imports from `preview/` or `experiments/`.

### `src/lib/index.ts` — Public library entry point
- **Belongs here:** clean re-exports of the public classes, functions, and types of `city-core`.
- **Must NOT go here:** implementation logic, side effects, or preview-only helpers.

### `preview/` — Preview & playground app
- **Belongs here:** the SvelteKit preview routes (`+layout.svelte`, `+page.svelte`, `lab/<name>/`), shared split-view shell (`playground-shell.ts`, `playground-shell.css`), CodeMirror editor (`code-editor.ts`), viewport template (`viewport-template.ts`), script compiler/runner and editable scene scripts (`script-imports.ts`, `script-runner.ts`, `default-scene-script.txt`), `app.html`, `app.d.ts`, `OrbitControls`, `Stats`, and `lil-gui` wiring. Imports the library strictly through `#lib` (`src/lib/index.ts`).
- **Must NOT go here:** reusable core simulation or rendering logic (move it to `src/lib/`), or imports from `experiments/`.

Every demo under `preview/` and `preview/lab/<name>/`, and every experiment under `experiments/<name>/`, must mount `preview/playground-shell.ts`. Above 820 CSS pixels the shell opens the CodeMirror TypeScript editor on the left and the live WebGPU viewport on the right. At 820 pixels and below the viewport fills the screen. The editor opens over it without resizing the canvas. The shell switches modes automatically when the window crosses this breakpoint. Bespoke HTML layouts, custom HUDs, and per-experiment UIs are prohibited. The shell mounts `#viewport` for `createCityTemplate()` from the `city-template` script module. This element hosts the canvas, stats, and `lil-gui` panel for each run. Define scene controls in the editable script using `lil-gui`. Custom viewers use `mountViewportPanels()` from `viewport-template.ts` for Stats and a GUI that starts collapsed and scrollable on mobile and opens on desktop. Call the returned `dispose()` on teardown to remove both panels and the breakpoint listener. The same module shares the viewer lifecycle: `startRenderer(renderer, release, isWebGPU?)` initializes a mounted `CityRenderer` or bare three.js renderer, returns the canvas host and releases the renderer when the start fails, a newer run removed the canvas or a required WebGPU backend is missing. `releaseOnce(release)` makes a teardown idempotent and drops its closure afterwards.

Editable scripts may import the virtual modules `'city-core'`, `'city-template'`, `'three'`, `'three/webgpu'`, `'three/tsl'`, `'three/addons/controls/OrbitControls.js'`, `'three/addons/libs/stats.module.js'`, and `'three/addons/libs/lil-gui.module.min.js'` (plus per-run `'city-frames'` prepended automatically for `requestAnimationFrame` cleanup), and must `export { dispose }` so re-runs tear down WebGPU and animation loops cleanly. Preview Svelte components use Svelte 5 runes (`runes: true` in `vite.config.ts`).

The Grid lab at `/lab/grid` binds `grid-lab-viewer` for its editable `grid-lab-script.txt`. The script owns the CityScene and context-sensitive `lil-gui` controls for both districts. Each district supports all ten implemented planar patterns (`square`, `quad`, `triangle`, `hex`, `voronoi`, `polygons`, `cartesian`, `bands`, `contour`, `polar`) with per-pattern options (`cellSize`, `cellDepth`, `rotation`, `sectors`, `origin`, `organic`, `relaxSteps`). The **Reroll** button calls `grid.reroll()` for `quad`, `voronoi` and generated `polygons`. It is separate from `GridOptions`. The viewer mounts into the shell’s `#viewport` and owns its orthographic camera, picking, mesh diagnostics and WebGPU layers. Earcut triangulates the full cell rings when structural edits replace the drawing. Borders and seams come from the shared `meshEdgeClasses(mesh)` table and draw as instanced strips; every other edge draws as a thin line. Hover and selection update TSL uniforms. The exported disposer releases the viewer before each rerun.

The Space lab at `/lab/space` binds `space-lab-viewer` for its editable `space-lab-script.txt`. The script builds a `CityScene` with a stitched two-district `Grid` and a root `Space` with a `voronoi3d` zone in the west and a `bcc` zone in the east, and a `CityRenderer` directly from `'city-core'`. Its `lil-gui` folders edit the root (`floorHeight`, `height`, `depth`, `sliceFloors`), each zone (`pattern`, `cellSize`, `height`, `depth`, `organic`, `weightSpread`, `relaxSteps`), the district grid patterns, an optional Terrain with shore clipping and its `sea`, and the live `cityRenderer.spaceStyle`. The viewer owns a damped perspective orbit and the read-only **Cells**, **Seam twins**, **Derive (ms)**, **Draw calls** and **Frame (ms)** readouts. It accepts the WebGL2 fallback.

The Terrain lab offers **Horizon (m)**, **Fly forward** and **Jump +2 km** in the Flight folder. The route `/lab/terrain` binds `terrain-lab-viewer` for its editable `terrain-lab-script.txt`. The script creates a `CityScene`, `Terrain`, and `CityRenderer` directly from `'city-core'`, exposing `lil-gui` controls for seed/reroll, generative terrain options (`size`, `spacing`, `relief`, `terraces`, `roughness`, `runoff`, `sinuosity`, `riverPattern`, `mobility`, `sea`), two stitched grid districts, the scene clock and live `cityRenderer.terrainStyle` uniforms (`contours`, `wireframe`). The Grid folder holds **Show grid**, **Adapt terrain** (`height`, `none`), **Shore** (`none`, `morph`, `clip`), **Snap slopes** and **Max grade**, which replace the root's `adapt` settings. Its **Grid style** subfolder binds **Opacity**, **Borders**, **Seams**, **Interior** and **Adapted** directly to `cityRenderer.gridStyle`, so dragging changes uniforms only. `terrain-lab-grid-metrics.ts` adds the read-only **Cells**, **Edges** and **Adapt (ms)** readouts. The viewer polls the grid's mesh before each render and measures the first read of a new snapshot: the adaptation, plus the district compile after a reseed. **Show grid** only changes `gridStyle.visible`, so hidden grids retain their scene seed. The exported disposer releases the WebGPU renderer, OrbitControls, and panels before each rerun.

### `static/` — Static preview assets
- **Belongs here:** static files served directly by SvelteKit for the preview app (such as `favicon.svg`).
- **Must NOT go here:** library code, runtime simulation data, or assets imported by `src/lib/`.

### `experiments/` — Local sandbox (git-ignored)
- **Belongs here:** quick-and-dirty prototypes for new modules (`experiments/<name>/`), run with `bunx vite experiments/<name>`. Each experiment imports its shared shell from `../../preview/playground-shell.ts` and passes its editable script and any extra module bindings at mount time.
- **Must NOT go here:** anything imported by `src/` or `preview/`, or anything expected to be committed.

### `docs/` — Documentation
- **Belongs here:** `coding-standards.md`, `code-template.md`, `syntax.md`, `structure.md`, `grid.md`, `terrain-principles.md`, `index.html` (verified `city-reference` functions), and `reference.html` (candidates).
- **Must NOT go here:** executable source code imported by the library or preview app.

## Dependencies (`package.json`)

- **`dependencies`** holds only what `city-core` itself needs at runtime (`three`).
- **`devDependencies`** holds everything needed only for the preview app and tooling (Svelte, SvelteKit, Vite, CodeMirror, TypeScript, Biome, `@types/three`).

## Automated enforcement

- `biome.json` enforces that `src/lib/` cannot import Svelte, CodeMirror, `preview/`, or `experiments/`; `preview/` cannot import `experiments/`; `src/lib/gpu/` uses `three/webgpu` & `three/tsl` (not `'three'`, `three/addons/generators/**`, `lil-gui`, or `stats.js`); and `src/lib/sim/` stays free of `gpu/`, `three`, `three/webgpu`, `three/tsl`, `three/addons/**`, `three/src/core/**`, browser globals, and `Math.random()`. Finer B2/B4 checks (such as other `three/src/*` subpaths or `SimplexNoise`) are verified during code review.
- `tsconfig.json` enforces strict TypeScript (`strict`, `noImplicitOverride`, `noFallthroughCasesInSwitch`) across both `src/` and `preview/`.
