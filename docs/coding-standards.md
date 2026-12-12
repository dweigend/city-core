# Coding standards

## Minimum Sufficient Architecture

Prefer clear, compact, boring TypeScript. Build only what is needed.
Readability matters more than reducing the line count. Keep the scope tied to
what the current demo or module needs, and reuse existing code when it fits.
Use the [public syntax](syntax.md) and the project boundaries in `AGENTS.md`.

## File layout

Use this order for every source file, omitting sections that do not apply.

1. Open with a one- or two-line comment that states the file's purpose and layout.
2. Group imports at the top.
3. Put types before the values and functions that use them.
4. Name constants and group related settings in `defaults` near the top.
5. Put the public API before private helpers. Within a class, put fields and
   the constructor before methods, then keep private helpers at the end.

Keep files within 200 lines. Split by responsibility when a file grows.
Avoid generic `utils.ts` and `helpers.ts` files. Name a module for what it owns.

## Functions and control flow

- Aim for about 20 lines per function, one responsibility, and one level of
  abstraction. Extract a helper when it makes a distinct operation easier to follow.
- Use guard clauses and early returns to keep the main path easy to read.
  Keep nested blocks to two levels at most.
- Avoid nested ternaries and omit `else` after `return` or `throw`.
- Fail fast on invalid input with an error that identifies the offending value
  or property and states the expected contract.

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
- Explain why the code takes a non-obvious approach. Let the code show what it does.

## TypeScript contracts

- Keep `strict: true`. Avoid `any` and non-null assertions (`!`).
- Receive untrusted data as `unknown` and validate it at the boundary before use.
- Give public parameters and return values explicit types. Use `readonly` for
  data contracts and keep mutable state with its owner.
- Use named exports. Export only the types and values that callers need.
- Keep hooks as small as the dependency boundary requires. The deserialization
  hook `defineKind` allows a module to register its own constructor (A1).

## Biome

Cognitive complexity above 15, nested ternaries, and unnecessary `else` blocks
are errors. Biome warns at the 200-line file and 35-line function limits, skipping
blank lines. The nesting rule warns when blocks nest deeper than 2 levels.

Run `bun run lint && bun run check` before handing off a change. Follow the
`test-audit` skill for existing tests, targeted checks, and any test additions.
