# Research Notes & Retired Experiments

Compressed engineering notes distilled from local `experiments/` studies before retirement. Every transfer into `src/lib/` still follows the three-stage rule in [AGENTS.md](../../AGENTS.md#experiments-first) (experiment → radical refactor → fresh transfer). Open roadmap items live in [docs/facade-grammars.md](../facade-grammars.md#roadmap-after-m0); unbuilt third-party/paper candidates live as 🔴 rows in [docs/reference.html](../reference.html).

## Documents

| Document | Scope |
| --- | --- |
| [geometry-and-routing.md](geometry-and-routing.md) | Facade shell algebra, unported structural/geometric solvers (`neon-*`), and 3D spatial routing/support solvers (`levels-*`, `skywalks`, `city-flow`). |
| [print-and-light.md](print-and-light.md) | Hardware-measured WebGPU/WebGL2 performance passes (Flora, Industrial, Brutalist, TSL pattern suites), WGSL/TSL optimization findings, and art-direction architecture. |

## Retired Experiment Families

| Family | Core question | Distilled outcome | Successor |
| --- | --- | --- | --- |
| `terrain`, `grid-*`, `coarse-grid`, `height-morph`, `space`, `space-height-morph`, `space-ceiling` | Pointwise world terrain, adaptive multi-district planar grids, and 3D cellular space with ceiling pins. | Transferred as deterministic CPU truth layers (`Terrain`, `Grid`, `Space`) with streamed terrain horizon and clipped/morphed shore adaptation. | `src/lib/sim/{terrain,grid,space}/`, `demos/{terrain,grid,space}_*` |
| `city-flow`, `city-corridors` | Dry-bank pedestrian street networks, river crossings, and local demolition/plaza overrides. | Transferred as `Paths` + `City`; local `blocks` overrides and `scope.width` preserve adjacent routes. | `src/lib/sim/{paths,city}/`, `demos/city_*` |
| `proto-01` .. `proto-06`, `proto-base` | Multi-level elevated links, docking adapters, shared port reservations, and live trip loads. | Five patterns (`gallery`, `spine`, `spiral`, `tags`, `requests`), SAT clearance audit, and coordinate-free live host loop transferred. | `src/lib/sim/skyways/`, `preview/skyways-host.ts`, `demos/skyways_*` |
| `levels-01` .. `levels-10`, `levels-base`, `skywalks` | Volumetric corridor bundling, void decks, switchback ramps, Lazy Theta*, utility profiles, 1D DP piers, and polyhedral Voronoi/BCC webs. | `levels-02` covered by `Skyways` gallery; `levels-03` & `levels-10` inspired terrace and subsoil demos. Unported solvers documented in [geometry-and-routing.md](geometry-and-routing.md). | `demos/{skyways_*,space_subsoil,flora_house}` |
| `envelope-lab`, `facade-base`, `style-spectrum`, `historic-spectrum`, `industrial-gpu`, `tube-house` | Shared `Envelope` scope/volume model and distinct architectural grammars with LOD instancing. | Consolidated in M0 behind one `FacadeGrammar` / `CoordinateGrammar` contract with savable lowercase `surfaces` and `capRole`/`baseRole: 'joint'`. | `src/lib/sim/{envelope,grammars}/`, `demos/{envelope,facade}_*` |
| `brutalist`, `brutalist-v4`..`v6`, `brutalist-avantgarde`, `brutalist-synthesis`, `neon-*` (13 labs) | Cast-concrete tectonic systems, 13 algorithmic geometry labs, and raymarched SDF relief. | Unified into the five-sort shell algebra in `grammars.brutalist` plus the optional upright-box analytic view. Unported solvers recorded in [geometry-and-routing.md](geometry-and-routing.md) and [reference.html](../reference.html). | `src/lib/sim/grammars/brutalist/`, `demos/facade_{brutalist,analytic}` |
| `eco`, `eco-v3` | Timber, earth, terrace, solar, kinetic, and bio-bubble facades. | Transferred as `grammars.eco` (20 systems, 60 presets) with shared facade kit and closed bio-bubble geometry. | `src/lib/sim/grammars/eco/`, `demos/facade_eco` |
| `blossom-fruit`, `botanical-craft`, `climbing-flora`, `deck-flora`, `ecological-succession`, `flora-exp3`, `flora-graphic`, `flora-ink`, `green-contracts`, `hanging-flora`, `living-facade-ecosystem`, `seasonal-phenology`, `surface-greening`, `tree-flora`, `vertical-pioneer-flora`, `water-irrigation` | Whole-building and free-ground vegetation, hydrology mass conservation, 30-year succession, print looks, and headless wind physics. | Transferred as `Flora` with staged cache invalidation, padded wall/deck atlases, 4 live styles (`gouache`, `solarpunk`, `moebius`, `riso`), and zero-drift WebGL2 wind specialization. `PlanterSocket` contract with `eco` remains open. | `src/lib/sim/flora/`, `src/lib/gpu/flora/`, `demos/flora_*` |
| `art-look-atmosphere`, `art-look-npr`, `art-look-blender`, `art-look-northstar/out`, `pbr-colab` | Atmospheric fog/exposure, roof-garden silhouettes, and offline Blender/Cycles lighting benchmarks. | Live sun, fog, background, and exposure controls landed in `renderer.setStage()` / `setSun()`; offline look findings summarized in [print-and-light.md](print-and-light.md). | `demos/scene_lighting` |

## Active Local Tracks (Not Retired)

These unreleased local tracks remain outside git in `experiments/` until their own refactor and transfer stages are approved (see [docs/facade-grammars.md](../facade-grammars.md#roadmap-after-m0)):

- **Lit Terrain & surfaces:** `surface-lab` (shared metric surface parameters for terrain, walls, and volumes).
- **Vertical strata:** `vertical-houses` (independent nested Git repo with overbuild, structural frame, and circulation solvers).
- **Modular architecture:** `modular-assets`, `city-assets`, `riso-tower-kit`.
- **Park-scale flora:** `plants` (Stage 1 GPU park planner and culling beyond free-ground meadows).
- **Characters & crowds:** `characters`, `characters-lab`, `characters-city-preview`, `procedural-characters`, `crowd-lod-city` (coupled cast/rig/crowd pipeline).
- **Look & pattern tools (retained pending direction):** `art-look-40-*` with `art-look-materials` and `art-look-northstar` Python helpers (coupled look kit), plus `pattern-studio` / `pattern-synth` (80 + 11 standalone TSL generators with no library successor).

## Restoring Retired Sources

Retired experiment code is not tracked in git. If a retired study ever needs to run again:

1. Check out tag `checkpoint/sdk-final` (`ed693d6`) if the study imports the retired `preview/lab/city-flow/city-districts.ts` helper (used directly or via base modules by `skywalks`, `proto-01`..`06`, `proto-base`, `levels-01`..`10`, and `levels-base`).
2. From the **repository root**, extract only the requested study folder from the offline source archive (its paths already begin with `experiments/`), e.g. `tar -xzf <archive> experiments/<name>`, then run `bunx vite experiments/<name>`.
