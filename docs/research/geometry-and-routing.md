# Geometry, Solvers & Spatial Routing Findings

Distilled mathematical invariants, unported algorithmic solvers, and known limits from the retired `brutalist-*`, `neon-*`, `levels-*`, `skywalks`, and `city-flow` experiments.

## 1. Facade Shell Algebra (`brutalist-v6`, `brutalist-avantgarde`, `brutalist-synthesis`)

Thirteen standalone geometry labs (~42,000 LOC total) collapsed into one ~5,200 LOC architecture by decomposing every concrete facade into five orthogonal sorts on a wall frame `(u, v, w)`:

| Sort | Signature | Guarantee |
| --- | --- | --- |
| **Mass** | `MassSite → StepMap + Cutter[]` | Emits flat rectangular panels; solid core behind every step prevents floating geometry. |
| **Pattern** | `(Chart, params) → Cell[]` | Emits convex cells only. |
| **Field** | `(x, y) → number` | One owner per output (`load → rib`, `sun → lean/hood`, `residue → depth`, `growth → open`) so fields compose without a routing matrix. |
| **Relief** | `(p, q) → [0, 1]` | Zero on cell borders (`r(0, q) = r(p, 0) = 0`) and kite-seam symmetric (`r(p, 1) = r(1, p)`), closed under convex combinations with seam-free neighbor joins. |
| **Light** | `(role, visibility, finish, tone) → color` | Shared across CPU meshes and raymarched analytic hulls. |

### Verified Invariants

- **Kite chart:** Splitting any convex `n`-gon into `n` bilinear kites (`vertex, edge midpoint, center, edge midpoint`) allows one relief formula `r(p, q)` on bays, Penrose rhombs, and foam pentagons. Keeping the shifted center within 90% of the edge-midpoint polygon prevented inversions across 2,769 audited kites.
- **Separable multigrid fold:** With lines `x · e_j + γ_j = k` and integer tile addresses `K`, `V(K) = Σ_j D_j(K_j)` guarantees planar parallelograms for grids, Miura-ori, Penrose P3, and Ammann-Beenker (audited area ratio `1.000000`, planarity within `5.14e-16 m`).
- **3D → 2D foam slice:** Intersecting a 3D power diagram with a wall plane reduces to a 2D power diagram with shifted weights `w_i - d_i²` (`0` mismatches in 5,000 samples). Adjacent walls cut the same crystal so cells meet around corners.
- **Corner & party-wall clearance:** Relief depth `|z| ≤ 0.32 · min(κ_0 · s, κ_1 · (L - s), δ)` (with `κ = sin α` at acute corners and `δ` the clearance to non-adjacent walls minus any depth already used by mass steps) keeps opposing reliefs separated by ≥36% of wall thickness. Per-bay step bounds enforce `depth ≤ 0.95 · s · tan(β / 2)` in wedges, strict non-overhang past party planes, and a `0.1 m` stop before carried upper-tier footprints.
- **Zero-backtracking collapse & load conservation:** Including a universal `flush` state in capsule collapse yielded `0` contradictions across 100 seeds. Bay-lattice conductance flow (`-∇·(k∇φ) = ρg`) conserved total support load within `9.63e-12`.
- **Four pruning rules that guided the transfer:** one mould (relief as a height field), convex cells only, closed-form formula before iterative solver, and no free-standing sticks/cages.

## 2. Unported Structural & Geometric Solvers (`neon-*`)

Algorithms already distilled into `grammars.brutalist` (Gray-Scott 2D Turing field, power-diagram slices, separable multigrid Penrose/Miura-ori, quadratic-residue depths, analytic cloth cushion, solar wall setbacks) are omitted here. The following standalone solvers were **not** transferred into `src/lib/` and remain research candidates (new T5 entries added to [docs/reference.html](../reference.html)):

| Source | Method | Key insight & why left out of `src/lib/` |
| --- | --- | --- |
| `neon-force-flow` | Matrix-free 2D Q4 plane-stress FEM + SIMP topology optimization (Jacobi-PCG, zero inner-loop allocations) | Produces organic Nervi-like stress ribs and arch voids, but full FEM/SIMP is heavy when only rib-width modulation is needed (replaced by scalar conductance load-flow in `brutalist`). |
| `neon-minimal-surfaces` | Tikhonov-regularized Dual Contouring with analytical SDF gradients and 3-tap SDF AO | Extracts sharp creases and Scherk/Gyroid/I-WP tunnels cleanly; omitted because multi-genus tunnels cannot demould and push triangle counts far past district budgets. |
| `neon-voxel-automata` | 20-state 3D Wave Function Collapse with load-path pruning and backtracking | Generates plug-in Kurokawa pods, cantilevers, and skybridge stubs, but requires backtracking/restarts and multi-building context; `brutalist` keeps a 3-state backtrack-free subset. |
| `neon-boolean-carving` | Exact deterministic 3D BSP solid subtraction | Handles arbitrary oblique/curved boolean rooms and coffered recesses; omitted because curved cuts break flat rectangular panel charts (only planar half-space corner cuts transferred). |
| `neon-origami-kinetic` | Closed-form 1-DOF rigid kinematics (Miura-ori, Waterbomb, Yoshimura) + Tachi bevel-miter thick-panel clearances | Enables kinematic fold animation without self-intersection; buildings in `city-core` are static, so only static multigrid folds transferred. |
| `neon-l-system-cantilever` | Context-sensitive architectural L-system with cantilever moment balance | Couples branch growth to structural overturning moments; flying buttresses and 3D waffle ribs were excluded as high-poly sticks, keeping only tray growth and corbels. |
| `neon-geodesic-voronoi` | 3D volumetric Weaire-Phelan and geodesic Laguerre cellular domes/drums | Produces full 3D space-frame cages and domes; omitted because cages are stick networks rather than wall shells. |
| `neon-raymarch-sdf` | Volumetric WGSL/TSL SDF raymarching (12 triangles per hull, 0 ms uniform morphing across Fillet, 3-level Menger, Capsules, Twist) | Transferred only as an optional single-box hero view (`facade_analytic`). Per-pixel raymarching scales with screen area, making city-wide streets too slow (see [print-and-light.md](print-and-light.md)). |

