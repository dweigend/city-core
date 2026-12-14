# Library syntax

The public syntax of the city-core library follows three.js conventions. Every module follows it.

## Rules

- **Classes with an options object:** `new CityScene({ seed })`, `new Terrain()`, `new House({ width })`, `new Roof()`. Every constructor works without arguments and gives a valid, visible result.
- **Scene graph:** `scene.add(house)`, `house.add(roof)`, `remove`, `removeFromParent`, `traverse`. Missing lower layers are created automatically when content is added.
- **No `load*` methods:** in three.js, `load` means reading a file. Procedural layers are added like any object: `scene.add(new Terrain())`.
- **Values:** read directly (`house.width`), change with `setValues(patch)`. Unknown keys or values out of range throw a `RangeError`.
- **One name, one unit:** meters and radians, Y-up, no unit suffixes in keys, the same key with the same meaning everywhere.
- **References:** `name` or `key` for stable references set by the user; `id` is only a runtime number.
- **Randomness:** `seed` is a number or `'random'` (resolved once to a number, readable as `scene.seed`). Child seeds come from `hashSeed(parentSeed, kind, key)`, so adding an object never changes another one. `reroll()` and `variants(n)` explore variations.
- **One clock:** `scene.tick(n)` advances in whole steps, independent of wall-clock time. `play()`, `pause()`, `reset()` pace it with `tickMs`. A scene always starts paused.
- **Serializable:** `scene.toJSON()` holds only user inputs. `CityScene.fromJSON(json)` rebuilds the identical scene.
- **Events:** `addEventListener('change', fn)` and `removeEventListener` report changes to a host UI.
- **Rendering is separate:** domain classes never extend three.js classes. `new CityRenderer({ canvas })` owns the three.js scene and meshes; `renderer.render(scene, camera)` draws.
- **Names:** classes PascalCase, methods and options camelCase, US English.

## Layers

Each layer builds only on the layers above it in this list.

1. **CityScene** — seed, clock, the tree of objects.
2. **Terrain** — heights, water, ground.
3. **Grid** — addresses (cells, edges, neighbors). Follows contours on terrain, flat 10 m squares otherwise.
4. **Space** — 3D cells and their occupancy.
5. **Content** — all on top of space, side by side: `House`, `Paths`, `City`; later trees and movement.

## Examples

### Create a city

```ts
import { CityScene, City } from 'city-core';

const scene = new CityScene();
const city = new City({ denseHeight: 24, lowHeight: 7 });
scene.add(city);
scene.reroll();
```

### Let it grow

```ts
const scene = new CityScene({ seed: 7 });
scene.add(new City());

scene.tick(3);
scene.setValues({ tickMs: 1200 });
scene.play();
```

### One house

```ts
const scene = new CityScene({ seed: 'random' });
const house = new House({ width: 12, height: 16, complexity: 0.75 });
scene.add(house);

house.add(new Court());
house.add(new Roof());
house.add(new Asset({ key: 'porthole', anchor: 'facade' }));

house.reroll();
const five = house.variants(5);
```

### Grid and space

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

All Space inputs are meters. The root owns the shared world-Y datum (`floorHeight`, default 4)
and the default extent above the highest (`height`, 40) and below the lowest ground (`depth`, 0).
Child zones bind to one Grid district by `district` (full key or unique path suffix) or by their
`name`, and may override `pattern`, `height`, `depth`, `cellSize` (10), `organic` (0.5),
`weightSpread` (0.25), `relaxSteps` (2) and `sliceFloors` (true). `pattern` is `'stack'` (default,
extrudes the actual Grid cells, including concave and shore-clipped ones), `'voronoi3d'`,
`'bcc'` or `'fcc'`. Active zones in one power diagram must use the same `sliceFloors` value.
A mismatch throws a `RangeError` that identifies the districts when Space builds its snapshot.
Pure stacks always use whole floors. Neighboring zones share conformal seam faces, also at
unequal heights.
Keys are `district:cell@floor` for stacks and `zone/i:j:k:sub@floor` for volumetric patterns.
Only the root may set `floorHeight`; invalid inputs throw `RangeError`. `toJSON()` keeps
non-default inputs only. `denseHeight` and `lowHeight` belong to Layer 5 `City`, not to `Space`.

