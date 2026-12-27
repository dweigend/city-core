# Preview & Interactive Labs

`preview/` is the SvelteKit browser playground for city-core. It sits apart from the `src/lib/` core library and only consumes its public API (see [../README.md](../README.md) and [../docs/structure.md](../docs/structure.md)).

```sh
bun run dev
```

Every page mounts the same split view: an editable TypeScript scene script on the left, a live WebGPU viewport with a `lil-gui` panel on the right. Edits rerun after a short pause, or immediately with `Ctrl/Cmd+Enter`.

## Shared Shell & Files

| File                                                   | Role                                                                                                                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`playground-shell.ts`](playground-shell.ts)           | Mounts the split view (editor, splitter, error bar, viewport) and debounces reruns. Every page uses it.                                                                                                |
| [`code-editor.ts`](code-editor.ts)                     | CodeMirror editor with TypeScript highlighting and the `Ctrl/Cmd+Enter` run shortcut.                                                                                                                  |
| [`script-runner.ts`](script-runner.ts)                 | Runs one script at a time in the viewport, provides the virtual imports (`city-core`, `three`, `three/webgpu`, `three/tsl`, addons, `city-template`, `grammar-panel`) and tears down the previous run. |
| [`script-imports.ts`](script-imports.ts)               | Transpiles the editor buffer with TypeScript and binds the virtual modules for a single run.                                                                                                           |
| [`viewport-template.ts`](viewport-template.ts)         | `createCityTemplate`: sets up `CityScene`, `CityRenderer`, camera, orbit controls, GUI, stats and teardown.                                                                                            |
| [`grammar-panel.ts`](grammar-panel.ts)                 | Builds labeled controls from `grammar.parameters` and the shared `View` folder of the five grammar labs, as the virtual import `grammar-panel`.                                                        |
| [`default-scene-script.txt`](default-scene-script.txt) | Starter script for `/`: a valley city with Terrain, Grid, Paths, City massing and Skyways.                                                                                                             |

## Routes & Labs

Each lab folder holds its `+page.svelte`, an editable `*-script.txt` and any lab-specific modules exposed to the script as extra virtual imports.

| Route               | Folder                                 | Demonstrates                                                                                 |
| ------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------- |
| `/`                 | [`+page.svelte`](+page.svelte)         | Main playground with the full valley-city starter scene.                                     |
| `/lab/terrain`      | [lab/terrain/](lab/terrain/)           | Generative terrain: watershed, contours and grid metrics.                                    |
| `/lab/grid`         | [lab/grid/](lab/grid/)                 | Adaptive grid across two districts; hover shows neighbors, click pins a cell.                |
| `/lab/space`        | [lab/space/](lab/space/)               | Space ceilings across two zones with a shared seam, ground and pin controls.                 |
| `/lab/space/simple` | [lab/space/simple/](lab/space/simple/) | Minimal Space "Hello World".                                                                 |
| `/lab/city-flow`    | [lab/city-flow/](lab/city-flow/)       | Car-free river city: walking network over district presets.                                  |
| `/lab/city-ports`   | [lab/city-ports/](lab/city-ports/)     | CPU stepped building massing and derived dry docking ports.                                  |
| `/lab/skyways`      | [lab/skyways/](lab/skyways/)           | Skyways Core: multi-level gallery, spine, spiral, tags and live loads.                       |
| `/lab/skyways-live` | [lab/skyways-live/](lab/skyways-live/) | Closed-loop Skyways host: topology → trips → requests with live loads.                       |
| `/lab/brutalist`    | [lab/brutalist/](lab/brutalist/)       | Seventeen cast-concrete systems on nine volumes, a party-wall row and a 100-building campus. |
| `/lab/historic`     | [lab/historic/](lab/historic/)         | Historicist facades: 14 presets, morphing, live warmth and a 1,000-house LOD city.           |
| `/lab/industrial`   | [lab/industrial/](lab/industrial/)     | Industrial facades: presets, components, party walls and a 1,000-building LOD campus.        |
| `/lab/spectrum`     | [lab/spectrum/](lab/spectrum/)         | Continuous parametric cell facades: nine presets, morphing and live chroma.                  |
| `/lab/recipes`      | [lab/recipes/](lab/recipes/)           | Discrete facades from five slots on five volumes with live palettes.                         |

The five grammar labs carry the names of their `grammars.<name>` namespace and share one panel layout: `Scene` holds shape, preset and seed, `Design` the grammar parameters, `View` (closed) the draw switches. Labels, ranges and menus come from `grammar.parameters`. Mesh grammars (`brutalist`, `historic`, `industrial`) add LOD tiers to `View`, rule grammars (`spectrum`, `recipes`) add mass and depth.

The Brutalist lab groups its controls as follows:

- **Scene:** `Volume` offers `block`, `tower`, `l-form`, `u-block`, `trapezoid`, `stepped`, `podium-tower`, `cylinder`, `pyramid`, `street-row` and `campus-100`. The preset menu holds 57 designs. `Sample` advances the seed and rolls a design with `brutalist.sample()`. `Morph target` and `Morph t` blend the current design with `brutalist.lerp()`.
- **Design:** every grammar parameter, including `System`, `Pattern`, `Architectural cuts`, the six finishes and `Glass`. The thirteen curated patterns act on the `cobogo` system.
- **View:** `View` switches between `mesh` and `analytic`, and `Analytic` selects `fillet`, `menger` or `twist`. The analytic view draws the free-standing boxes `block` and `tower`. For other volumes the mesh stays, and `Mesh, because it` shows the reason.

Select `Scene → Volume → campus-100` to place four fixed prototype designs around cross avenues. `Scene → Seed` updates the placement layout. `View → Camera` offers **Campus Overview** and **Campus Street**. Select a single volume or the party-wall row to edit individual design coordinates.

`/lab/brutalist` attaches a lab-local four-tap shadow filter for monograph contact shadows.
