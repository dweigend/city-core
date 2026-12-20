# Library syntax

The public API follows three.js conventions. Import runtime classes and types from `'city-core'`.

## Rules

- **Classes** accept an optional options object. Examples include `new CityScene({ seed })`, `new Terrain()` and `new City()`.
- **Scene graph** operations include `scene.add(grid, paths, city)`, `grid.add(district)`, `remove`, `removeFromParent` and `traverse`. Each layer defines its own behavior for absent dependencies.
- **No `load*` methods:** in three.js, `load` means reading a file. Procedural layers are added like any object: `scene.add(new Terrain())`.
- **Values:** read directly (`paths.laneWidth`), change with `setValues(patch)`. Unknown keys or values out of range throw a `RangeError`.
- **One name, one unit:** meters and radians, Y-up, no unit suffixes in keys and consistent meanings for each key.
- **References:** `name` or `key` for stable references set by the user. `id` is only a runtime number.
- **Randomness:** `seed` is a number or `'random'` (resolved once to a number, readable as `scene.seed`). Child seeds come from `hashSeed(parentSeed, kind, key)`, so adding an object never changes another one. `reroll()` and `variants(n)` explore variations.
- **One clock:** `scene.tick(n)` advances in whole steps, independent of wall-clock time. `play()`, `pause()`, `reset()` pace it with `tickMs`. A scene always starts paused.
- **Serializable:** `scene.toJSON()` holds only user inputs. `CityScene.fromJSON(json)` rebuilds the identical scene.
- **Events:** `addEventListener('change', fn)` and `removeEventListener` report changes to a host UI.
- **Rendering is separate:** domain classes never extend three.js classes. `new CityRenderer({ canvas })` owns the three.js scene and meshes. `renderer.render(scene, camera)` draws.
- **Names:** classes PascalCase, methods and options camelCase, US English.

## Layers

CityScene owns the seed, clock and tree. Terrain supplies ground and water. Grid owns addresses and shared edges. Space derives cells, portals and an optional ceiling. Paths owns connections. City reads Paths and optional Space to fit blocks, squares and optional CPU massing. Skyways sits above City and Paths to route composable multi-level connections. Envelope derives declarative architectural facades on authored volumes using JSON-AST rules and orthogonal recipes.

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
const city = new City();
scene.add(new Terrain({ size: 256, spacing: 4, relief: 28, sea: 3.5, runoff: 0.65 }), grid, paths, city);
console.log(paths.network.edges.length, paths.plan.bridges.length, paths.plan.unreachable);
const block = city.snapshot.blocks.find((item) => item.role === 'built');
if (block) {
	const street = paths.plan.fronts[block.cell][0];
	paths.setValues({ scope: { edges: [street.key], width: 7 } });
	city.setValues({ blocks: { [block.key]: 'plaza' } });
}
const restored = CityScene.fromJSON(scene.toJSON());
```

Paths reads the first direct Grid in the scene. The network is empty without a Grid, and the ground is flat without Terrain. Planning uses the active mesh under every shore mode. It connects dry streets, fits crossings and tests walking detours automatically.
Read `paths.plan` for widths, groups, frontages, bridge decks, landmasses and derived dry ground `ports`.

Lengths in meters default to `laneWidth: 3.2`, `maxWidth: 10`, `quayWidth: 7`, `plazaRadius: 9`, `bridgeWidth: 4`, `bridgeSpan: 60` and `minWidth: 4`.
Other controls are `maxGrade: 0.08` (rise per horizontal meter), `detourThreshold: 2.5` (walk/span), `superblock: 3` (mean cell areas) and `asymmetry: 0.36` (difference in width shares). A span of zero disables bridges. See [Paths and City](../src/lib/sim/paths/README.md) for all ranges.

City reads sibling Paths and returns an empty snapshot without it. An optional Space limits sampled roof heights and keeps its occupancy. `city.blocks` stores the authored `'plaza' | 'open'` overrides. `city.snapshot.blocks` holds the fitted uses, footprints and terrain extrema.
Set optional `massing` (`{ floorHeight: 4, minFloors: 2, maxFloors: 12, setbacks: true }`) on `City` to derive deterministic stepped CPU `snapshot.units` (with tiers, core centers and tags) and outward dry `snapshot.ports` (`door`, `deck`, `roof`, `core`). When Space is present, `massing` shares `space.floorHeight` and caps unit roofs at each block's sampled roof limit.
`city.snapshot.network` includes resident demand. Treat all snapshots as read-only.

A scope refits only the selected streets and adjoining parcels. Block overrides preserve the original routes. Replace either input as a whole. Use `paths.setValues({ scope: undefined })` and `city.setValues({ blocks: {} })` to restore the initial plan.
Read `snapshot.changes` only across consecutive revisions. A full change or a missed revision requires a fresh drawing.

## Composable skyways

```ts
const skyways = new Skyways({ maxGrade: 0.06, headroom: 2.6, maxOutdoorRise: 1.5, width: 2.4 });
skyways.add(
	new Skyways({ name: 'gallery', pattern: 'gallery', galleryLevel: 1 }),
	new Skyways({ name: 'spine', pattern: 'spine', spineLevel: 2 }),
	new Skyways({ name: 'spiral', pattern: 'spiral' }),
	new Skyways({ name: 'tags', pattern: 'tags', tagRule: { from: '*', to: '*', skyDeck: true } }),
	new Skyways({ name: 'live', pattern: 'requests', requests: primaryLinks, loads })
);
scene.add(skyways);