### Limit Space with a ceiling

```ts
const space = new Space({
	height: 32,
	ceiling: { base: 8, points: [[-12, 24, 0], [12, 16, 0]] }
});
space.ceilingAt(-12, 0); // 24 m world Y.
space.setValues({ ceiling: { points: [] } }); // Flat ceiling at 4 m.
space.setValues({ ceiling: undefined }); // Removes the ceiling.
```

`CeilingOptions.points` is a dense list of `CeilingPoint` tuples `[x, y, z]` in absolute
world meters. Coordinates and `base` must be finite, and XZ sites must be distinct. The field
returns the authored Y at each site and blends the site heights with the background height
using an influence length of 21 m. Terrain elevation does not shift the field.

Only a root Space may set `ceiling`. Zones inherit the root's frozen profile and reject any own
`ceiling` patch. Replacing a profile is atomic, and equal replacements preserve the snapshot
and emit no change. `ceilingAt(x, z)` always validates finite XZ and returns `undefined` when
inactive. The filter keeps each whole cell whose highest vertex fits the field sampled at
its XZ centroid, including basement cells and unsliced power fragments. The Grid and generated
height limits still apply. JSON holds the root's authored profile, omits the default base of
4 m and retains `{ points: [] }` for an active flat ceiling. Save the whole scene for a round trip
with its Grid and Terrain.

### Paths and bridges

```ts
const scene = new CityScene({ seed: 7 });
scene.add(new Terrain());

const a = new House({ name: 'a', height: 12 });
const b = new House({ name: 'b', height: 16 });
scene.add(a, b);

const paths = new Paths({ levels: ['ground', 'elevated'], maxGrade: 0.08, width: 2.4 });
scene.add(paths);
paths.connect(a, b, { kind: 'bridge' });
```

### Generative terrain

```ts
const cityScene = new CityScene({ seed: 42 });
const valleyTerrain = new Terrain({ name: 'watershed' });
cityScene.add(valleyTerrain);

valleyTerrain.setValues({
	size: 512,
	spacing: 2,
	relief: 72,
	terraces: 0.36,
	roughness: 0.55,
	runoff: 0.68,
	sinuosity: 0.83,
	riverPattern: 'bend',
	mobility: 0.8,
	sea: 3
});

cityScene.tick(120);
valleyTerrain.heightAt(0, 0);
valleyTerrain.gradeAt(0, 0);
valleyTerrain.waterAt(0, 0);
valleyTerrain.shoreAt(0, 0);
```

`riverPattern` defaults to `'auto'` and selects `'meander'`, `'bend'`, `'braided'` or `'straight'` from seed and relief.
`mobility` ranges from 0 (default, fixed) to 1. Only a flowing, curved channel migrates.
Terrain JSON omits defaults. A restored scene starts paused at step zero. Replay the same number of steps to recover a migrated surface.

### Fit a district tree to terrain

```ts
const cityGrid = new Grid({
	name: 'city-grid',
	adapt: { terrain: 'height', shore: 'morph', maxGrade: 0.35 }
});
cityScene.add(cityGrid);
cityGrid.setValues({ adapt: { terrain: 'height', shore: 'clip' } }); // Drop flooded cells.
cityGrid.setValues({ adapt: { terrain: 'height' } }); // Keep only vertical draping.
cityGrid.setValues({ adapt: {} }); // Restore the planar mesh.
```

Only the root Grid accepts active `adapt` settings. A supplied object replaces the previous settings.
`adapt.terrain` is `'none' | 'height'` and `adapt.shore` is `'none' | 'morph' | 'clip'`. Both
default to `'none'`. Omit `maxGrade` to disable slope snapping. Its unit is rise per horizontal
meter, with a finite minimum of zero. JSON omits inactive settings.

`height` samples the ground at each ring vertex, frame corner and `point(key, u, v)` location.
Outside the window, height queries clamp to the nearest terrain boundary. `shore: 'morph'` and
grade snapping move shared XZ vertices within their incident cells. `shore: 'clip'` drops every
cell that is underwater at its ring center or at half or more of its ring vertices. An edge
facing a dropped cell becomes an open border, `cellAt` returns `undefined` in removed cells and
`cell(key)` throws `RangeError` for a dropped address. Every new terrain surface adapts the
stitched planar mesh again, so a migrating river never accumulates drift. A detached tree or a
scene without Terrain uses the original planar mesh.

