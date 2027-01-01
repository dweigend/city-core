# Preview & Interactive Labs

`preview/` is the SvelteKit browser playground for city-core. It sits apart from the `src/lib/` core library and only consumes its public API (see [../README.md](../README.md) and [../docs/structure.md](../docs/structure.md)).

```sh
bun run dev
```

Every page mounts the same shell. On desktop, the TypeScript editor sits to the left of the live viewport and `lil-gui` panel. At 820 CSS pixels or less, the editor opens over the viewport. Edits rerun after 500 ms, or immediately with `Ctrl/Cmd+Enter`. A syntax error or a queued edit superseded by a newer one leaves the current scene running. Export `dispose` from every script so a replacement can release the previous run.

## Shared Shell & Files

| File                                                   | Role                                                                                                                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`playground-shell.ts`](playground-shell.ts)           | Mounts the split view (editor, splitter, error bar, viewport) and debounces reruns. Every page uses it.                                                                                                |
| [`city-viewer.ts`](city-viewer.ts)                     | Shares orbit views, panels, frame updates and teardown across City and Skyways labs.                                                                                                                   |
| [`code-editor.ts`](code-editor.ts)                     | CodeMirror editor with TypeScript highlighting and the `Ctrl/Cmd+Enter` run shortcut.                                                                                                                  |
| [`script-runner.ts`](script-runner.ts)                 | Runs one script at a time in the viewport, provides the virtual imports (`city-core`, `three`, `three/webgpu`, `three/tsl`, addons, `city-template`, `grammar-panel`) and tears down the previous run. |
| [`script-imports.ts`](script-imports.ts)               | Transpiles the editor buffer with TypeScript and binds the virtual modules for a single run.                                                                                                           |
| [`viewport-template.ts`](viewport-template.ts)         | `createCityTemplate`: sets up `CityScene`, `CityRenderer`, camera, orbit controls, GUI, stats and teardown.                                                                                            |
| [`grammar-panel.ts`](grammar-panel.ts)                 | Builds labeled controls from `grammar.parameters` and the optional `View` folder for the seven grammar labs, as the virtual import `grammar-panel`.                                                    |
| [`default-scene-script.txt`](default-scene-script.txt) | Starter script for `/`: a valley city with Terrain, Grid, Paths, City massing and Skyways.                                                                                                             |

## Routes and labs

The starter at `/` and 17 lab pages use the same shell.

Each lab folder holds its `+page.svelte`, an editable `*-script.txt` and any lab-specific modules exposed to the script as extra virtual imports.

| Route               | Folder                                 | Demonstrates                                                                               |
| ------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------ |
| `/`                 | [`+page.svelte`](+page.svelte)         | Main playground with the full valley-city starter scene.                                   |
| `/lab/terrain`      | [lab/terrain/](lab/terrain/)           | Watershed, contours and grid metrics. Requires WebGPU.                                     |
| `/lab/grid`         | [lab/grid/](lab/grid/)                 | Two districts with hover and selection. Requires WebGPU.                                   |
| `/lab/space`        | [lab/space/](lab/space/)               | Space ceilings across two zones with a shared seam, ground and pin controls.               |
| `/lab/space/simple` | [lab/space/simple/](lab/space/simple/) | Minimal Space "Hello World".                                                               |
| `/lab/city-flow`    | [lab/city-flow/](lab/city-flow/)       | Car-free river city: walking network over district presets.                                |
| `/lab/city-ports`   | [lab/city-ports/](lab/city-ports/)     | CPU stepped building massing and derived dry docking ports.                                |
| `/lab/skyways`      | [lab/skyways/](lab/skyways/)           | Skyways patterns — gallery, spine, spiral, tags and requests with live loads.              |
| `/lab/skyways-live` | [lab/skyways-live/](lab/skyways-live/) | Closed-loop Skyways host: topology → trips → requests with live loads.                     |
| `/lab/brutalist`    | [lab/brutalist/](lab/brutalist/)       | 17 systems and 60 presets on nine single volumes, a street row and a 100-building campus.  |
| `/lab/eco`          | [lab/eco/](lab/eco/)                   | 20 Eco systems and 60 presets in five views, including an instanced 100-building district. |
| `/lab/tube`         | [lab/tube/](lab/tube/)                 | Six Tube presets, ten studies and live paint, finish and glow.                             |
| `/lab/historic`     | [lab/historic/](lab/historic/)         | Historicist facades: 14 presets, morphing, live warmth and a 1,000-house LOD city.         |
| `/lab/industrial`   | [lab/industrial/](lab/industrial/)     | Six industrial presets, components, party walls and the `district-1000` campus.            |
| `/lab/spectrum`     | [lab/spectrum/](lab/spectrum/)         | Continuous parametric cell facades: nine presets, morphing and live chroma.                |
| `/lab/recipes`      | [lab/recipes/](lab/recipes/)           | Five recipe presets, five slots and five volumes with live palettes.                       |
| `/lab/flora`        | [lab/flora/](lab/flora/)               | Greened buildings in three scenes with live style, season, succession year and wind.       |
| `/lab/sdk`          | [lab/sdk/](lab/sdk/)                   | Seven minimal scenes that combine single layers without a City, with a JSON round trip.    |

