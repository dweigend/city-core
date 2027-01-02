# Demos

Run `bun install` and `bun run dev` from the repository root. Open `/` for a searchable gallery in the style of the three.js examples. Press `/` to search or select a category. Each card opens one editable TypeScript file beside a live viewport. Try changing the seed in [Valley City](city_valley.ts), then follow the river into [River Crossings](city_crossings.ts) to see how bridge span changes access.

## Gallery

The 38 demos span nine categories. Click a title to read its source or open the route on the dev server. Without WebGPU, three.js falls back to WebGL2. All 38 demos start on it, so none sets `webgpuOnly`. A dash means the catalog sets no WebGPU requirement.

| Category | Source                                     | Route                        | Requires WebGPU |
| -------- | ------------------------------------------ | ---------------------------- | --------------- |
| City     | [Valley City](city_valley.ts)              | `/demos/city_valley`         | —               |
| City     | [River Streets](city_streets.ts)           | `/demos/city_streets`        | —               |
| City     | [River Crossings](city_crossings.ts)       | `/demos/city_crossings`      | —               |
| City     | [City Square](city_square.ts)              | `/demos/city_square`         | —               |
| City     | [Massing & Ports](city_ports.ts)           | `/demos/city_ports`          | —               |
| City     | [Height Zoning](city_zoning.ts)            | `/demos/city_zoning`         | —               |
| Terrain  | [River Landscape](terrain_river.ts)        | `/demos/terrain_river`       | —               |
| Terrain  | [Endless Horizon](terrain_horizon.ts)      | `/demos/terrain_horizon`     | —               |
| Terrain  | [River Replay](terrain_replay.ts)          | `/demos/terrain_replay`      | —               |
| Grid     | [Grid Patterns](grid_patterns.ts)          | `/demos/grid_patterns`       | —               |
| Grid     | [Grid Picking](grid_picking.ts)            | `/demos/grid_picking`        | —               |
| Grid     | [Grid Volumes](grid_volumes.ts)            | `/demos/grid_volumes`        | —               |
| Space    | [Hello Space](space_basic.ts)              | `/demos/space_basic`         | —               |
| Space    | [Space Ceiling](space_ceiling.ts)          | `/demos/space_ceiling`       | —               |
| Space    | [Space in the Slope](space_subsoil.ts)     | `/demos/space_subsoil`       | —               |
| Skyways  | [Skyway Patterns](skyways_patterns.ts)     | `/demos/skyways_patterns`    | —               |
| Skyways  | [Skyway Priority](skyways_priority.ts)     | `/demos/skyways_priority`    | —               |
| Skyways  | [Skyway Probe](skyways_probe.ts)           | `/demos/skyways_probe`       | —               |
| Skyways  | [Live Skyways](skyways_live.ts)            | `/demos/skyways_live`        | —               |
| Envelope | [Surface Finishes](envelope_surfaces.ts)   | `/demos/envelope_surfaces`   | —               |
| Envelope | [Stepped Volume](envelope_stepped.ts)      | `/demos/envelope_stepped`    | —               |
| Envelope | [Rooftop Addition](envelope_overbuild.ts)  | `/demos/envelope_overbuild`  | —               |
| Envelope | [Foundry Court](envelope_foundry.ts)       | `/demos/envelope_foundry`    | —               |
| Envelope | [1,000 Buildings](envelope_instancing.ts)  | `/demos/envelope_instancing` | —               |
| Facade   | [Historic Facades](facade_historic.ts)     | `/demos/facade_historic`     | —               |
| Facade   | [Industrial Facades](facade_industrial.ts) | `/demos/facade_industrial`   | —               |
| Facade   | [Brutalist Facades](facade_brutalist.ts)   | `/demos/facade_brutalist`    | —               |
| Facade   | [Analytic Relief](facade_analytic.ts)      | `/demos/facade_analytic`     | —               |
| Facade   | [Eco Architecture](facade_eco.ts)          | `/demos/facade_eco`          | —               |
| Facade   | [Tube Architecture](facade_tube.ts)        | `/demos/facade_tube`         | —               |
| Facade   | [Spectrum Facades](facade_spectrum.ts)     | `/demos/facade_spectrum`     | —               |
| Facade   | [Recipe Facades](facade_recipes.ts)        | `/demos/facade_recipes`      | —               |
| Flora    | [Meadow](flora_meadow.ts)                  | `/demos/flora_meadow`        | —               |
| Flora    | [Hillside Planting](flora_landscape.ts)    | `/demos/flora_landscape`     | —               |
| Flora    | [Terrace Gardens](flora_house.ts)          | `/demos/flora_house`         | —               |
| Flora    | [Green Street](flora_street.ts)            | `/demos/flora_street`        | —               |
| Scene    | [Save & Load](scene_json.ts)               | `/demos/scene_json`          | —               |
| Scene    | [Moving Light](scene_lighting.ts)          | `/demos/scene_lighting`      | —               |

