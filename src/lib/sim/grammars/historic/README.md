# Historic

Continuous historicist facades from Gründerzeit to neo-Baroque, exposed as `grammars.historic`. A **mesh grammar**: it builds the whole [`Envelope`](../../envelope/README.md) as indexed streams at LOD 0, 1 and 2. Seventeen coordinates span the style space, and `lerp()` blends any two presets. Live uniform: `warmth`. Interactive lab: [`/lab/historic`](../../../../../preview/lab/historic/).

## Usage

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const { historic } = grammars;
const scene = new CityScene({ seed: 7 });
const house = new Envelope({
	name: 'house',
	volume: { width: 10, height: 17.2, depth: 12, edgeRoles: ['street', 'party', 'court', 'party'] },
	floorHeight: 3.4,
	...historic.resolve('berliner-gruenderzeit')
});
scene.add(house);

const { presets } = historic;
const blend = historic.lerp(presets['berliner-gruenderzeit'], presets['haussmann-boulevard'], 0.5);
house.setValues(historic.resolve({ ...blend, balconies: false }));

const { opaque, glass, stats } = historic.build(house, { lod: 1 });
```

## Parameters

`resolve()` accepts a partial set and fills the rest from the defaults.

| Parameter       | Type / Range       | Default | Cadence (A8) | Meaning                                                       |
| --------------- | ------------------ | ------- | ------------ | ------------------------------------------------------------- |
| `bayWidth`      | number in [2, 4.6] | `3.1`   | `layout`     | Nominal bay width in meters                                   |
| `hierarchy`     | number in [0, 1]   | `0.72`  | `layout`     | Raised basement and piano nobile emphasis                     |
| `arch`          | number in [0, 1]   | `0.34`  | `geometry`   | Window heads from flat over segmental and round to pointed    |
| `orderSpan`     | number in [0, 1]   | `0.25`  | `layout`     | Depth of the shared upper arcade (giant order)                |
| `surround`      | number in [0, 1]   | `0.76`  | `geometry`   | Stone surround and pediment development                       |
| `projection`    | number in [0, 1]   | `0.48`  | `layout`     | Oriel and side pavilion depth                                 |
| `balconyDepth`  | number in [0, 1]   | `0.42`  | `geometry`   | From French-window guard to continuous gallery                |
| `cornice`       | number in [0, 1]   | `0.72`  | `layout`     | Course profile and eave overhang                              |
| `gable`         | number in [0, 1]   | `0.45`  | `geometry`   | Parapet, mansard and gable silhouette                         |
| `lattice`       | number in [0, 1]   | `0.56`  | `geometry`   | Railing porosity and diagonal tracery                         |
| `craft`         | number in [0, 1]   | `0.12`  | `geometry`   | Exposed carpentry and half-timbering                          |
| `banding`       | number in [0, 1]   | `0.4`   | `layout`     | Quoin and rustication strength                                |
| `warmth`        | number in [0, 1]   | `0.6`   | `uniform`    | Warm tint of masonry and roofing, live via `overrides.warmth` |
| `variation`     | number in [0, 1]   | `0.25`  | `geometry`   | Seeded tint drift per bay; never changes the shape            |
| `detailLevel`   | number in [0, 1]   | `1`     | `layout`     | Ornament density from bare to fully dressed                   |
| `balconies`     | boolean            | `true`  | `geometry`   | Switch for every balcony                                      |
| `balconySpread` | number in [0, 1]   | `0.33`  | `geometry`   | Accent bay, alternating bays, every bay, continuous gallery   |

## Presets

Every preset uses the default `detailLevel`, `balconies` and `balconySpread`.

- `berliner-gruenderzeit`: Friedrichshain 1875: plaster, oriel on consoles, smooth cornice.
- `trenton-beaux-arts`: Brick giant-order arcade under a deep bracketed tile eave.
- `barcelona-modernisme`: Eixample: continuous iron galleries, rich surrounds, balustraded parapet.
- `cape-dutch-baroque`: Whitewashed walls, small sash bays and a scroll gable.
- `swiss-timber-chalet`: Paris 1867 pavilion: exposed carpentry, galleries and deep eaves.
- `french-polychrome-villa`: Red and white striped brick, half-timber and a steep slate roof.
- `flemish-stepped-row`: Stepped brick gables, stone bands and a Lombard frieze.
- `westminster-bank`: Portland ashlar, fanlit first floor, parapet and slate dormers.
- `weser-renaissance`: Brick and sandstone aedicules, mansard with iron cresting.
- `brick-corbel-palazzo`: Corbelled brick, polychrome voussoirs and an openwork parapet.
- `haussmann-boulevard`: Limestone coursing, iron galleries and a zinc mansard with dormers.
- `catalan-neogothic`: Pointed heads, linked bays, carved surrounds and an open parapet.
- `antwerp-neo-renaissance`: Striped brick wings, stone center pavilion and a stepped dormer gable.
- `german-neo-baroque`: Stone shopfront, paired arches and a cartouche scroll gable.

## Module Map

| File                          | Responsibility                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `historic-arch.ts`            | Shared arch head: the normalized profile, the measured opening and the segmented head         |
| `historic-balcony.ts`         | Balconies and railings: one slab per selected bay, or one continuous gallery per floor        |
| `historic-bay-relief.ts`      | Per-bay wall relief: oriel projections, giant-order pilasters and basement lights             |
| `historic-build.ts`           | Headless historic facade assembly, from full relief (LOD 0) to flat procedural cells (LOD 2)  |
| `historic-crown.ts`           | Crown above each tier: roof deck, mansard slope, gable ends and the open parapet              |
| `historic-gable.ts`           | Pitched, crow-stepped and scroll gable silhouettes; the two gable ends share one ridge        |
| `historic-grammar.ts`         | Public namespace: `resolve`, `build`, `lerp`, `extract`, `validate`, `presets`                |
| `historic-mansard.ts`         | Mansard dressing: iron cresting along the mansard top and one dormer per bay                  |
| `historic-moldings.ts`        | Continuous wall moldings: plinth, belts, cornice, dentils, Lombard frieze and quoins          |
| `historic-params.ts`          | Continuous historicist facade coordinates: types and defaults                                 |
| `historic-portal.ts`          | Portal entrance: paneled double door, brass handles and the stepped entry stair               |
| `historic-presets-classic.ts` | Seven reference plates of nineteenth-century urban facades as pure coordinates                |
| `historic-presets-revival.ts` | Seven revival plates with sculpted crowns, historicist trim and iron galleries                |
| `historic-presets.ts`         | All fourteen historic reference plates and their names                                        |
| `historic-schema.ts`          | Parameter descriptors (A8 cadence), validation and interpolation of historic coordinates      |
| `historic-surround.ts`        | Stone window surrounds: jambs, sills, capitals, keystones and piano nobile pediments          |
| `historic-topology.ts`        | Fits symmetric bays, weighted stories and shared corner cuts to the root walls of an Envelope |
| `historic-window.ts`          | Recessed window and door openings: masonry cut, reveals, pane, surround and mullions          |
| `index.ts`                    | Entry point of the historic facade grammar and its public input types                         |

Only `index.ts` is public. The wall frame, mesh writer and corner profiles come from [`facade/`](../facade/).

## Rendering & Invariants

- **GPU:** `facade-draw.ts` draws one Envelope, `envelope-set-prototype.ts` instances an `EnvelopeSet`. `facades/historic-material.ts` with `historic-masonry.ts`, `historic-glass.ts` and `historic-distant.ts` shade the streams by `MaterialRole`.
- **A3:** the Envelope stores `facade: 'historic'` and `params` only. Meshes are derived.
- **A6:** variation hashes `envelope.seed` with stable scope and bay keys. Parameters never carry a seed. A new seed rebuilds geometry.
- **A8:** `layout` and `geometry` parameters rebuild the streams. `warmth` and `renderer.envelopeStyle.overrides.warmth` only write uniforms.
- **LOD:** `0` full relief, `1` reduced relief, `2` flat procedural cells. An `EnvelopeSet` picks tiers from `renderer.envelopeStyle.lod`.
- **Party walls:** edges with `edgeRole: 'party'` stay blank, and no neighboring relief crosses their plane.
- **Switching:** a plan replaces the previous grammar but carries no `floorHeight`. A value set by `spectrum` stays until you set another.
- **Sets:** the params overlay of an `EnvelopeSet` reaches every prototype. If it also holds industrial prototypes, keep a shared `bayWidth` within [2.2, 4.5], the range both grammars accept.
