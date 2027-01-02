# Coding standards

## Minimum Sufficient Architecture

Prefer clear, compact, boring TypeScript. Build only what is needed.
Readability matters more than reducing the line count. Keep the scope tied to
what the current demo or module needs, and reuse existing code when it fits.
Use the [public syntax](syntax.md), the [code template](code-template.md), and
the project boundaries in `AGENTS.md`.

## File layout

Structure every source file from **public contract to implementation** so a
reader understands purpose, inputs, outputs, and defaults near the top
(omitting sections that do not apply):

1. **Purpose:** Open with a one- or two-line JSDoc comment (`/** ... */`)
   stating what the file owns. (Use native comments in `.svelte`, `.html`, `.css`.)
2. **Imports:** Group dependencies at the top.
3. **Inputs and outputs:** Declare public input, option, result, and JSON types
   with field-level JSDoc for units, ranges, and meaning.
4. **Defaults:** Export `defaults` (and any constants evaluated eagerly at
   module load).
5. **Public API:** Place exported functions or the class next (fields →
   constructor → getters → public methods). Validate initial values directly in
   constructors; never call overridable methods such as `setValues()` during
   construction.
6. **Internals:** Put deferred validation rules/schemas, `protected` hooks,
   private helpers, and any `defineKind(...)` registration at the bottom.
   Declare runtime dependencies before their first eager use (such as static
   fields or module-level TSL nodes).

Follow the canonical examples in [docs/code-template.md](code-template.md).

Keep files within 200 lines. Split by responsibility when a file grows.
Avoid generic `utils.ts` and `helpers.ts` files. Name a module for what it owns.

## Functions and control flow

- Aim for about 20 lines per function, one responsibility, and one level of
  abstraction. Extract a helper when it makes a distinct operation easier to follow.
- Use guard clauses and early returns to keep the main path easy to read.
  Keep nested blocks to two levels at most.
- Avoid nested ternaries and omit `else` after `return` or `throw`.
- Fail fast on invalid domain inputs by throwing `RangeError` with the
  offending property and expected contract. Use `Error` for GPU, environment,
  or runtime failures. Document the sentinel for a valid miss. Grid and Space return `undefined`
  from `cellAt`. Terrain returns `null` from `waterAt` on dry land, and
  `renderer.backend` is `null` before `init()` or after `dispose()`.

## Names and literals

- Use descriptive, domain-specific US English. Use PascalCase for classes
  and types, camelCase for methods and options, and kebab-case for source
  filenames where the framework allows.
- Name every file so its purpose is clear in isolation, without opening it.
  Avoid cryptic abbreviations (`rng.ts`) and vague single-word names
  (`values.ts`, `scene.ts`, `node.ts`, `stage.ts`, `template.ts`). Match the
  primary concept or responsibility (e.g. `city-scene.ts`, `seeded-random.ts`,
  `value-validation.ts`, `script-runner.ts`).
- The allowed short variable names are `x`, `y`, `z`, `u`, `v`, `w`, `i`, `j`,
  `dt`, and `rng`. Spell out other names, including algorithm constants.
- Name domain limits and algorithm constants. Keep readable coordinates and
  literals that directly express a contract inline.
- Use `name` or `key` for stable references and `id` for runtime identifiers.
- Use TypeScript `private` and `protected` consistently in class hierarchies.
  Avoid underscore prefixes and `#` fields for access control.
- Document every file, exported function, class, constructor, and public method
  with JSDoc (`/** ... */`). Keep each fact in one place: put units and ranges
  on Input/Output type fields, and document getters, defaults, JSON fields, or
  overrides only when they add contract information. Omit `@returns` on `void`
  methods and constructors. For `gpu/` modules document A8 cadence and
  `dispose()`; for `preview/` modules document mount targets and cleanup.
  Explain *why* inline only for non-obvious invariants.

## TypeScript contracts

- Keep `strict: true`. Avoid `any` and non-null assertions (`!`).
- Receive untrusted data as `unknown` and validate it at the boundary before use.
- Give public parameters and return values explicit types. Use `readonly` for
  data contracts and keep mutable state with its owner.
- Use named exports. Export only the types and values that callers need.
- Keep hooks as small as the dependency boundary requires. The deserialization
  hook `defineKind` allows a module to register its own constructor (A1). Re-export
  every `CityNode` subclass from `src/lib/index.ts` so its registration runs
  before `fromJSON()`.
- **Simulation (`src/lib/sim/`):** Only import from the B2 three.js allow-list
  (for example `three/src/math/Vector3.js`, `three/src/extras/ShapeUtils.js`,
  `three/src/extras/Earcut.js`).
- **GPU (`src/lib/gpu/`):** Always import `three/webgpu` and `three/tsl` (never
  `'three'`). Use `NodeMaterial` and TSL `uniform()` for live A8 parameters,
  rebuild buffers via dirty flags/change listeners instead of per-frame rebuilds,
  and implement an idempotent `dispose()` for all GPU resources and listeners.
- **Documentation rollout:** Every new or edited source file must follow the
  JSDoc rules above. Untouched legacy files do not block unrelated changes.

## Biome

Cognitive complexity above 15, nested ternaries, unnecessary `else` blocks,
explicit `any`, and non-null assertions (`!`) are errors. Biome warns at the
200-line file and 35-line function limits (skipping blank lines) and when
blocks nest deeper than 2 levels.

Run `bun run lint && bun run check && bun run test` before handing off a change.
The suites in [tests/](../tests/) cover scene serialization (A3), re-derivation
(A4), stable seeds (A6), all facade grammars, and Flora contracts.
Follow `test-audit` for any test additions.
