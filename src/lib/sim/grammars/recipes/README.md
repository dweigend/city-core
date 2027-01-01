# Recipes

Discrete facades composed from five orthogonal slots, exposed as `grammars.recipes`. A **rule grammar**: it resolves to [`Envelope`](../../envelope/README.md) rules built from `panel`, `box`, `opening` and `band` parts. Every combination is valid, and `library.extend([...])` creates a new catalog with your additions. Live uniform: `palette`. Interactive lab: [`/lab/recipes`](../../../../../preview/lab/recipes/).

## Usage

```ts
import { CityScene, Envelope, grammars } from 'city-core';

const { recipes } = grammars;
const scene = new CityScene({ seed: 42 });
const building = new Envelope({ name: 'building', volume: { width: 15, height: 13.6, depth: 14 } });
scene.add(building);

const slots = { ...recipes.presets['limestone-classic'], layer: 'screen' };
const options = { seed: building.seed };
building.setValues(recipes.resolve(slots, options));

const { palette, picked } = recipes.pick(slots, options);
```

In a [browser view](../../../../../docs/syntax-world.md#render-and-save), assign `renderer.envelopeStyle.palette = palette` to apply the selected finishes.

## Parameters

A slot takes a recipe name, one of its tags (e.g. `wood`), or `auto` to follow the seed. `resolve()` and `pick()` share one options object: `seed`, `tags`, `library`, `overrides`, `rules` and `palette`. `parametersFor(library)` describes the slots of an extended catalog.

| Parameter      | Type / Range                                                                    | Default | Cadence (A8) | Meaning                                                        |
| -------------- | ------------------------------------------------------------------------------- | ------- | ------------ | -------------------------------------------------------------- |
| `typology`     | `auto`, `residential`, `industrial`, `gallery`                                  | `auto`  | `layout`     | Building type that sets floors and bays                        |
| `construction` | `auto`, `masonry`, `brick`, `timber`, `concrete`                                | `auto`  | `layout`     | Load-bearing system of the bay                                 |
| `detail`       | `auto`, `plain`, `classic`, `factory`, `shading`, `adaptive-reuse`              | `auto`  | `layout`     | Openings and infill of the bay                                 |
| `layer`        | `auto`, `none`, `screen`, `veil`, `folded`                                      | `auto`  | `layout`     | Outer skin in front of the wall                                |
| `palette`      | `auto`, `limestone`, `red-brick`, `warm-timber`, `raw-concrete`, `folded-model` | `auto`  | `uniform`    | Material finishes, applied to `renderer.envelopeStyle.palette` |

## Presets

Presets fix all five slots. The seed still varies bay, pier and apron sizes.

- `limestone-classic`: Residential masonry with classic windows in limestone.
- `red-brick-factory`: Industrial brick bays with factory glazing.
- `timber-screen`: Residential timber frame behind a slatted screen.
- `concrete-folded`: Industrial concrete with sun shading and a folded skin.
- `gallery-veil`: Gallery volumes in concrete behind a translucent veil.

## Module Map

| File                           | Responsibility                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `index.ts`                     | Entry point of the recipe grammar and its public input types                           |
| `recipe-catalog.ts`            | Built-in catalog: 3 typologies, 4 constructions, 5 details, 4 layers, 5 palettes       |
| `recipe-library.ts`            | Immutable `RecipeLibrary`: validation, lookup by slot and `extend()`                   |
| `recipe-palettes.ts`           | Complete palettes for all material tokens and palette validation                       |
| `recipe-resolve.ts`            | Picks one recipe per slot from choices or seed, samples ranges, merges rules           |
| `recipe-rule-parts.ts`         | Typed constructors for the rule fragments the built-in recipes share                   |
| `recipe-rules-construction.ts` | Rules of `masonry`, `brick`, `timber` and `concrete`                                   |
| `recipe-rules-detail.ts`       | Rules of `plain`, `classic`, `factory`, `shading` and `adaptive-reuse`                 |
| `recipe-rules-gallery.ts`      | Rules of the `gallery` typology                                                        |
| `recipe-rules-layers.ts`       | Rules of `none`, `screen`, `veil` and `folded`                                         |
| `recipe-rules-typology.ts`     | Rules of the `residential` and `industrial` typologies                                 |
| `recipe-types.ts`              | Contracts of recipes, options, plans and picks                                         |
| `recipes-grammar.ts`           | Public namespace: `resolve`, `pick`, `library`, `parametersFor`, `validate`, `presets` |
| `recipes-params.ts`            | Slot choices of the recipe grammar and their defaults                                  |
| `recipes-presets.ts`           | Five curated slot combinations of the built-in recipe catalog                          |
| `recipes-schema.ts`            | Slot descriptors (A8 cadence) and validation of recipe choices against a library       |

Access `grammars.recipes` through the [package entry point](../../../index.ts).

## Rendering & Invariants

- **GPU:** `envelope-draw.ts` draws panels, openings, relief and mass. `envelope-style.ts`, `envelope-material.ts` and `envelope-pattern.ts` own the live palette. `envelopeStyle.mass` and `depth` apply, LOD tiers do not.
- **A3:** the Envelope stores the resolved `params` and `rules`, not the slot choices. The palette belongs to the renderer and is not part of scene JSON.
- **A6:** an `auto` slot scores each candidate by a hash of `options.seed`, slot and recipe name, so a new recipe in one slot never changes the pick of another. A sampled size hashes `options.seed` with its parameter name, so recipes that share a parameter draw the same share of their ranges. Pass `envelope.seed`.
- **A8:** the first four slots derive new scopes. A palette change only needs `pick()` and writes uniforms while `parametersFor(library).palette.cadence` is `'uniform'`, as in the built-in catalog. Palettes of an extended catalog may carry `params` or `rules`; the slot then has cadence `layout` and needs `resolve()` too. Spectrum cells have their own shader and ignore the recipe palette.
- **One palette per renderer:** `renderer.envelopeStyle.palette` styles discrete parts across all Envelopes in the scene.
- **Party walls:** the rules cover every wall, party edges included.
- **Switching:** a plan clears the mesh grammar of the Envelope but carries no `floorHeight`. A value set by `spectrum` stays until you set another.
- **Sets:** an `EnvelopeSet` instances mesh grammars and bare volumes, not rules, so recipe facades need their own Envelope.
