# Space

Space turns Grid addresses into 3D cells and connects neighbors through paired
faces (portals). In dependency order, each layer reads the one to its right.

`CityRenderer → Content → Space → Grid → Terrain → CityScene`

A root Space uses the first direct Grid in its scene, or a flat default Grid
mesh when none exists. Read `space.complex` for the shared snapshot. Use
`space.cellAt(x, y, z)` to find a key, `space.cell(key)` for the district, floor,
ground relation, centroid and volume, and `space.neighbors(key)` for portals
above, below and to the sides. A point outside the volume returns `undefined`.

## Metric inputs

All dimensions use meters, with Y pointing up. Floor counts are derived.

| Input         | Default | Meaning                                               |
| ------------- | ------: | ----------------------------------------------------- |
| `height`      |      40 | Extent above the highest ground vertex                |
| `depth`       |       0 | Extent below the lowest ground vertex                 |
| `floorHeight` |       4 | Spacing of world-Y floor planes, set only on the root |
| `cellSize`    |      10 | Target spacing of volumetric sites                    |

Zones inherit the root's height and depth unless they override them. The
dimensionless controls are jitter (`organic`), site weight variation
(`weightSpread`), relaxation iterations (`relaxSteps`) and slicing (`sliceFloors`).

## Three scenes

Each example runs independently in either Space lab. The playground supplies
`space-lab-viewer`. For headless use, omit that import and the final viewer call
and supply XZ rings directly in place of `rect()`.

### Level 1 · Hello World

Open `/lab/space/simple`. The default `stack` pattern extrudes flat 10 m squares.

```ts
import { CityScene, Space } from 'city-core';
import { createSpaceLab } from 'space-lab-viewer';
const scene = new CityScene({ seed: 42 });
scene.add(new Space());
export const { dispose } = await createSpaceLab(scene, 'Space · Hello World');
```

### Level 2 · Shoreline and basement

Replace the first example with this scene. Grid samples terrain heights and
drops flooded cells. Space extends 12 m below ground. Enable **Cut Y** in
**Space style** to inspect the interior.

```ts
import { CityScene, Grid, Space, Terrain } from 'city-core';
import { createSpaceLab } from 'space-lab-viewer';

const scene = new CityScene({ seed: 42 });
scene.add(new Terrain({ relief: 30, sea: 3 }));
scene.add(new Grid({ adapt: { terrain: 'height', shore: 'clip' } }));
scene.add(new Space({ pattern: 'voronoi3d', height: 40, depth: 12, floorHeight: 4 }));

export const { dispose } = await createSpaceLab(scene, 'Space · Hello World');
```

### Level 3 · Organic transition from voronoi3d to bcc

Open `/lab/space`. Each zone name matches a Grid district. An explicit
`district` can also select a full key or a unique path suffix. The lattices
meet across several rows of sites near X = 0.

```ts
import { CityScene, Grid, Space } from 'city-core';
import { createSpaceLab, rect } from 'space-lab-viewer';

const scene = new CityScene({ seed: 42 });
const grid = new Grid({ name: 'city' });
grid.add(
	new Grid({ name: 'west', region: rect(-80, -30, 0, 30), cellSize: 16 }),
	new Grid({ name: 'east', region: rect(0, -30, 80, 30), cellSize: 20 })
);

const space = new Space({ height: 40, floorHeight: 4 });
space.add(
	new Space({ name: 'west', pattern: 'voronoi3d', cellSize: 10 }),
	new Space({ name: 'east', pattern: 'bcc', cellSize: 10 })
);
scene.add(grid, space);

export const { dispose } = await createSpaceLab(scene);
```

## Invariants

- **One diagram across seams.** Pure stacks extrude surviving Grid rings.
  If any zone is volumetric, even `stack` zones contribute Grid-centered sites
  to one weighted diagram. Thinning, weight fading and damped relaxation blend
  several rows across district seams. Each paired seam counts once.
- **Conformal domain walls.** Active Grid footprints and vertical height bands
  are decomposed into conformal strictly-convex 3D pieces (`footprint-polygons.ts`,
  `convex-decomposition.ts`, `domain-pieces.ts`). Equal-height convex unions stay
  a single piece with organic seams; concave footprints, holes and height steps
  clip exact shared walls without reflection ghosts, holes or overhangs.
- **Shared floors.** Keep `sliceFloors` uniform across a power diagram so
  adjacent faces have matching subdivisions. The lab applies it to the root
  and all zones together. The API stores it per zone. Pure stacks always use
  whole floors. Unsliced power cells take the floor of their centroid.
- **Validation.** `validateSpaceComplex(space.complex)` returns an empty array
  for valid geometry. It checks finite coordinates, positive areas and volumes,
  closure, reciprocal faces and global edge T-junctions.
- **Round trip.** `CityScene.fromJSON(scene.toJSON())` restores the seed,
  inputs and tree. The next read rebuilds the geometry. Save the whole scene
  to preserve the Grid and Terrain that a standalone `Space.fromJSON` lacks.

## Module map

| File                      | Responsibility                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `space.ts`                | Owns the tree, edits, lazy root snapshot, fallback mesh and public queries.               |
| `space-options.ts`        | Validates inputs, resolves inherited dimensions and omits defaults from JSON.             |
| `space-zones.ts`          | Matches districts, rejects duplicate bindings and chooses the generator.                  |
| `stack-cells.ts`          | Extrudes full-floor prisms or emits Grid-centered sites for mixed diagrams.               |
| `power-sites.ts`          | Bounds districts, budgets sites and seeds weighted voronoi3d, bcc and fcc lattices.       |
| `site-morph.ts`           | Finds seams, thins sites, fades weights and damps relaxation.                             |
| `footprint-polygons.ts`   | Extracts simplified boundary loops and assigns holes per region.                          |
| `convex-decomposition.ts` | Triangulates concave loops with Earcut and merges strictly convex pieces.                 |
| `domain-pieces.ts`        | Splits 2D pieces into vertical height bands and clips Voronoi cells to them.              |
| `power-cells.ts`          | Relaxes the global diagram, clips to domain pieces, slices cells and enforces budgets.    |
| `power-neighbors.ts`      | Searches a site tree and clips against reachable weighted bisectors.                      |
| `polyhedron.ts`           | Builds convex boxes and clips them by planes while preserving face tags.                  |
| `polyhedron-metrics.ts`   | Measures volumes, centroids, areas and normals and indexes edge junctions.                |
| `floor-slices.ts`         | Cuts floor slabs, samples triangulated ground and classifies above, cut and buried cells. |
| `space-packing.ts`        | Packs buffers, links twins by face tag and assigns orientations and roles.                |
| `space-complex.ts`        | Defines snapshot contracts and validates cell and face topology.                          |
| `space-queries.ts`        | Indexes keys and volumes, locates points and reads metrics and portal neighbors.          |

## Architecture boundaries

The [project rules](../../../../AGENTS.md) apply throughout.

- **A1–A4.** Grid owns planar addresses and Space owns 3D cells. Only authored
  inputs persist. Changes below Space invalidate derived data on the next read.
- **A5–A9.** Stable keys drive randomness. The CPU owns geometry and queries.
  Treat snapshot buffers as read-only. Structural edits replace snapshots,
  while draw switches and section uniforms stay on the GPU. Content shapes
  use their cell's local unit frame.
- **B1–B4.** Reuse the allowed three.js math and triangulation primitives.
  Domain nodes stay independent of three.js scene objects and random sources.
- **B5–B7.** Shaders belong to the renderer and use TSL built-ins first.
  No addon generators are used. Construction, edits, ticks, queries and JSON
  round trips run in Bun without a canvas.
