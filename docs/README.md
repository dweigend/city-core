# Documentation

Design notes, public syntax and engineering standards for `city-core`. Start with the [repository README](../README.md) for setup and [AGENTS.md](../AGENTS.md) for the architecture rules (A1–A9), the three.js boundary (B1–B7) and triage (T0–T6).

## Architecture & Public API

| Document | What it covers |
| --- | --- |
| [Demos](../demos/README.md) | Source files and routes for all 38 scenes, allowed imports and authoring checklist. |
| [Preview](../preview/README.md) | Gallery, shared playground, redirects and script lifecycle. |
| [structure.md](structure.md) | Repository layout and folder boundaries: core library (`src/lib/sim`, `src/lib/gpu`, `index.ts`), demo scripts, preview app, static assets, experiments, dependencies and automated enforcement. |
| [syntax.md](syntax.md) | Core public library syntax: options objects, scene graph, `setValues`, seeds, clock, `toJSON`, events, `Envelope`, `EnvelopeSet`, `grammars`, `Paths`, `City` and `Skyways`. |
| [syntax-world.md](syntax-world.md) | World layers and rendering syntax: `Grid`, `Space`, `Terrain` and `CityRenderer` styles, overrides and LOD settings. |

## Module Designs & Principles

| Document | What it covers |
| --- | --- |
| [terrain-principles.md](terrain-principles.md) | Terrain generation: pointwise fields vs. grid solvers, plateau-minus-drainage, noise and erosion, method comparison, `Terrain` parameters and a progressive example script. |
| [grid.md](grid.md) | Adaptive `Grid` design lock: planar cell complex, seam validation, the five orthogonal axes, public queries, ownership and staged implementation plan. |
| [skyways-plan.md](skyways-plan.md) | Multi-level `Skyways` layer: core architectural decisions and the completed transfer stages (PR 0–6), including the preview host. |
| [facade-grammars.md](facade-grammars.md) | Seven facade grammars, their shared contracts, renderer behavior, the M0 consolidation, roadmap and target architecture. |
| [research/](research/README.md) | Distilled findings from retired local experiments: facade shell algebra, unported geometry/routing solvers, GPU/TSL measurements and restore notes. |

## Engineering Standards

| Document | What it covers |
| --- | --- |
| [coding-standards.md](coding-standards.md) | TypeScript style: minimum sufficient architecture, file layout, control flow, naming, type contracts and Biome limits. |
| [code-template.md](code-template.md) | Canonical templates for functional and class modules, with the public-contract-to-implementation reading order. |

## Study Library Catalogs & Assets

The private [`city-reference`](https://github.com/dweigend/city-reference) study library holds one ported TypeScript function per file. Its catalogs drive triage steps T4 and T5.

| File | What it covers |
| --- | --- |
| [index.html](index.html) | Functions that are built and type-checked (🟢). Search here first when a module needs a function (T4). |
| [reference.html](reference.html) | All candidate functions and ideas with status 🔴 not created, 🟡 file exists, 🟢 checked. New ideas go here as a 🔴 row (T5). |
| [assets/](assets/) | Images used by the docs, e.g. terrain renders in `terrain-principles.md`. |

> The HTML catalogs are plain tables; GitHub shows their source. Open them locally in a browser to read them rendered.