## Write a scene

Use the public SDK for scene inputs. This example also runs headlessly in Bun.

```ts
import { CityScene, Flora } from 'city-core';

const scene = new CityScene({ seed: 7 });
scene.add(new Flora({ name: 'meadow', groundWidth: 24, groundDepth: 18 }));
const restored = CityScene.fromJSON(scene.toJSON());
```

In the playground, let the template create the scene and own the renderer. Paste this complete script into the editor. Wind changes the drawing while tree density replans the meadow when you release the slider.

```ts
import { Flora } from 'city-core';
import { createCityTemplate } from 'city-template';

const { scene, renderer, gui, dispose } = await createCityTemplate({
	title: 'Meadow',
	seed: 7,
	ground: true,
	camera: { position: [15, 10, 24], target: [0, 2, 0] }
});
const meadow = new Flora({ name: 'meadow', groundWidth: 24, groundDepth: 18, trees: 0.6 });
scene.add(meadow);
gui.add(renderer.floraStyle, 'wind', 0, 1.5);
gui
	.add({ trees: 0.6 }, 'trees', 0, 1)
	.onFinishChange((trees: number) => meadow.setValues({ trees }));
export { dispose };
```

The [runner](../preview/script-runner.ts) executes each script from a blob URL. Use only these virtual imports.

| Module                                                                                                                   | Purpose                                                            |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `city-core`                                                                                                              | [Public SDK](../src/lib/index.ts)                                  |
| `city-template`                                                                                                          | Scene, camera, renderer, controls, panels, frame loop and disposal |
| `grammar-panel`                                                                                                          | Preset menus, parameter controls and view settings                 |
| `skyways-host`                                                                                                           | Trip simulation for [Live Skyways](skyways_live.ts)                |
| `three`, `three/webgpu`, `three/tsl`                                                                                     | three.js, WebGPU and shading                                       |
| `three/addons/controls/OrbitControls.js`, `three/addons/libs/stats.module.js`, `three/addons/libs/lil-gui.module.min.js` | Camera controls, statistics and GUI                                |

The list is exhaustive. Relative imports, internal aliases, arbitrary three.js subpaths and imports from experiments are unavailable. Keep shared preview helpers in [preview](../preview/README.md).

## Add a demo

- [ ] Choose one interaction and a stable seed. Create `demos/<category>_<topic>.ts` using an existing lowercase category. The filename stem is the slug for the route, catalog and thumbnail.
- [ ] Keep the script self-contained and at most 150 lines. Use the shared template and its `lil-gui` panel. Export `dispose` and release any extra listeners or resources you own.
- [ ] Add one entry to [world](../preview/demo-entries-world.ts) (City through Skyways) or [architecture and scenes](../preview/demo-entries-arch.ts) (Envelope through Scene). Set `slug`, `title`, `description`, `tags` and, if required, `webgpuOnly: true`. The [catalog](../preview/demo-catalog.ts) derives the category from the prefix.
- [ ] Capture the WebGPU viewport without controls as `static/demos/<slug>.webp` (480 × 300, under 40 kB). Add the source and route to the table above.
- [ ] Open the card and the direct URL, change a control, rerun an edit and return to the gallery. Check framing and console errors.
- [ ] Run `bun run lint && bun run check && bun run test && bun run build`. The [loader](../preview/demo-scripts.ts) rejects missing, extra or duplicate scripts at build time.
