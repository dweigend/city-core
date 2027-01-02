# Grid, terrain and rendering

[Library syntax](syntax.md) covers the scene graph, streets, skyways and buildings.

Try [`/demos/grid_picking`](../demos/grid_picking.ts) for cell queries, [`/demos/space_ceiling`](../demos/space_ceiling.ts) for height limits and [`/demos/terrain_horizon`](../demos/terrain_horizon.ts) for camera-driven streaming. [`/demos/scene_lighting`](../demos/scene_lighting.ts) shows how stage edits affect the same two facades.

## Grid and space

```ts
import { CityScene, Grid, Space, Terrain } from 'city-core';

const scene = new CityScene({ seed: 42 });
scene.add(new Terrain());
const cityGrid = new Grid({ name: 'city' });
cityGrid.add(
	new Grid({ name: 'west', region: [[-90, -70], [0, -70], [0, 70], [-90, 70]] }),
	new Grid({ name: 'east', region: [[0, -70], [90, -70], [90, 70], [0, 70]] })
);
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
A root Space reads the closest Grid, also when a group holds it.
Child zones bind to one Grid district by `district` (full key or unique path suffix) or by their `name`, and may override `pattern`, `height`, `depth`, `cellSize` (10), `organic` (0.5), `weightSpread` (0.25), `relaxSteps` (2) and `sliceFloors` (true).
`pattern` is `'stack'` (default, extrudes the actual Grid cells, including concave and shore-clipped ones), `'voronoi3d'`, `'bcc'` or `'fcc'`. Active zones in one power diagram must use the same `sliceFloors` value.
A mismatch throws a `RangeError` that identifies the districts when Space builds its snapshot. Pure stacks always use whole floors. Neighboring zones share conformal seam faces, also at unequal heights. Keys are `district:cell@floor` for stacks and `zone/i:j:k:sub@floor` for volumetric patterns.
Only the root may set `floorHeight`. Invalid inputs throw `RangeError`. `toJSON()` keeps non-default inputs only.

## Limit Space with a ceiling

```ts
import { Space } from 'city-core';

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

