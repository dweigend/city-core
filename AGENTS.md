# City Core

Lean core for the city-builder sandbox: headless simulations plus GPU rendering. SvelteKit, TypeScript, Bun, three.js (WebGPU + TSL). Repository text in English.

Every change follows the `port` skill: minimal code, the shared syntax, the coding rules and the naming rules defined there.

## Layout

- `src/lib/sim/` — headless simulations. Data in, plain objects and typed arrays out. No three.js.
- `src/lib/gpu/` — one renderer per kind: instancing plus TSL vertex shaders.
- `src/lib/index.ts` — the only public entry point.
- `src/routes/lab/<name>/` — one browser page per module; this is where it is verified.

## Architecture

Layers, in dependency order: Scene → Terrain → Grid → Space → content (houses, paths, city, later trees and movement). Scene methods `load*`, `add*`, `tick` create things; every returned handle has `set`, `get`, `reroll`, `remove`, `variants` plus at most a few kind-specific methods.

1. **A1 Dependencies point down.** A house knows the grid; the grid never knows a house.
2. **A2 One owner per thing.** Grid owns addresses, Space owns occupancy, Paths own connections.
3. **A3 Only inputs are state.** Store what someone set; derive everything else. `toJSON()` holds inputs only.
4. **A4 Changes flow up.** `terrain.set()` re-derives grid, space and houses, never the other way.
5. **A5 Simulation and rendering are separate.** Simulations return data; the GPU only reads it.
6. **A6 Randomness hangs on the id.** Every thing derives its seed from scene seed, kind and id.
7. **A7 Truth on the CPU, appearance on the GPU.** Anything `tick`, `toJSON`, collision or pathfinding needs is computed on the CPU. The GPU never feeds back (no readback) and only computes what can be rebuilt from CPU data.
8. **A8 Every parameter has a cadence.** Structure values rebuild CPU data and upload buffers; uniform values change a shader input live.
9. **A9 Shapes work in a local frame.** A shape operates in the (u, v, w) ∈ [0, 1]³ frame of its cell or body, never in world coordinates.

## Docs

- `docs/syntax.md` — the public syntax of the library. Every module follows it.
- `docs/index.html` — functions of the private city-reference repository that are built and checked (🟢). Search here first when you need a function.
- `docs/reference.html` — all candidate functions and ideas, with status 🔴 not created, 🟡 file exists but not checked, 🟢 type check passed. A new idea goes here as a new row with 🔴.

When a function turns 🟢, its row is updated in `reference.html` and copied into `index.html` (same columns, without status). The `city-reference` skill holds the procedure.

## Source

The old repository `city-game-design-system` is a read-only quarry. Code moves over only by deliberate porting, never by bulk copy.

## Git

- `main` plus short-lived branches. Never force-push. No AI attribution.