const { units, ground } = skyways.topology; // Coordinate-free UnitRef[] and GroundLink[].
skyways.reports; // Feasibility and LinkReason per LinkRequest across layers.
skyways.children[4].setValues({ loads: updatedLoads }); // Live A8 update without rebuilding geometry.
```

One root `Skyways` holds shared physical defaults in meters (`maxGrade: 0.06`, `headroom: 2.6`, `maxOutdoorRise: 1.5`, `width: 2.4`, `thickness: 0.34`, `minSpan: 6`, `maxSpan: 60`, `clashGap: 3.5`). Named child `Skyways` layers inherit those defaults and execute in sibling order with shared port and 3D envelope reservations. Editing child `n` keeps earlier siblings bit-identical and updates only child `n`'s GPU slot.

`pattern` is `'requests'` (default), `'tags'`, `'gallery'`, `'spine'`, or `'spiral'`:
- `'requests'` routes host-authored `LinkRequest[]` (`strategy: 'probe'` checks feasibility without emitting geometry; `strategy: 'adapter'` fits a local-frame transition adapter).
- `'tags'` links building pairs matching `tagRule` (`{ from, to, skyDeck }`) with vertical spacing `>= minVerticalGap` floors (default `3`), rounded sky-deck `Pad`s and `maxLinks` (default `24`).
- `'gallery'` fits facade-hugging perimeter ribbons at `galleryLevel` (default `1`) plus curved cross-street bridges.
- `'spine'` lifts one dry street corridor per landmass to `spineLevel` (default `2`) with grounded ramps (`<= maxGrade`) and flared building shortcuts.
- `'spiral'` winds a smooth facade-hugging 3D ramp (`width >= 1.5 m`) around each landmass's landmark tower up to `reachableSummitY`, pairing tangential street-flank off-ramps with internal vertical cores.

Steep vertical rises beyond `maxOutdoorRise` and `maxGrade` reject with `'needs-core'` and emit an internal vertical core marker. `loads` are saved in `toJSON()` (A3), excluded from the geometric plan cache, and uploaded only via GPU uniforms (A8).

## Declarative envelopes and recipes

```ts
import {
	CityScene,
	defaultRecipes,
	Envelope,
	resolveRecipe
} from 'city-core';

