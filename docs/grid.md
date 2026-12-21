# Grid Architecture (First Principles)

Canonical design lock for the adaptive `Grid` layer in `city-core`. Follows `AGENTS.md` (A1–A9, B1–B7) and `docs/syntax.md` (Y-up, meters, radians, inputs-only `toJSON`, no `load*`).

All ten planar patterns are implemented. In [/lab/grid](/lab/grid), choose `square`, `quad`, `triangle`, `hex`, `voronoi`, `polygons`, `cartesian`, `bands`, `contour` or `polar` independently for Old Town and Harbor, with context-sensitive `lil-gui` controls (`cellSize`, `cellDepth`, `rotation`, `sectors`, `origin`, `organic`, `relaxSteps`). The **Reroll** button calls `grid.reroll()` for seeded layouts. It is separate from `GridOptions`. Move the shared border to inspect seam stops, reciprocal twins and cell convexity live.

## 1. Core Data Model (Planar Cell Complex)

Every grid — regardless of shape, scale, or composition — compiles to one planar cell complex in `(x, z)` with derived elevation `y`:

- **Vertices:** `key -> { x, y, z }` — shared corners exist once across all incident cells and seams.
- **Cells:** `key -> vertexKeys[]` — closed CCW n-gon rings viewed from `+Y` (`n >= 3`: triangles, quads, pentagons, hexagons, Voronoi, organic, concave, and seam-subdivided polygons).
- **Half-Edges (derived):** each ring side `(cellKey, sideIndex)` maps to an undirected canonical corner pair:
  - `1` owner = outer boundary or exposed side of an authored gap
  - `2` owners in opposite directions = reciprocal neighbors (twin)
  - `> 2` owners, same-direction sharing, T-contacts, or overlapping interiors = invalid (atomic reject)

Because a seam between two differently subdivided grids inserts vertices along a shared edge, a square cell naturally becomes a 5- or 6-gon. Supporting general n-gons from day one eliminates special cases for both seams and upper layers.

### Seam and snapshot validation

Each partitioned segment retains its source edges. Grid first clips and fits the lattice, chart, polar, Voronoi and authored districts. District corners and authored parcel vertices stay fixed.

At a reentrant district corner, Grid first tries to bring an adjacent contact onto the corner. A remaining concave cut is partitioned before fitting. Clipped lattices and Voronoi cells can contract short edges to the border within half the local spacing. Adjacent stops closer than 50% of the finer spacing are candidates for a shared vertex. At a fixed endpoint only one stop can move, so the limit stays at 40%. Cartesian spacing is measured along the edge in the rotated grid’s local coordinates. Fitting the outer row to the border can distort or remove cells and cannot guarantee a minimum angle near a grazing seam.

Two movable stops first try their pooled Float32 midpoint. Grid validates all affected faces on both sides before committing either move. If that fails or one stop is fixed, the movable stop can slide onto the other. A contracted triangle disappears. Every surviving face must remain convex, avoid doubling back and retain at least a quarter of its previous area. Grid revisits newly adjacent stops and fits remaining strips.

In the second pass, quad and generated polygon districts use the fitted contacts as anchors. They skip close contacts, subdivide wide gaps and split the widest interval if needed to form pairs. Each pair supplies one coarse block edge and a pinned split point. If an asymmetric split would fold a face, the block keeps its midpoint. Two flexible neighbors use a single chain at the finer block spacing, traversed in opposite directions. Grid inserts any unmatched stops into both rings. Framing adds no edges. The final chain can contain extra collinear vertices where the two patterns differ in density.

For districts with holes, the triangulator splits Earcut bridges at collinear boundary vertices and checks every required side before refinement. Interior refinement skips thin triangle pairs and allows at most 24 bisection passes per component, with a limit of 20,000 triangles.

