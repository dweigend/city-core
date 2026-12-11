# City Core

Lean core for the city-builder sandbox: headless simulations plus GPU rendering. SvelteKit, TypeScript, Bun, three.js (WebGPU + TSL). Repository text in English.

Every change follows the `port` skill: minimal code, the shared syntax, the coding rules and the naming rules defined there.

## Layout

- `src/lib/sim/` — headless simulations. Data in, plain objects and typed arrays out. No three.js.
- `src/lib/gpu/` — one renderer per kind: instancing plus TSL vertex shaders.
- `src/lib/index.ts` — the only public entry point.
- `src/routes/lab/<name>/` — one browser page per module; this is where it is verified.

## Docs

- `docs/syntax.md` — the public syntax of the library. Every module follows it.
- `docs/index.html` — functions of the private city-reference repository that are built and checked (🟢). Search here first when you need a function.
- `docs/reference.html` — all candidate functions and ideas, with status 🔴 not created, 🟡 file exists but not checked, 🟢 type check passed. A new idea goes here as a new row with 🔴.

When a function turns 🟢, its row is updated in `reference.html` and copied into `index.html` (same columns, without status). The `city-reference` skill holds the procedure.

## Source

The old repository `city-game-design-system` is a read-only quarry. Code moves over only by deliberate porting, never by bulk copy.

## Git

- `main` plus short-lived branches. Never force-push. No AI attribution.
