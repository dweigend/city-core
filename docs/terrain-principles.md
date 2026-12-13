# Terrain Generation Principles

Reference guide to the landscape generation techniques used across `city-core` and its predecessor study codebase (`city-game-design-system`), grouped by mathematical principle, visual character, and architectural fit (`A7`, `B4`, `T0–T6`).

## 1. Two Fundamental Paradigms

Every procedural terrain technique falls into one of two families with distinct architectural trade-offs:

1. **Pointwise local fields (`O(1)` per `(x, z)`):** Evaluate height directly from deterministic world coordinates and a seed (e.g., Simplex fBm, ridged multifractal, domain warping, asymmetric valley terraces, elliptical massifs, sine-generated meanders). They extend seamlessly to an **infinite horizon** (`CityRenderer({ horizon })`) and jump to any simulation `step` in constant time.
2. **Global grid solvers (finite working domain):** Require a bounded lattice because height or water at one point depends on neighbors across the basin (e.g., Priority-Flood depression filling, D8 flow accumulation, side lakes, hydraulic/thermal erosion, path-dependent meander cutoffs). They produce authentic hydrological connectivity inside the focus region and blend cleanly into a pointwise `O(1)` field beyond it.

```mermaid
flowchart LR
    P["Pointwise O(1) Fields (Infinite Horizon Ready)\nfBm · Ridged · Domain Warp · Valley Terraces · Elliptical Massifs · Kinematic Meander"]
    G["Finite Grid Solvers (Local Catchment Focus)\nPriority-Flood · D8 Drainage · Side Lakes · Droplet/Thermal Erosion · Oxbow Cutoffs"]
    CPU["CPU Truth (src/lib/sim/terrain/ · A7 · Bun B7)\nDeterministic Float32 height/water/shore queries"]
    GPU["GPU Appearance (src/lib/gpu/ · A8 · 0 Readback)\nSingle tiled WebGPU/TSL mesh · textureLoad · fwidth contours"]

    P --> CPU
    G --> CPU
    CPU --> GPU
```

---

## 2. The "Valley-First" Composition

Instead of relying on unstructured noise and hoping a buildable valley appears, a geomorphological **valley-first** pipeline establishes the river corridor first, shapes buildable urban terraces around it, and gates surrounding mountains away from the valley floor:

![Valley-First Composition — Four Core Building Blocks](assets/terrain-valley-first.png)

- **A · Sine-Generated Meander Guide (Langbein & Leopold):** Integrates the channel heading angle `theta(s) = bearing + A * cos(2 * pi * s / lambda + phi)` along arc length `s` instead of offsetting a rigid sine wave. Bisection solves amplitude `A` to match a target `sinuosity` ratio.
- **B · Asymmetric Valley Terraces:** Along a gently sloping valley datum, cross-sectional height rises from the river trough into a wide floodplain and two smoothstep benches (`lower` and `upper`) on the open side, contrasted with a steeper slope on the close side — creating legible, buildable settlement ground automatically.
- **C · Elliptical Massif Uplifts with Valley Gate:** Places rotated elliptical domes `(1 - d^2)^k` on a jittered macro-grid (evaluated over a local 3×3 neighborhood in `O(1)`). A smooth distance gate from the river trough keeps mountains framing the valley rather than blocking the river corridor.
- **D · Priority-Flood, D8 Drainage & Side Lakes (Barnes et al.):** Fills closed depressions inward from domain edges in exact integer millimeters, routes steepest-descent D8 flow, accumulates catchment area to size channel widths (hydraulic geometry), and identifies side lakes and their spill barriers.

---

## 3. Procedural Noise Fields & Physical Erosion

Pointwise noise fields provide organic relief everywhere and scale effortlessly to infinite horizons, while physical erosion solvers add realistic gullies, talus aprons, and valley incisions on finite grids:

![Procedural Noise Fields & Erosion — 2D Contour Maps and 1D Cross-Sections](assets/terrain-noise-and-erosion.png)

- **Simplex / Perlin fBm:** Sums multiple octaves with shrinking amplitude and rising frequency (`lacunarity`, `gain`). Produces rolling, organic hills. In `city-core`, CPU truth uses a B4-compliant seeded implementation ported via `city-reference` (never `Math.random` or three.js noise helpers).
- **Ridged Multifractal:** Transforms each octave via `(1 - |noise|)^2`, turning zero crossings into sharp mountain crests and alpine spines.
- **Domain Warping:** Perturbs sample coordinates `(x, z)` with one or two noise offsets before evaluating the final height field (`f(p + w(p))`), breaking grid-aligned symmetry and producing sweeping geological folds.
- **Hydraulic Droplet & Thermal Erosion:** Simulates virtual raindrops that incise gullies according to sediment capacity and deposit alluvium in lowlands, paired with thermal/talus relaxation that smooths slopes steeper than the angle of repose.

