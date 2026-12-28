# Facade Grammars — Working Architecture Note

Target architecture, public API direction, and staged roadmap for facade grammars in `city-core`, from historicist styles such as Gründerzeit through modernism, parametric skins, and postmodernism.

## Current State

Five facade grammars live in [`src/lib/sim/grammars/`](../src/lib/sim/grammars/README.md) and share the `grammars` namespace:

- **[`grammars.recipes`](../src/lib/sim/grammars/recipes/README.md)** composes `typology × construction × detail × layer × palette` on `panel`, `box`, `opening` and `band` parts. Lab: `/lab/recipes`.
- **[`grammars.spectrum`](../src/lib/sim/grammars/spectrum/README.md)** is a continuous cell field with eleven coordinates, drawn from `spectrum` parts with live `chroma`. Lab: `/lab/spectrum`.
- **[`grammars.historic`](../src/lib/sim/grammars/historic/README.md)** meshes historicist facades with 14 presets and party walls at LOD 0/1/2. Lab: `/lab/historic`.
- **[`grammars.industrial`](../src/lib/sim/grammars/industrial/README.md)** meshes industrial facades from the volume tiers at LOD 0/1/2. Lab: `/lab/industrial`.
- **[`grammars.brutalist`](../src/lib/sim/grammars/brutalist/README.md)** builds seventeen cast-concrete systems on every Envelope volume at LOD 0/1/2, with 60 presets, `lerp` and `sample`. Thirteen curated patterns extend the `cobogo` screen. Six finishes, `tone`, `glow` and `glass` are live uniforms. Lab: `/lab/brutalist`.

All five satisfy `GrammarDefinition`, and the mesh grammars add the `FacadeGrammar` contract. `FacadeDraw` draws one Envelope and `EnvelopeSetDraw` instances an `EnvelopeSet` per prototype and LOD. The Brutalist facade kind selects `shadowProxy: 'lod2'` in the renderer's static facade dispatch. The headless grammar and `StageSpec` are independent of that draw policy.

`renderer.envelopeStyle.view = 'analytic'` is an optional second view of one Brutalist box: `facades/analytic/` marches a `fillet`, `menger` or `twist` relief per pixel. `core/analytic-spec.ts` derives its inputs headlessly from the authored Envelope. The view stays out of the grammar parameters and scene JSON (A5, A7), and unsupported buildings keep their mesh.

Known architectural debt:

- **Part name:** `PartKind` still names a style (`'spectrum'`) instead of a neutral geometric primitive, and the part reads global `Envelope.params`.
- **Global palette:** `renderer.envelopeStyle.palette` is renderer-wide (32 material slots, 31 assignable palette tokens), preventing distinct palettes per building in multi-building `City` scenes.

## Target Architecture

Follow the three.js split (`src/` core vs. `examples/jsm/` modules above core — no plugin framework, no runtime registry):

```text
src/lib/
├── sim/
│   ├── envelope/               # Core engine only: volumes, scopes, grammar evaluator, profilePlanes
│   │   └── parts/              # Closed geometric part vocabulary & CPU geometry (panel|box|opening|band|sweep|void)
│   └── grammars/               # Architecture styles / grammar sets (A1: depend only downward on envelope/)
│       ├── index.ts            # Curated `grammars` namespace and public types
│       ├── brutalist/          # Cast-concrete mesh grammar
│       │   ├── core/           # Budgets, frames, meshing, glazing and the analytic specification
│       │   ├── systems/        # Seventeen architectural systems
│       │   └── patterns/       # Tilings, fields and cells of the perforated systems
│       ├── facade/             # Shared contract, schema validation and mesh tools
│       ├── historic/           # Historicist mesh grammar
│       ├── industrial/         # Industrial mesh grammar
│       ├── recipes/            # Discrete 5-slot catalog
│       ├── spectrum/           # Continuous parametric cell set
│       └── <future-style>/     # e.g. postmodern/, timber/ — uniform file layout
└── gpu/
    ├── facades/                # Grammar materials, with analytic/ for the optional marched Brutalist view
    └── envelope/               # Overlay lifecycle, per-building palette/style, mass core
        └── parts/              # One draw module per geometric part (static dispatch, zero set awareness)
```