Terrain shades its own relief and does not react to the stage sun or its shadows yet. Lit Terrain is on the [roadmap](facade-grammars.md#roadmap-after-m0).

```ts
import { CityScene, Terrain } from 'city-core';

const cityScene = new CityScene({ seed: 42 });
const valleyTerrain = new Terrain({ name: 'watershed' });
cityScene.add(valleyTerrain);
valleyTerrain.setValues({
	size: 512, spacing: 2, relief: 72, terraces: 0.36, roughness: 0.55,
	runoff: 0.68, sinuosity: 0.83, riverPattern: 'bend', mobility: 0.8, sea: 3
});
cityScene.tick(120);
```

A Terrain derives its seed from the scene. `new Terrain({ seed: 7 })` pins one instead: the landscape then stays the same under every scene seed, and JSON saves it.

Query world XZ with `heightAt(x, z)`, `gradeAt(x, z)`, `waterAt(x, z)` and `shoreAt(x, z)`. See the [terrain parameters](terrain-principles.md#terrain-parameters-and-methods) for units, bounds and return values.

`riverPattern` defaults to `'auto'` and selects `'meander'`, `'bend'`, `'braided'` or `'straight'` from seed and relief. `mobility` ranges from 0 (default, fixed) to 1. Only a flowing, curved channel migrates. Terrain JSON omits defaults. A restored scene starts paused at step zero.
Replay the same number of steps to recover a migrated surface.

## Fit a district tree to terrain

Continue with `cityScene` from the terrain example.

```ts
import { Grid } from 'city-core';

const cityGrid = new Grid({ name: 'city-grid', adapt: { terrain: 'height', shore: 'morph', maxGrade: 0.35 } });
cityScene.add(cityGrid);
cityGrid.setValues({ adapt: { terrain: 'height', shore: 'clip' } }); // Drop flooded cells.
cityGrid.setValues({ adapt: { terrain: 'height' } }); // Keep only vertical draping.
cityGrid.setValues({ adapt: {} }); // Restore the planar mesh.
```

Only the root Grid accepts active `adapt` settings. A supplied object replaces the previous settings. `adapt.terrain` is `'none' | 'height'` and `adapt.shore` is `'none' | 'morph' | 'clip'`. Both default to `'none'`. Omit `maxGrade` to disable slope snapping.
Its unit is rise per horizontal meter, with a finite minimum of zero. JSON omits inactive settings.

`cityGrid.cellAt(x, z)` returns a cell key, or `undefined` outside. `locateCell(mesh, x, z)` returns the numeric index of the same cell in `mesh.cellKeys`, or `-1` outside:

```ts
import { locateCell } from 'city-core';

const { mesh } = cityGrid;
const index = locateCell(mesh, -20, 10);
const key = index < 0 ? undefined : mesh.cellKeys[index]; // Equals cityGrid.cellAt(-20, 10).
```

`height` samples the ground at each ring vertex, frame corner and `point(key, u, v)` location. Outside the window, height queries clamp to the nearest terrain boundary. `shore: 'morph'` and grade snapping move shared XZ vertices within their incident cells.
`shore: 'clip'` drops every cell that is underwater at its ring center or at half or more of its ring vertices. An edge facing a dropped cell becomes an open border, `cellAt` returns `undefined` in removed cells and `cell(key)` throws `RangeError` for a dropped address.
Every new terrain surface adapts the stitched planar mesh again, so a migrating river never accumulates drift. A detached tree or a scene without Terrain uses the original planar mesh.

With Terrain present, CityRenderer drapes the visible grid lines on the ground, even when CPU elevation sampling is off. Without Terrain it draws no grid lines. Addresses and queries work either way.
Draping runs on the GPU: edges are split along the terrain triangles once per mesh, terrain size and spacing, and the vertex shader reads ground and water elevation from the terrain's height texture. A terrain change that leaves the mesh untouched uploads no grid buffers.
Height-only changes preserve the planar lookup and line buffers. Streaming reads resident terrain layers directly. Lines fade out under water.

## Render and save

This browser example mounts a generated canvas in `document.body`. Pass an existing `canvas` instead to manage its lifetime yourself. The optional `stage: StageSpec` controls the presentation. It accepts plain data for the primary `sun`, hemisphere `hemi`, optional upward `bounce`, `rim` light or `false`, `toneMapping` (`'aces'`, `'agx'`, `'none'`), positive `exposure`, `shadowMapSize`, `shadowBias`, `shadowNormalBias`, `background` (hex color or `null`), `fog` (color and near/far distances, or `false`) and `ground` (enable the fallback plane). With `stage` omitted, the renderer uses the standard city presentation.

```ts
import { PerspectiveCamera } from 'three/webgpu';
import { CityRenderer, CityScene, Grid, type StageSpec, Terrain } from 'city-core';

const scene = new CityScene({ seed: 42 });
scene.add(new Terrain({ relief: 24 }), new Grid({ adapt: { terrain: 'height' } }));
const camera = new PerspectiveCamera(45, 4 / 3, 0.1, 1000);
camera.position.set(120, 110, 150);
camera.lookAt(0, 0, 0);

const stage = {
	sun: { azimuth: -0.3, elevation: 0.61, color: 0xffeed9, intensity: 3.4 },
	toneMapping: 'agx',
	exposure: 1.18,
	rim: false,
	fog: false
} satisfies StageSpec;
const renderer = new CityRenderer({ container: document.body, stage });
await renderer.init();
renderer.setSize(800, 600);
renderer.setSun({ azimuth: -0.5 }); // Elevation, color and intensity stay.
const draw = () => renderer.render(scene, camera);
scene.addEventListener('change', draw);
draw();

const copy = CityScene.fromJSON(scene.toJSON());

// Call when the view is removed.
async function dispose() {
	scene.removeEventListener('change', draw);
	scene.pause();
	await renderer.dispose();
}
```

`renderer.setSun(patch)` updates the primary sun and schedules a shadow refit on the next render. Angles are in radians. A Cartesian `position` in world meters takes precedence over polar coordinates. Both forms can use `targetY`, `color` and `intensity`. Omitted fields keep their current value. A later `azimuth` or `elevation` turns a `position` back into angles, so the other angle stays. Invalid stage or sun inputs throw `RangeError` and change nothing.

`renderer.setStage(patch)` changes `sun`, `background`, `fog` and `exposure` from the next render on, for example `renderer.setStage({ sun: { elevation: 0.2 }, background: 0xf2c9a0, fog: { near: 30, far: 90 } })`. The whole patch is checked before anything changes. Omitted keys keep their current value, and `sun` merges like `setSun()`. A `fog` object replaces the whole fog, so its omitted fields take the defaults and its color follows the background. `fog: false` and `background: null` switch them off. Without a background color, fog and the streamed horizon fade to the default background. The patch is copied, so later edits of the passed object have no effect. Switching fog on or off recompiles lit materials, other edits only write uniforms. All other stage inputs are fixed at construction, and passing one throws `RangeError`.

In a custom receiving TSL material, set `material.receivedShadowPositionNode = renderer.shadowReceiver.positionNode()`. The node uses shared uniforms for the active shadow camera's depth and normal bias. Pass an optional scalar TSL node for extra lift along the world normal in meters. Use `sheetPositionNode()` for thin or double-sided sheets that cast from their own plane. Stage settings and the shadow receiver belong to the renderer and stay outside scene JSON.

### Live styles and structural settings

Style edits belong to the renderer and stay out of scene JSON. In an on-demand viewer, request a frame after changing a style or moving the camera.

`renderer.pathsStyle` controls `visible` (true), `opacity` (1), `halo` (0.3) and `colorMode` (`'ribbon'` by default, also `'heat'`, `'class'` or `'profile'`). Opacity and halo range from 0 to 1. The ground pass samples the same world-XZ mask on finite terrain, streamed terrain and flat ground.

`renderer.cityStyle` controls `visible` (true), `blockHeight` (9 m, nonnegative), `courtyards` (true) and `ports` (false). When `City.massing` is active, CPU unit tiers render at their exact elevations, or as the facades of a [Buildings](syntax.md#dress-a-city-with-buildings) node; otherwise `blockHeight` and `courtyards` drive the preview massing. Setting `ports = true` draws directional plates for derived City and Paths docking ports. Both styles use live uniforms and draw switches. Invalid values throw `RangeError`.
Neither style changes scene JSON or rebuilds geometry.

`renderer.skywaysStyle` controls `visible` (true), `opacity` (1, in [0, 1]), `colorMode` (`'material'` by default, also `'grade'`, `'load'` or `'layer'`), `sectionY` (world-Y cut in meters or `null`), `cores` (true) and `ports` (false). Every switch, uniform and `LinkLoad` edit updates without rebuilding skyway vertex buffers (A8). Invalid values throw `RangeError`.

`renderer.envelopeStyle` controls `visible` (true), `palette` (live TSL `uniformArray` finishes and metric surface patterns), `depth` (`'leaves'` or non-negative integer depth cut), `mass` (true), `parts` (true), `wireframe` (false), `axes` (false), `overrides` and the `EnvelopeSet` camera tiers `lod`. `Envelope.surfaces` wins over the palette. Palette color/roughness/pattern edits and visibility switches upload zero vertex buffers (A8). Invalid values throw `RangeError`.

Its `view` is `'mesh'` (default) or `'analytic'`. The analytic view marches the first supported Brutalist box in the scene per pixel, with `analyticField` `'fillet'` (default), `'menger'` or `'twist'`, in a pass of at most 0.4 megapixels (`'twist'` 0.3). It needs a perspective camera and a standalone, axis-aligned box at the origin with a single tier, no party walls, no own `surfaces` and [room for the relief](../src/lib/sim/grammars/brutalist/README.md#analytic-view). Otherwise the mesh is drawn and the read-only `analyticFallback` gives the reason, updated by each render. These settings belong to the renderer and never enter scene JSON.

`renderer.floraStyle` controls `visible` (true), `style` (`'gouache'` by default, also `'solarpunk'`, `'moebius'` or `'riso'`), `abstraction` (0.14, in [0, 1]), `wind` (0.58, in [0, 1.5]) and `showWater` (true) of the [Flora](syntax.md#green-buildings-with-flora) layer. `dayOfYear` and `years` override the season and age of the node for display, `null` (default) follows it. All fields are uniforms or draw switches and upload no plant buffers. At `wind = 0` the plants settle and their physics stops. Invalid values throw `RangeError`.

`init()` and `dispose()` are asynchronous. `dispose()` can be called repeatedly. `renderer.backend` is `'webgpu'` or `'webgl2'` after initialization and `null` before initialization or once disposal begins. `renderer.stats` reports draw calls and CPU submission time in milliseconds for the latest frame.

`renderer.terrainStyle` controls `visible` (true), `contours` (0.55, in [0, 1]) and `wireframe` (false). `visible = false` hides ground and water with the streets painted on them. Grid lines, queries and everything placed on the Terrain stay. No edit rebuilds a terrain snapshot. Invalid values throw `RangeError`.

`renderer.gridStyle` controls the grid draw with a boolean `visible` switch, overall `opacity` and one opacity per edge class. Every opacity must be a finite number in [0, 1]. Opacity changes update uniforms. Invalid visibility or opacity throws `RangeError`.
`borderOpacity` covers edges without a neighbor (outer border, authored gap, clipped shoreline), `seamOpacity` edges between districts, `interiorOpacity` edges inside a district and `adaptedOpacity` seam or interior edges with an endpoint moved by shore or slope adaptation.
`meshEdgeClasses(grid.mesh)` returns the same class per half-edge as an `EDGE_CLASS_*` value.

`renderer.spaceStyle` controls the Space overlay. `visible`, `lattice` (cell edges, seams in copper), `volumes` (outer boundary faces colored by terrain zone) and `seamPortals` (one translucent side of every seam twin) are boolean draw switches.
`opacity` in [0, 1] (default 0.85) sets the volume opacity. `sectionX` and `sectionY` keep world points at or below the given meters, `null` (default) disables the cut. All of them are live uniforms or switches. Cell buffers rebuild when a `space.complex` snapshot changes.
Invalid values throw `RangeError`. Set `ceilingContours = true` to show the continuous ceiling surface (off by default). The surface obeys the same sections and spans the Grid's world-XZ bounding rectangle, including gaps or fully filtered volumes. A fully empty Grid uses its authored region bounds.

Set `renderer.spaceStyle.ceilingPreview = { space, ceiling }` for a temporary profile on one root. The renderer copies the profile and updates contour uniforms without editing Space or its JSON. Set `ceilingPreview = null` to return to the confirmed profile.
Preview references are cleared on removal, scene switch or renderer disposal. Contours use a tessellated float32 surface. Coordinates and base outside finite float32, or point counts beyond the active backend's uniform block capacity, raise `RangeError` when the contour is drawn.

With the renderer above, change styles before drawing the next frame. A style affects only scenes that contain its corresponding layer.

```ts
renderer.gridStyle.interiorOpacity = 0.3; // Quieter parcel lines, no rebuild.
renderer.spaceStyle.sectionY = 12; // Cut the Space above 12 m, no rebuild.
renderer.pathsStyle.colorMode = 'heat';
renderer.cityStyle.blockHeight = 12; // Renderer-only placeholder massing (never persisted in toJSON).
renderer.floraStyle.style = 'riso'; // Printed look of all plants, no rebuild.
renderer.floraStyle.dayOfYear = 285; // Show autumn without changing the Flora node.

draw();
```

## Stream terrain during flight

Reuse the camera and renderer from [Render and save](#render-and-save). Keep drawing as the camera moves and tiles arrive. Call `stopFlight()` before disposing the view.

```ts
camera.far = 3000;
camera.updateProjectionMatrix();
renderer.horizon = 1800;
const fly = () => {
	draw();
	frame = requestAnimationFrame(fly);
};
let frame = requestAnimationFrame(fly);

function stopFlight() {
	cancelAnimationFrame(frame);
	renderer.horizon = null;
	draw();
}
```

The radius is a positive finite number in meters. Zero and `null` (default) disable streaming. Negative or nonfinite values throw `RangeError`. Set the camera far plane to include the desired range. Camera movement and tile uploads are silent.
CPU queries, grid bounds and scene JSON stay finite and independent of the renderer.