const scene = new CityScene({ seed: 42 });
const volume = { width: 15, height: 13.6, depth: 14 }; // or prism, cylinder, pyramid, sphere, ring, tiers
const envelope = new Envelope({ name: 'building', volume, datum: 0.8, floorHeight: 3.2 });
scene.add(envelope);

const plan = resolveRecipe(defaultRecipes, {
	slots: {
		typology: 'residential',
		construction: 'masonry',
		detail: 'classic',
		layer: 'screen',
		palette: 'limestone'
	},
	seed: envelope.seed
});
envelope.setValues({ params: plan.envelope.params, rules: plan.envelope.rules });
renderer.envelopeStyle.palette = plan.palette; // Live A8 uniformArray update.
```

`Envelope` is a headless `CityNode` storing only authored inputs (`volume`, `floorHeight`, `datum`, `roofs`, `params`, `rules`, optional `facade` grammar name; A3) and validating/deriving scopes eagerly on construction and `setValues()`. Its `roots`, `scopes`, `levels`, and `maxDepth` getters expose frozen local `(u, v, w)` trapezoid scopes keyed by the node's deterministic `seed` (A6, A9). `defaultRecipes` provides an immutable 5-slot `RecipeLibrary` (`typology × construction × detail × layer × palette`, extendable via `extend()`) with zero forbidden combinations.

### Style Spectrum

```ts
import { Envelope, resolveSpectrum, SPECTRUM_PRESETS } from 'city-core';

const shell = new Envelope({ roofs: true, ...resolveSpectrum('porthole-shell') });
scene.add(shell);
shell.setValues(resolveSpectrum({ ...SPECTRUM_PRESETS['bent-pods'], bend: 0.5 }));
renderer.envelopeStyle.overrides.chroma = 0.8;
renderer.envelopeStyle.overrides.chroma = null; // Restore each Envelope's chroma.
```

`resolveSpectrum()` accepts a preset name or a coordinate patch over `SPECTRUM_DEFAULTS` and returns `floorHeight`, `params` and `rules`. See `SPECTRUM_RANGES` for the eleven controls. `roofs: true` adds Roof roots on closed quadrilateral caps. Custom rules can combine `{ part: 'spectrum' }` with discrete parts on the same Envelope.

Use `renderer.envelopeStyle.overrides.chroma` (finite number in [0, 1] or `null`, default `null`; `spectrumChroma` remains an alias) for live changes across all Spectrum draws. This skips CPU derivation and geometry uploads. Use `setValues()` to persist coordinates in scene JSON. The [Style Spectrum lab](../preview/lab/style-spectrum/style-spectrum-script.txt) demonstrates all nine presets on five shapes.

### Historic grammar

```ts
import { Envelope, grammars } from 'city-core';

const volume = { width: 10, height: 17.2, depth: 12, edgeRoles: ['street', 'party', 'court', 'party'] };
const house = new Envelope({ name: 'house', volume, ...grammars.historic.resolve('berliner-gruenderzeit') });
scene.add(house);

const blend = grammars.historic.lerp(
	grammars.historic.presets['berliner-gruenderzeit'],
	grammars.historic.presets['haussmann-boulevard'],
	0.5
);
house.setValues(grammars.historic.resolve({ ...blend, balconiesEnabled: false }));
const mesh = grammars.historic.build(house, { lod: 1 }); // { opaque, glass, stats }

