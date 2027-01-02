# Preview and playground

Run `bun install` and `bun run dev` from the repository root. The SvelteKit app consumes the [public library](../src/lib/index.ts) through `#lib`. The [demo guide](../demos/README.md) lists all 38 scripts, their browser routes and the steps for adding one.

## Routes

| Address         | Behavior                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`             | [Gallery](+page.svelte) with nine category filters and search. Press `/` to focus search and Escape to clear it. Share the selection with `?q=river&category=city`. |
| `/demos`        | HTTP 308 to `/` with the query intact.                                                                                                                              |
| `/demos/[slug]` | Loads one script by filename stem, for example [Green Street](../demos/flora_street.ts) at `/demos/flora_street`. Unknown slugs return 404.                         |
| `/lab/*`        | HTTP 308 from known legacy paths to the corresponding demos. Unknown paths return 404.                                                                              |

The redirect keeps the entire query string. The former SDK route uses `case` to select a script. Cases 1–3 open [Meadow](../demos/flora_meadow.ts), [Hillside Planting](../demos/flora_landscape.ts) and [Grid Volumes](../demos/grid_volumes.ts). Cases 4 and 5 share [Surface Finishes](../demos/envelope_surfaces.ts). Cases 6 and 7 open [Stepped Volume](../demos/envelope_stepped.ts) and [Terrace Gardens](../demos/flora_house.ts). A missing or unknown case returns to the gallery. Keeping a query does not guarantee that the new script reads old controls.

## From card to viewport

1. [The catalog](demo-catalog.ts) combines [world entries](demo-entries-world.ts) and [architecture and scene entries](demo-entries-arch.ts). The gallery loads `static/demos/<slug>.webp` thumbnails. Only the gallery index has its own layout.
2. [The script loader](demo-scripts.ts) checks catalog parity and lazily imports `demos/<slug>.ts?playground`. [Vite](../vite.config.ts) packages the editable source, compiled JavaScript and import locations. Local experiments can still use `.txt?playground`.
3. Changing the slug remounts the [shared shell](playground-shell.ts). Above 820 CSS pixels the [CodeMirror editor](code-editor.ts) sits beside the viewport. On smaller screens it overlays the canvas. The gallery link is optional for experiments.
4. [The runner](script-runner.ts) binds the [allowed modules](../demos/README.md#write-a-scene) for each run. A compile error leaves the current scene visible. The next accepted edit waits for the previous script’s exported `dispose` before starting.

## Shared controls

[The viewport template](viewport-template.ts) owns the renderer, orbit controls, Stats, `lil-gui`, frame loop and cleanup. [Camera and ground options](viewport-camera.ts) set the initial view and optional matte shadow receiver. The template frames the scene beside the desktop panel and passes `horizon` to the renderer. For a static scene, see [Industrial Facades](../demos/facade_industrial.ts) for `renderOnDemand`.

[Grammar controls](grammar-panel.ts) read parameter ranges and presets from the SDK. [The Skyways host](skyways-host.ts) uses [transit](skyways-transit.ts) and [proposals](skyways-proposals.ts) to feed trip loads and requests into [Live Skyways](../demos/skyways_live.ts). These helpers stay in the preview.

For [frame diagnostics](gpu-capture.ts), inspect `window.gpuLabInfo` and call `gpuLabStart()` and `gpuLabStop()` around the interaction.