With Terrain present, CityRenderer drapes the visible grid lines on the ground, even when
CPU elevation sampling is off. Draping runs on the GPU: edges are split along the terrain
triangles once per mesh, terrain size and spacing, and the vertex shader reads ground and water
elevation from the terrain's height texture. A terrain change that leaves the mesh untouched
uploads no grid buffers. Height-only changes preserve the planar lookup and line buffers.
Streaming reads resident terrain layers directly. Lines fade out under water.

### Render and save

`init()` and `dispose()` are async; `renderer.backend` returns `'webgpu' | 'webgl2' | null`. Live terrain appearance uniforms (`renderer.terrainStyle.contours`, `renderer.terrainStyle.wireframe`) update without rebuilding CPU terrain snapshots.

`renderer.gridStyle` controls the grid draw with a boolean `visible` switch, overall `opacity`
and one opacity per edge class. Every opacity must be a finite number in [0, 1].
Opacity changes update uniforms. Invalid visibility or opacity throws `RangeError`.
`borderOpacity` covers edges without a neighbor (outer border, authored gap, clipped shoreline),
`seamOpacity` edges between districts, `interiorOpacity` edges inside a district and
`adaptedOpacity` seam or interior edges with an endpoint moved by shore or slope adaptation.
`meshEdgeClasses(grid.mesh)` returns the same class per half-edge as an `EDGE_CLASS_*` value.

`renderer.spaceStyle` controls the Space overlay. `visible`, `lattice`
(cell edges, seams in copper), `volumes` (outer boundary faces colored by terrain zone) and
`seamPortals` (one translucent side of every seam twin) are boolean draw switches. `opacity` in
[0, 1] (default 0.85) sets the volume opacity. `sectionX` and `sectionY` keep world points at or
below the given meters, `null` (default) disables the cut. All of them are live uniforms or
switches. Cell buffers rebuild when a `space.complex` snapshot changes. Invalid values throw
`RangeError`. Set `ceilingContours = true` to show the continuous ceiling surface (off by default).
The surface obeys the same sections and spans the Grid's world-XZ bounding rectangle, including
gaps or fully filtered volumes. A fully empty Grid uses its authored region bounds.

Set `renderer.spaceStyle.ceilingPreview = { space, ceiling }` for a temporary profile on one
root. The renderer copies the profile and updates contour uniforms without editing Space or its
JSON. Set `ceilingPreview = null` to return to the confirmed profile. Preview references are
cleared on removal, scene switch or renderer disposal. Contours use a tessellated float32
surface. Coordinates and base outside finite float32, or point counts beyond the active
backend's uniform block capacity, raise `RangeError` when the contour is drawn.

```ts
const renderer = new CityRenderer({ canvas });
await renderer.init();
renderer.render(scene, camera);
renderer.gridStyle.interiorOpacity = 0.3; // Quieter parcel lines, no rebuild.
renderer.spaceStyle.sectionY = 12; // Cut the Space above 12 m, no rebuild.

scene.addEventListener('change', () => renderer.render(scene, camera));
const copy = CityScene.fromJSON(scene.toJSON());
```

### Stream terrain during flight

```ts
const cityRenderer = new CityRenderer({ canvas, horizon: 1800 });
await cityRenderer.init();
cityRenderer.render(cityScene, camera); // Repeat every frame while tiles arrive.
cityRenderer.horizon = null; // Return to the finite terrain.size crop.
```

The radius is a positive finite number in meters. Zero and `null` (default) disable streaming.
Negative or nonfinite values throw `RangeError`. Set the camera far plane to include the desired
range. Camera movement and tile uploads are silent. CPU queries, grid bounds and scene JSON
stay finite and independent of the renderer.

## Open

- House part classes: `Court`, `Wing`, `Floor`, `Roof`, `Frame`, `Passage`, `Asset`.
- Place of trees, movement, transit and underground in the syntax.
