# Flora

`Flora` greens the buildings of a scene or grows a meadow with trees on its own ground. On buildings it plans climbers, hanging strands, roof beds, street trees, wall pioneers, blossoms and eco-hardware. It solves rainwater and a 30-year succession headlessly, and the renderer draws the result. It reads the [`Envelope`](../envelope/README.md), `EnvelopeSet`, `Buildings` and `Terrain` nodes of its scene, needs neither and never changes them (A1). Interactive lab: [`/lab/flora`](../../../../preview/lab/flora/).

## Usage

```ts
import { CityScene, Envelope, Flora, grammars } from 'city-core';

const scene = new CityScene({ seed: 7 });
const flora = new Flora({ name: 'greening', rainfall: 0.6 });
scene.add(
	new Envelope({
		name: 'house',
		volume: { width: 18, depth: 12, height: 10.8 },
		floorHeight: 3.6,
		roofs: true, // Rule grammars need roof scopes for planting decks.
		...grammars.recipes.resolve('limestone-classic')
	}),
	flora
);

const { plan } = flora; // Frozen layers, derived on read.
plan.stats; // Counts of climbers, trees, pioneers, blossoms, ...
flora.setValues({ dayOfYear: 285, years: 8 }); // Live: `flora.plan` stays the same object.
flora.setValues({ blossoms: 0.3 }); // Plans only the blossoms again.
```

### Free ground

```ts
const meadow = new Flora({ name: 'meadow', groundX: 30, groundWidth: 24, groundDepth: 16 });
scene.add(meadow); // No City, Grid, Terrain or Envelope needed.
```

`groundWidth` and `groundDepth` above zero move a node from the buildings to its own rectangle. It then plans grasses, cushions, shrubs, trees and blossoms there, without hardware, and leaves all buildings bare. The ground is dry and lies at Y = 0. With a `Terrain`, roots follow its elevation, and water and places outside the Terrain stay empty; the ground replans only when its elevation or water changes. Trees take one place per full 10 m of each side and at least one from 4 m; a side below 4 m carries none. Buildings shade the ground and keep their footprints free. Several nodes cover larger or separate areas.

### Scene rules

Add `Flora` to the scene or to a grouping `CityNode`. It greens every standalone building of the whole scene where it stands, with its position, rotation and ground. The renderer draws all of them, each with its own season and wind direction. Two nodes without ground both green the same buildings. A detached node plans only its own ground. Each `EnvelopeSet` and `Buildings` node greens its first 64 houses (including placement scale), while later houses still act as obstacles and shade casters. Trees stand at the foot of their wall without following Terrain. Planning runs synchronously for all buildings together (~90–330 ms for 1–6 buildings, ~2 s for 40 buildings, ~0.05 s for 20 m × 20 m of ground and ~1.6 s for 64 m × 64 m).

## Parameters

Every input is optional and `toJSON()` stores only values that differ from the defaults. Unknown keys and values out of range throw `RangeError` and change nothing. `floraParameters` exports the label, range and cadence of each input: `layout` derives surfaces, water or succession again, `geometry` regrows plant or hardware layers on the same surfaces, and `uniform` keeps the plan.

| Input                        | Range     | Default | Cadence  | Replans                                                   |
| ---------------------------- | --------- | ------- | -------- | --------------------------------------------------------- |
| `rainfall`                   | [0, 1]    | `0.72`  | layout   | water, succession, climbers, pioneers, blossoms, hardware |
| `irrigation`                 | [0, 1]    | `0.78`  | layout   | as `rainfall`                                             |
| `windDir`                    | [0, 360]  | `35`    | layout   | as `rainfall`; degrees from +X toward +Z                  |
| `pioneers`                   | [0, 1]    | `0.72`  | geometry | lichens, mosses and joint tufts only                      |
| `blossoms`                   | [0, 1]    | `0.85`  | geometry | blossom and fruit clusters only                           |
| `hanging`                    | [0, 1]    | `0.48`  | geometry | hanging strands and blossoms                              |
| `climbing`                   | [0, 1]    | `0.48`  | geometry | climbers, blossoms and trellises                          |
| `decks`                      | [0, 1]    | `0.62`  | geometry | roof or ground planting, blossoms and beds                |
| `trees`                      | [0, 1]    | `0.75`  | geometry | trees, blossoms and tree pits                             |
| `ecoHardware`                | boolean   | `true`  | geometry | trellises, cisterns, panels, pergolas, tree furniture     |
| `groundX`, `groundZ`         | ±50000 m  | `0`     | layout   | everything on the ground; its center                      |
| `groundWidth`, `groundDepth` | [0, 64] m | `0`     | layout   | everything; `0` greens the buildings                      |
| `dayOfYear`                  | [0, 365]  | `142`   | uniform  | nothing                                                   |
| `years`                      | [0, 30]   | `22`    | uniform  | nothing; `flora.growth` maps the year to every layer      |

## Layers

`flora.plan` derives in this order. Each stage keeps its result until its own inputs change.

| Folder       | Owns                                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `surfaces/`  | Walls with openings, ledges, decks, tree slots, water links and free masonry strips of the Envelopes, or the authored ground |
| `hydrology/` | Sun and rain exposure, roof and wall runoff, cisterns and the mass balance                                                   |
| `ecology/`   | Habitat, niches, 30-year cohorts with their Shannon index, and the growth clocks                                             |
| `growers/`   | Packed plans of climbers, hanging strands, decks, trees, pioneers, blossoms and hardware                                     |
| `physics/`   | `XpbdCpuSolver`, `ElasticWindSim`, `TreeMotionSim` and `PioneerWindSim` in fixed time steps                                  |
| `contracts/` | Neutral surface, species and phenology records that all stages share                                                         |

Each simulation takes its part of the plan, and `step(seconds, windField({ strength }))` returns whether its buffer needs an upload. Without wind the plants settle and `step` returns `false`.

## Look

`renderer.floraStyle` is a `FloraStyle` and never enters the scene JSON. All fields are live uniforms or draw switches.

| Field                | Values                                    | Default   | Meaning                                         |
| -------------------- | ----------------------------------------- | --------- | ----------------------------------------------- |
| `visible`            | boolean                                   | `true`    | Skips all draws and physics when off            |
| `style`              | `gouache`, `solarpunk`, `moebius`, `riso` | `gouache` | Finish of plants, water and hardware            |
| `abstraction`        | [0, 1]                                    | `0.14`    | Graphic simplification                          |
| `wind`               | [0, 1.5]                                  | `0.58`    | Strength; `0` lets all plants settle            |
| `showWater`          | boolean                                   | `true`    | Falling water, cistern levels and algae culture |
| `dayOfYear`, `years` | as the inputs, or `null`                  | `null`    | Display override; `null` follows the node       |

## Invariants

- Party walls stay bare. Pioneers root on masonry only, never on windows or doors.
- Flora never names a facade style. Grammars declare `projection`, `isAperture` or `apertures` in `grammars/facade/facade-types.ts`, so Eco nest holes and algae tubes do not count as windows.
- Water is conserved: `plan.hydrology.massBalance.relativeError` stays at rounding error.
- Blossoms carry the species of their host, and those of climbers face away from the wall.
- Cisterns, algae columns and tree pits stand in front of the steps or the bank of an Eco base.
- Seeds hang on stable building, wall and plant keys (A6), so equal inputs give equal plans, also after `CityScene.fromJSON()`.
- `sunlight` counts direct sun only. A wall that faces due north has 0 and lives on moisture.
