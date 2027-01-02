# Paths and City

Paths connects dry streets on one stitched Grid. City fits building footprints
and civic squares into the land left between them. The renderer draws the
result on the existing ground and adds bridge and block solids. See [`/demos/city_streets`](../../../../demos/city_streets.ts) and [`/demos/city_ports`](../../../../demos/city_ports.ts) for interactive examples.

`CityRenderer → City → Paths → Grid → Terrain → CityScene`

City also reads the first sibling Space, if present. It samples available
height without reserving any cells. The first direct Grid supplies addresses
to Paths. Without a Grid the network is empty. Without Paths the City is
empty. Without Terrain the ground is flat at world Y = 0.

## Metric inputs

Lengths use meters. Angles, demand and ratios have no unit suffix. The table
lists defaults for `new Paths()` and the meaning of each setting.

| Input             | Default | Meaning                                                             |
| ----------------- | ------: | ------------------------------------------------------------------- |
| `laneWidth`       |     3.2 | Positive width of a quiet lane                                      |
| `maxWidth`        |      10 | Target width at full demand, at least `laneWidth`                   |
| `quayWidth`       |       7 | Positive one-sided reservation along the bank                       |
| `plazaRadius`     |       9 | Corner cut scaled by local demand, zero or greater                  |
| `bridgeWidth`     |       4 | Central slab width in (0, 6]                                        |
| `bridgeSpan`      |      60 | Maximum central span excluding two 9 m ramps, zero disables bridges |
| `minWidth`        |       4 | Minimum inscribed diameter of a buildable piece, positive           |
| `maxGrade`        |    0.08 | Maximum rise per horizontal meter, zero or greater                  |
| `detourThreshold` |     2.5 | Positive ratio of existing walk length to shortcut span             |
| `superblock`      |       3 | Merge budget in mean cell areas, zero keeps every lane              |
| `asymmetry`       |    0.36 | Maximum difference between left and right width shares in [0, 1]    |
| `scope`           |   unset | Absolute positive `width` for a set of street keys in `edges`       |

`City` accepts a `blocks` record keyed by Grid cell address. A value of
`'plaza'` paves the cell and `'open'` leaves it unbuilt. A new record replaces
the old one. Unmatched addresses remain dormant. `City` also accepts an
optional `massing` object (`floorHeight` 4 m in `[2.5, 8]`, `minFloors` 2,
`maxFloors` 12 in `[1, 40]`, `setbacks` true) to derive deterministic stepped
CPU `snapshot.units` and dry outward `snapshot.ports` (`door`, `deck`, `roof`,
`core`) while `paths.plan.ports` derives dry `'ground'` flank ports along open
streets. The optional `name` on both nodes is a stable seed key. Invalid
patches throw `RangeError` atomically. Equal patches preserve the snapshot and
emit no change.

## Three scenes

All examples run headlessly through the public entry point.

### Find a street

```ts
import { City, CityScene, Grid, Paths } from 'city-core';

const scene = new CityScene({ seed: 42 });
const paths = new Paths();
const city = new City();
scene.add(new Grid({ cellSize: 20 }), paths, city);
const street = paths.network.edges.find((edge) => edge.open);
if (street) console.log(street.key, paths.plan.widths[street.index]);
console.log(city.snapshot.blocks.filter((block) => block.role === 'built').length);
```

### Cross a river

```ts
import { City, CityScene, Grid, Paths, Terrain } from 'city-core';

const scene = new CityScene({ seed: 42 });
const valley = new Terrain({ size: 256, spacing: 4, relief: 28, sea: 3.5, runoff: 0.65 });
const grid = new Grid({
	region: [
		[-120, -100],
		[120, -100],
		[120, 100],
		[-120, 100]
	],
	cellSize: 24,
	adapt: { terrain: 'height', shore: 'clip' }
});
const paths = new Paths({ bridgeSpan: 60, maxGrade: 0.08 });
scene.add(valley, grid, paths, new City());
console.log(
	paths.plan.bridges.map(({ deck }) => deck.span),
	paths.plan.unreachable
);
```

### Change one street and one address below a ceiling

```ts
import { City, CityScene, Grid, Paths, Space } from 'city-core';

const scene = new CityScene({ seed: 7 });
const space = new Space({ ceiling: { base: 12, points: [] } });
const paths = new Paths({ name: 'walks' });
const city = new City({ name: 'center' });
scene.add(new Grid({ cellSize: 20 }), space, paths, city);
const block = city.snapshot.blocks.find((item) => item.role === 'built');
const street = block && paths.plan.fronts[block.cell][0];
if (block && street) {
	paths.setValues({ scope: { edges: [street.key], width: 7 } });
	city.setValues({ blocks: { [block.key]: 'plaza' } });
	console.log(city.snapshot.changes.cells);
}
const saved = CityScene.fromJSON(scene.toJSON());
paths.setValues({ scope: undefined });
city.setValues({ blocks: {} });
```