renderer.envelopeStyle.overrides.warmth = 0.9; // Live shader uniform, no rebuild.
renderer.envelopeStyle.overrides = { warmth: null }; // Restore authored values.
```

`grammars.historic` is a continuous historicist facade grammar: 14 coordinates (`bayScale`, `hierarchy`, `arch`, `orderSpan`, `surround`, `projection`, `balcony`, `cornice`, `gable`, `lattice`, `craft`, `banding`, `warmth`, `variation`) plus the global controls `detailLevel`, `balconiesEnabled` and `balconyDistribution`, with 14 presets. `resolve()` returns `{ facade: 'historic', params }`. `build()` returns indexed opaque and glass streams in world meters with `MaterialRole` slots in `matMeta.x`, at LOD `0` (full relief), `1` (reduced) or `2` (flat cells). Walls with `edgeRole: 'party'` stay blank, and no relief of a neighboring wall (cornices, friezes, verges, railings) crosses a party plane. Per-bay variation derives from the Envelope `seed`, never from params (A6). `parameters` lists label, range, step and A8 cadence (`layout`, `geometry`, `uniform`) for every coordinate.

`CityRenderer` draws every Envelope with a `facade` through that grammar instead of its discrete parts and mass: one opaque and one glass draw per Envelope. Walls render front faces only and the glazing is opaque (a procedural room, curtains and a Fresnel sky sheen), so no window reveals a hollow interior. An unknown `facade` name throws `RangeError` on the next render and keeps the previous draw, so restoring a valid name recovers; `setValues({ facade: undefined })` clears the grammar. `envelopeStyle.overrides = { warmth: null }` replaces all overrides from a partial patch; omitted keys return to `null`. `envelopeStyle.visible`, `parts`, `wireframe` and `axes` apply; `mass` and `depth` do not. Layout and geometry params rebuild and upload the used buffer prefix. `uniform` params (`warmth`) only write shader uniforms.

`renderer.envelopeStyle.overrides` holds live renderer-only values for uniform-cadence params: `warmth` and `chroma`, each a finite number in [0, 1] or `null` (default) to use each Envelope's authored value. Assign one key or replace the table with a plain object; omitted keys return to `null`. Unknown keys, structural params such as `bayScale`, and out-of-range values throw `RangeError`. Overrides never change `geometryVersion` and are not part of scene JSON. The [Historic Spectrum lab](../preview/lab/historic-spectrum/historic-spectrum-script.txt) demonstrates all 14 presets, morphing and live warmth on five shapes, including a street row with party walls.

### Instanced envelope sets

```ts
import { Envelope, EnvelopeSet, grammars } from 'city-core';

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

`EnvelopeSet` instances its `Envelope` children (the prototypes, authored around the origin with `edgeRole: 'party'` on shared walls) at `placements`. A placement names a prototype, a world `position` in meters, an optional `rotationY` in radians, a positive `scale` per axis and an optional per-house `tone` in [0, 1], a neutral material tone that each facade material maps to its own look (historic: warmth). `params` is merged over each prototype's own `params` when building (`resolvedParams(prototype)`). Invalid placements, array holes, `null`, non-finite values, non-positive scales and unknown keys throw `RangeError` and leave the set unchanged. `toJSON()` holds the prototypes, placements and params only; `transforms` (16 floats per placement) and `spheres` (the circumsphere of the scaled prototype volume bounds widened by a 2 m relief margin and raised by 0.6 × the wider plan side for roofs) are derived and recomputed after any change in the subtree. A placement whose prototype is missing gets radius `0` and is not drawn.

The renderer builds each prototype once per LOD and draws it with one `InstancedMesh` per (prototype × LOD), so 1,000 houses cost about 20 draws. Each frame with a new camera, it culls each placement against its prototype's local sphere (the relief bounds grown to every built LOD) placed with the placement's matrix, sorts the visible houses by distance and gives the nearest `budget` houses LOD 0 below `near` and LOD 1 below `mid`; all others use LOD 2 (flat procedural cells). A LOD is built only when a house first needs it. A placed prototype without `facade` or with an unknown one throws `RangeError` before any draw changes. Shadows come from one batch of shadow-only boxes. A static camera and scene changes outside the set upload nothing; `envelopeStyle.overrides.warmth` keeps each house's tone offset from its prototype's warmth and only writes uniforms.

