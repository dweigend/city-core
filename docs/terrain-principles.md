# Terrain Generation Principles

The CPU evaluates one deterministic landscape in world meters. The GPU displays it as a shaded contour map. The method comparison below also lists techniques considered for future work.

## 1. Two Fundamental Paradigms

The current terrain uses pointwise fields. Grid solvers remain study candidates.

1. **Pointwise local fields (`O(1)` per `(x, z)`):** Evaluate height directly from deterministic world coordinates and a seed (e.g., Simplex fBm, ridged multifractal, domain warping, asymmetric valley terraces, strip-cell drainage, sine-generated meanders). They extend seamlessly to an **infinite horizon** (`CityRenderer({ horizon })`) and jump to any simulation `step` in constant time.
2. **Global grid solvers (finite working domain):** Require a bounded lattice because height or water at one point depends on neighbors across the basin (e.g., Priority-Flood depression filling, D8 flow accumulation, side lakes, hydraulic/thermal erosion, path-dependent meander cutoffs). A finite solver would need a boundary condition where it meets the surrounding field.

```mermaid
flowchart LR
    P["Pointwise O(1) Fields (Infinite Horizon Ready)\nfBm · Ridged · Domain Warp · Valley Terraces · Tributaries · Kinematic Meander"]
    G["Finite Grid Solvers (Local Catchment Focus)\nPriority-Flood · D8 Drainage · Side Lakes · Droplet/Thermal Erosion · Oxbow Cutoffs"]
    CPU["CPU Truth (src/lib/sim/terrain/ · A7 · Bun B7)\nDeterministic Float32 height/water/shore queries"]
    GPU["GPU Appearance (src/lib/gpu/ · A8 · 0 Readback)\nSingle tiled WebGPU/TSL mesh · textureLoad · fwidth contours"]

    P --> CPU
    G -. potential extension .-> CPU
    CPU --> GPU
```

---

## 2. Plateau minus drainage network

All horizontal coordinates are world meters. The following internal functions compute a fixed height at any point without consulting a raster, erosion history or neighboring tiles.

- `massif-uplift.ts` rotates each seed's rock strike and warps the short axis of a 2,400 × 900 m ridge field. Broad swells vary the high ground independently of the river.
- `valley-course.ts` combines two sinusoidal bends with different periods. The tangent corrects lateral distance and the second derivative puts the steeper wall on the outside of each bend. Mean half-width varies from 25 to 170 m. Only the trunk floor descends, as `relief × (0.14 − 0.25 × tanh(station / 10000))`. For 72 m of relief the initial gradient is 0.18%.
- `valley-profile.ts` blends the inner slope with two terrace benches. A polynomial smooth minimum merges the walls, side valleys and plateau. A one-sided cubic smooth maximum eases the first 1.2% of relief above the local floodplain into the hillside. Its slope matches the floor at the foot and the original hillside at the upper end. The outer catchments fold around dry receiving valleys beyond warped divides.
- `drainage-network.ts` searches three oblique strips on the current bank. Tributaries enter at a nominal 67.5° with 300 m mean spacing. Their beds rise quadratically toward individual heads. A separate three-strip search cuts smaller hollows at 85 m spacing along the winning tributary. This produces directional V-shaped contours in constant time. The dry branches model relief only. Local depressions remain possible.
- `terrain-field.ts` fits the calibrated sine-generated channel to that fixed floor. The stage follows the floor with 1.4 m of freeboard until sea level takes over. The two water sources share one water table.

---

## 3. Procedural Noise Fields & Physical Erosion

Pointwise noise fields provide organic relief everywhere and scale effortlessly to infinite horizons, while physical erosion solvers add realistic gullies, talus aprons, and valley incisions on finite grids:

![Procedural Noise Fields & Erosion — 2D Contour Maps and 1D Cross-Sections](assets/terrain-noise-and-erosion.png)

- **Simplex / Perlin fBm:** Sums multiple octaves with shrinking amplitude and rising frequency (`lacunarity`, `gain`). Produces rolling, organic hills. The current terrain samples seeded Simplex noise at individual geological scales.
- **Ridged Multifractal:** Transforms each octave via `(1 - |noise|)^2`, turning zero crossings into sharp mountain crests and alpine spines.
- **Domain Warping:** Perturbs sample coordinates `(x, z)` with one or two noise offsets before evaluating the final height field (`f(p + w(p))`), breaking grid-aligned symmetry and producing sweeping geological folds.
- **Hydraulic Droplet & Thermal Erosion:** Simulates virtual raindrops that incise gullies according to sediment capacity and deposit alluvium in lowlands, paired with thermal/talus relaxation that smooths slopes steeper than the angle of repose.