### Hybrid Synthesis: Buildable Valley + Natural Geology (`uplandMask`)

To combine urban buildability with natural topographic character in a single `O(1)` world-space evaluator, `city-core` separates structure by distance from the river corridor:

- **Macro valley frame:** Sine-generated meander guide (with subtle long-wavelength world-space domain warp so infinite horizons never repeat artificially), asymmetric floodplain, two calm `smoothstep` terraces, and corridor-gated elliptical massifs.
- **Natural world-space geology (`roughness`, `0..1`, default `0.55`):** Fixed-wavelength Simplex fBm and ridged octaves (`180 m`, `75 m`, `30 m`, `14 m`) create natural ridges, side gullies, organic contours, and small basin ponds.
- **Floodplain calm mask (`uplandMask`):** Attenuates geological roughness to ~5–10% across the floodplain and lower urban terrace so city plots stay calm and legible, while unlocking full natural ridges and contours on the surrounding valley walls and massifs.

---

## 4. Complete Method Comparison

| Category | Method | Core Mechanism | Visual Character | Pointwise `O(1)` & Infinite? | `city-core` Triage / Status |
| --- | --- | --- | --- | --- | --- |
| **Geomorphological** | **Sine-Generated Meander** | Heading angle integrates cosine along arc length; bisection calibrates `sinuosity`. | Natural sweeping river bends. | Yes (along valley axis) | 🟢 `water-sine-meander.ts` ([index.html](index.html)) |
| **Geomorphological** | **Asymmetric Valley Terraces** | Floodplain + two smoothstep benches + apron relative to sloping valley datum. | Legible valleys with flat buildable benches. | Yes (`(station, across)`) | Active in Slice 1 (`T2`/`T3`) |
| **Geomorphological** | **Elliptical Massif Uplifts** | Jittered macro-grid of rotated elliptical domes `(1 - d^2)^k` gated by trough distance. | Soft surrounding massifs framing an open valley. | Yes (flat 9-cell offset table) | Active in Slice 1 (`T2`/`T3`) |
| **Geomorphological** | **Incised Trough + Slope Limit** | Monotone descending breakline along channel + local slope cap pass. | Guaranteed downhill flow without cliffs. | No (grid pass) | Deferred (`T0` — descending channel inline in Slice 1) |
| **Hydrology** | **Priority-Flood + D8 Drainage** | Edge-inward priority queue fills pits (integer mm); steepest descent accumulates area. | Authentic tributaries, scaled widths, side lakes. | No (finite lattice) | 🔴 T5 in [reference.html](reference.html) |
| **Time Evolution** | **Kinematic Meander** | Closed-form phase shift of meander curve as a function of `(seed, step)`. | Deterministic migration; `O(1)` time jumps. | Yes | Active in Slice 2 (`mobility` + `cityScene.tick`) |
| **Time Evolution** | **Channel Migration & Oxbows** | Curvature + bank resistance move channel per step; narrow necks cut off into oxbows. | Living river history, point bars, oxbow lakes. | No (path-dependent) | 🔴 T5 in [reference.html](reference.html) |
| **Analytical** | **Piecewise Profiles & Value Noise** | `flat`, `slope`, `terrace` (step + ramp) plus light value-noise modulation. | Clean architectural test sites. | Yes | Covered by `relief: 0` & `roughness: 0` |
| **Procedural Fields** | **Simplex / Perlin fBm** | Multi-octave seeded gradient noise summed across fixed meter wavelengths. | Rolling hills; seamless infinite horizon. | **Yes** | 🟢 `noise-simplex-2d.ts` ([index.html](index.html)) |
| **Procedural Fields** | **Ridged Multifractal** | Inverted absolute octaves `(1 - \|n\|)^2` masked by `uplandMask` & `roughness`. | Sharp mountain ridges and folded spines. | **Yes** | Active in Slice 1 (`T2` over seeded noise) |
| **Procedural Fields** | **Domain Warping** | Displace `(x, z)` via auxiliary noise before final height evaluation. | Flowing asymmetric folds without repetition. | **Yes** | Active in Slice 1 (`T2` over seeded noise) |
| **Procedural Fields** | **Voronoi / Distance Fields (SDF)** | Distance to seeded sites, edges, or island/valley masks. | Plates, basins, islands, angular rock forms. | **Yes** | T1 GPU (`mx_worley_noise`) / T2 CPU (`T0`) |
| **Physical Erosion** | **Hydraulic Droplet Erosion** | Virtual droplets carry/deposit sediment downhill by capacity. | Realistic gullies, V-valleys, alluvial fans. | No (iterative grid) | 🔴 T5 in [reference.html](reference.html) |
| **Physical Erosion** | **Thermal / Talus Erosion** | Material above angle of repose slides to lower neighbors. | Natural scree slopes and rounded foothills. | No (iterative grid) | 🔴 T5 in [reference.html](reference.html) |
| **Physical Erosion** | **Stream-Power Erosion** | Integrates `uplift - k * area^m * slope^n` over time steps. | Large-scale mountain ranges & river networks. | No (iterative grid) | 🔴 T5 in [reference.html](reference.html) |

