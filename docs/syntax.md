# Library syntax

The public syntax of the city-core library. Every module follows it.

## Rules

- **One entry:** `createScene()` creates an empty, runnable scene in one line. Framework-agnostic TypeScript; runs headless in Bun.
- **Three verbs:**
  - `load*` for single layers (`loadTerrain`, `loadGrid`, `loadSpace`, `loadCity`, `loadPaths`). Calling it twice returns the same layer.
  - `add*` for instances and parts (`scene.addHouse()`, `house.add(kind, opts)`).
  - `.set(patch)` for changes. Unknown keys or values out of range throw a `RangeError`.
- **Zero config:** every call works without arguments and gives a visible result. Missing lower layers load themselves.
- **One name, one unit:** meters and radians, no unit suffixes in keys, the same key with the same meaning everywhere.
- **Handles:** every `load*` and `add*` returns a handle with `id`, `set`, `get`, `reroll`, `remove` and `variants`. Extra methods only where the kind needs them (`house.add`, `paths.connect`).
- **Randomness:** `seed` is a number or `'random'` (resolved once to a number, readable as `scene.seed`). Child seeds come from `hash(parentSeed, kind, id)`, so adding an object never changes another one. `reroll()` and `variants(n)` explore variations.
- **One clock:** `scene.tick(n)` advances in whole steps, independent of wall-clock time. `play()`, `pause()`, `reset()` pace it with `tickMs`. A scene always starts paused.
- **Serializable:** `scene.toJSON()` holds only user inputs. `createScene(scene.toJSON())` rebuilds the identical scene.
- **Rendering is separate:** `scene.mount(canvas)` draws; `scene.subscribe(fn)` reports changes to a host UI.

## Layers

Each layer builds only on the layers above it in this list.

1. **Scene** — seed, clock, list of layers.
2. **Terrain** — `loadTerrain()`: heights, water, ground.
3. **Grid** — `loadGrid()`: addresses (cells, edges, neighbours). Follows contours on terrain, flat 10 m squares otherwise.
4. **Space** — `loadSpace()`: 3D cells and their occupancy.
5. **Content** — all on top of space, side by side: `addHouse()`, `loadPaths()`, `loadCity()`; later `loadTrees()`, `loadMovement()`.

## Examples

### Create a city

```ts
import { createScene } from '$lib';

const scene = createScene();
const city = scene.loadCity();

city.set({ denseHeight: 24, lowHeight: 7 });
scene.reroll();
```

### Let it grow

```ts
const scene = createScene({ seed: 7 });
scene.loadCity();

scene.tick(3);
scene.set({ tickMs: 1200 });
scene.play();
```

### One house

```ts
const scene = createScene({ seed: 'random' });
const house = scene.addHouse();

house.set({ width: 12, height: 16, complexity: 0.75, align: { neighbors: false } });
house.add('court');
house.add('roof');
house.add('asset', { id: 'porthole', anchor: 'facade' });

house.reroll();
const five = house.variants(5);
```

### Grid and space

```ts
const scene = createScene();
scene.loadTerrain();
const grid = scene.loadGrid();
const space = scene.loadSpace();

space.set({ denseHeight: 28, lowHeight: 9, refine: true });
scene.addHouse({ align: { grid: false }, rotate: 0.4 });
scene.set({ view: 'iso', display: 'transparency' });
```

### Paths and bridges

```ts
const scene = createScene({ seed: 7 });
scene.loadTerrain();

const a = scene.addHouse({ id: 'a', height: 12 });
const b = scene.addHouse({ id: 'b', height: 16 });

const paths = scene.loadPaths();
paths.set({ levels: ['ground', 'elevated'], maxGrade: 0.08, width: 2.4 });
paths.connect(a, b, { kind: 'bridge' });
```

## Open

- House part kinds: `court`, `wing`, `floor`, `roof`, `frame`, `passage`, `asset`.
- Place of river, trees, movement, transit and underground in the syntax.