`renderer.envelopeStyle.lod` holds `enabled` (true; `false` draws every visible house at LOD 0), `near` (45 m), `mid` (135 m) and `budget` (140 houses). Distances are finite and non-negative, `near` never exceeds `mid` and `budget` is a non-negative integer; anything else throws `RangeError`. The `city-1000` shape of the [Historic Spectrum lab](../preview/lab/historic-spectrum/historic-spectrum-script.txt) places ten prototypes 1,000 times around 25 courtyards.

## Grid and space

```ts
const scene = new CityScene({ seed: 42 });
scene.add(new Terrain());
const cityGrid = new Grid({ name: 'city' });
cityGrid.add(new Grid({ name: 'west', region: westRing }), new Grid({ name: 'east', region: eastRing }));
scene.add(cityGrid);

const space = new Space({ floorHeight: 4, height: 40, depth: 8 });
space.add(
	new Space({ name: 'west', pattern: 'voronoi3d', cellSize: 10 }),
	new Space({ name: 'east', pattern: 'bcc', height: 24 })
);
scene.add(space);

const key = space.cellAt(-20, 6, 0); // Cell key, or undefined outside the volume.
if (key) space.neighbors(key); // Cells across its portals.
space.complex; // Frozen cell-face-twin snapshot for renderers and later content.
```

Space dimensions use meters. The root owns the shared world-Y datum (`floorHeight`, default 4) and the default extent above the highest (`height`, 40) and below the lowest ground (`depth`, 0).
Child zones bind to one Grid district by `district` (full key or unique path suffix) or by their `name`, and may override `pattern`, `height`, `depth`, `cellSize` (10), `organic` (0.5), `weightSpread` (0.25), `relaxSteps` (2) and `sliceFloors` (true).
`pattern` is `'stack'` (default, extrudes the actual Grid cells, including concave and shore-clipped ones), `'voronoi3d'`, `'bcc'` or `'fcc'`. Active zones in one power diagram must use the same `sliceFloors` value.
A mismatch throws a `RangeError` that identifies the districts when Space builds its snapshot. Pure stacks always use whole floors. Neighboring zones share conformal seam faces, also at unequal heights. Keys are `district:cell@floor` for stacks and `zone/i:j:k:sub@floor` for volumetric patterns.
Only the root may set `floorHeight`. Invalid inputs throw `RangeError`. `toJSON()` keeps non-default inputs only.

## Limit Space with a ceiling

```ts
const space = new Space({ height: 32, ceiling: { base: 8, points: [[-12, 24, 0], [12, 16, 0]] } });
space.ceilingAt(-12, 0); // 24 m world Y.
space.setValues({ ceiling: { points: [] } }); // Flat ceiling at 4 m.
space.setValues({ ceiling: undefined }); // Removes the ceiling.
```

`CeilingOptions.points` is a dense list of `CeilingPoint` tuples `[x, y, z]` in absolute world meters. Coordinates and `base` must be finite, and XZ sites must be distinct.
The field returns the authored Y at each site and blends the site heights with the background height using an influence length of 21 m. Terrain elevation does not shift the field.

Only a root Space may set `ceiling`. Zones inherit the root's frozen profile and reject any own `ceiling` patch. Replacing a profile is atomic, and equal replacements preserve the snapshot and emit no change. `ceilingAt(x, z)` always validates finite XZ and returns `undefined` when inactive.
The filter keeps each whole cell whose highest vertex fits the field sampled at its XZ centroid, including basement cells and unsliced power fragments. The Grid and generated height limits still apply.
JSON holds the root's authored profile, omits the default base of 4 m and retains `{ points: [] }` for an active flat ceiling. Save the whole scene for a round trip with its Grid and Terrain.

## Generative terrain

```ts
const cityScene = new CityScene({ seed: 42 });
const valleyTerrain = new Terrain({ name: 'watershed' });
cityScene.add(valleyTerrain);
valleyTerrain.setValues({
	size: 512, spacing: 2, relief: 72, terraces: 0.36, roughness: 0.55,
	runoff: 0.68, sinuosity: 0.83, riverPattern: 'bend', mobility: 0.8, sea: 3
});
cityScene.tick(120);
```