## Invariants

- **One ground.** The active Grid mesh includes its `'none'`, `'morph'` or
  `'clip'` shoreline treatment. Paths splits dry runs on Terrain's actual
  raster triangles. A dry component may remain unreachable when no span fits.
- **Walkable crossings.** Kruskal joins landmasses first. Detour tests also
  consider bays on one landmass. A landing can split a street. The profile
  checks both rails and the center, including cross slopes and sloping decks.
  A passage below 2.4 m of headroom joins the ramp foot. A high crossing
  retains the walk underneath.
- **Demand and reservations.** Shortest paths feed local demand. Saturation
  uses `flow / (flow + K)` with a fixed local scale. A forest on the planar
  dual closes selected lanes while preserving street access. `paths.plan`
  owns the original rights of way. `city.snapshot.network` includes resident
  trips derived after fitting the original blocks.
- **Dry blocks.** Half-plane cuts reserve street widths and junctions. Concave
  parcels reuse Space's convex decomposition. Terrain extrema include raster
  vertices and edge stops. An optional Space limits the roof at sampled
  sites and contiguous floors. Block roles are `built`, `paved`, `plaza` and
  `open`. `city.blocks` contains only authored uses.
- **Local edits.** A scope replaces the selected widths and refits their
  incident cells. A block override changes only its own address. Both retain
  the original journeys, crossings, superblocks and automatic squares.
  `snapshot.changes` describes the preceding revision. A consumer that skips
  revisions or sees `changes.full` must refresh the whole drawing.
- **Persistence.** Save the scene to retain names, seeds, terrain, districts,
  scope and overrides. Geometry and cache state stay out of JSON. Replay the
  same ticks after loading a migrating river.

## Module map

| Files                                                    | Responsibility                                                        |
| -------------------------------------------------------- | --------------------------------------------------------------------- |
| `paths.ts`, `path-options.ts`                            | Scene binding, validated inputs, local scope and JSON                 |
| `path-plan.ts`, `path-traffic.ts`                        | Dry topology, routing, design and scoped reservations, resident trips |
| `street-graph.ts`, `dry-streets.ts`, `landmasses.ts`     | Junctions, split dry edges and connected components                   |
| `bridge-axis.ts`                                         | Bridge span axes, approach offsets and ramp sections                  |
| `bridge-sites.ts`, `crossings.ts`                        | Candidate sites, spanning forest and detour checks                    |
| `bridge-deck.ts`, `bridge-seats.ts`                      | Surveyed deck profile, landings and passage clearance                 |
| `walking-distance.ts`, `demand.ts`                       | Binary-heap Dijkstra, anchors, tributaries and saturation             |
| `forest.ts`, `superblocks.ts`                            | Disjoint sets and dual-forest lane closures                           |
| `street-widths.ts`, `reservations.ts`, `street-ports.ts` | Width shares, public frontage, corner cuts and dry ground ports       |
| `../ports.ts`                                            | Neutral plain-data `Port`, `Section` and external `Link*` contracts   |
| `../city/city.ts`, `city-options.ts`, `city-snapshot.ts` | City inputs, original survey, massing cache, revisions and edits      |
| `../city/blocks.ts`, `block-inset.ts`, `block-survey.ts` | Squares, building footprints and sampled roof limits                  |
| `../city/massing.ts`, `unit-ports.ts`                    | Seeded stepped CPU `CityUnit` tiers and outward dry unit ports        |

## Architecture boundaries

The [project rules](../../../../AGENTS.md) apply throughout. Terrain owns
the signed ground samples and waterline. Grid owns addresses and half-edge
owners. Space owns occupancy. Paths and City treat all three as read-only.
Structural edits invalidate the affected CPU stages on demand. The renderer
samples a world-XZ mask and uses live style uniforms without GPU readback;
when `City.massing` is unset, `cityStyle.blockHeight` and `courtyards` drive
renderer-only placeholder massing (not persisted in `toJSON()`), while active
`City.massing` renders true CPU tiers and optional `cityStyle.ports` plates,
packed into one draw per kind via `TriangleBatch`.
See [library syntax](../../../../docs/syntax.md), `/demos/city_streets`, and
`/demos/city_ports` for the display controls.