Before publishing a snapshot, Grid checks for T-junctions and matches open edges against the negotiated perimeter and authored gaps. The snapshot includes a cell-key index for `cell()` and `point()`. `cellAt(x, z)` and `locateCell(mesh, x, z)` use a uniform bucket index over the cell bounds, built on the first lookup of a mesh and sized to about one cell per bucket. A lookup tests only the rings listed in one bucket, and the lowest mesh index wins on a shared edge. Nonfinite coordinates throw `RangeError`. Height-only snapshots reuse the planar index. Very narrow districts cap each axis at the cell count. Both `setValues()` and `reroll()` compile the proposed district tree before changing inputs or notifying listeners.

## 2. Five Orthogonal Axes

Instead of one flat list of overlapping presets, a `Grid` separates five orthogonal concerns:

| Axis | Role | Values / Contract |
| --- | --- | --- |
| `level` | Scale tier | `'coarse'` (building blocks / parcels, built first) · `'fine'` (sub-cells inside a coarse parent cell, later) |
| `pattern` | Cell topology | `'square'` (default, 10 m) · `'quad'` (flexible, `organic`, `relaxSteps`) · `'triangle'` · `'hex'` · `'voronoi'` (`organic`, `relaxSteps`) · `'polygons'` (organic parcels or authored rings) · `'cartesian'` (`cellDepth`, defaults to `cellSize`) · `'bands'` (3-band 0.7 / 1.3 / 1.0 cycle) · `'contour'` (planar sinusoidal chart) · `'polar'` (concentric rings, `sectors` in `[3, 64]`, `origin`) |
| `scope` | Spatial extent | Scene default bounds · `region` polygon (district/area) · `parentCell` (turns a grid into a fine subgrid) |
| `adapt` | Environment conformance | `terrain: 'none' \| 'height'` · `shore: 'none' \| 'morph' \| 'clip'` · `maxGrade` (slope snapping, rise per horizontal meter). Deferred per T0: `terrain: 'contour'` (terrain-tangent orientation, distinct from planar `pattern: 'contour'`) and `jitter` (seeded via A6) |
| `seams` | Multi-grid joining | Composite grids align close contacts and insert all remaining stops into both rings with zero T-junctions |

### Polygon districts

`new Grid({ pattern: 'polygons' })` generates parcels with a target `cellSize` of 10 m. Seeded variation (`organic`, 0–1, default 0.75) and boundary-pinned smoothing (`relaxSteps`, 0–20 whole passes, default 4) shape the blocks. Short links split selected four-way junctions, giving neighboring parcels a mix of four, five, six and seven true corners. Extra collinear stops preserve the shared topology.

Supply `polygons: readonly Ring[]` to override generation. Authored rings may be concave and must have disjoint interiors. The district clips them and preserves gaps. Only explicit inputs appear in `toJSON()`.

## 3. Public Syntax (`docs/syntax.md` style)

```ts
const grid = new Grid(); // valid default: flat 10 m coarse square grid
scene.add(grid);

const oldTown = new Grid({
	name: 'old-town',
	pattern: 'quad',
	cellSize: 18,
	region: oldTownPolygon
});
const harbor = new Grid({
	name: 'harbor',
	pattern: 'square',
	cellSize: 12,
	region: harborPolygon
});

// Only the root adapts. Its settings apply to every district.
const cityGrid = new Grid({
	name: 'city',
	adapt: { terrain: 'height', shore: 'morph', maxGrade: 0.35 }
});
cityGrid.add(oldTown, harbor); // stitches shared borders via interval seams
scene.add(cityGrid);

// Uniform query contract across all patterns and seams:
cityGrid.mesh;                 // frozen snapshot: typed arrays plus cell and district keys
cityGrid.cellAt(x, z);         // indexed lookup: cell key, or undefined outside the grid
cityGrid.cell(cellKey);        // { key, district, ring, frame, neighbors }, CCW ring with n >= 3
cityGrid.point(cellKey, u, v); // local (u, v) frame to world { x, y, z }

// Derived tables for renderers and tools, straight from the snapshot:
locateCell(cityGrid.mesh, x, z); // cell index, or -1 outside the grid
meshEdgeClasses(cityGrid.mesh);  // one EDGE_CLASS_* value per half-edge

// Volumes above the cells: Space adds floors to every n-gon ring, City fills them (A1, A4, A9):
scene.add(new Space({ floorHeight: 4, height: 64 }), new Paths(), new City());
```

