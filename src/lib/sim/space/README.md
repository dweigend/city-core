# Space

Space turns Grid addresses into 3D cells and connects neighbors through paired
faces (portals). In dependency order, each layer reads the one to its right.

`CityRenderer → Content → Space → Grid → Terrain → CityScene`

A root Space uses the first direct Grid in its scene, or a flat default Grid
mesh when none exists. Read `space.complex` for the shared snapshot. Use
`space.cellAt(x, y, z)` to find a key, `space.cell(key)` for the district, floor,
ground relation, centroid and volume, and `space.neighbors(key)` for portals
above, below and to the sides. A point outside the volume returns `undefined`. Start with the minimal example [`/demos/space_basic`](../../../../demos/space_basic.ts) or use the two-zone example [`/demos/space_ceiling`](../../../../demos/space_ceiling.ts) to edit a ceiling.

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

Each example runs headlessly with the public `city-core` API.

### Hello World

The default stack extrudes flat 10 m squares. With no Grid in the scene, Space
uses its default footprint.

```ts
import { CityScene, Space } from 'city-core';

const scene = new CityScene({ seed: 42 });
const space = new Space();
scene.add(space);
const key = space.cellAt(2, 2, 2);
if (key) console.log(space.cell(key), space.neighbors(key));
```

### Ceiling Height Profile

The two `[x, y, z]` tuples set absolute heights. The cell complex keeps the whole
cells that fit under the profile.

```ts
import { CityScene, Space } from 'city-core';

const scene = new CityScene();
const space = new Space({
	ceiling: {
		base: 8,
		points: [
			[-12, 24, 0],
			[12, 16, 0]
		]
	}
});
scene.add(space);
console.log(space.ceilingAt(-12, 0)); // 24
space.setValues({ ceiling: { points: [] } }); // Flat at 4 m.
space.setValues({ ceiling: undefined }); // Removes the ceiling.
```

### Advanced · Terrain, zones and a procedural skyline

The west and east Space zones bind by name. Their lattices share a power
diagram across the seam. The skyline samples terrain once to author absolute
world-Y points. The resulting ceiling stays fixed when Terrain changes.

```ts
import { type CeilingPoint, CityScene, Grid, Space, Terrain } from 'city-core';

const scene = new CityScene({ seed: 42 });
const terrain = new Terrain({ relief: 24, sea: 3, runoff: 0.2 });
const rectangle = (left: number, right: number) =>
	[
		[left, -18],
		[right, -18],
		[right, 18],
		[left, 18]
	] as const;
const grid = new Grid({
	name: 'city',
	region: rectangle(-36, 36),
	cellSize: 9,
	adapt: { terrain: 'height', shore: 'clip' }
});
grid.add(
	new Grid({ name: 'west', region: rectangle(-36, 0), cellSize: 9 }),
	new Grid({ name: 'east', region: rectangle(0, 36), cellSize: 9 })
);
scene.add(terrain, grid);
const points = [-24, -12, 0, 12, 24].map(
	(x): CeilingPoint => [x, terrain.heightAt(x, 0) + 22 + 7 * Math.cos(x / 12), 0]
);
const space = new Space({ height: 36, depth: 8, ceiling: { base: 16, points } });
space.add(
	new Space({ name: 'west', pattern: 'voronoi3d' }),
	new Space({ name: 'east', pattern: 'bcc' })
);
scene.add(space);
const restored = CityScene.fromJSON(scene.toJSON());
```

## Ceiling contract

- Only the root can author a profile. Its zones inherit `ceiling` and
  `ceilingAt(x, z)`. A zone rejects every own `ceiling` patch, including
  `undefined`. Clear a detached Space's ceiling before attaching it as a zone.
- Profiles require dense triplets of finite world coordinates, distinct XZ
  sites and an optional finite `base` (4 m by default). At a site's XZ, the
  field returns the site's Y. Elsewhere the background weight is 1 and each
  site contributes weight `1 / (d * (1 + d))`, where `d` is squared horizontal
  distance divided by 21². Queries require finite XZ even with no active ceiling.
- Setting `ceiling` replaces its frozen copy atomically. An equal replacement
  keeps the snapshot and emits no change. `undefined` removes the profile.
  `{ points: [] }` keeps an active flat ceiling. JSON omits the base at 4 m and
  stores the profile only on the root.
- Space checks each generated cell, including basement floors and unsliced
  power fragments, before packing. It keeps a cell if its highest vertex is
  at or below the field at the cell's XZ centroid, within plane tolerance.
  The centroid can fall outside a concave ring. The criterion permits vertices
  to cross the field away from the centroid and may leave gaps in a column.
  Surviving keys, floors and reciprocal portals are preserved. A face exposed
  by a removed neighbor becomes a border.
- If every cell is removed, `cellAt` returns `undefined` and the snapshot
  still carries the Grid's XZ bounds. The optional renderer contour shows the
  continuous field over that rectangle. A fully empty Grid uses its region
  bounds. A renderer preview affects only its designated root and does not
  change the Space complex or scene JSON.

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
- **Shared floors.** Active zones sharing a power diagram must use the same
  `sliceFloors` value so adjacent faces have matching subdivisions. A mismatch
  throws `RangeError` naming the conflicting Grid districts. Pure stacks always
  use whole floors. Unsliced power cells take the floor of their centroid.
- **Validation.** `validateSpaceComplex(space.complex)` returns an empty array
  for valid geometry. It checks finite coordinates, positive areas and volumes,
  closure, reciprocal faces and global edge T-junctions.
- **Round trip.** `CityScene.fromJSON(scene.toJSON())` restores the seed,
  inputs and tree. The next read rebuilds the geometry. Save the whole scene
  to preserve the Grid and Terrain that a standalone `Space.fromJSON` lacks.

## Module map

| File                      | Responsibility                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `space.ts`                | Owns the tree, edits, root ceiling, lazy snapshot and public queries.                     |
| `ceiling.ts`              | Validates and samples the ceiling and checks whole-cell fit.                              |
| `space-options.ts`        | Validates inputs, resolves inherited dimensions and omits defaults from JSON.             |
| `space-zones.ts`          | Binds the Grid, checks slicing, selects the generator and filters cells before packing.   |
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
| `space-complex.ts`        | Defines snapshot contracts, including the Grid bounds, and validates topology.            |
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