Query world XZ with `heightAt(x, z)`, `gradeAt(x, z)`, `waterAt(x, z)` and `shoreAt(x, z)`.

`riverPattern` defaults to `'auto'` and selects `'meander'`, `'bend'`, `'braided'` or `'straight'` from seed and relief. `mobility` ranges from 0 (default, fixed) to 1. Only a flowing, curved channel migrates. Terrain JSON omits defaults. A restored scene starts paused at step zero.
Replay the same number of steps to recover a migrated surface.

## Fit a district tree to terrain

```ts
const cityGrid = new Grid({ name: 'city-grid', adapt: { terrain: 'height', shore: 'morph', maxGrade: 0.35 } });
cityScene.add(cityGrid);
cityGrid.setValues({ adapt: { terrain: 'height', shore: 'clip' } }); // Drop flooded cells.
cityGrid.setValues({ adapt: { terrain: 'height' } }); // Keep only vertical draping.
cityGrid.setValues({ adapt: {} }); // Restore the planar mesh.
```

Only the root Grid accepts active `adapt` settings. A supplied object replaces the previous settings. `adapt.terrain` is `'none' | 'height'` and `adapt.shore` is `'none' | 'morph' | 'clip'`. Both default to `'none'`. Omit `maxGrade` to disable slope snapping.
Its unit is rise per horizontal meter, with a finite minimum of zero. JSON omits inactive settings.

`height` samples the ground at each ring vertex, frame corner and `point(key, u, v)` location. Outside the window, height queries clamp to the nearest terrain boundary. `shore: 'morph'` and grade snapping move shared XZ vertices within their incident cells.
`shore: 'clip'` drops every cell that is underwater at its ring center or at half or more of its ring vertices. An edge facing a dropped cell becomes an open border, `cellAt` returns `undefined` in removed cells and `cell(key)` throws `RangeError` for a dropped address.
Every new terrain surface adapts the stitched planar mesh again, so a migrating river never accumulates drift. A detached tree or a scene without Terrain uses the original planar mesh.

With Terrain present, CityRenderer drapes the visible grid lines on the ground, even when CPU elevation sampling is off.
Draping runs on the GPU: edges are split along the terrain triangles once per mesh, terrain size and spacing, and the vertex shader reads ground and water elevation from the terrain's height texture. A terrain change that leaves the mesh untouched uploads no grid buffers.
Height-only changes preserve the planar lookup and line buffers. Streaming reads resident terrain layers directly. Lines fade out under water.

## Render and save

`renderer.pathsStyle` controls `visible` (true), `opacity` (1), `halo` (0.3) and `colorMode` (`'ribbon'` by default, also `'heat'`, `'class'` or `'profile'`). Opacity and halo range from 0 to 1. The ground pass samples the same world-XZ mask on finite terrain, streamed terrain and flat ground.

`renderer.cityStyle` controls `visible` (true), `blockHeight` (9 m, nonnegative), `courtyards` (true) and `ports` (false). When `City.massing` is active, CPU unit tiers render at their exact elevations; otherwise `blockHeight` and `courtyards` drive the preview massing. Setting `ports = true` draws directional plates for derived City and Paths docking ports. Both styles use live uniforms and draw switches. Invalid values throw `RangeError`.
Neither style changes scene JSON or rebuilds geometry.

`renderer.skywaysStyle` controls `visible` (true), `opacity` (1, in [0, 1]), `colorMode` (`'material'` by default, also `'grade'`, `'load'` or `'layer'`), `sectionY` (world-Y cut in meters or `null`), `cores` (true) and `ports` (false). Every switch, uniform and `LinkLoad` edit updates without rebuilding skyway vertex buffers (A8). Invalid values throw `RangeError`.

