# Library syntax

The public API follows three.js conventions. Import runtime classes and types from `'city-core'`.

See [Grid, terrain and rendering](syntax-world.md) for spatial queries, ceilings, terrain adaptation and streaming. In browser examples, `renderer` is an [initialized CityRenderer](syntax-world.md#render-and-save).

## Rules

- **Scene nodes** accept an optional options object. Examples include `new CityScene({ seed })`, `new Terrain()` and `new City()`.
- **Scene graph** operations include `scene.add(grid, paths, city)`, `grid.add(district)`, `remove`, `removeFromParent` and `traverse`. Each layer defines its own behavior for absent dependencies. Pass several nodes to one `add` call when you have them: the batch is checked once.
- **No `load*` methods:** in three.js, `load` means reading a file. Procedural layers are added like any object: `scene.add(new Terrain())`.
- **Values:** read directly (`paths.laneWidth`), change with `setValues(patch)`. Unknown keys or values out of range throw a `RangeError` and change nothing.
- **Units** are meters, Y-up, and radians for rotations. Brutalist `latitude` and `azimuth` and Eco `azimuth` are in degrees. `tickMs` is in milliseconds.
- **References:** `name` or `key` for stable references set by the user. `id` is only a runtime number.
- **Randomness** starts with an unsigned 32-bit `seed` or `'random'`, resolved once to a number. A child hashes its parent seed, kind and name. An unnamed child uses its index among same-kind siblings, so give nodes stable names before reordering them. `new Terrain({ seed })` pins an own seed, which is saved and no longer follows the scene. `reroll()` advances a variation. `terrain.variants(n)` returns the next `n` variations as detached terrains.
- **One clock:** `scene.tick(n)` advances a positive integer number of steps, even when paused. `play()` runs at `tickMs` intervals. `pause()` preserves the step and `reset()` returns to step zero.
- **Serializable:** `scene.toJSON()` stores inputs, including the resolved seed. `CityScene.fromJSON(json)` restores a paused scene at step zero. Replay elapsed ticks separately to recover time-dependent terrain.
- **Events:** `addEventListener('change', fn)` and `removeEventListener` report changes to a host UI. `scene.revision` grows with every change in the scene, before its listeners run. Compare it to skip work when nothing changed; it is never saved.
- **Groups:** a plain `new CityNode({ name })` groups nodes without changing what they find. A layer reads the closest matching node: first in its own group, then in each group around it, up to the scene. A group is a parent, so its name is part of the seeds below it.
- **Rendering is separate:** domain classes never extend three.js classes. `new CityRenderer({ canvas })` owns the three.js scene and meshes. Await `renderer.init()` before calling `renderer.render(scene, camera)`. Await `renderer.dispose()` at teardown.
- **Names:** classes PascalCase, methods and options camelCase, US English.

## Layers

CityScene owns the seed, clock and tree. Terrain supplies ground and water. Grid owns addresses and shared edges. Space derives cells, portals and an optional ceiling. Paths owns connections. City reads Paths and optional Space to fit blocks, squares and optional CPU massing. Buildings dresses the units of a City in facades. Skyways sits above City and Paths to route composable multi-level connections. An Envelope can use rules or a mesh grammar on an authored volume independently of the world layers. EnvelopeSet instances named prototypes with a mesh grammar or a bare volume. Flora greens every building of its scene or grows on its own ground.

## Use only the layers you need

No layer requires a full city. Start with [`/demos/flora_meadow`](../demos/flora_meadow.ts), [`/demos/grid_volumes`](../demos/grid_volumes.ts) or [`/demos/envelope_stepped`](../demos/envelope_stepped.ts). For a round trip through JSON, see [`/demos/scene_json`](../demos/scene_json.ts).

| Scene | Nodes |
| --- | --- |
| Meadow | `Flora` with `groundWidth` and `groundDepth` |
| Landscape with vegetation | `Terrain` and `Flora` |
| Grid with volumes | `Grid` and an `EnvelopeSet` of Envelopes without `facade` |
| Cubes with surfaces | `Envelope` with `surfaces` |
| Cube with facade and surfaces | `Envelope` with `grammars.historic.resolve()` and `surfaces` |
| House | `Envelope` with `steppedVolume()` |
| House with surfaces and vegetation | the same `Envelope` with `surfaces`, and `Flora` |
| City with facades | `Grid`, `Paths`, `City` with `massing`, and `Buildings` |

```ts
import { CityScene, Envelope, Flora, steppedVolume } from 'city-core';

const volume = steppedVolume({ footprint: [[-9, 7], [9, 7], [9, -7], [-9, -7]], floors: 10 });
const surfaces = { wall: { color: 0xe6d3b1 }, roof: { color: 0x7d8a6a } };
const scene = new CityScene({ seed: 7 });
scene.add(new Envelope({ name: 'house', volume, roofs: true, surfaces }), new Flora({ name: 'greening' }));
```

## Plan streets, bridges and blocks

```ts
import { City, CityScene, Grid, Paths, Terrain } from 'city-core';

const scene = new CityScene({ seed: 42 });
const grid = new Grid({
	cellSize: 24,
	region: [[-120, -100], [120, -100], [120, 100], [-120, 100]],
	adapt: { terrain: 'height', shore: 'clip' }
});
const paths = new Paths({ laneWidth: 3.2, maxWidth: 10, bridgeSpan: 60, maxGrade: 0.08 });
const city = new City({ massing: { floorHeight: 4, minFloors: 2, maxFloors: 12, setbacks: true } });
scene.add(new Terrain({ size: 256, spacing: 4, relief: 28, sea: 3.5, runoff: 0.65 }), grid, paths, city);
console.log(paths.network.edges.length, paths.plan.bridges.length, paths.plan.unreachable);
const block = city.snapshot.blocks.find((item) => item.role === 'built');
const street = block && paths.plan.fronts[block.cell][0];
if (block && street) {
	paths.setValues({ scope: { edges: [street.key], width: 7 } });
	city.setValues({ blocks: { [block.key]: 'plaza' } });
}
const restored = CityScene.fromJSON(scene.toJSON());
```

Paths reads the closest Grid. The network is empty without a Grid, and the ground is flat without Terrain. Planning uses the active mesh under every shore mode. It connects dry streets, fits crossings and tests walking detours automatically.
Read `paths.plan` for widths, groups, frontages, bridge decks, landmasses and derived dry ground `ports`.

Lengths in meters default to `laneWidth: 3.2`, `maxWidth: 10`, `quayWidth: 7`, `plazaRadius: 9`, `bridgeWidth: 4`, `bridgeSpan: 60` and `minWidth: 4`.
Other controls are `maxGrade: 0.08` (rise per horizontal meter), `detourThreshold: 2.5` (walk/span), `superblock: 3` (mean cell areas) and `asymmetry: 0.36` (difference in width shares). A span of zero disables bridges. See [Paths and City](../src/lib/sim/paths/README.md) for all ranges.

City reads the closest Paths and returns an empty snapshot without it. An optional Space limits sampled roof heights and keeps its occupancy. `city.blocks` stores the authored `'plaza' | 'open'` overrides. `city.snapshot.blocks` holds the fitted uses, footprints and terrain extrema.
Set optional `massing` (`{ floorHeight: 4, minFloors: 2, maxFloors: 12, setbacks: true }`) on `City` to derive deterministic stepped CPU `snapshot.units` (with tiers, core centers and tags) and outward dry `snapshot.ports` (`door`, `deck`, `roof`, `core`). When Space is present, `massing` shares `space.floorHeight` and caps unit roofs at each block's sampled roof limit.
`city.snapshot.network` includes resident demand. Treat all snapshots as read-only.

A scope refits only the selected streets and adjoining parcels. Block overrides preserve the original routes. Replace either input as a whole. Use `paths.setValues({ scope: undefined })` and `city.setValues({ blocks: {} })` to restore the initial plan.
Read `snapshot.changes` only across consecutive revisions. A full change or a missed revision requires a fresh drawing.

## Dress a City with Buildings

Continue with the street scene above, whose `City` has `massing`.

```ts
import { Buildings, grammars } from 'city-core';

const buildings = new Buildings({
	...grammars.historic.resolve('berliner-gruenderzeit'),
	styles: [{ match: { minFloors: 8 }, ...grammars.eco.resolve('bamboo-arch') }]
});
scene.add(buildings);
buildings.envelopes.length; // One Envelope per unit of the City.
buildings.setValues({ surfaces: { wall: { color: 0xd9c7a3 } } }); // Every default house.
```

`Buildings` derives one `Envelope` per `City` unit and follows every edit of the layers below. The flat fields `facade`, `params`, `rules`, `surfaces` and `roofs` (default `true`) form the default design. `styles` holds exceptions, and the first match wins. A `match` combines `tag`, `minFloors`, `maxFloors` and `block` (a `unit.blockKey`). A style is a complete design and inherits nothing from the default one. Invalid designs throw `RangeError` at once.
The derived `envelopes` are read-only and never saved. Without `City.massing` the list is empty. The renderer draws them instead of the plain unit solids and keeps the ports.

## Composable skyways

Continue with the street scene above. Massing supplies the building ports. The example uses port keys from the topology so a host can propose a connection without reading geometry.

```ts
import { Skyways } from 'city-core';

const skyways = new Skyways({ maxGrade: 0.06, headroom: 2.6, maxOutdoorRise: 1.5, width: 2.4 });
const live = new Skyways({ name: 'live', pattern: 'requests' });
skyways.add(
	new Skyways({ name: 'gallery', pattern: 'gallery', galleryLevel: 1 }),
	new Skyways({ name: 'spine', pattern: 'spine', spineLevel: 2 }),
	new Skyways({ name: 'spiral', pattern: 'spiral' }),
	new Skyways({ name: 'tags', pattern: 'tags', tagRule: { from: '*', to: '*', skyDeck: true } }),
	live
);
scene.add(skyways);

const { units, ground } = skyways.topology;
const from = units[0]?.ports[0];
const to = units[1]?.ports[0];
if (from && to) {
	const key = 'crossing';
	live.setValues({ requests: [{ key, from: from.key, to: to.key }] });
	const [report] = live.reports;
	if (report?.feasible) live.setValues({ loads: [{ key, flow: 6, used: 6, capacity: 10 }] });
	else console.log(report?.reason);
}
```

One root `Skyways` holds shared defaults (lengths in meters, grade as rise over run) (`maxGrade: 0.06`, `headroom: 2.6`, `maxOutdoorRise: 1.5`, `width: 2.4`, `thickness: 0.34`, `minSpan: 6`, `maxSpan: 60`, `clashGap: 3.5`). `maxGrade` accepts 0.02 to 0.12 and `maxOutdoorRise` 0.2 to 4 m; values outside throw `RangeError`. Named child `Skyways` layers inherit those defaults and execute in sibling order with shared port and 3D envelope reservations. Editing child `n` preserves earlier siblings. A later layer is replanned if its inputs or the reservations it receives change. The renderer updates the affected layer ranges. `skyways.audit()` counts violations of the clearance rules in the built plan; all counts of a sound plan are zero.

`pattern` is `'requests'` (default), `'tags'`, `'gallery'`, `'spine'`, or `'spiral'`:
- `'requests'` routes host-authored `LinkRequest[]` (`strategy: 'probe'` checks feasibility without emitting geometry; `strategy: 'adapter'` fits a local-frame transition adapter).
- `'tags'` links building pairs matching `tagRule` (`{ from, to, skyDeck }`) with vertical spacing `>= minVerticalGap` floors (default `3`), rounded `SkywayPad` decks and `maxLinks` (default `24`).
- `'gallery'` fits facade-hugging perimeter ribbons at `galleryLevel` (default `1`) plus curved cross-street bridges.
- `'spine'` lifts one dry street corridor per landmass to `spineLevel` (default `2`) with grounded ramps (`<= maxGrade`) and flared building shortcuts.
- `'spiral'` winds a smooth facade-hugging 3D ramp (`width >= 1.5 m`) around each landmass's landmark tower up to `reachableSummitY`, pairing tangential street-flank off-ramps with internal vertical cores.

Steep vertical rises beyond `maxOutdoorRise` and `maxGrade` reject with `'needs-core'` and emit an internal vertical core marker. `skyways.reports` combines reports across layers. `live.reports` covers that child only. `loads` persist in JSON (A3) and update a GPU uniform array without rebuilding geometry (A8). The Live Skyways demo at [`/demos/skyways_live`](../demos/skyways_live.ts) uses this split to route trips.

## Declarative envelopes and recipes

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const scene = new CityScene({ seed: 42 });
const volume = { width: 15, height: 13.6, depth: 14 }; // or prism, cylinder, pyramid, sphere, ring, tiers
const envelope = new Envelope({ name: 'building', volume, datum: 0.8, floorHeight: 3.2 });
scene.add(envelope);

const slots = {
	typology: 'residential',
	construction: 'masonry',
	detail: 'classic',
	layer: 'screen',
	palette: 'limestone'
};
const options = { seed: envelope.seed };
envelope.setValues(grammars.recipes.resolve(slots, options)); // Carries its palette as `surfaces`.
const { palette } = grammars.recipes.pick({ ...slots, palette: 'red-brick' }, options);
envelope.setValues({ surfaces: palette }); // Another palette, the rules stay.
```

`volume` also takes a primitive, a tier or stacked `tiers`. All lengths are meters:

```ts
envelope.setValues({ volume: { shape: 'cylinder', radius: 8, height: 15 } }); // Optional `segments`, 6 to 64.
envelope.setValues({ volume: { shape: 'prism', sides: 5, radius: 9, height: 12 } });
envelope.setValues({ volume: { shape: 'pyramid', width: 16, depth: 12, height: 10 } });
envelope.setValues({ volume: { shape: 'sphere', radius: 7 } });
```

`Envelope` is a headless `CityNode` storing only authored inputs (`volume`, `floorHeight`, `datum`, `roofs`, `params`, `rules`, `surfaces`, placement, seam roles, optional `facade` grammar name; A3) and validating/deriving scopes eagerly on construction and `setValues()`. Its `roots`, `scopes`, `levels`, and `maxDepth` getters expose frozen local `(u, v, w)` trapezoid scopes keyed by the node's deterministic `seed` (A6, A9). `grammars.recipes.library` is an immutable 5-slot catalog (`typology × construction × detail × layer × palette`) with zero forbidden combinations. `resolve()` and `pick()` accept a preset name such as `'limestone-classic'` or a patch of slots. A slot takes a recipe name, a tag or `'auto'`, which follows `options.seed`. `pick()` reports the picked names, tags and the merged palette, which the plan of `resolve()` carries as `surfaces`. Lay own finishes over it with `options.palette`. `library.extend([...])` returns a new catalog for `options.library`. The Recipes demo at [`/demos/facade_recipes`](../demos/facade_recipes.ts) combines all slots on five volumes.

### Place and stack Envelopes

```ts
const base = new Envelope({
	name: 'base', volume: { width: 12, depth: 12, height: 9.6 },
	position: [40, 0, 10], rotationY: Math.PI / 6, ground: 'terrain',
	capRole: 'joint', ...grammars.historic.resolve()
});
const top = new Envelope({
	name: 'top', volume: { width: 12, depth: 12, height: 9.6 },
	position: [40, 9.6, 10], rotationY: Math.PI / 6, ground: 'terrain',
	baseRole: 'joint', ...grammars.eco.resolve()
});
scene.add(base, top);
base.setParams({ warmth: 0.8 }); // Merges over the current params.
```

`position` (meters, default `[0, 0, 0]`) and `rotationY` (radians about +Y, default 0) place the building. Volume, scopes and meshes stay in its local frame, so a move rebuilds nothing. `ground: 'terrain'` adds the height of the closest Terrain below `position`; outside the Terrain its border height counts. The default is `'none'`. `worldPosition` returns the result. Prototypes of an `EnvelopeSet` ignore these fields and use their placements.

`capRole` and `baseRole` are `'open'` (default) or `'joint'`. Below a joint at the top, a mesh grammar ends flush at the top of the volume and builds no roof. Above a joint at the foot, it builds nothing below the volume.

`setParams(patch)` merges over `params`, while `setValues({ params })` replaces them. `facade`, its `params` and its `surfaces` are checked at construction, on every edit and on load: an unknown name, key or value throws `RangeError` and changes nothing. An edit without a new value emits no change.

### Stepped house without a City

```ts
const volume = steppedVolume({ footprint: [[-9, 7], [9, 7], [9, -7], [-9, -7]], floors: 10 });
const tower = new Envelope({ name: 'tower', volume, roofs: true });
```

`steppedVolume()` is a pure function that returns the `volume` of a stepped house with the setbacks of City units. It needs no scene, `Grid` or `Terrain`. `floors` is an integer in [1, 40], `floorHeight` defaults to 3.2 m, `bottomY` to 0 and `setbacks` to true. Setbacks start at 6 stories and a third tier at 10. The footprint may have either winding and must be convex while `setbacks` is on. Invalid options throw `RangeError`. Give the Envelope the same `floorHeight`, and `bottomY` as its `datum`, to align its stories. The returned tiers are saved with the Envelope.

### Surfaces per Envelope

```ts
const clay = { wall: { color: 0xb5543c, pattern: 'brick' }, roof: { color: 0x303840 } } as const;
const annex = new Envelope({ name: 'annex', volume, surfaces: clay });
annex.setValues({ surfaces: { ...clay, wall: { color: 0x88aa44 } } }); // Live A8 update.
```

`surfaces` is a flat map of finishes that belongs to one Envelope and is saved with it. `wall` and `roof` style a bare volume, whose closed top uses `wall` when `roof` is missing. The scope labels `Wall` and `Roof` still work as a fallback. Rules add their `material` tokens. An entry wins over the same token in `renderer.envelopeStyle.palette`; other tokens still come from that palette. A finish takes the same fields as a palette entry, with at most 31 entries per map. A patch replaces the whole map and `{}` clears it. Changed finish values only write uniforms. On volumes and rules, adding or removing keys, or switching a finish between opaque and translucent, rebuilds that Envelope's draw. Spectrum cells keep their own colors.

With a mesh grammar, the keys are its surface roles:

```ts
house.setValues({ surfaces: { wall: { color: 0x5f8fa8 }, door: { color: 0x1f4a3a } } });
```

All five accept `wall`, `roof`, `trim`, `glass`, `metal`, `accent`, `plinth` and `spandrel`. Historic, Industrial and Eco add `door`, Historic and Eco `timber`. Any other key throws `RangeError`. Roles without a finish keep the grammar's look. All edits, including added and removed keys, only write uniforms, at every level of detail. Historic and Eco replace the whole look of a role, while Industrial, Brutalist and Tube keep their relief unless the finish has a `pattern`. Distant facades take the finishes of the near roles. Prototypes of an `EnvelopeSet` use their own `surfaces` too.

Every grammar plan carries `surfaces`: recipes their palette, all others `{}`. Applying a plan therefore replaces earlier finishes. Keep own ones with `{ ...grammar.resolve(name), surfaces }`.

The [grammar overview](../src/lib/sim/grammars/README.md) compares rule and mesh output. All seven grammars share `name`, `defaults`, `parameters`, `presets`, `validate()` and `resolve()`. Their READMEs list every parameter and preset: [historic](../src/lib/sim/grammars/historic/README.md), [industrial](../src/lib/sim/grammars/industrial/README.md), [spectrum](../src/lib/sim/grammars/spectrum/README.md), [recipes](../src/lib/sim/grammars/recipes/README.md), [brutalist](../src/lib/sim/grammars/brutalist/README.md), [eco](../src/lib/sim/grammars/eco/README.md) and [tube](../src/lib/sim/grammars/tube/README.md).

### Spectrum grammar

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const scene = new CityScene();
const { spectrum } = grammars;
const shell = new Envelope({ roofs: true, ...spectrum.resolve('porthole-shell') });
scene.add(shell);
shell.setValues(spectrum.resolve({ ...spectrum.presets['bent-pods'], bend: 0.5 }));
shell.setValues(spectrum.resolve(
	spectrum.lerp(spectrum.presets['bent-pods'], spectrum.presets['spike-skin'], 0.5)
));
shell.setValues(spectrum.resolve(spectrum.sample(7))); // Same seed, same design.
renderer.envelopeStyle.overrides.chroma = 0.8;
renderer.envelopeStyle.overrides.chroma = null; // Restore each Envelope's chroma.
shell.setValues(grammars.recipes.resolve('limestone-classic')); // `floorHeight` stays as authored.
```

`spectrum.resolve()` accepts a preset name or a coordinate patch over `spectrum.defaults` and returns `params` and `rules`. `spectrum.parameters` describes the eleven controls. Edit coordinates through `resolve()`, because the rules read a row offset derived from `stagger`. Rows are `bayWidth` high. No grammar plan sets `floorHeight`, so an Envelope keeps its own across every switch. Applying a recipe or Spectrum plan with `setValues()` also clears a `facade` set earlier. `roofs: true` adds Roof roots on closed quadrilateral caps. Custom rules can combine `{ part: 'spectrum' }` with discrete parts on the same Envelope.

Use `renderer.envelopeStyle.overrides.chroma` (finite number in [0, 1] or `null`, default `null`) for live changes across all Spectrum draws. This skips CPU derivation and geometry uploads. Use `setValues()` to persist coordinates in scene JSON. The Spectrum demo at [`/demos/facade_spectrum`](../demos/facade_spectrum.ts) demonstrates all nine presets and their morphs on five shapes.

### Historic grammar

```ts
import { CityScene, Envelope, grammars, type VolumeInput } from 'city-core';

const scene = new CityScene();
const volume: VolumeInput = { width: 10, height: 17.2, depth: 12, edgeRoles: ['street', 'party', 'court', 'party'] };
const house = new Envelope({ name: 'house', volume, ...grammars.historic.resolve('berliner-gruenderzeit') });
scene.add(house);

const blend = grammars.historic.lerp(
	grammars.historic.presets['berliner-gruenderzeit'],
	grammars.historic.presets['haussmann-boulevard'],
	0.5
);
house.setValues(grammars.historic.resolve({ ...blend, balconies: false }));
house.setValues(grammars.historic.resolve(grammars.historic.sample(7))); // Same seed, same design.
const mesh = grammars.historic.build(house, { lod: 1 }); // { opaque, glass, stats }

renderer.envelopeStyle.overrides.warmth = 0.9; // Live shader uniform, no rebuild.
renderer.envelopeStyle.overrides = { warmth: null }; // Restore authored values.
```

`grammars.historic` is a continuous historicist facade grammar: 14 coordinates (`bayWidth`, `hierarchy`, `arch`, `orderSpan`, `surround`, `projection`, `balconyDepth`, `cornice`, `gable`, `lattice`, `craft`, `banding`, `warmth`, `variation`) plus the global controls `detailLevel`, `balconies` and `balconySpread`, with 14 presets. `resolve()` returns `{ facade: 'historic', params, rules: {} }`. `build()` returns indexed opaque and glass streams in world meters with `MaterialRole` slots in `matMeta.x`, at LOD `0` (full relief), `1` (reduced) or `2` (flat cells). Walls with `edgeRole: 'party'` stay blank, and no relief of a neighboring wall (cornices, friezes, verges, railings) crosses a party plane. Per-bay variation derives from the Envelope `seed`, never from params (A6). `parameters` lists label, range, step and A8 cadence (`layout`, `geometry`, `uniform`) for every coordinate.

`CityRenderer` draws every Envelope with a `facade` through that grammar instead of its discrete parts and mass: an opaque stream and a glazing stream per Envelope. Walls render front faces only. Historic glazing, Tube glazing and industrial parallax panes shade opaque procedural interiors. Industrial facades can also draw selected panes in a transparent pass. An unknown `facade` name throws `RangeError` when it is set. Call `setValues({ facade: undefined })` to clear the grammar. `envelopeStyle.overrides = { warmth: null }` replaces all overrides from a partial patch; omitted keys return to `null`. `envelopeStyle.visible`, `parts`, `wireframe` and `axes` apply; `mass` and `depth` do not. Layout and geometry params rebuild and upload the used buffer prefix. `uniform` params such as historic `warmth` only write shader uniforms.

`renderer.envelopeStyle.overrides` holds live renderer-only values for uniform-cadence params: `warmth` and `chroma`, each a finite number in [0, 1] or `null` (default) to use each Envelope's authored value. Assign one key or replace the table with a plain object; omitted keys return to `null`. Unknown keys, structural params such as `bayWidth`, and out-of-range values throw `RangeError`. Overrides never change `geometryVersion` and are not part of scene JSON. The Historic demo at [`/demos/facade_historic`](../demos/facade_historic.ts) demonstrates all 14 presets, morphing and live warmth on four shapes, including a street row with party walls.

### Industrial grammar

```ts
import { CityScene, Envelope, EnvelopeSet, grammars } from 'city-core';

const scene = new CityScene({ seed: 7 });
const industrial = grammars.industrial;
const volume = { width: 18, depth: 14, height: 16 };

const hall = new Envelope({
	name: 'hall', volume, floorHeight: 4, ...industrial.resolve('ruhr-foundry')
});
scene.add(hall);
hall.setValues(industrial.resolve({ ...industrial.sample(42), glass: 'mixed' }));

const district = new EnvelopeSet({ name: 'works' });
district.add(new Envelope({
	name: 'shed', volume, floorHeight: 4, ...industrial.resolve('bauhaus-hall')
}));
district.setValues({
	placements: [
		{ prototype: 'shed', position: [36, 0, 0], tone: 0.2 },
		{ prototype: 'shed', position: [68, 0, 0], rotationY: Math.PI / 2, tone: 0.8 }
	]
});
scene.add(district);
district.setValues({ params: { cladding: 'corrugated', palette: 'oxide' } });
scene.setValues({ seed: 8 });
```

`resolve()` accepts one of six presets or a partial industrial design and returns `{ facade: 'industrial', params, rules: {} }`. `sample(roll)` deterministically returns a complete design. `lerp(a, b, t)` interpolates `bayWidth` and `detailLevel` and switches every menu at `t = 0.5`. `Envelope.floorHeight` owns the story spacing in meters. The grammar's `parameters` describe each layout, geometry and uniform control. `detailLevel` in [0, 1] thins out near ornament below 0.85, 0.6 and 0.35. Pipes and trusses keep their wall anchors, and values within one step reuse the built meshes.

Change `cladding` and `palette` in the authored params or the set overlay to update shader uniforms without rebuilding facade geometry. Changing the scene's `seed` likewise updates industrial shader detail without rebuilding. Per-instance `placement.tone` in [0, 1] biases brightness and offsets the detail seed for varied weathering.

Standalone Envelopes support `glass: 'mixed' | 'transparent'` for clear panes where the design has openings, with opaque parallax shading available as `'parallax'`. Industrial instances use opaque parallax glazing in their merged draw. The Industrial demo at [`/demos/facade_industrial`](../demos/facade_industrial.ts) includes a hall, a silo and a party-wall street row.

For static facade studies, set `renderer.autoUpdateShadows = false` to reuse the sun shadow map during camera motion and uniform edits. Changes to facade geometry, placement proxies or part visibility refresh the map on the next render. Leave the default `true` for moving casters, other overlays or a changing sun.

### Brutalist grammar

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const scene = new CityScene({ seed: 42 });
const { brutalist } = grammars;
const library = new Envelope({
	name: 'library',
	volume: { width: 24, depth: 17, height: 20.4 },
	floorHeight: 3.4,
	...brutalist.resolve('monolith')
});
scene.add(library);
library.setParams({ finish: 'board', tone: 0.65 });
const preview = brutalist.build(library, { lod: 1 });
```

`resolve()` takes a preset or a partial design over the Monolith defaults and returns `{ facade: 'brutalist', params, rules: {} }`. `build()` derives indexed opaque and glass streams at LOD 0, 1 or 2. A `params` patch passed to the `build()` of any mesh grammar is validated and merged over the Envelope coordinates. The seventeen systems share their names with their reference presets:

- **Walls and folds:** `monolith`, `pleat`, `hypar`, `overhang`, `origami`, `fabric`, `acoustic`
- **Screens and cells:** `continua`, `isostatic`, `cobogo`, `quasicrystal`, `foam`, `trabecular`
- **Bodies and climate:** `solar`, `carved`, `ziggurat`, `metabolist`

Forty-three named studies such as `organ-tower` and `hooded-ministry` bring the total to 60 presets. Every Envelope volume works: boxes, angled rings and courts, `tiers`, drums, prisms, pyramids, cones and spheres. On drums, `solar`, `ziggurat` and `metabolist` build periodic radially stepped bays between round base and crown rings, and `carved` facets the drum with up to three wedge incisions; every `solar` bay evaluates the world sun against its own normal, so turning a `solar` lot or prototype by an angle requires adding the same angle to `azimuth`. Party walls stay blank. A party wall on a drum and fractional `order`, `cores` or `cut` throw `RangeError`. So does a build whose total over all tiers exceeds the mesh budget of its LOD, at LOD 0, 1 or 2.

Continue with the `library` Envelope above to morph, sample or change the finish.

```ts
const { presets } = brutalist;
library.setValues(brutalist.resolve(brutalist.lerp(presets.pleat, presets['organ-tower'], 0.4)));
library.setValues(brutalist.resolve(brutalist.sample(7))); // Same seed, same design.
library.setValues(brutalist.resolve({ ...presets.cobogo, pattern: 'girih', cut: 1 })); // cut: 0 closes the screen.
library.setParams({ finish: 'weathering', glass: 'mixed' }); // Uniforms only.
```

`cobogo` accepts thirteen curated `pattern` values: `chladni`, `moire`, `voronoi`, `karst`, `crystal`, `cairo`, `girih`, `truchet`, `weave`, `braid`, `meander`, `hexagon` and `mondrian`. Its own cassettes also come as `funnel` and `capsule`. `acoustic` knows `root`, `quasicrystal` knows `octagonal` and `foam` knows `a15`. Any other pairing builds the system's `auto` law. `splay` in [−1, 1.5] raises prismatic hoods inside the wall depth (below 0) or turns reveals into funnels (above 0) on `cobogo`, `quasicrystal`, `foam` and `trabecular`.

`finish` (`smooth`, `board`, `hammered`, `weave`, `aggregate`, `weathering`), `tone`, `glow` and `glass` (`opaque`, `mixed`, with live interior-parallax rooms behind `mixed` panes) persist in scene JSON and update shader uniforms without rebuilding geometry. All other parameters rebuild the affected mesh. Placement `tone` gives each copy of an `EnvelopeSet` prototype a concrete tint.

```ts
renderer.envelopeStyle.view = 'analytic'; // Default 'mesh'.
renderer.envelopeStyle.analyticField = 'menger'; // Or 'fillet' (default) and 'twist'.
```

The analytic view ray marches the first supported standalone Brutalist box in scene order. It needs a perspective camera, a single axis-aligned tier at the origin, no party walls, no own `surfaces` and space for the relief between base and crown. It is a renderer setting and never part of `params` or scene JSON. Unsupported buildings keep their mesh, and `renderer.envelopeStyle.analyticFallback` gives the reason. The Brutalist demo at [`/demos/facade_brutalist`](../demos/facade_brutalist.ts) shows preset blending. See [`/demos/facade_analytic`](../demos/facade_analytic.ts) for the three relief fields and mesh fallback. The [Brutalist README](../src/lib/sim/grammars/brutalist/README.md) lists every parameter, volume and view contract.

### Eco grammar

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const scene = new CityScene({ seed: 42 });
const { eco } = grammars;
const house = new Envelope({
	name: 'house',
	volume: { width: 24, depth: 18, height: 24 },
	floorHeight: 3,
	...eco.resolve('bamboo-arch')
});
scene.add(house);
house.setParams({ finish: 'solarpunk', glow: 0.2 }); // Uniforms only.
house.setValues(eco.resolve({ ...eco.presets['algae-pbr'], pattern: 'voronoi' })); // Bio-bubbles.
house.setValues(eco.resolve(eco.lerp(eco.presets['brick-wave'], eco.presets['solar-gallery'], 0.4)));
house.setValues(eco.resolve(eco.sample(7))); // Same seed, same design.
const mesh = eco.build(house, { lod: 1 }); // { opaque, glass, stats }
```

`grammars.eco` offers twenty systems in six families (`timber`, `earth`, `terrace`, `solar`, `kinetic`, `exoskeleton`) with 60 presets. `resolve()` takes a preset or a partial design over the defaults and returns `{ facade: 'eco', params, rules: {} }`. A `params` patch passed to `build()` is merged over the Envelope coordinates. `finish`, `tone` and `glow` update shader uniforms. All other parameters rebuild the mesh. `eco.families` and `eco.systemPatterns` list the systems of a family and the patterns of a system. Party walls stay blank. Eco walls are always vertical, so pyramids and spheres become upright bodies on their footprint. The [Eco README](../src/lib/sim/grammars/eco/README.md) lists every system, preset and parameter. The Eco demo at [`/demos/facade_eco`](../demos/facade_eco.ts) shows them on three volumes.

### Tube grammar

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const scene = new CityScene({ seed: 7 });
const { tube } = grammars;
const house = new Envelope({
	name: 'gallery', floorHeight: 3,
	volume: { width: 36, depth: 18, height: 18 },
	...tube.resolve('pompidou')
});
scene.add(house);
house.setValues(tube.resolve({ ...tube.extract(house.params), palette: 'crimson', glow: 0.8 }));
const plan = tube.plan(house);
const mesh = tube.build(house, { lod: 1 });
```

The Tube demo at [`/demos/facade_tube`](../demos/facade_tube.ts) compares six presets. `frame`, `ducts`, `skin`, `transit`, `cantilever` and `bay` change the geometry. `palette`, `finish` and `glow` update uniforms. Use `tube.sample(seed)` for a reproducible design or `tube.lerp(a, b, t)` to blend two designs. The palette switches at the midpoint. Both standalone and instanced buildings support the [Tube parameters](../src/lib/sim/grammars/tube/README.md#parameters).

### Instanced envelope sets

```ts
import { CityScene, Envelope, EnvelopeSet, grammars } from 'city-core';

const scene = new CityScene();
const cornerLot = { width: 10, depth: 12, height: 17 };
const innerLot = { width: 9, depth: 10, height: 17 };
const district = new EnvelopeSet({ name: 'district', params: { detailLevel: 0.6 } });
district.add(
	new Envelope({ name: 'corner', volume: cornerLot, ...grammars.historic.resolve('haussmann-boulevard') }),
	new Envelope({ name: 'inner', volume: innerLot, ...grammars.historic.resolve('berliner-gruenderzeit') })
);
district.setValues({
	placements: [
		{ prototype: 'corner', position: [0, 0, 0] },
		{ prototype: 'inner', position: [12, 0, 0], rotationY: Math.PI / 2, scale: [1.1, 1, 1], tone: 0.7 }
	]
});
scene.add(district);

district.setValues({ params: { arch: 0.9 } }); // Rebuilds the prototypes, never the placements.
district.spheres; // Float32Array of (cx, cy, cz, radius) per placement, derived.
renderer.envelopeStyle.lod.near = 30; // Live camera tiers, no rebuild.
```

`EnvelopeSet` instances its `Envelope` children (the prototypes, authored around the origin with `edgeRole: 'party'` on shared walls) at `placements`. A placement names a prototype, a world `position` in meters, an optional `rotationY` in radians, a positive `scale` per axis and an optional per-house `tone` in [0, 1], a neutral material tone mapped to historic warmth, industrial brightness, Brutalist concrete tint, Eco surface tint, Tube brightness or the brightness of a bare volume. `params` is merged over each prototype's own `params` when building (`resolvedParams(prototype)`). A `bayWidth` shared by historic and industrial prototypes has to stay within [2.2, 4.5]. Invalid placements, array holes, `null`, non-finite values, non-positive scales and unknown keys throw `RangeError` and leave the set unchanged. `toJSON()` holds the prototypes, placements and params only; `transforms` (16 floats per placement) and `spheres` (the circumsphere of the scaled prototype volume bounds widened by a 2.5 m relief margin and raised by 0.6 × the wider plan side for roofs) are derived from the placements and prototype volumes. Edits to the set’s parameter overlay reuse both arrays. A placement whose prototype is missing gets radius `0` and is not drawn.

The renderer caches each prototype by LOD and geometry key and draws it with one `InstancedMesh` per (prototype × LOD), with opaque and glazing geometry merged for those draws. The renderer caches each prototype sphere in world space at layout time and refreshes it if a built LOD grows the bounds. When the camera moves, it culls against these spheres and sorts only visible houses inside `mid` when they exceed the budget. The nearest `budget` houses get LOD 0 below `near` and LOD 1 below `mid`. Other visible instances use LOD 2, the coarsest representation. A LOD is built when a visible instance or shadow proxy first needs it. A prototype without `facade` and `rules` is its bare volume: one draw for all distances, with `wall` and `roof` from its `surfaces`, then from `envelopeStyle.palette`. Such volumes are always solid. A placed prototype with `rules` but no facade throws `RangeError` before any draw changes. The default shadow batch uses boxes. Brutalist, Eco and Tube use detailed casters at LOD 0 and a batch per prototype sharing its coarsest geometry for its other placements, including culled placements that can cast into the view. A bare volume has one level of detail, so that batch casts for all its placements and camera motion leaves the shadow map alone. A static camera and scene changes outside the set upload nothing; `envelopeStyle.overrides.warmth` keeps each house's tone offset from its prototype's warmth and only writes uniforms.

`renderer.envelopeStyle.lod` holds `enabled` (true; `false` draws every visible house at LOD 0), `near` (45 m), `mid` (135 m) and `budget` (140 houses). Distances are finite and non-negative, `near` never exceeds `mid` and `budget` is a non-negative integer; anything else throws `RangeError`. In [`/demos/envelope_instancing`](../demos/envelope_instancing.ts), two prototypes share 1,000 placements along an avenue.

## Green buildings with Flora

```ts
import { CityScene, Envelope, Flora, grammars } from 'city-core';

const scene = new CityScene({ seed: 7 });
const design = grammars.recipes.resolve('limestone-classic');
const volume = { width: 18, depth: 12, height: 10.8 };
const flora = new Flora({ name: 'greening', rainfall: 0.6, trees: 0.5 });
scene.add(new Envelope({ name: 'house', volume, floorHeight: 3.6, roofs: true, ...design }), flora);

flora.setValues({ dayOfYear: 285, years: 8 }); // Live season and age, the plan stays.
flora.setValues({ pioneers: 0.2 }); // Plans only lichens, mosses and joint tufts again.
const { stats, hydrology, succession } = flora.plan; // Derived, never serialized.
```

One `Flora` greens every building of its scene where it stands: Envelopes, the houses of `Buildings` and the placements of an `EnvelopeSet`, also inside groups. Of each `Buildings` and each `EnvelopeSet` it greens the first 64 houses, so large cities stay fast. Later houses stay bare but still cast shade and block plants. `plan.stats.buildings` counts only houses with a planted wall, ledge or deck, so it is at most 64 per set and 0 for a meadow; `plan.surfaces.occluders` lists the tiers of all houses. It plans climbers, hanging strands, roof beds, street trees, pioneers, blossoms and eco-hardware. `roofs: true` on an Envelope opens its roofs for planting. Party walls stay bare. `groundWidth` and `groundDepth` (up to 64 m, centered at `groundX`, `groundZ`) let a node grow a meadow with trees on its own ground instead, at Y = 0 or on the closest Terrain. A scene can hold several nodes. `dayOfYear` in [0, 365] and `years` in [0, 30] are live inputs, all others are structural; `floraParameters` lists the cadence of each. `toJSON()` holds the inputs that differ from the defaults. The [Flora README](../src/lib/sim/flora/README.md) lists every input, layer and invariant, and [`renderer.floraStyle`](syntax-world.md#live-styles-and-structural-settings) controls the look. The Flora demo at [`/demos/flora_street`](../demos/flora_street.ts) shows a planted street. Compare [`/demos/flora_house`](../demos/flora_house.ts) for roof planting.

## Open

- Explicit `paths.connect(a, b, options)`, `levels` and House portals are deferred.
- House construction, variation and parts (`Court`, `Wing`, `Floor`, `Roof`, `Frame`, `Passage`, `Asset`) remain open.
- Place of trees away from buildings, movement, transit and underground in the syntax.
