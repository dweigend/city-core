# Eco

Ecological facades in timber, earth, planting, solar technology and open frames, exposed as `grammars.eco`. A **mesh grammar**: it builds the whole [`Envelope`](../../envelope/README.md) from its volume tiers at LOD 0, 1 and 2. Twenty systems in six families share sixteen coordinates and come with 60 presets. `lerp()` blends two designs and `sample(seed)` rolls a complete one. Live uniforms: `finish`, `tone` and `glow`. Interactive lab: [`/lab/eco`](../../../../../preview/lab/eco/).

## Usage

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const { eco } = grammars;
const scene = new CityScene({ seed: 7 });
const house = new Envelope({
	name: 'house',
	volume: { width: 24, height: 24, depth: 18 },
	floorHeight: 3,
	...eco.resolve('symbiotic-chalices')
});
scene.add(house);

const { presets } = eco;
house.setValues(eco.resolve(eco.lerp(presets['bamboo-arch'], presets['diagrid-exo'], 0.4)));
house.setValues(eco.resolve({ ...eco.sample(42), finish: 'solarpunk' }));

const { opaque, glass, stats } = eco.build(house, { lod: 1 });
```

`resolve()` takes a preset name or a patch over the defaults and returns `{ facade: 'eco', params, rules: {} }`. Spread a preset into the patch to keep its other values. `validate()` throws `RangeError` for unknown keys, values out of range and a fractional `order`. A `params` patch passed to `build()` is merged over the Envelope's design.

## Systems and presets

Every system has a primary preset of the same name and two studies. `auto` selects the first pattern of the row, and so does a pattern that the system does not support. `eco.families` and `eco.systemPatterns` hold both tables.

| System            | Family      | Construction                                                              | Patterns                                    | Studies                                     |
| ----------------- | ----------- | ------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------- |
| `bamboo-arch`     | timber      | Bundled poles in parabolic or pointed catenary arches                     | `arch`, `ovoid`                             | `double-parabola`, `triple-catenary`        |
| `hyperboloid`     | timber      | Straight crossing struts in a twisted gridshell                           | `diamond`, `cross`                          | `twin-hyperboloids`, `six-chalices`         |
| `tree-column`     | timber      | Branching columns under a straight header                                 | `vertical`, `cross`                         | `two-great-trees`, `green-grove`            |
| `bifold-screen`   | timber      | Folding shutters with slats, diamonds or coffers                          | `vertical`, `diamond`, `waffle`             | `diagonal-bifold-wave`, `arcade-bifold`     |
| `bamboo-tubes`    | timber      | Woven barrels with round loggias between tubes along the wall             | `ovoid`, `vertical`                         | `clustered-barrels`, `woven-lookouts`       |
| `jaali-claustra`  | earth       | Masonry piers around breeze blocks and pierced screens                    | `waffle`, `diamond`, `arch`, `ovoid`        | `diamond-claustra`, `ovoid-eyes`            |
| `rammed-earth`    | earth       | Battered walls with splayed reveals, erosion ledges and printed ribs      | `vertical`, `arch`, `ovoid`                 | `parabolic-reveals`, `ovoid-pores`          |
| `brick-wave`      | earth       | Corbelled brick waves beside planter shelves or braced mesh balconies     | `waffle`, `cross`                           | `brass-balcony-wave`, `planter-waffle-wave` |
| `wave-terrace`    | terrace     | Planter troughs that swing in front of straight columns                   | `vertical`, `diamond`                       | `tree-loggias`, `hanging-garden`            |
| `cohabitation`    | terrace     | Ceramic cells with habitat cavities                                       | `voronoi`, `hex`, `ovoid`                   | `fauna-wall`, `double-scale-reef`           |
| `cable-trellis`   | terrace     | Planting troughs, cable nets and catenary shade sails                     | `vertical`, `diamond`, `cross`              | `diamond-trellis`, `crossed-cable-garden`   |
| `chalice-terrace` | terrace     | Clay funnels that flare into balconies and planted bowls                  | `arch`, `voronoi`                           | `symbiotic-chalices`, `mega-funnels`        |
| `bipv-sawtooth`   | solar       | Tilted photovoltaic shingles on metal rails                               | `vertical`, `diamond`                       | `flush-solar-shingles`, `steep-solar-steps` |
| `algae-pbr`       | solar       | Glass reactors as risers, coils, lenses or a bubble colony                | `vertical`, `serpentine`, `lens`, `voronoi` | `serpentine-reactor`, `algae-lens`          |
| `solar-gallery`   | solar       | Steel galleries with solar awnings, stairs and trellises on a timber core | `vertical`, `diamond`                       | `double-awning-gallery`, `quiet-gallery`    |
| `kinetic-iris`    | kinetic     | Hinged flaps on a honeycomb or triangular frame                           | `hex`, `triangle`                           | `triangle-iris`, `fine-hex-iris`            |
| `auxetic-skin`    | kinetic     | Rotating squares, stars or re-entrant cells that expand together          | `waffle`, `cross`, `hex`                    | `auxetic-stars`, `auxetic-honeycomb`        |
| `cellular-shell`  | kinetic     | Deep mineral ribs around cellular or saddle-shaped openings               | `hex`, `voronoi`, `waffle`, `lens`          | `voronoi-relief`, `waffle-relief`           |
| `diagrid-exo`     | exoskeleton | Timber diagrid with pods and stairs, or an open frame of plug-in bays     | `diamond`, `cross`, `triangle`, `waffle`    | `sky-forest-diagrid`, `twin-stair-diagrid`  |
| `pleated-diagrid` | exoskeleton | Alternating slab edges that form triangular loggias and projecting prisms | `waffle`, `triangle`                        | `wintergarden-pleats`, `jaali-pleats`       |

**Bio-bubbles** are seeded colonies of geodesic algae chambers that leave the windows free. `voronoi` grows them on `algae-pbr` and `chalice-terrace`, and `waffle` in single bays of `diagrid-exo`. LOD 1 simplifies the spheres and LOD 2 omits them. On a drum, one facet builds each body whole, so colonies cross the joints without cuts.

## Parameters

`resolve()` fills missing values from the defaults, which describe a plain `bamboo-arch`.

| Parameter  | Type / Range                                                         | Default       | Cadence (A8) | Meaning                                                       |
| ---------- | -------------------------------------------------------------------- | ------------- | ------------ | ------------------------------------------------------------- |
| `system`   | one of the twenty systems                                            | `bamboo-arch` | `layout`     | Construction of the facade                                    |
| `pattern`  | `auto` or one of eleven topologies                                   | `auto`        | `layout`     | Variant of the system, see the table above                    |
| `bay`      | number in [3, 9]                                                     | `4.2`         | `layout`     | Target bay span or cell scale in meters                       |
| `order`    | integer in [1, 4]                                                    | `1`           | `layout`     | Stories per arch, tree, loggia, trellis or diagrid module     |
| `base`     | `plinth`, `piloti`, `terrace`, `earthberm`                           | `plinth`      | `layout`     | Ground floor                                                  |
| `crown`    | `overhang`, `vault`, `wave`, `pitch`, `canopy`, `greenhouse`, `park` | `overhang`    | `layout`     | Roof of every uncovered tier                                  |
| `field`    | `up`, `down`, `east`, `west`, `sun`, `wave`                          | `sun`         | `geometry`   | Scalar field over the whole building that drives gradients    |
| `depth`    | number in [0.3, 2.4]                                                 | `1.1`         | `geometry`   | Depth of relief, cantilevers or the frame zone in meters      |
| `solid`    | number in [0.25, 0.85]                                               | `0.55`        | `geometry`   | Opaque share, rib thickness or wall mass                      |
| `activity` | number in [0, 1]                                                     | `0.45`        | `geometry`   | Actuation, porosity, module tilt and density of pods or algae |
| `greenery` | number in [0, 1]                                                     | `0.45`        | `geometry`   | Planters, niches, sky loggias and roof planting               |
| `gradient` | number in [-1, 1]                                                    | `0.25`        | `geometry`   | Contrast of `field`; negative values invert it                |
| `azimuth`  | number in [0, 360]                                                   | `180`         | `geometry`   | Compass bearing of the sun in degrees: 90 is +X, 180 is +Z    |
| `finish`   | `clay`, `timber`, `earth`, `terracotta`, `solarpunk`                 | `clay`        | `uniform`    | Shader view; `clay` shows the bare model                      |
| `tone`     | number in [0, 1]                                                     | `0.5`         | `uniform`    | Surface tint from cool to warm                                |
| `glow`     | number in [0, 0.3]                                                   | `0.12`        | `uniform`    | Light of interiors and algae                                  |

The `park` crown carries a hybrid solar pergola on `solar-gallery` and wherever `activity` reaches 0.45, otherwise a plain timber one.

## Module Map

Use `grammars.eco` through the [package entry point](../../../index.ts). The files below are internal.

- [`eco-grammar.ts`](eco-grammar.ts) exposes the public methods. [`eco-params.ts`](eco-params.ts) holds the option tables and defaults, [`eco-schema.ts`](eco-schema.ts) the descriptors, validation and interpolation, and [`eco-sample.ts`](eco-sample.ts) the seeded sampler with its ranges per family.
- [`eco-presets.ts`](eco-presets.ts) combines the designs in [presets](presets/), one file per family plus `bamboo-tubes-presets.ts`.
- [`eco-build.ts`](eco-build.ts) assembles caps, base, system and crown of every tier. Its header is the reference for the `matMeta` and UV channels shared with the shader.
- [Core](core/) owns what several systems share: tiers (`eco-layout.ts`), wall miters (`eco-wall.ts`, `eco-mitre.ts`), fields (`eco-field.ts`), the mesh stream and closed solids (`eco-mesh-writer.ts`, `eco-surface.ts`, `eco-member.ts`, `eco-panel.ts`), the thermal shell (`eco-shell.ts`), bases (`eco-base.ts`), crowns (`eco-crown.ts` and `eco-roof-*.ts`), planters (`eco-organs.ts`, `eco-planter.ts`) and bio-bubbles (`eco-bio-bubbles.ts` with `eco-bubble-*.ts` and `eco-geodesic.ts`). Stories and bays (`storey-bays.ts`), the site (`facade-site.ts`) and wall planning (`facade-wall.ts`) come from the shared [facade kit](../facade/).
- [Patterns](patterns/) supplies clipped tilings, auxetic mechanisms and weighted cells. Cell clipping and power cells come from [`convex-cell.ts`](../facade/convex-cell.ts) and [`power-cells.ts`](../facade/power-cells.ts) in the shared `facade/` kit.
- [Systems](systems/) holds the twenty designs. `structure-builders.ts` and `envelope-builders.ts` register them. A file such as `brick-wave-masonry.ts` contains one part of the system it is named after.

## Rendering & Invariants

- **GPU:** `facade-draw.ts` draws one Envelope with an `opaque` and a `glass` stream; only bio-bubbles in `glass` are translucent, except in the `clay` finish. `envelope-set-prototype.ts` instances an `EnvelopeSet` with both streams merged. `facades/eco-material.ts` with `eco-material-patterns.ts` shade them. Placement `tone` replaces the authored tone of a copy. Placements outside LOD 0 cast shadows with the prototype's LOD 2 geometry.
- **A3:** the plan sets `facade: 'eco'` and `params` and clears earlier rules. The Envelope retains its volume and other authored inputs. Meshes are derived.
- **A6:** variation hashes `envelope.seed` with stable tier, bay and organ keys. Parameters never carry a seed. A new seed rebuilds geometry.
- **A8:** `finish`, `tone` and `glow` only write uniforms and keep `geometryKey()`. Every other parameter rebuilds the streams.
- **LOD:** `0` full relief, `1` reduced relief, `2` coarse shell with procedural cells. The [tests](../../../../../tests/eco.test.ts) hold all presets on a 24 × 24 × 18 m box below 40,000, 12,000 and 2,000 triangles. `build()` itself enforces no budget, so larger volumes cost more.
- **Volumes:** boxes, rings, `tiers`, prisms and regular drums. Walls are always vertical: a pyramid or sphere is built as an upright body on its ring footprint.
- **Party walls:** edges with `edgeRole: 'party'` stay blank, and no relief crosses their plane.
- **Switching:** a plan replaces the previous grammar but carries no `floorHeight`. A value set by `spectrum` stays until you set another.
