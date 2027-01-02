# Rendering, Shader & Performance Findings

Hardware-measured GPU/CPU findings, WGSL/TSL optimization lessons, and art-direction architecture distilled from retired rendering studies. All timings below were measured on **AMD Radeon 610M (RDNA 2, RADV 26.2.4, native Vulkan WebGPU / ANGLE Vulkan WebGL2)** in headless Chrome 159 at DPR 1.

## 1. Living Facade & Flora Performance Pass

Workload: `courtyard-block` (384 hanging strands), `1600 × 1000`, MSAA enabled, editor closed (`PERFORMANCE-eco-opt.md`).

### Measured Results (Before → After)

| Backend & Look | FPS | GPU p50 (ms) | CPU p50 (ms) | Physics p50 (ms) | Eco / Total Draws | Total Triangles |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| WebGPU · `gouache` | 38.12 → **40.59** | 25.70 → **23.37** | 1.60 → 1.60 | 0.70 → 0.60 | 24/56 → **23/50** | 2.06M → 1.94M |
| WebGPU · `riso` | 30.85 → **35.08** | 31.63 → **27.72** | 1.80 → 1.40 | 0.80 → 0.60 | 24/56 → **23/50** | 2.06M → 1.94M |
| WebGPU · `winter` | 51.90 → **60.00** | 18.21 → **14.39** | 1.30 → 1.30 | 0.50 → 0.30 | 24/56 → **16/39** | 2.06M → 1.29M |
| WebGL2 · `gouache` | 33.76 → **38.85** | 28.56 → **25.85** | 7.40 → **3.30** | 5.00 → **1.80** | 24/56 → **23/50** | 2.06M → 1.94M |
| WebGL2 · `winter` | 46.86 → **60.00** | 20.85 → **16.58** | 6.40 → **2.40** | 5.40 → **1.70** | 24/56 → **16/39** | 2.06M → 1.29M |

### Techniques That Paid Off

