# City Core

Lean core for the city-builder sandbox: headless simulations plus GPU rendering. SvelteKit, TypeScript, Bun, three.js (WebGPU + TSL). Repository text in English.

Every change follows the `port` skill and [coding standards](docs/coding-standards.md). Verify changes with `bun run lint && bun run check`.

## Layout

The repository strictly separates the `city-core` library (`src/lib/`) from the browser preview app (`preview/`). See `docs/structure.md` for full folder boundaries.

- `src/lib/sim/` — headless simulations. Data in, plain objects and typed arrays out. three.js only from the allow-list (B2).
- `src/lib/gpu/` — the renderer: owns the three.js scene and meshes, one instanced draw per kind, TSL shaders.
- `src/lib/index.ts` — the only public entry point of the core library.
- `demos/` — tracked, standalone editable scripts named `<category>_<topic>.ts`. Follow the [demo checklist](demos/README.md#add-a-demo).
- `preview/` — SvelteKit gallery and playground. The gallery index at `/` is the only UI exception to the shared shell. Every demo at `/demos/[slug]` mounts `preview/playground-shell.ts`. Legacy `/lab/*` addresses only redirect.
- `static/` — preview assets including `static/demos/<slug>.webp` thumbnails.
- `experiments/` — local, git-ignored workspace for new modules (see Experiments first).

## Experiments first

Every new module is built in three stages, in this order:

1. **Experiment:** build it in `experiments/<name>/` until it works and looks right. Mount the shared split-view playground from `../../preview/playground-shell.ts` and make the scene script editable in its TypeScript editor. Every experiment and demo uses this shell with its live WebGPU viewport. Bespoke HTML layouts, custom HUDs, and per-experiment UIs are prohibited. Put scene controls in the viewport’s `lil-gui` panel. Run the experiment with `bunx vite experiments/<name>`.
2. **Radical refactor:** keep the same result with minimal, clearly readable code following [the coding standards](docs/coding-standards.md).
3. **Transfer:** only then write it into `src/lib/` with a verification demo in `demos/<category>_<topic>.ts`, as new code, never by copying the experiment.

Nothing in `src/`, `demos/` or `preview/` imports from `experiments/`, and nothing in `src/lib/` imports from `demos/` or `preview/`. The `experiments/` folder is never committed and may be deleted at any time.

## Architecture

Layers, in dependency order: Scene → Terrain → Grid → Space → content (houses, paths, city, later trees and movement). The public syntax is in `docs/syntax.md`.

1. **A1 Dependencies point down.** A house knows the grid; the grid never knows a house.
2. **A2 One owner per thing.** Grid owns addresses, Space owns occupancy, Paths own connections.
3. **A3 Only inputs are state.** Store what someone set; derive everything else. `toJSON()` holds inputs only.
4. **A4 Changes flow up.** `terrain.setValues()` re-derives grid, space and houses, never the other way.
5. **A5 Simulation and rendering are separate.** Simulations return data; the GPU only reads it.
6. **A6 Randomness hangs on stable keys.** Every thing derives its seed from parent seed, kind and stable key or `name` (never runtime `id`).
7. **A7 Simulation owns truth.** Everything `tick`, `toJSON`, collision or pathfinding needs is reproducible headlessly from inputs, without a GPU. The renderer may generate, place, cull and evolve GPU data freely, as long as it can be rebuilt from those inputs. Asynchronous readback is allowed for picking and diagnostics, but the simulation never depends on it.
8. **A8 Every parameter has a cadence.** Structure values rebuild their data once, on the CPU or in a compute pass; uniform values change a shader input live.
9. **A9 Shapes work in a local frame.** A shape operates in the (u, v, w) ∈ [0, 1]³ frame of its cell or body, never in world coordinates.

## Boundary to three.js

1. **B1 Never rebuild what three.js has.** A port names its user and the gap in three.js.
2. **B2 `sim/` imports from three.js only the allow-list:** `three/src/math`, curves (`extras/curves`, `Curve.computeFrenetFrames`), `ShapeUtils`, `Earcut`. Never `Object3D`, meshes, renderers or TSL.
3. **B3 Domain classes never extend three.js classes.** Only the renderer owns `THREE.Scene` and meshes.
4. **B4 No three.js randomness in the truth layer:** no `Math.random`, `MathUtils.seededRandom`, `generateUUID`, `SimplexNoise` or `ImprovedNoise`.
5. **B5 Shaders: check TSL built-ins and `three/addons/tsl` first** (`hash`, `mx_*noise`, `triplanarTexture`, `toonOutlinePass`, `curlNoise`, `OutlineNode`, `SobelOperatorNode`), then write an own `Fn`.
6. **B6 No generators from `three/addons/generators`.**
7. **B7 Construction, `add`, `setValues`, `tick` and `toJSON` run in Bun without a canvas.**

## Triage

Every new feature passes these steps in order before any code is written. The first step that fits decides.

- **T0 Need:** which demo or module needs it now? Without a current user, do not build; record an unbuilt T5 candidate as a 🔴 row in `docs/reference.html` (never T1–T4).
- **T1 three.js has it** (core, addons, TSL): use it directly.
- **T2 A few three.js/TSL calls combine to it** (about 20 lines, no own state): write it inline where it is used, no module.
- **T3 A city-core module almost does it:** extend that module, no new module.
- **T4 city-reference (`../city-reference`) has a 🟢 function** (listed in `docs/index.html`): take it over.
- **T5 A foreign library or paper has it:** port it to city-reference (`../city-reference`) first (one function per file, type check), then take it over. No npm dependency.
- **T6 None of these:** design it yourself, only with David's OK.

Skip a step only for a named reason: B4 (determinism, seed), B2 (headless, allow-list) or a measured performance gap. Every commit and report carries one line, for example `Triage: T2 – positionLocal.add(...) from TSL`.

## city-reference

Private study library with one TypeScript function per file, ported from other libraries and papers. It is triage steps T4 and T5.

- Location: sibling folder `../city-reference` next to city-core; GitHub `dweigend/city-reference` (private).
- Its function lists live here: `docs/index.html` (🟢 built and checked) and `docs/reference.html` (all candidates).
- Never import from it; copy a function over and adapt it to these rules.

## Docs

- [docs/coding-standards.md](docs/coding-standards.md) — TypeScript style, naming, JSDoc documentation, and Biome limits.
- [docs/code-template.md](docs/code-template.md) — canonical TypeScript module and class templates.
- `docs/structure.md` — folder boundaries separating the core library from the preview app, static assets, experiments and docs.
- `docs/syntax.md` & `docs/syntax-world.md` — the public syntax of the library (core, facades, world layers and rendering). Every module follows it.
- `docs/facade-grammars.md` — facade grammar architecture and evolution notes.
- `docs/grid.md` — Grid topology, public queries, and implementation stages.
- `docs/research/` — distilled findings from retired experiments (shell algebra, unported solvers, GPU/TSL measurements).
- `docs/index.html` — functions of the private city-reference repository that are built and checked (🟢). Search here first when you need a function.
- `docs/reference.html` — all candidate functions and ideas, with status 🔴 not created, 🟡 file exists but not checked, 🟢 type check passed. A new idea goes here as a new row with 🔴.

When a function turns 🟢, its row is updated in `reference.html` and copied into `index.html` (same columns, without status). The `city-reference` skill holds the procedure.

## Source

The old repository `city-game-design-system` is a read-only quarry. Code moves over only by deliberate porting, never by bulk copy.

## Git

- `main` plus short-lived branches. Never force-push. No AI attribution.
- Commit immediately after every step approved by David so each verified state is tracked cleanly.
- Use checkpoint commits (and lightweight tags like `checkpoint/<name>` at milestones) so progress is always traceable and easy to roll back.
