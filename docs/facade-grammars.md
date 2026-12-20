# Facade Grammars — Working Architecture Note

Target architecture, public API direction, and staged roadmap for facade grammars in `city-core`, from historicist styles such as Gründerzeit through modernism, parametric skins, and postmodernism.

## Current State

Three facade grammar sets exist today:

- **Discrete 5-slot recipes** (`defaultRecipes`, `resolveRecipe`) — currently colocated in [`src/lib/sim/envelope/`](../src/lib/sim/envelope/README.md). Composes `typology × construction × detail × layer × palette` on `panel`, `box`, `opening`, and `band` parts.
- **Style Spectrum** (`resolveSpectrum`, `SPECTRUM_PRESETS`) — currently in [`src/lib/sim/spectrum/`](../src/lib/sim/spectrum/README.md). Continuous 11-coordinate parametric cell sweep rendered via `EnvelopeOverlay` with TSL-uniform `chroma` and mineral shading.
- **Historic grammar** (`grammars.historic`) — in [`src/lib/sim/grammars/historic/`](../src/lib/sim/grammars/README.md). Continuous historicist coordinates with 14 presets and party walls; it builds its own indexed meshes at LOD 0/1/2, drawn by `FacadeDraw` (one Envelope) or `EnvelopeSetDraw` (an `EnvelopeSet` instanced per prototype and LOD with camera tiers from `renderer.envelopeStyle.lod`). Live `warmth` and `chroma` go through `renderer.envelopeStyle.overrides`.

Known architectural debt to resolve in the planned consolidation:

- **A1 leakage:** `envelope/grammar-part.ts` validates `spectrum` params, `PartKind` names the set (`'spectrum'`) instead of a neutral geometric primitive, and `gpu/envelope-mass-geometry.ts` / `envelope-view-parts.ts` import helpers from `sim/spectrum/`.
- **Global palette:** `renderer.envelopeStyle.palette` is renderer-wide (32 material slots, 31 assignable palette tokens), preventing distinct palettes per building in multi-building `City` scenes.
- **Asymmetric layout & exports:** Grammar sets live in two different places (`sim/envelope/recipe-*` vs. `sim/spectrum/`) and return slightly different plan shapes.

## Target Architecture

Follow the three.js split (`src/` core vs. `examples/jsm/` modules above core — no plugin framework, no runtime registry):

```text
src/lib/
├── sim/
│   ├── envelope/               # Core engine only: volumes, scopes, grammar evaluator, profilePlanes
│   │   └── parts/              # Closed geometric part vocabulary & CPU geometry (panel|box|opening|band|sweep|void)
│   └── grammars/               # Architecture styles / grammar sets (A1: depend only downward on envelope/)
│       ├── index.ts            # Shared FacadePlan / GrammarSet contracts and curated namespace exports
│       ├── recipes/            # Discrete 5-slot catalog (moved out of envelope/)
│       ├── style-spectrum/     # Continuous parametric cell set (exported as `grammars.spectrum`)
│       └── <future-style>/     # e.g. gruenderzeit/, postmodern/, timber/ — uniform file layout
└── gpu/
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
- **Grammar sets** live under `grammars/` with a predictable per-style file layout (`index.ts`, `presets.ts`, `rules.ts`, `palette.ts`).
- **Root entry (`src/lib/index.ts`):** Export `Envelope` plus a curated `grammars` namespace (no flat `SPECTRUM_*` / `RECIPE_*` root pollution; keep buffer and clearance internals private).
- **Uniform set contract:** Every set exposes `defaults`, `presets`, `parameters` (label, unit, range/options, A8 cadence `layout | geometry | uniform`), and `resolve(...) -> FacadePlan`:

```ts
import { Envelope, grammars } from 'city-core';

const plan = grammars.spectrum.resolve('bent-pods', { bend: 0.5 });
const house = new Envelope({ name: 'west', volume, ...plan });
scene.add(house);

house.setValues(grammars.recipes.resolve({ slots: { typology: 'residential', palette: 'red-brick' } }));
renderer.envelopeStyle.overrides.chroma = 0.8; // Live uniform; null restores per-Envelope value.
```

- **Ownership (A2/A3/A6/A8):** `Envelope` owns authored inputs (`volume`, `floorHeight`, `datum`, `roofs`, `params`, `rules`, and later `palette`); `CityScene` / `Envelope` own `seed` (never `params.seed`); `EnvelopeSet` owns placements and a params overlay over its prototype Envelopes; `renderer.envelopeStyle` holds live A8 overrides and LOD tiers only.

## Planned Next Steps (Rule of Three)

Do **not** run the big consolidation refactor yet — validate the core against contrasting historical and postmodern styles first (`Experiments first` in [AGENTS.md](../AGENTS.md)):

1. **Experiment 1 — Gründerzeit (`experiments/gruenderzeit/`):** Test cornice/lintel profiles (`molding`), pediment/arch window heads, piano nobile (`Beletage`) floor hierarchy, corner quoining (`bayFromEnd`), and symmetrical risalit projections.
2. **Experiment 2 — Postmodern (`experiments/postmodern/`):** Test multi-floor oversized motifs (arches/oculi spanning several stories), broken symmetry, angled cutouts, and bold color-blocking across the grid.
3. **Lock Core Primitives & Grammar Extensions:** Extract only the operators and parts genuinely shared across all four sets (`recipes`, `style-spectrum`, `gruenderzeit`, `postmodern`).
4. **Consolidation Refactor in `src/lib/`:**
   - Move `part: 'spectrum'` → neutral geometric `part: 'sweep'` with per-leaf part fields (eliminating A1 back-references).
   - Add per-`Envelope` `palette` (A3 input with A8 uniform-only fast path) for multi-building `City` scenes.
   - Move `recipe-*` and `spectrum/` into `src/lib/sim/grammars/` and split `src/lib/gpu/envelope/parts/`.
   - Switch `src/lib/index.ts`, both lab pages, and `docs/syntax.md` to the unified `grammars.*` namespace.