## 3. Unported 3D Spatial Routing & Support Solvers (`levels-*`, `skywalks`)

`Skyways` transferred the five core elevated patterns, SAT clearance auditing, and port reservations. The following `Space`-level routing experiments explored distinct mechanisms not present in `Skyways`:

| Source | Method | Guarantees & findings | Why not in `src/lib/` |
| --- | --- | --- | --- |
| `levels-01-corridor-bundle` | Backbone-first directional 3D A* on `Space` portals with reuse discount (`alpha: 0.35`, `turn: 6`) | Consolidates later trips onto earlier long corridors and assembles consecutive vertical portals into grounded switchback stair cores. | `Skyways` currently routes per pattern without dynamic corridor-sharing cost discounts (candidate in [reference.html](../reference.html)). |
| `levels-04-sky-plazas-atria` | Void-deck carving (`customizeOccupancy`) before free-cell classification | Carves open public datum levels out of tall buildings while leaving convex corner cells as structural cores. | Requires mutable pre-classification occupancy hooks not exposed on public `Space`. |
| `levels-05-vertical-cores-ramps` | Folded switchback ramp layout beside 1-floor vertical shafts | Places flights, switchback landings, and threshold plates directly on claimed cell footprints and verifies wall clearance. | Belongs with architectural circulation (tracked in `vertical-houses`), not exterior `Skyways`. |
| `levels-06-stacked-decks` | Two-level stacked elevated city per bank with shared vertical interchange hubs | Couples a Plus-15 deck level, a sparse upper canopy level, and shared riser/hub transfers across levels. | Multi-deck hub hierarchy goes beyond single-tier `Skyways` patterns. |
| `levels-07-lazy-theta-diagonal` | Lazy Theta* on 3D `Space` portal graphs vs. A* baseline | Shortens diagonal bridge paths across open air via line-of-sight pruning on portal visibility. | `Skyways` uses explicit pattern chords and Bezier/Catmull-Rom curves instead of free-space graph search. |
| `levels-08-utility-corridors` | Multi-profile utility routing over free `Space` cells with PathFinder-style negotiated congestion | Excludes occupied cells and iteratively rips up and reroutes congested edges using historical overload penalties to pack distinct service profiles. | Outside pedestrian `Paths`/`Skyways` scope (T0; negotiated congestion tracked in [reference.html](../reference.html)). |
| `levels-09-sponge-piers` | 1D Dynamic Programming for pier & roof-strut placement along elevated webs | Independently audited for zero river/building collisions, full `1.2 m` facade-clearance discs down to ground, parabolic arch obstacle clamping (skipped if clearance `< 0.85 m`), and zero touchdowns in protected sponge zones (`open`, `plaza`, parks, riparian buffers). | `Skyways` does not yet generate structural pier/arch substructures; strong candidate if viaduct structures are added. |
| `levels-10-voronoi-space-web` | Polyhedral 3D Voronoi/BCC routing with parallel-transported Catmull-Rom splines | Audited at `≤ 0.35 m` cross-section spacing: strict `30°` max ribbon grade (steeper hops convert to vertical lift/stair cores with landings), zero twist via `Curve.computeFrenetFrames`, grounded pod/tripod supports. | `Space` supports BCC/Voronoi lattices (`demos/space_subsoil`), while `Skyways` stays orthogonal/facade-aligned. |
| `skywalks` | MST + t-spanner topology with turn penalty and bundling over `Space` | Demonstrated that combining MST backbone + bounded-stretch spanner reduces bridge count while bounding walk detours. | Superseded by `Skyways` pattern composition (`gallery` + `spine` + `tags`). |

## 4. Urban Street & Crossing Invariants (`city-flow`)

The `city-flow` prototype established the metric defaults carried into `Paths` and `City` (`laneWidth: 3.2 m`, `maxWidth: 10 m`, `quayWidth: 7 m`, `bridgeWidth: 4 m`, `bridgeSpan: 60 m`, `maxGrade: 0.08`, `detourThreshold: 2.5`) and verified that local block demolition (`blocks: { [key]: 'plaza' }`) and per-edge width overrides (`scope`) preserve adjacent street accessibility without cascading full-district rebuilds.
