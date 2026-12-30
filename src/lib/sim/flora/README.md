# Flora

`Flora` greens the buildings of a scene: climbers, hanging strands, roof beds, street trees, wall pioneers, blossoms and eco-hardware. It plans rainwater and a 30-year succession headlessly, and the renderer draws the result. It reads its sibling [`Envelope`](../envelope/README.md) nodes and never changes them (A1). Interactive lab: [`/lab/flora`](../../../../preview/lab/flora/).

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

Add `Flora` as a direct child of the scene. The renderer draws the first one. A detached node has an empty plan. `EnvelopeSet` instances are not greened, and trees stand at the foot of their wall without following Terrain. Planning runs synchronously for all sibling Envelopes together (~100–350 ms for 1–6 buildings, ~4 s for 40 buildings).

## Parameters

Every input is optional and `toJSON()` stores only values that differ from the defaults. Unknown keys and values out of range throw `RangeError` and change nothing.

| Input         | Range    | Default | Cadence   | Replans                                                   |
| ------------- | -------- | ------- | --------- | --------------------------------------------------------- |
| `rainfall`    | [0, 1]   | `0.72`  | structure | water, succession, climbers, pioneers, blossoms, hardware |
| `irrigation`  | [0, 1]   | `0.78`  | structure | as `rainfall`                                             |
| `windDir`     | [0, 360] | `35`    | structure | as `rainfall`; degrees from +X toward +Z                  |
| `pioneers`    | [0, 1]   | `0.72`  | structure | lichens, mosses and joint tufts only                      |
| `blossoms`    | [0, 1]   | `0.85`  | structure | blossom and fruit clusters only                           |
| `hanging`     | [0, 1]   | `0.48`  | structure | hanging strands and blossoms                              |
| `climbing`    | [0, 1]   | `0.48`  | structure | climbers, blossoms and trellises                          |
| `decks`       | [0, 1]   | `0.62`  | structure | roof planting, blossoms and beds                          |
| `trees`       | [0, 1]   | `0.75`  | structure | street trees, blossoms and tree pits                      |
| `ecoHardware` | boolean  | `true`  | structure | trellises, cisterns, panels, pergolas, tree furniture     |
| `dayOfYear`   | [0, 365] | `142`   | live      | nothing                                                   |
| `years`       | [0, 30]  | `22`    | live      | nothing; `flora.growth` maps the year to every layer      |

## Layers

`flora.plan` derives in this order. Each stage keeps its result until its own inputs change.

| Folder       | Owns                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| `surfaces/`  | Walls with openings, ledges, decks, tree slots, water links and free masonry strips read from the Envelopes |
| `hydrology/` | Sun and rain exposure, roof and wall runoff, cisterns and the mass balance                                  |
| `ecology/`   | Habitat, niches, 30-year cohorts with their Shannon index, and the growth clocks                            |
| `growers/`   | Packed plans of climbers, hanging strands, decks, trees, pioneers, blossoms and hardware                    |
| `physics/`   | `XpbdCpuSolver`, `ElasticWindSim`, `TreeMotionSim` and `PioneerWindSim` in fixed time steps                 |
| `contracts/` | Neutral surface, species and phenology records that all stages share                                        |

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
- Water is conserved: `plan.hydrology.massBalance.relativeError` stays at rounding error.
- Blossoms carry the species of their host, and those of climbers face away from the wall.
- Cisterns, algae columns and tree pits stand in front of the steps or the bank of an Eco base.
- Seeds hang on stable building, wall and plant keys (A6), so equal inputs give equal plans, also after `CityScene.fromJSON()`.
- `sunlight` counts direct sun only. A wall that faces due north has 0 and lives on moisture.
