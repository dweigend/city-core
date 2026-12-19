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
│   ├── lab/space/    Space labs, editable scripts and shared perspective viewer
│   ├── lab/city-flow/ Automatic streets, bridges, blocks and local edits
│   ├── lab/city-ports/ CPU stepped building massing and derived docking ports
│   ├── lab/skyways/      Composable Skyways patterns, SAT clearance, and live A8 loads
│   ├── lab/skyways-live/ Coordinate-free closed-loop host demo driving live Skyways loads
│   ├── lab/style-spectrum/  Editable Spectrum presets, shapes and live chroma
│   ├── lab/envelope/     Declarative Envelope grammars, 5 base volumes, and 5-slot recipes
│   ├── app.html      HTML shell for the preview app
│   └── app.d.ts      SvelteKit app types
├── static/           Static files served only by the preview app (e.g. favicon.svg)
├── experiments/      Local, git-ignored scratch space for new modules
└── docs/             Architecture, public syntax, structure and reference lists
```

## Folder rules

### `src/lib/sim/` — Headless simulations
- **Belongs here:** domain classes (`CityScene` in `city-scene.ts`, `CityNode` in `city-node.ts`, `Terrain` in `terrain/terrain.ts`, `Grid` in `grid/city-grid.ts`, `Space` in `space/space.ts`, `Paths` in `paths/paths.ts` and `City` in `city/city.ts`), neutral cross-layer port and link contracts (`ports.ts`), JSON boundary validation (`node-json.ts`), pure simulation functions, input validation (`value-validation.ts`), deterministic seeded random/hashing (`seeded-random.ts`), plain data structures and typed arrays.
- **Must NOT go here:** `Object3D`, meshes, renderers, lights, cameras, TSL, `three/addons/*`, `three/webgpu`, `three/tsl`, browser globals (`window`, `document`, `navigator`, `requestAnimationFrame`), `Math.random()`, Svelte files, or imports from `src/lib/gpu/`, `preview/`, or `experiments/`.
- **Allowed three.js imports (B2):** `three/src/math`, `extras/curves`, `Curve.computeFrenetFrames`, `ShapeUtils`, `Earcut`.
- **`terrain/`** owns `Terrain`, its validated inputs and immutable surface snapshots. `terrain-field.ts` combines the plateau in `massif-uplift.ts`, the winding valley frame in `valley-course.ts`, the banks in `valley-profile.ts` and two orders of side valleys in `drainage-network.ts`. `river-channel.ts` carves the active guide from `water-sine-meander.ts`. `terrain-raster.ts` samples the same constant-time world field for finite queries and streamed pages. `terrain-surface.ts` matches the rendered triangles for `heightAt`, `gradeAt`, `waterAt` and `shoreAt`. `waterline.ts` samples signed ground clearance and traces the zero contour on the same triangles. Siblings resolve terrain through `findSceneTerrain(node)`.
- **`grid/`** owns square, equilateral triangle, regular hexagon, Cartesian, staggered bands, sinusoidal contour, concentric polar, flexible `'quad'` districts (`organic`, `relaxSteps`), Voronoi and polygon districts. The clipped districts supply fitted stops before flexible districts generate their cells. Lattices, warped charts, polar rings, Voronoi cells and authored parcels share the same tile clipper.
  - `rectangular-pattern.ts` supplies square and Cartesian tiles to `lattice-clipping.ts`. `organic-blocks.ts` builds the relaxed blocks used by `quad-pattern.ts` and `organic-polygons.ts`. Each pattern owns its cell addresses. `block-boundary.ts` pairs real contacts into coarse edges and split points for flexible blocks. Two flexible neighbors share one subdivision at the finer spacing.
  - `region-boundary.ts` retains source edges when splitting borders. `border-fitting.ts` fits clipped tiles to the outline. `border-chain.ts` aligns their contacts and stitches the final union after flexible districts are filled. `vertex-snap.ts` validates all incident faces together for a pooled midpoint or a one-sided contraction. `cell-frame.ts` partitions genuine reentrant cuts before fitting and derives frames from the final rings. `constrained-triangulation.ts` restores collinear stops before `triangle-refinement.ts` grades the interior. `mesh-boundary.ts` checks exposed edges and T-junctions before `district-mesh.ts` publishes a snapshot with its key-to-index map.
  - Triangle size measures edge length, hex size measures center spacing in meters, and Cartesian adds an independent rotated Z spacing (`cellDepth`, defaulting to `cellSize`). Bands stagger both rotated axes over a 3-band 0.7 / 1.3 / 1.0 cycle with a one-step phase shift; contour warps a square chart by `1.2 * sin(u / 7)` into straight-edged parallelograms; polar arranges concentric rings (`sectors` in `[3, 64]`) around `origin` with inner triangles to `1.5 * cellSize` and outer ring-sector quads. Voronoi uses `cellSize` as target site spacing, `organic` for seeded jitter and `relaxSteps` for Lloyd iterations inside the visible district.
  - The `'polygons'` pattern generates organic parcels by default (`cellSize` 10 m, `organic` 0.75, `relaxSteps` 4). It relaxes blocks with pinned borders and splits selected interior junctions into short links before stitching. The optional `polygons` array overrides generation with simple rings, including concave ones, with disjoint interiors. Uncovered areas stay empty. Long sides receive stops wherever neighboring parcels meet them.
  - Spatial queries use full rings, including collinear stops and authored concavities. Each cell has a separate four-point XYZ frame for bilinear sampling. Triangles repeat the third corner, convex quads use their true corners and other polygons use a longest-edge-aligned bounding rectangle that can extend outside the ring.
  - The root `Grid` caches the planar `GridMesh` for its district tree. `terrain-adapt.ts` derives a second snapshot on demand from the base mesh and the sibling Terrain surface. `adapt-layout.ts` owns the cached neighborhoods and probes for shore morphing and grade snapping. `terrain-trace.ts` splits edges at raster triangle boundaries for snapping and rendering. `adapted-mesh.ts` packs the snapped vertices into a mesh, reframes only the cells that touch a moved vertex, flags those vertices in `vertexMoved` and samples elevation last. `shore-clip.ts` drops cells that are underwater at their ring center or at half or more of their ring vertices and compacts the rest with rebuilt twins for `adapt.shore: 'clip'`. Only authored inputs and node metadata are serialized.
  - `cell-lookup.ts` owns `locateCell(mesh, x, z)`, the uniform bucket index behind `grid.cellAt(x, z)`. It is built on the first lookup of a planar topology and kept in a `WeakMap`. `edge-classes.ts` owns `meshEdgeClasses(mesh)` and the four `EDGE_CLASS_*` values (border, seam, interior, adapted) shared by the renderer and `/lab/grid`. `classifyEdges(mesh)` also gives each half-edge its owning cell and its original role before adaptation. `grid/index.ts` collects the grid API for the public entry point.
- **[`space/`](../src/lib/sim/space/README.md)** owns 3D cells, district seams and portal queries over the current Grid. The root owns the optional ceiling profile. `space-zones.ts` filters whole cells after generation and shares the Grid's prefilter XZ bounds in the packed snapshot. Its README covers the metric inputs, three runnable examples, invariants and module map.
- **[`paths/`](../src/lib/sim/paths/README.md)** owns automatic pedestrian connections on the active Grid. `path-plan.ts` caches dry topology, routed demand, design, scoped width edits and derived dry ground ports (`street-ports.ts`). `dry-streets.ts` joins dry edges to the Terrain waterline. `crossings.ts` selects surveyed spans and shortcuts. `demand.ts` routes tributaries, `superblocks.ts` closes lanes on the planar dual and `reservations.ts` supplies setbacks.
- **`city/`** reads sibling Paths and optional Space. `city-snapshot.ts` retains the original residential routes, automatic squares, optional CPU massing and local revisions. `blocks.ts` and `block-inset.ts` fit convex pieces into reserved frontages. `block-survey.ts` checks dry terrain and samples roof limits without editing Space. When `City.massing` is set, `massing.ts` derives deterministic stepped `CityUnit` tiers seeded by `${block.key}#${pieceIndex}` and `unit-ports.ts` derives dry outward facade, terrace, roof and core ports.
- **`skyways/`** sits above City and Paths without creating a cycle (A1). `skyways.ts` owns the composable root/child `Skyways` tree with sibling-order priority; `skyway-options.ts` and `skyway-validate.ts` validate and serialize metric defaults, pattern rules, `requests` and `loads` (A3); `skyway-plan.ts` defines the three pure CPU primitives (`SkywayRun`, `SkywayPad`, `SkywayPatch`), core markers and `SkywayCache` (isolating `loads` from geometry); `skyway-dispatch.ts` resolves upstream snapshots and dispatches all five patterns; `skyway-topology.ts` emits coordinate-free `UnitRef[]` and `GroundLink[]` via `walking-distance.ts`; `clearance.ts` and `clearance-geometry.ts` consolidate SAT prism-vs-tier, water, terrain, street-headroom (`>= 2.6 m`) and Space ceiling checks; `reservations.ts` and `audit.ts` own shared port/envelope reservations and `auditSkywayPlan`; `chord.ts` (T1 `CubicBezierCurve3`/`CatmullRomCurve3`), `patch.ts` (T1 `QuadraticBezierCurve3`) and `adapter.ts` (A9 local-frame transition) serve the five patterns: `pattern-requests.ts`, `pattern-tags.ts` + `sky-deck.ts`, `pattern-gallery.ts` + `gallery-bridges.ts`, `pattern-spine.ts` + `spine-{corridor,profile,shortcuts}.ts`, and `pattern-spiral.ts` + `spiral-{loop,route,offramps}.ts`.
- **`envelope/`** owns the headless declarative `Envelope` grammar node and orthogonal 5-slot `RecipeLibrary`. `envelope-volume.ts`, `volume-primitives.ts`, `volume-profile.ts`, and `ring-mitre.ts` normalize boxes, rings, stepped tiers, prisms, cylinders, pyramids, and spheres into CCW vertical profile stations with simple-ring validation, non-inverting core insets, and mitred horizontal layer offsets. `scope-frame.ts`, `envelope-scope.ts`, `envelope-scope-roots.ts`, `envelope-scope-slice.ts`, `envelope-datum.ts`, `split-axis.ts` (T4 from `city-reference`), `divide-bays.ts` (T4 from `city-reference`), and `envelope-relief-math.ts` derive right-handed local `(u, v, w)` trapezoid scopes and relief corners. `grammar-{rules,part,when-validate,validate,eval,repeat,pack,derive}.ts` deep-freeze, validate, and eagerly evaluate JSON-AST rules (`split`, `repeat`, `pick`, `stack`, `use`, `part`) with closed-vocabulary `when` guards and unique A6 keys. `recipe-{types,library,resolve,palettes,rules-typology,rules-gallery,rules-construction,rules-detail,rules-layers,catalog}.ts` compose `typology × construction × detail × layer × palette` freely with zero forbidden combinations. `envelope/index.ts` collects the public API.
- **`spectrum/`** resolves Style Spectrum presets and coordinates into Envelope rules. It prepares seeded cell contexts, fits relief to neighboring faces and writes indexed geometry with packed tone and cell attributes into caller-owned buffers.

### `src/lib/gpu/` — Renderer & shaders
- `terrain-tiles.ts` shares ground and water materials between the finite raster and the camera window. `terrain-window.ts` maps vertex addresses, derives smooth normals from neighboring heights and fades the horizon. `terrain-material.ts` owns northwest relief lighting, elevation and slope colors, depth tint and 25 m / 5 m contours. `terrain-horizon.ts` owns the fixed array layers and the camera-driven upload queue for `new CityRenderer({ canvas, horizon })`.
- `grid-overlay.ts` batches the edges of all root grids in one `LineSegments` draw and rebuilds only the half that changed. `grid-edges.ts` traces the edges across the terrain lattice into static X/Z positions with an `edgeClass`, `parcel` flag and `edgeLength` per vertex, once per set of planar root snapshots, terrain size and lattice pitch. `grid-drape.ts` reads ground and water under each vertex from the terrain's RG32F height texture on the same triangle split as the terrain draw; both layouts share the terrain texture. Streaming resolves the signed world tile to the same array layer as `terrain-horizon.ts`. `grid-material.ts` lifts the lines toward the eye by a view-scaled clearance, fades parcel-scale lines with distance and submerged segments with depth. `grid-style.ts` holds the live `renderer.gridStyle` settings (`visible`, `opacity`, `borderOpacity`, `seamOpacity`, `interiorOpacity`, `adaptedOpacity`) and a renderer-local ink palette per edge class. Visibility gates the draw. Opacities are uniforms. Elevations never enter the line buffers, so a terrain change that keeps the mesh uploads nothing for the grid.
- `space-overlay.ts` batches the direct `Space` children into three cell draws. Cell buffers follow `space.complex` snapshots. `space-geometry.ts` merges complexes into an indexed lattice (ink per face role, copper seams), volumes (limestone or slate by district, sandstone when cut, umber when buried), and seam portals (one teal side per seam twin). Earcut triangulates concave faces.
- `ceiling-contours.ts` adds an optional TSL surface draw per root over the Grid's XZ bounds. The surface samples the confirmed ceiling or that root's live preview, with both section planes applied. `space-style.ts` owns the draw switches, volume opacity, section uniforms, and validated renderer-local preview.
- `flow-overlay.ts` binds Paths and City snapshots from `flow-view.ts`. `paving.ts` orders the cell, street, junction, ribbon and cutout records. `ribbon-selection.ts`, `ribbon-runs.ts`, `ribbon-hubs.ts` and `ramp-walks.ts` fit the painted walks. `paving-mask.ts` resolves a multisampled render target on structural changes. `paving-material.ts` samples it in world XZ in the existing finite, streaming and flat ground passes.
- `triangle-batch.ts` packs replaceable vertex ranges for the mask, `bridge-solids.ts`, `block-solids.ts`, `unit-solids.ts` (CPU massing tiers and optional directional port plates) and `skyway-solids.ts`. Consecutive local edits replace the affected records. Missed revisions refresh the drawing. `flow-style.ts` owns the live uniforms and switches (`pathsStyle`, `cityStyle` including `ports`). `renderer-options.ts` defines the renderer options, defaults and frame statistics.
- `skyway-overlay.ts` packs all `Skyways` layers into replaceable per-child slots on `TriangleBatch` (rebuilding only changed children), keeps `LinkLoad` values in a live TSL `uniformArray` (zero vertex buffer uploads on load edits) and manages core-ring and port draws. `skyway-solids.ts` emits `SkywayRun`, `SkywayPad`, `SkywayPatch` and `SkywayCoreMarker` geometry; `skyway-material.ts` owns the live TSL shading (`material`, `grade`, `load`, `layer`, `opacity`, `sectionY`); `skyway-style.ts` owns `renderer.skywaysStyle`.
- `envelope-spectrum.ts` owns one reusable indexed mesh per Envelope with Spectrum leaves. Layout and seed changes refresh cell contexts, pose edits rewrite active buffer prefixes and chroma updates a TSL uniform. Discrete parts share the same overlay.
- `envelope-overlay.ts` traverses `CityScene` for `Envelope` nodes and renders instanced trapezoid panels (including curved station tessellation on unsplit curved profiles and translucent panel passes in `envelope-view-geometry.ts`), instanced 9-slice framed openings (`envelope-opening.ts`, `envelope-opening-unit.ts`), merged opaque and translucent `box`/`band` relief solids with crisp fold edges (`envelope-relief.ts`), floor-sampled inset massing (`envelope-mass-geometry.ts`), and optional scope wireframes/axes (`envelope-view-parts.ts`). `envelope-style.ts`, `envelope-material.ts`, and `envelope-pattern.ts` own `renderer.envelopeStyle` (atomic live `uniformArray` palettes with slot recycling, metric TSL patterns, and zero-rebuild visibility switches).
- `renderer-stage.ts` builds the backend, canvas mount, scene, lighting and fallback ground for `city-renderer.ts`.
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

The City Flow lab at `/lab/city-flow` runs the editable `city-flow-script.txt` with `city-core` and the virtual `city-flow-viewer` binding. `city-districts.ts` builds the district tree. The viewer owns its perspective orbit, overview and river views, frame loop and disposal. `city-flow-controls.ts` and `city-flow-edits.ts` bind the viewport settings, local edits and metrics.

The City Massing & Ports lab at `/lab/city-ports` runs the editable `city-ports-script.txt` with `city-ports-viewer` and `city-districts.ts` to verify opt-in `City.massing` tiers, derived facade/terrace/roof/core ports, `Paths` ground street ports and the live `cityStyle.ports` draw switch.

The Skyways Core lab at `/lab/skyways` runs the editable `skyways-script.txt` with `skyways-viewer` (`skyways-viewer.ts`, `skyways-controls.ts`, `skyways-requests.ts`) to verify composable root/child `Skyways` across all five patterns (`gallery`, `spine`, `spiral`, `tags`, `requests`), sibling-order reservations, SAT clearance auditing, internal core markers, and live A8 `skywaysStyle` uniforms and `LinkLoad` updates.

The Skyways Live lab at `/lab/skyways-live` runs the editable `skyways-live-script.txt` with `skyways-live-viewer` (`live-viewer.ts`, `live-controls.ts`, `live-sim.ts`, `live-graph.ts`) to exercise the coordinate-free `city-library` boundary strictly inside `preview/` (zero `city-library` imports in `src/lib/`): it consumes only `skyways.topology` and `skyways.reports`, routes deterministic shortest-path trips, evolves `LinkRequest[]` on a structural cadence, and streams live `LinkLoad[]` updates every tick without rebuilding skyway vertex buffers (A8).

The Envelope lab at `/lab/envelope` runs the editable `envelope-script.txt` directly on `createCityTemplate()` from `city-template` (no custom viewer): it exercises `Envelope`, `defaultRecipes`, `resolveRecipe`, and `renderer.envelopeStyle` across all 5 base volumes (`cube`, `pentagon`, `cylinder`, `pyramid`, `sphere`) and 5 orthogonal grammar slots (`typology`, `construction`, `detail`, `layer`, `palette`) with live A8 palette updates.

The Grid lab at `/lab/grid` binds `grid-lab-viewer` for its editable `grid-lab-script.txt`. The script owns the CityScene and context-sensitive `lil-gui` controls for both districts. Each district supports all ten implemented planar patterns (`square`, `quad`, `triangle`, `hex`, `voronoi`, `polygons`, `cartesian`, `bands`, `contour`, `polar`) with per-pattern options (`cellSize`, `cellDepth`, `rotation`, `sectors`, `origin`, `organic`, `relaxSteps`). The **Reroll** button calls `grid.reroll()` for `quad`, `voronoi` and generated `polygons`. It is separate from `GridOptions`. The viewer mounts into the shell’s `#viewport` and owns its orthographic camera, picking, mesh diagnostics and WebGPU layers. Earcut triangulates the full cell rings when structural edits replace the drawing. Borders and seams come from the shared `meshEdgeClasses(mesh)` table and draw as instanced strips; every other edge draws as a thin line. Hover and selection update TSL uniforms. The exported disposer releases the viewer before each rerun.

The Space labs share `createSpaceLab(scene, { title, editCeiling })` from the virtual `space-lab-viewer` module. The viewer owns the renderer, perspective orbit, measurements and teardown. `space-lab-controls.ts` binds the metrics, Space roots and live Space style to the viewport panel. `space-ground-controls.ts` binds Grid patterns, Terrain clipping and sea level.

At `/lab/space/simple`, `space-simple-script.txt` starts with a single Space and includes a commented terrain and basement example. At `/lab/space`, `space-lab-script.txt` joins `voronoi3d` and `bcc` zones over two Grid districts and enables the ceiling editor. `ceiling-controls.ts` manages the selected root's ceiling drafts and commits, `ceiling-panel.ts` binds the viewport controls, and `ceiling-pins.ts` draws draggable pins and handles pointer capture.

The Terrain lab offers **Horizon (m)**, **Fly forward** and **Jump +2 km** in the Flight folder. The route `/lab/terrain` binds `terrain-lab-viewer` for its editable `terrain-lab-script.txt`. The script creates a `CityScene`, `Terrain`, and `CityRenderer` directly from `'city-core'`, exposing `lil-gui` controls for seed/reroll, generative terrain options (`size`, `spacing`, `relief`, `terraces`, `roughness`, `runoff`, `sinuosity`, `riverPattern`, `mobility`, `sea`), two stitched grid districts, the scene clock and live `cityRenderer.terrainStyle` uniforms (`contours`, `wireframe`). The Grid folder holds **Show grid**, **Adapt terrain** (`height`, `none`), **Shore** (`none`, `morph`, `clip`), **Snap slopes** and **Max grade**, which replace the root's `adapt` settings. Its **Grid style** subfolder binds **Opacity**, **Borders**, **Seams**, **Interior** and **Adapted** directly to `cityRenderer.gridStyle`, so dragging changes uniforms only. `terrain-lab-grid-metrics.ts` adds the read-only **Cells**, **Edges** and **Adapt (ms)** readouts. The viewer polls the grid's mesh before each render and measures the first read of a new snapshot: the adaptation, plus the district compile after a reseed. **Show grid** only changes `gridStyle.visible`, so hidden grids retain their scene seed. The exported disposer releases the WebGPU renderer, OrbitControls, and panels before each rerun.

### `static/` — Static preview assets
- **Belongs here:** static files served directly by SvelteKit for the preview app (such as `favicon.svg`).
- **Must NOT go here:** library code, runtime simulation data, or assets imported by `src/lib/`.

### `experiments/` — Local sandbox (git-ignored)
- **Belongs here:** quick-and-dirty prototypes for new modules (`experiments/<name>/`), run with `bunx vite experiments/<name>`. Each experiment imports its shared shell from `../../preview/playground-shell.ts` and passes its editable script and any extra module bindings at mount time.
- **Must NOT go here:** anything imported by `src/` or `preview/`, or anything expected to be committed.

### `docs/` — Documentation
- **Belongs here:** `coding-standards.md`, `code-template.md`, `syntax.md`, `structure.md`, `grid.md`, `terrain-principles.md`, `skyways-plan.md`, `index.html` (verified `city-reference` functions), and `reference.html` (candidates).
- **Must NOT go here:** executable source code imported by the library or preview app.

## Dependencies (`package.json`)

- **`dependencies`** holds only what `city-core` itself needs at runtime (`three`).
- **`devDependencies`** holds everything needed only for the preview app and tooling (Svelte, SvelteKit, Vite, CodeMirror, TypeScript, Biome, `@types/three`).

### Local source consumers

Import from the bare `city-core` root in Bun or a TypeScript-aware Vite app.
Install dependencies in the sibling `city-core` checkout with `bun install`,
then declare `"city-core": "link:../city-core"` and run `bun install` in the
consumer. Directory copies via `file:` are outside the supported local setup.
Bun 1.4.4 copied preview tooling into the consumer and included ignored files
in directory snapshots, which can go stale.

Declare matching `three` and `@types/three` versions (`0.187`) in the consumer.
In Vite, set `resolve.dedupe` to `['three']` to share one Three.js runtime.

Type-check the linked source with `strict: true`, `noEmit: true`,
`allowImportingTsExtensions: true`, `moduleResolution: "Bundler"`, and DOM
libraries (`DOM` and `DOM.Iterable`). The source currently does not support
`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
`noPropertyAccessFromIndexSignature`, `erasableSyntaxOnly`, or
`noImplicitReturns`. Leave these options disabled.

## Automated enforcement

- `biome.json` enforces that `src/lib/` cannot import Svelte, CodeMirror, `preview/`, or `experiments/`; `preview/` cannot import `experiments/`; `src/lib/gpu/` uses `three/webgpu` & `three/tsl` (not `'three'`, `three/addons/generators/**`, `lil-gui`, or `stats.js`); and `src/lib/sim/` stays free of `gpu/`, `three`, `three/webgpu`, `three/tsl`, `three/addons/**`, `three/src/core/**`, browser globals, and `Math.random()`. Finer B2/B4 checks (such as other `three/src/*` subpaths or `SimplexNoise`) are verified during code review.
- `tsconfig.json` enforces strict TypeScript (`strict`, `noImplicitOverride`, `noFallthroughCasesInSwitch`) across both `src/` and `preview/`.