The seven grammar labs match their `grammars.<name>` namespace. Six use the same panel layout. `Scene` holds shape, preset and seed, `Design` the grammar parameters, `View` (closed) the draw switches. Labels, ranges and menus come from `grammar.parameters`. Mesh grammars (`brutalist`, `eco`, `historic`, `industrial`) add LOD tiers to `View`, rule grammars (`spectrum`, `recipes`) add mass and depth.

## SDK cases

`Case` switches between seven scenes: meadow, landscape with vegetation, Grid with volumes, cubes with surfaces, cube with Historic facade and surfaces, house, and house with surfaces and vegetation. Every builder in the script uses the public API only and can be copied into a host. `Wall color` edits the saved `surfaces` of the first Envelope live. `Save and load JSON` replaces the scene with a copy restored from its own JSON.

`/lab/sdk?case=6` opens a case by its number. `window.gpuLabInfo`, `gpuLabStart()` and `gpuLabStop()` work as in the Tube lab. The modules on the [roadmap](../docs/facade-grammars.md#roadmap-after-m0) (`surface-lab`, `vertical-houses` and `modular-assets`) are experiments without a lab page.

## Brutalist controls

- **Scene:** `Volume` offers `block`, `tower`, `l-form`, `u-block`, `trapezoid`, `stepped`, `podium-tower`, `cylinder`, `pyramid`, `street-row` and `campus-100`. The preset menu holds 60 designs. `Sample` advances the seed and rolls a design with `brutalist.sample()`. `Morph target` and `Morph t` blend the current design with `brutalist.lerp()`.
- **Design:** every grammar parameter, including `System`, `Pattern`, `Architectural cuts`, the six finishes and `Glass`. Thirteen curated patterns extend `cobogo`. The [grammar guide](../src/lib/sim/grammars/brutalist/README.md) lists the other system-specific patterns.
- **View:** `View` switches between `mesh` and `analytic`, and `Analytic` selects `fillet`, `menger` or `twist`. The analytic view draws the free-standing boxes `block` and `tower`. Other volumes keep their meshes and `Mesh, because it` shows the reason. Selecting `analytic` resets `Mode` to `standard` and disables the `clay` and `silhouette` diagnostics until you return to `mesh`.

Select `Scene → Volume → campus-100` to place four fixed prototype designs around cross avenues. `Scene → Seed` updates the placement layout. `View → Camera` offers **Campus Overview** and **Campus Street**. Select a single volume or the party-wall row to edit individual design coordinates.

`/lab/brutalist` attaches a lab-local four-tap shadow filter for monograph contact shadows.

## Tube controls

The Tube panel keeps all controls at the top level. **Random design** samples a design and seed. **New seed** rerolls the scene. The six geometry sliders apply on release. Palette, Finish and Glow update live.

`/lab/tube` opens `shapes` with a sphere, pyramid and cube. Choose `hero`, `hybrids`, `seed-grid`, `morph`, `lineup`, `layers`, `block`, `silhouette` or `lod` from **View**. Try `/lab/tube?mode=morph&preset=pompidou&to=space-frame` or `/lab/tube?mode=lineup&sameBox=1`. The LOD view uses three placements of one prototype. Orbit or zoom to change their distance tiers.

Use `window.__tubeLab.getStats()` for draw calls and CPU submission time. `window.gpuLabInfo` identifies the device. Call `gpuLabStart()` and `gpuLabStop()` to collect frame intervals and CPU samples in milliseconds.

## Eco controls

- **Scene:** `View` offers `campus` (all 20 systems), `family` (the relatives of the current system), `studies` (its presets and patterns), `single` and `district-100` (20 instanced prototypes with five placements each). `Volume` switches between `box`, `tiers` and `drum`. The preset menu holds 60 designs. `Next preset`, `Previous preset` and `Random design` step through designs.
- **Design:** every grammar parameter. Changing geometry in a gallery opens the `single` view. In `family` and `studies`, `System` switches the gallery instead. `Finish`, `Tone` and `Glow` recolor all buildings of the current view. The [grammar guide](../src/lib/sim/grammars/eco/README.md) lists systems, patterns and parameters.

The query parameters `view`, `volume`, `preset`, `finish` and `seed` set the start state, for example `/lab/eco?view=single&volume=drum&preset=symbiotic-chalices&finish=solarpunk`.

## Flora controls

- **Main panel:** `Scene` offers `courtyard-block`, `eco-terrace` and `street-row`. `Style`, `Day of year`, `Years`, `Abstraction` and `Wind` are live and never plan again. `Rainfall`, `Irrigation`, `Pioneers` and `Blossoms` replan their layers on release.
- **Debug & Stats** (closed): `Seed`, `Wind dir`, `Show water`, `Eco hardware`, `Auto season`, five `Camera` presets and the ecological metrics of the current plan. `Auto season` runs through a year in 15 seconds.

The query parameters `scene`, `style`, `day`, `years`, `abstraction`, `camera` and `seed` set the start state, for example `/lab/flora?scene=street-row&style=riso&day=285&years=8&camera=wisteria-berries`. Camera names also match in lowercase with hyphens: `hero-3-4`, `pioneers-sill`, `algae-cistern`, `wisteria-berries` and `roof-terrace`. `window.gpuLabInfo`, `gpuLabStart()` and `gpuLabStop()` work as in the Tube lab.
