# Industrial

Factory facades with structure, glazing and baked components, exposed as `grammars.industrial`. A **mesh grammar**: it builds the whole [`Envelope`](../../envelope/README.md) from its volume tiers at LOD 0, 1 and 2. Discrete menus combine freely, `lerp()` blends two designs and `sample(roll)` rolls a complete one. Live uniforms: `cladding`, `palette` and the Envelope seed. Interactive lab: [`/lab/industrial`](../../../../../preview/lab/industrial/).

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
| `zoning`      | `uniform`, `plinth-gate`, `attic-crown`, `stair-core`, `grouped-bays`                                                       | `plinth-gate`     | `layout`     | Bays or stories that depart from the opening family           |
| `glass`       | `parallax`, `mixed`, `transparent`                                                                                          | `mixed`           | `geometry`   | Opaque parallax panes, clear panes or both                    |
| `bayWidth`    | number in [2.2, 4.5]                                                                                                        | `2.9`             | `layout`     | Target bay width in meters                                    |
| `truss`       | `off`, `belt`, `exoskeleton`, `roof-truss`, `gantry`                                                                        | `belt`            | `geometry`   | Exterior steel truss                                          |
| `pipes`       | `off`, `single`, `twin`, `triple`, `manifold`                                                                               | `twin`            | `geometry`   | Riser group or manifold header                                |
| `shaft`       | `off`, `chimney`, `stair`, `twin-silos`, `core`                                                                             | `chimney`         | `geometry`   | Exterior chimney, stair, silos or core                        |
| `shaftSide`   | `left`, `right`, `back`                                                                                                     | `right`           | `geometry`   | Preferred wall of the shaft; unused when `shaft` is `off`     |
| `catwalk`     | `off`, `lower`, `mid`, `upper`                                                                                              | `lower`           | `geometry`   | Story band of the maintenance gallery                         |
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

| File                         | Responsibility                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `index.ts`                   | Entry point of the industrial facade grammar and its public input types                                 |
| `industrial-appendages.ts`   | Canopies, louvers, railed galleries, and legs under an overhanging shoulder                             |
| `industrial-build.ts`        | Assembles hull, crown, components and interior, and reuses recent meshes                                |
| `industrial-courses.ts`      | Wall courses: one story of one wall with its folds, panels, recesses and glass normals                  |
| `industrial-crown.ts`        | Fits a roof monitor or lantern to the highest tier, inside one wing of a concave deck                   |
| `industrial-grammar.ts`      | Public namespace: `resolve`, `build`, `lerp`, `sample`, `extract`, `validate`, `geometryKey`, `presets` |
| `industrial-hull.ts`         | Dresses all walls: cut courses, blank party walls and coded LOD 2 panels                                |
| `industrial-members.ts`      | Bakes closed beams, sweeps and tubes, and maps `detailLevel` to ornament groups                         |
| `industrial-mesh.ts`         | Material codes shared with the shaders, and the indexed facade stream that carries them                 |
| `industrial-opening-plan.ts` | Opening families and zoning exceptions, fitted to the local bay                                         |
| `industrial-openings.ts`     | Cuts openings into wall courses and fills them with recessed opaque or clear panes                      |
| `industrial-params.ts`       | Authored industrial facade coordinates and their defaults                                               |
| `industrial-pipes.ts`        | Riser groups on a pier axis with flanges and clips, and manifold headers                                |
| `industrial-presets.ts`      | Curated industrial designs and deterministic design sampling (A6)                                       |
| `industrial-riser-route.ts`  | Plans the elevation and wall distance of a riser past the reservations on its lane                      |
| `industrial-roof.ts`         | Decks and parapets of roofs and setback terraces, and floor slabs behind clear glass                    |
| `industrial-schema.ts`       | Parameter descriptors (A8 cadence) and validation of industrial coordinates                             |
| `industrial-sections.ts`     | Horizontal wall sections, member runs along them and the clearance of party planes                      |
| `industrial-shafts.ts`       | Docks stairs, cores, silos or chimneys on a free wall lane and bridges them to doors                    |
| `industrial-structure.ts`    | Corner piers, bay mullions or a diagrid, and the floor belts                                            |
| `industrial-tier-site.ts`    | One tier under construction: lattice, design, member writer and exterior reservations                   |
| `industrial-topology.ts`     | Envelope-derived tier profiles, story elevations and metric wall lengths                                |
| `industrial-towers.ts`       | Open stair towers with switchback flights, and concrete service cores                                   |
| `industrial-truss-frame.ts`  | Flat steel frames: chords, posts and webs of a straight truss                                           |
| `industrial-truss-ring.ts`   | Mitred truss rings around consecutive edges, tied back to the wall or standing on legs                  |
| `industrial-truss.ts`        | Places belts, exoskeletons, roof rings, collars and crane gantries                                      |
| `industrial-tubes.ts`        | Round sections for turned pipes, stacks and pipe runs with tangent-continuous elbows                    |

Access `grammars.industrial` through the [package entry point](../../../index.ts). Its mesh writer extends the shared `FacadeStream`; descriptors, types and the build contract also come from [`facade/`](../facade/).

## Rendering & Invariants

- **GPU:** `facade-draw.ts` draws one Envelope, `envelope-set-prototype.ts` instances an `EnvelopeSet` with parallax panes only. `facades/industrial-material.ts` with `industrial-palettes.ts`, `industrial-glass.ts` and `industrial-distant.ts` shade the streams.
- **A3:** the plan sets `facade: 'industrial'` and `params` and clears earlier rules. The Envelope retains its volume and other authored inputs. Meshes are derived.
- **A6:** `sample(roll)` is deterministic. `seedCadence: 'uniform'` means `envelope.seed` varies shader detail, never geometry.
- **A8:** `cladding`, `palette` and `surfaces` only write uniforms. `metal` also covers pipes and glazing frames. `detailLevel` acts in four steps: `geometryKey()` names the step, so renderers rebuild LOD 0 once per step and keep LOD 1 and 2.
- **Detail steps:** below 0.85 flanges, middle pipe clips, tie-rods and foot rings drop out, below 0.6 railings and louvers, below 0.35 mullions, inner truss posts and webs. Pipes and trusses keep their wall anchors at every step.
- **LOD:** `0` full relief, `1` primary components, `2` flat procedural panels. An `EnvelopeSet` picks tiers from `renderer.envelopeStyle.lod`.
- **Party walls:** edges with `edgeRole: 'party'` stay blank, and no component crosses their plane.
- **Switching:** a plan replaces the previous grammar but carries no `floorHeight`, so the Envelope keeps its own.
- **Sets:** the params overlay of an `EnvelopeSet` reaches every prototype. If it also holds historic prototypes, keep a shared `bayWidth` within [2.2, 4.5], the range both grammars accept.