### Relief detail and appearance

`roughness` controls transverse distortion, side hollows and a 42 m outcrop octave gated to the walls. Broad ridges and the primary drainage network remain visible at zero roughness. The lower floodplain stays clear of outcrop detail.

`terrain-material.ts` lights smooth terrain normals from the northwest at 45°. Warm sun and cool ambient light (0.48) reveal the valley walls. Meadow green gives way to warm sage with increasing clearance above the water table, or absolute elevation when water is disabled. Steep slopes expose neutral warm-grey rock. A narrow gravel band marks the shore. Interpolated depth alone shades water from turquoise to deep blue.

Index contours mark every 25 m of absolute elevation. Finer 5 m contours fade first as `fwidth` grows. The two masks combine by maximum so index lines keep the same weight where both intervals coincide. The lab inherits `cityRenderer.terrainStyle.contours = 0.55`. Contours and wireframe both update through uniforms without rebuilding the terrain.

---

## 4. Complete Method Comparison

| Category | Method | Core Mechanism | Visual Character | Pointwise `O(1)` & Infinite? | `city-core` Triage / Status |
| --- | --- | --- | --- | --- | --- |
| **Geomorphological** | **Sine-Generated Meander** | Heading angle integrates cosine along arc length; bisection calibrates `sinuosity`. | Natural sweeping river bends. | Yes (along valley axis) | 🟢 `water-sine-meander.ts` ([index.html](index.html)) |
| **Geomorphological** | **Asymmetric Valley Terraces** | Floodplain + two smoothstep benches + apron relative to sloping valley datum. | Legible valleys with flat buildable benches. | Yes (`(station, across)`) | Active in `valley-profile.ts` (T3) |
| **Geomorphological** | **Strip-cell drainage** | Two local searches for oblique tributaries and hollows. | Interlocking spurs and upstream contour notches. | Yes | Active in `drainage-network.ts` (T3) |
| **Geomorphological** | **Incised Trough + Slope Limit** | Monotone descending breakline along channel + local slope cap pass. | Guaranteed downhill flow without cliffs. | No (grid pass) | Deferred (`T0` — descending floor in `valley-course.ts`) |
| **Hydrology** | **Priority-Flood + D8 Drainage** | Edge-inward priority queue fills pits (integer mm); steepest descent accumulates area. | Authentic tributaries, scaled widths, side lakes. | No (finite lattice) | 🔴 T5 in [reference.html](reference.html) |
| **Time Evolution** | **Kinematic Meander** | Closed-form phase shift of meander curve as a function of `(seed, step)`. | Deterministic migration; `O(1)` time jumps. | Yes | Active in `terrain-field.ts` |
| **Time Evolution** | **Channel Migration & Oxbows** | Curvature + bank resistance move channel per step; narrow necks cut off into oxbows. | Living river history, point bars, oxbow lakes. | No (path-dependent) | 🔴 T5 in [reference.html](reference.html) |
| **Analytical** | **Piecewise Profiles & Value Noise** | `flat`, `slope`, `terrace` (step + ramp) plus light value-noise modulation. | Clean architectural test sites. | Yes | Flat terrain with `relief: 0` and `runoff: 0` |
| **Procedural Fields** | **Simplex / Perlin fBm** | Multi-octave seeded gradient noise summed across fixed meter wavelengths. | Rolling hills; seamless infinite horizon. | **Yes** | 🟢 `noise-simplex-2d.ts` ([index.html](index.html)) |
| **Procedural Fields** | **Ridged uplift** | Squared inverse absolute noise across a warped rock strike. | Sharp mountain ridges and folded spines. | **Yes** | Active (T2 over seeded noise) |
| **Procedural Fields** | **Domain Warping** | Displace `(x, z)` via auxiliary noise before final height evaluation. | Flowing asymmetric folds without repetition. | **Yes** | Active (T2 over seeded noise) |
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
| `relief` | meters (`>= 0`) | `0` | Vertical scale of valley slopes and framing massifs. A river can still incise flat terrain. |
| `terraces` | ratio (`0..1`) | `0` | Blends valley cross-section from smooth ramp to two calm buildable terrace benches. |
| `roughness` | ratio (`0..1`) | `0.55` | Strength of wall distortion, secondary hollows and outcrop detail. |
| `runoff` | ratio (`0..1`) | `0` | Activates and scales the carved generative river channel (`0` disables the river). |
| `sinuosity` | ratio (`0..1`) | `0` | Controls excess guide length up to 32% at bend-train peaks, scaled by the pattern; calm reaches retain 35% of bend amplitude. |
| `riverPattern` | string | `'auto'` | Picks by seed and relief or accepts `'meander'`, `'bend'`, `'braided'` or `'straight'`. |
| `sea` | `number \| null` (m) | `null` | Optional horizontal sea level datum (`null` = disabled). |
| `mobility` | ratio (`0..1`) | `0` | Closed-form river meander migration speed driven by `cityScene.tick(n)`. |
| `setValues(patch)` | partial merge | — | Atomically validates (`RangeError`) and updates only supplied keys. |
| `reroll()` / `variants(n)` | deterministic (`A6`) | — | Generates independent seeded landscape variations with zero manual coordinates. |
| `toJSON()` / `fromJSON()` | inputs only (`A3`) | — | Omits default inputs. Replay the scene step after restoring a moving river. |
| `heightAt(x, z)` | meters | — | CPU ground height interpolated on the finite raster triangle. |
| `gradeAt(x, z)` | rise / run | — | Dimensionless ground slope on the same triangle. |
| `waterAt(x, z)` | `number \| null` (m) | — | Water elevation in meters on wet points, `null` on dry land. |
| `shoreAt(x, z)` | `number \| null` (m) | — | Signed vertical clearance `ground - water` (`< 0` wet, `0` shoreline, `null` when no water source exists). |