---

## 5. Available Functions & Public API Overview

`city-core` exposes **one** terrain `CityNode` class (`Terrain`) and keeps all terrain inputs generative and patchable via `setValues(patch)` (no separate `addValues`, `Landform`, `Sea`, or `River` node classes).

### Verified Study Functions (`../city-reference` → 🟢 in [index.html](index.html))

| Function | Source | Purpose |
| --- | --- | --- |
| `noise-simplex-2d.ts` | Jonas Wagner (MIT), seeded Mulberry32/rng | Deterministic CPU 2D Simplex noise (`B4` compliant, zero `Math.random`). |
| `water-sine-meander.ts` | Langbein & Leopold (1966, USGS 422-H) | Calibrated sine-generated river centerline with periodic world-space projection. |

### `Terrain` Public Parameters & Methods

| Member | Unit / Type | Default | Description |
| --- | --- | --- | --- |
| `size` | meters | `256` | Square extent centered on `(0, 0)`. Increasing `size` reveals more of the identical world-space field (never stretches). |
| `spacing` | meters | `2` | Exact sample grid interval anchored at world origin `(0, 0)`. |
| `relief` | meters (`>= 0`) | `0` | Vertical scale of valley slopes and framing massifs (`0` = flat plane). |
| `terraces` | ratio (`0..1`) | `0` | Blends valley cross-section from smooth ramp to two calm buildable terrace benches. |
| `roughness` | ratio (`0..1`) | `0.55` | Natural geological detail on outer slopes & massifs (`0` = smooth study model, `1` = rugged). |
| `runoff` | ratio (`0..1`) | `0` | Activates and scales the carved generative river channel (`0` = dry). |
| `sinuosity` | ratio (`0..1`) | `0` | Controls excess guide length up to 32%, scaled by the pattern. |
| `riverPattern` | string | `'auto'` | Picks by seed and relief or accepts `'meander'`, `'bend'`, `'braided'` or `'straight'`. |
| `sea` | `number \| null` (m) | `null` | Optional horizontal sea level datum (`null` = disabled). |
| `mobility` *(Slice 2)* | ratio (`0..1`) | `0` | Closed-form river meander migration speed driven by `cityScene.tick(n)`. |
| `setValues(patch)` | partial merge | — | Atomically validates (`RangeError`) and updates only supplied keys. |
| `reroll()` / `variants(n)` | deterministic (`A6`) | — | Generates independent seeded landscape variations with zero manual coordinates. |
| `toJSON()` / `fromJSON()` | inputs only (`A3`) | — | Omits default inputs. Replay the scene step after restoring a moving river. |
| `heightAt(x, z)` | meters | — | CPU ground height interpolated on the exact rendered `PlaneGeometry` triangle. |
| `gradeAt(x, z)` | rise / run | — | Dimensionless ground slope on the same triangle. |
| `waterAt(x, z)` | `number \| null` (m) | — | Water elevation in meters on wet points, `null` on dry land. |
| `shoreAt(x, z)` | `number \| null` (m) | — | Signed vertical clearance `ground - water` (`< 0` wet, `0` shoreline, `null` when no water source exists). |

All patterns share the same calibrated guide and bank profile. A bend adds odd third harmonics to the heading. Braided reaches open two channels around dry bars where the shared water level permits. The straight guide retains the long valley drift.

At each absolute scene step the guide advances by `(0.25 × mobility × step) mod period` meters. A hyperbolic tangent limits lateral motion to 12 m. Two static wall probes narrow the channel and reduce migration in gorges. Guide curvature shapes inner shoals and outer cut banks. Terraces stay fixed. A dry or stationary channel reuses its surface across ticks.

---

## 6. Hello World & Progressive Landscape Script

Every constructor works without arguments (Level 0 = flat dry ground). Complexity layers cleanly via `setValues(...)` and `CityRenderer({ horizon })`:

```ts
import { CityRenderer, CityScene, Grid, Terrain } from 'city-core';

// Level 0 · Hello World (flat, dry, visible with zero arguments)
const cityScene = new CityScene({ seed: 42 });
const valleyTerrain = new Terrain({ name: 'valley-terrain' });
cityScene.add(valleyTerrain);

// Level 1 · Generative relief, buildable terraces & natural geology
valleyTerrain.setValues({
	size: 512,
	spacing: 2,
	relief: 72,
	terraces: 0.4,
	roughness: 0.55
});

// Level 2 · Generative meandering river & coastal sea level
valleyTerrain.setValues({
	runoff: 0.68,
	sinuosity: 0.83,
	sea: 3
});

// Level 3 · The channel moves within a stationary floodplain
valleyTerrain.setValues({ riverPattern: 'bend', mobility: 0.8 });
cityScene.tick(120);

// Level 4 · All child districts share the root's stitched, terrain-aware snapshot.
const cityGrid = new Grid({
	name: 'city-grid',
	adapt: { terrain: 'height', shore: 'morph', maxGrade: 0.35 }
});
cityScene.add(cityGrid);

// Headless CPU truth (runs in Bun without a canvas, B7)
const centerHeight = valleyTerrain.heightAt(0, 0);
const centerWater = valleyTerrain.waterAt(0, 0);

// Render with the unified tiled WebGPU/TSL pipeline
const cityRenderer = new CityRenderer({ canvas, horizon: 3000 });
await cityRenderer.init();
cityRenderer.render(cityScene, camera);
```

---

### Level 4 · Shared corners and terrain boundaries

Grid probes each half-edge across every intersected terrain triangle. Shore clearance is continuous,
so a sign change brackets a bank for bisection. Grade is constant within a triangle, so the slope
boundary is the edge where adjacent grades straddle the threshold. The closest crossing wins,
with shore first on a tie. Movement is capped at 40% of the shortest incident edge. Grid tries
full, half, quarter and eighth steps against all incident faces. Exposed edges and district corners
stay fixed. Shared seam stops can slide only along their seam.

Each update starts from the planar mesh. The cell addresses, twins and indices survive terrain
edits, rerolls and clock ticks. Height sampling follows the resulting XZ coordinates. In
`/lab/terrain`, **Show grid** enables the square and quad districts. Their overlay adds one draw
and follows the same triangle boundaries as the CPU probes.

### Camera-driven horizon

`cityRenderer.horizon` controls the display radius in meters. The default `null` and zero select
the finite crop. During flight the renderer loads up to four new 32-cell tiles per frame, nearest
first with a forward bias. A 13 × 13 array reuses wrapped slots. Each page contains 33 × 33
ground and water samples at the current river phase. Ticks refresh only pages with moving beds.
The pitch is the smallest multiple of `terrain.spacing` that covers the radius in six tile widths.
The finite grid overlay follows these display triangles. CPU probes retain their original resolution.

The vertex shader uses a snapped local origin and a CPU-composed model-view matrix. Ground,
water and grid fade into the background over the outer 28% of the fully loaded radius. Keep
rendering after a camera jump so the window can fill without emitting scene changes.

## 7. `city-core` Architectural & Coding Rules

- **Minimal 4-Module DAG (`A1`, `A2`):** `CityRenderer → Grid → Terrain → CityScene` (every arrow means "reads"). `Grid` finds sibling `Terrain` via `CityScene.children` and pull-caches on surface identity — zero event listeners between `Grid` and `Terrain`.
- **CPU Truth (`A7`, `B7`):** Every height, slope, water level, and shoreline queried by `Grid`, `Space`, `Paths`, `House`, or `toJSON()` is computed deterministically on the CPU in `src/lib/sim/terrain/`. GPU shaders never feed back into simulation state.
- **Deterministic Randomness (`B4`, `A6`):** Never use `Math.random()`, `MathUtils.seededRandom`, or three.js `SimplexNoise`/`ImprovedNoise` in CPU truth. Derive all seeds from `hashSeed` and port missing noise/hydrology algorithms through `../city-reference` first (`T5`).
- **Unified Rendering (`A5`, `A8`):** `CityRenderer` reads CPU terrain samples into a single tiled WebGPU/TSL pipeline (`textureLoad` vertex displacement, analytical normals, `fwidth` contour lines, uniform styling). Extending to an infinite horizon (`new CityRenderer({ canvas, horizon })`) streams additional tiles from the same `O(1)` terrain field without duplicating materials or changing scene inputs (`A3`).
- **Code Craft (`docs/coding-standards.md`):** Specific domain variable names everywhere, zero nested `for` loops (extract pure helpers or flat offset tables), zero hidden magic numbers (named documented constants), clean early returns, minimal isolated module dependencies, `<= 200` lines/file, `<= 35` lines/fn, max nesting `2`, complexity `<= 15`, 0 Biome errors & 0 warnings.
- **Related docs:** [syntax.md](syntax.md) · [grid.md](grid.md) · [coding-standards.md](coding-standards.md) · [structure.md](structure.md) · [index.html](index.html) · [reference.html](reference.html).