- **Padded shared field atlases per orientation:** Merging wall and deck moisture/sunlight textures cut standalone WebGPU draws (`water-irrigation` 15 → 10, `vertical-pioneer-flora` 12 → 8, `ecological-succession` 16 → 10) while keeping metric paint coordinates intact.
- **Shadow-map sizing & selective shadow casters:** Reducing the courtyard shadow map from `4096²` (62 m window) to `2048²` (40 m window with scaled filter radius) saved ~1.1 ms GPU time; disabling shadows on tiny moss and fissure tufts trimmed ~44k shadow triangles with minimal visual delta.
- **Low-allocation WebGL2 wind specialization:** Eliminating 179 per-frame 4-element pose arrays and per-frame pioneer buffer copies reduced V8 sampled allocation traffic over 120 steps from **1.52 GB to 29.9 MB** (736k → 14.5k samples) and WebGL2 physics p50 from 5.0 ms to 1.8 ms, with **0 m** maximum position drift against the reference 240 Hz solver across 384 strands (under the ecosystem's zero sphere-collider assumption).
- **Varying budget:** Compiling every foliage shader family kept the maximum varying count at **15 locations**, safely within WebGPU/WebGL2 limits.
- **Open gap:** Spring scenes with ~2M triangles remain below 55–60 FPS on integrated RDNA 2 without LOD/culling reductions (which is why `experiments/plants` explores GPU culling separately).

## 2. Brutalist & Industrial Shader Discipline

- **RADV fragment register gates (`brutalist-avantgarde`):** Documented target budgets of `≤ 120 ALU / 32 VGPR` (glass), `≤ 300 ALU / 40 VGPR` (opaque), and `≤ 380 ALU / 40 VGPR` (distant) with **0 register spills** and a `16.6 ms` frame target (including regenerated shadows when present).
- **Nyquist analytic normals (`brutalist-v6`):** Analytic cloth/board normals must fade to flat before thread pitch drops below 2 pixels (`fwidth`), preventing shimmer without mipmapped bitmaps.
- **Analytic SDF hull limits (`brutalist-v6`, `neon-raymarch-sdf`):** Raymarching up to 256 steps + 7 bisections on a 12-triangle box with `viewZToPerspectiveDepth` writes true depth for ground intersections, but cost scales with covered pixels: at `1280 × 800` on Radeon 610M, one full building takes **~16 ms**, a close-up **~30 ms**, and a geometry edit adds **~60 ms** once to rebuild its shadow pass. Furthermore, MSAA only smooths the outer box, not marched interior edges. Result: keep analytic SDF as a single-building hero mode only; use meshes for districts.
- **Live morphing & offscreen shadow pitfall (`industrial-gpu`):**
  - Across 406 unordered preset pairs, warmed live numeric evaluation achieved **0 sampled JS allocations** over 41,006 evaluator calls on passes 2–4 (Chrome 1-byte HeapProfiler calibration).
  - For explicit offscreen/frame-by-frame captures outside Three.js's built-in animation loop, `nodeFrame.update()` must advance and sync its frame ID into the backend before each draw; otherwise `ShadowNode` suppresses a second shadow pass in the same frame and reuses stale shadows.

## 3. Procedural TSL Pattern Systems (`pattern-studio`, `pattern-synth`)

Both standalone TSL galleries (`80` generators in `pattern-studio`, `11` synthesis studies in `pattern-synth`) validated a strict single-draw, zero-bake, zero-compute fragment architecture on Radeon 610M WebGPU:

- **Cost envelope:** At `701–743 × 840` canvas resolution (DPR 1), all 80 `pattern-studio` generators (2 initial render pipelines each) and all 11 `pattern-synth` studies (1 initial pipeline each) passed single-draw verification. Across the 19 sentinel/audited `pattern-studio` generators and all 11 `pattern-synth` studies, CPU submission ran **0.1–0.8 ms p50** and GPU fragment time **2.3–11.7 ms p50** (lightest: Truchet ribbon `2.38 ms`, generative facade `2.33 ms`; heaviest: anisotropic LIC brush `11.70 ms`, multi-engine ink/tone `10.93 ms`).
- **WGSL/TSL lessons that transferred well:**
  - **Hoist repeated noise with `.toVar()`:** MaterialX drift evaluated inside two sibling loops dropped Study 04 GPU p50 by **−9.6%** (`11.50 → 10.40 ms`) once hoisted into a single `.toVar()`.
  - **Guard inactive uniform waves/blobs before derivatives:** Early uniform-weight guards before phase derivatives cut Study 06 GPU p50 by **−18.6%** (`6.93 → 5.64 ms`).
  - **Mask neighborhood searches with precomputed binary flags:** Running 4-neighbor brush search only on loose-stroke patches cut Study 07 GPU p50 by **−7.3%** (`9.14 → 8.47 ms`).
  - **What did NOT help:** Branch-skipping empty cells in Study 04 regressed p50 (`11.50 → 13.20 ms` due to SIMD divergence); manual loop unrolling grew shader size without speedup; caching cheap MaterialX scalar calls changed p50 by `< 0.03 ms`.
  - **Anti-aliasing cyclic phase wraps:** In phyllotaxis/polar shaders, taking `abs(phase)` before `fwidth` filtering and tapering coverage over the last `0.016` lattice units eliminates dark derivative spikes across `2π` wrap seams.

## 4. Art Direction & Stage Lighting Gaps (`art-look-*`)

- **Clean plan/view split:** The `art-look-40-*` series proved that complex architectural look studies stay testable when headless `SeriesPlan` data (geometry, routes, accessibility checks) is separated from movable WebGPU views carrying metric print surfaces, ink contours, surface hatching, and colored shade.
- **What landed in `city-core`:** Live `setSun()` and `setStage({ sun, background, fog, exposure })` plus `renderer.shadowReceiver` (`demos/scene_lighting`).
- **Remaining SDK gaps for the next milestone:**
  1. **Lit Terrain & shared metric surfaces (`surface-lab`):** `Terrain` still uses fixed northwest relief lighting and does not receive building shadows; unifying metric color/roughness/slope shading across ground, walls, and volumes is the next planned transfer.
  2. **Scoped print styles:** Fullscreen CSS/canvas filters distort buildings and sky together; print looks (`gouache`, `solarpunk`, `moebius`, `riso`) belong per material family rather than as whole-canvas post-filters.