### Edge classes

`meshEdgeClasses(mesh)` in `sim/grid/edge-classes.ts` owns the topological role of every half-edge (A2). Both halves of a twin pair share one class. `CityRenderer` and `/lab/grid` read the same table, so neither classifies edges on its own.

| Constant | Value | Edge |
| --- | --- | --- |
| `EDGE_CLASS_BORDER` | 0 | No twin: outer border, authored gap or clipped shoreline |
| `EDGE_CLASS_SEAM` | 1 | Twin in a different district |
| `EDGE_CLASS_INTERIOR` | 2 | Twin in the same district |
| `EDGE_CLASS_ADAPTED` | 3 | Seam or interior edge with an endpoint shifted in XZ by shore or slope adaptation |

The renderer retains the original role alongside the display class. An adapted seam uses `adaptedOpacity` and remains visible at distance. Only same-district parcels receive distance fading. A fully clipped mesh has zero cells and a single zero in `cellStart`. Later terrain changes always start from the complete planar source.

## 4. Ownership & Adaptive Volumes

- **Grid** owns only planar addresses, n-gon rings, seams, and derived CPU elevation/boundary data (A2). It never knows about `Space`, `Paths`, or `City` (A1).
- **Volumes (`Space`, `City`)** read any `cellRing` (`n >= 3`) + vertical window (`bottom` from vertex `y`, level `top = max(bottom) + height`) and build floor, `n` side walls, and cap (concave triangulation via allow-listed `ShapeUtils` / `Earcut`, T1). Optional `inset` offsets the footprint inward.
- **Terrain & river updates** move shared canonical vertices once (height `y` or damped `shore-morph` XZ shift), keeping cell keys, seams, neighbors, and volumes watertight and stable (A4).

## 5. Staged Implementation Plan

Build strictly step by step (`experiments/<name>/` -> radical refactor -> `src/lib/` + `preview/lab/<name>/`, follow [the coding standards](coding-standards.md), commit + checkpoint after each David-approved step):

1. **Stage 1 — Coarse Topology Core:** shared vertex table, CCW n-gon cell rings, derived half-edge incidence (`neighbors`, `boundary`, validation), plus `'square'` (10 m default) and `'polygons'` (3/4/5/6-gon & concave proof).
2. **Stage 2 — Seam System:** fit boundary vertices and stitch differently subdivided districts without T-junctions.
3. **Stage 3 — Adaptive n-Gon Volumes:** `Space` unfolds directly from any `cellRing` (triangle, quad, pentagon, hexagon, seam-subdivided cell) with live re-derivation on `grid.setValues()`.
4. **Stage 4 — Additional Patterns (complete):** all ten planar patterns are implemented and verified in `/lab/grid`: `'square'`, `'polygons'`, `'quad'` (flexible, `organic`, `relaxSteps`), `'triangle'`, `'hex'`, `'voronoi'`, `'cartesian'` (`cellDepth`), `'bands'`, `'contour'` (planar sinusoidal chart), and `'polar'` (`sectors`, `origin`).
5. **Stage 5 — Terrain & River Adaptation (complete for the current demos):** implemented and shown in `/lab/terrain`: per-vertex elevation sampling (`adapt.terrain: 'height'`), damped shore morphing (`adapt.shore: 'morph'`), dropping flooded cells into a compact mesh (`adapt.shore: 'clip'`) and slope snapping (`adapt.maxGrade`). Deferred per T0 until a demo needs them: terrain-tangent orientation (`adapt.terrain: 'contour'`, distinct from planar `pattern: 'contour'`) and `adapt.jitter`. Both are rejected with a `RangeError` today.
6. **Stage 6 — Fine Subgrid:** `level: 'fine'` / `scope: parentCell` subdividing coarse cells (corner quads / strips) using the same complex and seam primitives.