All patterns share the same calibrated guide and bank profile. A bend adds odd third harmonics to the heading. Braided reaches group island openings into clusters separated by single-thread reaches where the shared water level permits. The straight guide retains the long valley drift.

For a moving channel the guide advances by `(0.25 × mobility × step) mod period` meters. A hyperbolic tangent limits lateral motion to 12 m. Local valley width and a seeded bend-train envelope scale the guide's lateral displacement for both fixed and moving channels, so gorges and calm reaches straighten the channel. The same scale adjusts the guide tangent used to project channel width and the curvature that shapes inner shoals and outer cut banks. Terraces stay fixed. A dry or stationary channel reuses its surface across ticks.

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
the finite crop. During flight the renderer loads up to four new 50-cell tiles per frame, nearest
first with a forward bias. A 13 × 13 array reuses wrapped slots. Each page contains 53 × 53
RG32F samples including a one-texel halo for central differences. Dry static tiles skip the water draw. Ticks refresh only pages with moving beds.
The pitch is the smallest multiple of `terrain.spacing` that covers the radius in six tile widths.
At a 2 m simulation pitch this gives 6 m samples at 1,800 m and 8 m at 2,400 m. The finite grid overlay follows these display triangles. CPU probes retain their original resolution.

The vertex shader uses a snapped local origin and a CPU-composed model-view matrix. Ground,
water and grid use distance haze and merge into the sky over the outer 28% of the loaded radius. Keep
rendering after a camera jump so the window can fill without emitting scene changes.

## 7. `city-core` Architectural & Coding Rules

- **Minimal 4-Module DAG (`A1`, `A2`):** `CityRenderer → Grid → Terrain → CityScene` (every arrow means "reads"). `Grid` finds sibling `Terrain` via `CityScene.children` and pull-caches on surface identity — zero event listeners between `Grid` and `Terrain`.
- **CPU Truth (`A7`, `B7`):** Every height, slope, water level, and shoreline queried by `Grid`, `Space`, `Paths`, `House`, or `toJSON()` is computed deterministically on the CPU in `src/lib/sim/terrain/`. GPU shaders never feed back into simulation state.
- **Deterministic Randomness (`B4`, `A6`):** Never use `Math.random()`, `MathUtils.seededRandom`, or three.js `SimplexNoise`/`ImprovedNoise` in CPU truth. Derive all seeds from `hashSeed` and port missing noise/hydrology algorithms through `../city-reference` first (`T5`).
- **Unified Rendering (`A5`, `A8`):** `CityRenderer` reads CPU terrain samples into a single tiled WebGPU/TSL pipeline (`textureLoad` vertex displacement, central-difference normals, `fwidth` contour lines, uniform styling). Extending to an infinite horizon (`new CityRenderer({ canvas, horizon })`) streams additional tiles from the same `O(1)` terrain field without duplicating materials or changing scene inputs (`A3`).
- **Code Craft (`docs/coding-standards.md`):** Specific domain variable names everywhere, zero nested `for` loops (extract pure helpers or flat offset tables), zero hidden magic numbers (named documented constants), clean early returns, minimal isolated module dependencies, `<= 200` lines/file, `<= 35` lines/fn, max nesting `2`, complexity `<= 15`, 0 Biome errors & 0 warnings.
- **Related docs:** [syntax.md](syntax.md) · [grid.md](grid.md) · [coding-standards.md](coding-standards.md) · [structure.md](structure.md) · [index.html](index.html) · [reference.html](reference.html).