`renderer.envelopeStyle` controls `visible` (true), `palette` (live TSL `uniformArray` finishes and metric surface patterns), `depth` (`'leaves'` or non-negative integer depth cut), `mass` (true), `parts` (true), `wireframe` (false), `axes` (false), `overrides` and the `EnvelopeSet` camera tiers `lod`. Palette color/roughness/pattern edits and visibility switches upload zero vertex buffers (A8). Invalid values throw `RangeError`.

`init()` and `dispose()` are async. `renderer.backend` returns `'webgpu' | 'webgl2' | null`. Live terrain appearance uniforms (`renderer.terrainStyle.contours`, `renderer.terrainStyle.wireframe`) update without rebuilding CPU terrain snapshots.

`renderer.gridStyle` controls the grid draw with a boolean `visible` switch, overall `opacity` and one opacity per edge class. Every opacity must be a finite number in [0, 1]. Opacity changes update uniforms. Invalid visibility or opacity throws `RangeError`.
`borderOpacity` covers edges without a neighbor (outer border, authored gap, clipped shoreline), `seamOpacity` edges between districts, `interiorOpacity` edges inside a district and `adaptedOpacity` seam or interior edges with an endpoint moved by shore or slope adaptation.
`meshEdgeClasses(grid.mesh)` returns the same class per half-edge as an `EDGE_CLASS_*` value.

`renderer.spaceStyle` controls the Space overlay. `visible`, `lattice` (cell edges, seams in copper), `volumes` (outer boundary faces colored by terrain zone) and `seamPortals` (one translucent side of every seam twin) are boolean draw switches.
`opacity` in [0, 1] (default 0.85) sets the volume opacity. `sectionX` and `sectionY` keep world points at or below the given meters, `null` (default) disables the cut. All of them are live uniforms or switches. Cell buffers rebuild when a `space.complex` snapshot changes.
Invalid values throw `RangeError`. Set `ceilingContours = true` to show the continuous ceiling surface (off by default). The surface obeys the same sections and spans the Grid's world-XZ bounding rectangle, including gaps or fully filtered volumes. A fully empty Grid uses its authored region bounds.

Set `renderer.spaceStyle.ceilingPreview = { space, ceiling }` for a temporary profile on one root. The renderer copies the profile and updates contour uniforms without editing Space or its JSON. Set `ceilingPreview = null` to return to the confirmed profile.
Preview references are cleared on removal, scene switch or renderer disposal. Contours use a tessellated float32 surface. Coordinates and base outside finite float32, or point counts beyond the active backend's uniform block capacity, raise `RangeError` when the contour is drawn.

```ts
const renderer = new CityRenderer({ canvas });
await renderer.init();
renderer.render(scene, camera);
renderer.gridStyle.interiorOpacity = 0.3; // Quieter parcel lines, no rebuild.
renderer.spaceStyle.sectionY = 12; // Cut the Space above 12 m, no rebuild.
renderer.pathsStyle.colorMode = 'heat';
renderer.cityStyle.blockHeight = 12; // Renderer-only placeholder massing (never persisted in toJSON).

scene.addEventListener('change', () => renderer.render(scene, camera));
const copy = CityScene.fromJSON(scene.toJSON());
```

## Stream terrain during flight

```ts
const cityRenderer = new CityRenderer({ canvas, horizon: 1800 });
await cityRenderer.init();
cityRenderer.render(cityScene, camera); // Repeat every frame while tiles arrive.
cityRenderer.horizon = null; // Return to the finite terrain.size crop.
```

The radius is a positive finite number in meters. Zero and `null` (default) disable streaming. Negative or nonfinite values throw `RangeError`. Set the camera far plane to include the desired range. Camera movement and tile uploads are silent.
CPU queries, grid bounds and scene JSON stay finite and independent of the renderer.

## Open

- Explicit `paths.connect(a, b, options)`, `levels` and House portals are deferred.
- House construction, placement, variation and parts (`Court`, `Wing`, `Floor`, `Roof`, `Frame`, `Passage`, `Asset`) remain open.
- Place of trees, movement, transit and underground in the syntax.