### Three-Layer Separation

1. **Grammar Core (`sim/envelope/`):** Deterministic volume-to-scope decomposition (`split`, `repeat`, `stack`, `pick`, `when`, `roofs`, `stations`). Knows **zero** architectural styles.
2. **Closed Geometric Parts (`sim/envelope/parts/` & `gpu/envelope/parts/`):** ~6–8 orthogonal parametric 3D building blocks in local `(u, v, w)` coordinates (A9): `panel`, `box`, `band`, `opening`, `sweep` (generalized from `spectrum`), `void` — later adding only primitives proven by real style experiments (likely `molding` for extruded cornice/lintel profiles and `arch` / pediment heads). The renderer dispatches strictly on part kind, never on style names.
3. **Grammar Sets (`sim/grammars/<style>/`):** Pure data + deterministic `resolve()` functions above `envelope/`. Adding a new style built from existing parts requires **zero** changes to `Envelope` or `CityRenderer`.

## Naming & Public Syntax Direction

Optimize names for an external reader scanning the repository and autocomplete:

- **Parts** use geometric nouns (`panel`, `box`, `band`, `opening`, `sweep`, `molding`), never style names.
- **Grammar sets** live under `grammars/` with a predictable per-style file layout (`index.ts`, `<name>-grammar.ts`, `<name>-params.ts`, `<name>-schema.ts`, `<name>-presets.ts`, `README.md`).
- **Root entry (`src/lib/index.ts`):** Export `Envelope` plus a curated `grammars` namespace (no flat `SPECTRUM_*` / `RECIPE_*` root pollution; keep buffer and clearance internals private).
- **Uniform set contract:** Every set exposes `defaults`, `presets`, `parameters` (label, range or options, step, A8 cadence `layout | geometry | uniform`), `validate(patch)` and `resolve(presetOrPatch) -> GrammarPlan`:

```ts
import { Envelope, grammars } from 'city-core';

const plan = grammars.spectrum.resolve('bent-pods');
const house = new Envelope({ name: 'west', volume, ...plan });
scene.add(house);

renderer.envelopeStyle.overrides.chroma = 0.8; // Live Spectrum uniform; null restores the authored value.

const slots = { typology: 'residential' };
const options = { seed: house.seed };
house.setValues(grammars.recipes.resolve(slots, options)); // Replaces the Spectrum rules.
renderer.envelopeStyle.palette = grammars.recipes.pick(slots, options).palette;
```

- **Ownership (A2/A3/A6/A8):** `Envelope` owns authored inputs (`volume`, `floorHeight`, `datum`, `roofs`, `params`, `rules`, and later `palette`); `CityScene` / `Envelope` own `seed` (never `params.seed`); `EnvelopeSet` owns placements and a params overlay over its prototype Envelopes; `renderer.envelopeStyle` holds live A8 overrides and LOD tiers only.

## Planned Next Steps (Rule of Three)

The move into one namespace is done. Do **not** generalize the parts yet — validate the core against contrasting historical and postmodern styles first (`Experiments first` in [AGENTS.md](../AGENTS.md)):

1. **Experiment 1 — Gründerzeit (`experiments/gruenderzeit/`):** Test cornice/lintel profiles (`molding`), pediment/arch window heads, piano nobile (`Beletage`) floor hierarchy, corner quoining (`bayFromEnd`), and symmetrical risalit projections.
2. **Experiment 2 — Postmodern (`experiments/postmodern/`):** Test multi-floor oversized motifs (arches/oculi spanning several stories), broken symmetry, angled cutouts, and bold color-blocking across the grid.
3. **Lock Core Primitives & Grammar Extensions:** Extract only the operators and parts genuinely shared across all four sets (`recipes`, `spectrum`, `gruenderzeit`, `postmodern`).
4. **Consolidation Refactor in `src/lib/`:**
   - Move `part: 'spectrum'` → neutral geometric `part: 'sweep'` with per-leaf part fields (eliminating A1 back-references).
   - Add per-`Envelope` `palette` (A3 input with A8 uniform-only fast path) for multi-building `City` scenes.
   - Split `src/lib/gpu/envelope/parts/`.
