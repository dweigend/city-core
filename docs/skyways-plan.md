# Multi-Level Skyways Architecture and Transfer History

The transfer is complete. See [Composable skyways](syntax.md#composable-skyways) for the public API, [`/demos/skyways_patterns`](../demos/skyways_patterns.ts) for the five patterns and [`/demos/skyways_live`](../demos/skyways_live.ts) for a host that routes trips. The table below records the checks at each transfer stage.

## Core Architectural Decisions

1. **Dedicated `Skyways` layer above `City` (A1 / A2):**
   - `Skyways` reads sibling `Paths`, `City`, and optional `Space` without creating a `Paths ↔ City` cycle.
   - `Paths` owns ground connections, landmasses, walking distances, and derived `'ground'` street flank ports.
   - `City` owns blocks plus opt-in CPU building massing (`CityUnit` tiers) and derived building ports (`door`, `deck`, `roof`, `core`).
   - `Skyways` owns elevated connections, transitions, shared port/envelope reservations, and reports.

2. **CPU Building Massing in `City` (D1 — Implemented in PR 0):**
   - Building massing moved from renderer-only placeholder (`cityStyle.blockHeight`) into opt-in CPU truth (`new City({ massing })`) seeded deterministically by `${block.key}#${pieceIndex}` (A6).
   - Neutral plain-data contracts (`Port`, `PortRef`, `UnitRef`, `GroundLink`, `Section`, `LinkRequest`, `LinkLoad`, `LinkReason`, `LinkReport`) live in `src/lib/sim/ports.ts` below `Paths`, `City`, and `Skyways`.
   - When a full `House` layer is added later, it can replace or refine `CityUnit` tiers while keeping the `Port` interface unchanged.

3. **Composable `Space`-style Nested Syntax (D2):**
   - One root `Skyways` node holds shared physical defaults (`maxGrade`, `headroom`, `maxOutdoorRise`, `width`).
   - Named child `Skyways` nodes (`skyways.add(galleries, shortcuts, spiral, live)`) each select one `pattern` (`'requests' | 'tags' | 'gallery' | 'spine' | 'spiral'`).
   - Sibling order determines priority. Editing child `n` preserves earlier children. Later children reuse their plans when their inputs and incoming reservations still match. The GPU updates the affected layer ranges (A8).
   - Child seeds derive from `hashSeed(parent.seed, 'Skyways', name)` (A6).

4. **Strict A5 / A7 / B2 Split & Three Geometry Primitives:**
   - **No ornament in core:** pure continuous architectural surfaces mirroring ground `paving-junctions.ts` — smooth cubic-Bézier runs with S-curve slopes (flat at docks), flared facade-hugging shoulders, and continuous 3D-sloped Y-junctions. No trees, pergolas, benches, arcade roofs, columns, trusses, or external zig-zag stair towers.
   - **Gentle slopes externally, steep verticality internally:** elevation differences within `maxGrade` (6–8 %) are absorbed smoothly along curved bridges; steeper changes resolve via internal building vertical cores (`'needs-core'`).
   - **Three pure CPU data primitives** emitted by `sim/skyways/` (using B2-allowed `CubicBezierCurve3`, `CatmullRomCurve3`, `MathUtils.smoothstep`, `Earcut`):
     - `SkywayRun`: sampled `Section[]` centerline + widths.
     - `SkywayPad`: rounded 2D polygon at elevation `y` (sky-deck lobes, landings).
     - `SkywayPatch`: 3D vertex grid `Vec3[][]` (sloped Y-junction shoulders, tangential highway-style ground off-ramps, facade dock flares).
   - **One GPU emitter** (`src/lib/gpu/skyway-solids.ts`) writing into `TriangleBatch` (T3), with `renderer.skywaysStyle` live uniforms (`visible`, `opacity`, `colorMode`, `sectionY`, `cores`, `ports`).

5. **Coordinate-Free `city-library` Boundary:**
   - `city-core` derives walking demand for street planning. The external trip simulation belongs to the host. The preview demonstrates this boundary without importing `city-library`.
   - `skyways.topology` exposes `{ units: UnitRef[], ground: GroundLink[] }` (using `Paths`'s `walking-distance.ts`).
   - Hosts write structural `LinkRequest[]` and live `LinkLoad[]`, then read `LinkReport[]` with `LinkReason` codes. Loads persist in JSON but stay outside the geometry cache. The renderer writes utilization to a TSL `uniformArray`.

6. **Simplification Gate Before Transfer (Stage 2 Rules):**
   - Consolidate all clearance checks into one SAT prism-vs-tier + water + terrain + street-headroom (`>= 2.6 m`) checker shared by routing, auditing, and patch sizing.
   - For `'spiral'` (PR 5): enforce `reachableSummitY` + internal vertical core for narrow spire tips, minimum walkway width `>= 1.5 m`, honest ground-support predicates, post-search centerline smoothing, tangential street-flank off-ramps, and `< 1.5 s` planning time.

## Completed Transfer Stages

| PR | Status | Scope | Verification |
|---|---|---|---|
| **PR 0** | **Done** (`feat/city-massing-ports`) | `sim/ports.ts`, `City` opt-in CPU `massing` + `unit-ports.ts`, `Paths` `street-ports.ts`, `gpu/unit-solids.ts` + `cityStyle.ports`, `/demos/city_ports`, `docs/syntax.md` | `bun run lint && bun run check`, headless B7 + port invariants, `/demos/city_ports` & `/demos/city_streets` WebGPU |
| **PR 1** | **Done** (`feat/skyways-core`) | `Skyways` root/child node, shared SAT `clearance.ts`, `reservations.ts`, `adapter.ts`, `chord.ts` (T1), `patch.ts`, `'requests'` pattern, `gpu/skyway-{overlay,solids,material,style}.ts`, `/demos/skyways_patterns` | Zero water/building/clash hits, A8 cadence checks (0 vertex buffer uploads on uniform/load edits), JSON roundtrip, AMD Vulkan WebGPU |
| **PR 2** | **Done** (`feat/skyways-tags`) | `'tags'` pattern (`pattern-tags.ts`, `sky-deck.ts`, generic `tagRule`, internal cores, rounded sky-deck `Pad`s) | Stacked vertical gap `>= 3` floors, 0 SAT hits, JSON roundtrip |
| **PR 3** | **Done** (`feat/skyways-gallery`) | `'gallery'` pattern (`pattern-gallery.ts`, facade-hugging perimeter ribbons + curved cross-street bridges) | 0 gallery overlaps, 0 SAT hits, composed cleanly with `'tags'` |
| **PR 4** | **Done** (`feat/skyways-spine`) | `'spine'` pattern (`pattern-spine.ts`, `spine-corridor.ts`, `spine-profile.ts`, `spine-shortcuts.ts`) — elevated street-corridor spine with grounded ramps (`<= maxGrade`) and flared building shortcuts | Grounded ramp ends `<= 6 %`, 0 SAT/street/clash hits, JSON roundtrip |
| **PR 5** | **Done** (`feat/skyways-spiral`) | `'spiral'` pattern (`pattern-spiral.ts`, `spiral-route.ts`, `spiral-loop.ts`, `spiral-offramps.ts`) — facade-hugging 3D spiral with `>= 1.5 m` width, `reachableSummitY` + internal core, spline smoothing, tangential off-ramps | 19/19 edge-case matrix (`31` spirals, `< 1.0 s`, `0` SAT/street/clash hits), composed 4-layer audit `0/0/0/0/0`, JSON roundtrip |
| **PR 6** | **Done** (`feat/skyways-live`) | Coordinate-free live closed-loop host demo in `preview/skyways-host.ts` and `demos/skyways_live.ts` (zero `city-library` imports in `src/lib/`), multi-pattern `/demos/skyways_patterns` showcase, updated `docs/syntax.md` & `docs/structure.md` | Deterministic replay, bit-identical `LinkReport[]`, A8 0 vertex uploads on load ticks, AMD Vulkan WebGPU |
