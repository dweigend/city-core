# Industrial

Factory facades with structure, glazing and baked components, exposed as `grammars.industrial`. A **mesh grammar**: it builds the whole [`Envelope`](../../envelope/README.md) from its volume tiers at LOD 0, 1 and 2. Discrete menus combine freely, and `sample(roll)` rolls a complete design. Live uniforms: `cladding`, `palette` and the Envelope seed. Interactive lab: [`/lab/industrial`](../../../../../preview/lab/industrial/).

## Usage

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const { industrial } = grammars;
const scene = new CityScene({ seed: 7 });
const hall = new Envelope({
	name: 'hall',
	volume: { width: 18, height: 16, depth: 14 },
	floorHeight: 4,
	...industrial.resolve('ruhr-foundry')
});
scene.add(hall);

hall.setValues(industrial.resolve({ ...industrial.sample(42), glass: 'mixed', detailLevel: 0.7 }));

const { opaque, glass, stats } = industrial.build(hall, { lod: 0 });
```

## Parameters

`resolve()` accepts a partial design and fills the rest from the defaults, which equal `ruhr-foundry`.

| Parameter     | Type / Range                                                                                                                | Default           | Cadence (A8) | Meaning                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------ | ------------------------------------------------------------- |
| `cladding`    | `brick`, `concrete`, `plaster`, `corrugated`, `steel-panel`                                                                 | `brick`           | `uniform`    | Wall material                                                 |
| `palette`     | `ruhr`, `concrete`, `bauhaus`, `oxide`, `graphite`, `maquette`                                                              | `ruhr`            | `uniform`    | Color family of walls, metal and accents                      |
| `structure`   | `flush`, `pilasters`, `steel-grid`, `deep-concrete`, `diagrid`                                                              | `steel-grid`      | `layout`     | Load-bearing system in front of the wall                      |
| `openings`    | `industrial-grid`, `curtain-ribbon`, `vertical-slots`, `oculus-band`, `fanlight-arcade`, `clerestory-strip`, `blind-bunker` | `industrial-grid` | `layout`     | Window family                                                 |
| `zoning`      | `uniform`, `plinth-gate`, `attic-crown`, `stair-core`, `grouped-bays`                                                       | `plinth-gate`     | `layout`     | Bays or storeys that depart from the opening family           |
| `glass`       | `parallax`, `mixed`, `transparent`                                                                                          | `mixed`           | `geometry`   | Opaque parallax panes, clear panes or both                    |
| `bayWidth`    | number in [2.2, 4.5]                                                                                                        | `2.9`             | `layout`     | Target bay width in meters                                    |
| `truss`       | `off`, `belt`, `exoskeleton`, `roof-truss`, `gantry`                                                                        | `belt`            | `geometry`   | Exterior steel truss                                          |
| `pipes`       | `off`, `single`, `twin`, `triple`, `manifold`                                                                               | `twin`            | `geometry`   | Riser group or manifold header                                |
| `shaft`       | `off`, `chimney`, `stair`, `twin-silos`, `core`                                                                             | `chimney`         | `geometry`   | Exterior chimney, stair, silos or core                        |
| `shaftSide`   | `left`, `right`, `back`                                                                                                     | `right`           | `geometry`   | Preferred wall of the shaft; unused when `shaft` is `off`     |
| `catwalk`     | `off`, `lower`, `mid`, `upper`                                                                                              | `lower`           | `geometry`   | Storey band of the maintenance gallery                        |
| `canopy`      | boolean                                                                                                                     | `true`            | `geometry`   | Canopy over the loading entrance                              |
| `louvers`     | boolean                                                                                                                     | `false`           | `geometry`   | Ventilation infill on the highest glazed course               |
| `crown`       | `auto`, `off`, `lantern`                                                                                                    | `auto`            | `layout`     | Roof monitor or lantern; `auto` fits it to the top tier       |
| `detailLevel` | number in [0, 1]                                                                                                            | `1`               | `geometry`   | Near-view ornament, reduced in steps below 0.85, 0.6 and 0.35 |

## Presets

- `ruhr-foundry`: Brick and steel grid with belt truss, twin pipes, chimney and lower catwalk.
- `concrete-bunker`: Deep concrete frame, blind walls, louvers and a service core.
- `bauhaus-hall`: White plaster, clear ribbon windows, roof truss and canopy.
- `oxide-works`: Corrugated walls, pilasters, fanlight arcade and a pipe manifold.
- `graphite-plant`: Steel panels, diagrid, vertical slots and an exoskeleton.
- `maquette-dome`: Pale plaster, pilasters, oculus band and a roof lantern.

## Module Map

| File                                | Responsibility                                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `index.ts`                          | Entry point of the industrial facade grammar and its public input types                         |
| `industrial-appendages.ts`          | Opening-mounted loading canopies and solar blades                                               |
| `industrial-bands.ts`               | Plans exterior ring runs on mutually available wall bands                                       |
| `industrial-build.ts`               | Assembles the headless industrial hull, glazing, interior and baked components                  |
| `industrial-catwalk.ts`             | Railed maintenance galleries on a free storey band, bracketed from the pier axes                |
| `industrial-chimney.ts`             | Bakes a stepped stack with a plinth, metal collar and open flue                                 |
| `industrial-core-tower.ts`          | Bakes a concrete service core with formwork joints, framed slit windows and a metal coping      |
| `industrial-courses.ts`             | Metric wall courses and normalized cell coordinates across tier profile stations                |
| `industrial-crown.ts`               | Fits a child-lattice roof monitor or lantern to the highest available tier                      |
| `industrial-detail.ts`              | Quantizes the continuous `detailLevel` into the ornament groups that a near-view mesh carries   |
| `industrial-diagrid.ts`             | Mirror-symmetric diagrid legs that follow the local wall width up tapered and curved tiers      |
| `industrial-flat-wall.ts`           | Uncut walls: blank party walls and distant LOD 2 panels with procedural windows                 |
| `industrial-glass-normals.ts`       | Smooth shading normals that carry reflections across the soft folds of curved walls             |
| `industrial-grammar.ts`             | Public namespace: `resolve`, `build`, `sample`, `extract`, `validate`, `geometryKey`, `presets` |
| `industrial-horton-legs.ts`         | Slender columns that carry an overhanging shoulder on its rib axes, below the equator belt      |
| `industrial-hull.ts`                | Plans occupied courses, emits their openings and counts the dressed facade                      |
| `industrial-inscribed-rectangle.ts` | Finds the largest rectangle inside a concave footprint, parallel to one of its walls            |
| `industrial-inset.ts`               | Limits inward mitres at reflex corners and protects slab rings from inversion                   |
| `industrial-interior.ts`            | Interior floor slabs visible through LOD 0 clear glazing                                        |
| `industrial-members.ts`             | Bakes closed, outward-oriented linear members into the opaque indexed stream                    |
| `industrial-mesh.ts`                | Growable indexed facade streams with explicit outward winding and optional smooth normals       |
| `industrial-occupancy.ts`           | Exclusive reservations on tier surface sectors and their bay cells                              |
| `industrial-opening-plan.ts`        | Fits authored opening families to local industrial bay cells                                    |
| `industrial-opening-rules.ts`       | Opening proportions per family and the bays or storeys where a zoning departs from them         |
| `industrial-openings.ts`            | Cuts local opening outlines into wall courses and splits opaque and clear infill                |
| `industrial-pane-geometry.ts`       | Metric outlines of recessed panes: horizontal cuts, face and recess vertices, reveal normals    |
| `industrial-params.ts`              | Authored industrial facade coordinates and their defaults                                       |
| `industrial-pipe-fittings.ts`       | Flanges on riser straights and the clips that hold a riser group to its wall                    |
| `industrial-pipes.ts`               | Routes risers up a pier axis, detours them around galleries and wraps manifold headers          |
| `industrial-presets.ts`             | Curated industrial designs and deterministic design sampling (A6)                               |
| `industrial-recess.ts`              | Keeps recessed panes behind their face cutouts and inside the wall's own inset corners          |
| `industrial-ring-truss.ts`          | Continuous mitred truss rings that wrap consecutive exposed edges of one tier                   |
| `industrial-riser-route.ts`         | Plans the elevation and wall distance of a riser past the reservations on its lane              |
| `industrial-roof-truss.ts`          | Roof trusses and crane gantries: rings on flat decks and collars around a tapered top           |
| `industrial-roof.ts`                | Earcut decks for roofs and exposed setback terraces                                             |
| `industrial-schema.ts`              | Parameter descriptors (A8 cadence) and validation of industrial coordinates                     |
| `industrial-sections.ts`            | Samples component anchors and open runs on the authored wall profile                            |
| `industrial-shaft-site.ts`          | Finds the best wall lane for an exterior shaft and the storeys its bridges reach                |
| `industrial-shafts.ts`              | Docks exterior stairs, cores, silos or chimneys on a free wall lane and bridges them to doors   |
| `industrial-stair-tower.ts`         | Bakes an open stair tower: switchback flights with landings between four corner posts           |
| `industrial-structure-spec.ts`      | Member sizes and tones of the structural systems, shared with the distant wall pattern          |
| `industrial-structure.ts`           | Primary wall piers, bay mullions and the floor belts that cap them                              |
| `industrial-surfaces.ts`            | Neutral industrial metadata and wall panels shared by the hull and openings                     |
| `industrial-sweeps.ts`              | Continuous wall-following member sections and flush rectangular frames                          |
| `industrial-topology.ts`            | Envelope-derived tier profiles, storey elevations and wall sectors                              |
| `industrial-truss.ts`               | Places belt trusses and perimeter exoskeletons into the free bands of one tier                  |
| `industrial-tubes.ts`               | Round sections for turned pipes, stacks and pipe runs with tangent-continuous elbows            |
| `industrial-warren-truss.ts`        | Straight steel truss between two points and the member profile of every industrial truss        |

Only `index.ts` is public. The grammar has its own mesh writer and shares descriptors and types in [`facade/`](../facade/).

## Rendering & Invariants

- **GPU:** `facade-draw.ts` draws one Envelope, `envelope-set-prototype.ts` instances an `EnvelopeSet` with parallax panes only. `facades/industrial-material.ts` with `industrial-palettes.ts`, `industrial-glass.ts` and `industrial-distant.ts` shade the streams.
- **A3:** the Envelope stores `facade: 'industrial'` and `params` only. Meshes are derived.
- **A6:** `sample(roll)` is deterministic. `seedCadence: 'uniform'` means `envelope.seed` varies shader detail, never geometry.
- **A8:** `cladding` and `palette` only write uniforms. `detailLevel` acts in four steps: `geometryKey()` names the step, so renderers rebuild LOD 0 once per step and keep LOD 1 and 2.
- **Detail steps:** below 0.85 flanges, middle pipe clips, tie-rods and foot rings drop out, below 0.6 railings and louvers, below 0.35 mullions, inner truss posts and webs. Pipes and trusses keep their wall anchors at every step.
- **LOD:** `0` full relief, `1` primary components, `2` flat procedural panels. An `EnvelopeSet` picks tiers from `renderer.envelopeStyle.lod`.
- **Party walls:** edges with `edgeRole: 'party'` stay blank, and no component crosses their plane.
- **Switching:** a plan replaces the previous grammar but carries no `floorHeight`. A value set by `spectrum` stays until you set another.
- **Sets:** the params overlay of an `EnvelopeSet` reaches every prototype. If it also holds historic prototypes, keep a shared `bayWidth` within [2.2, 4.5], the range both grammars accept.
