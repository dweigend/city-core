# Envelope

`Envelope` derives local `(u, v, w)` wall and roof scopes from an authored volume without a canvas. [Recipes and Spectrum](../grammars/README.md) supply rules. Historic, Industrial, Brutalist, Eco and Tube generate meshes and honor `edgeRole: 'party'` on shared walls. `EnvelopeSet` places named prototypes, each a mesh grammar or a bare volume, using a shared parameter overlay.

For the broader multi-style architecture plan, see [docs/facade-grammars.md](../../../../docs/facade-grammars.md) and [docs/syntax.md](../../../../docs/syntax.md).

## What Lives Here

| Group          | Files                                                                                                                                       | Responsibility                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Entry          | `index.ts`                                                                                                                                  | Public re-exports (`Envelope`, `EnvelopeSet`, rule and part types)                                             |
| Node & inputs  | `envelope.ts`, `envelope-options.ts`, `facade-registry.ts`, `input-equality.ts`, `surface-finish.ts`                                        | `Envelope` `CityNode`, atomic `setValues()`, inputs-only `toJSON()` (A3), `roofs`, `facade`, `surfaces`        |
| Instancing     | `envelope-set.ts`, `envelope-placement.ts`                                                                                                  | `EnvelopeSet`: prototype `Envelope` children, validated placements, params overlay, derived matrices & spheres |
| Volumes        | `envelope-volume.ts`, `volume-primitives.ts`, `volume-profile.ts`, `ring-mitre.ts`                                                          | Box, ring, stepped tiers, prism, cylinder, pyramid, sphere profiles & mitered insets                           |
| Scopes         | `scope-frame.ts`, `envelope-scope.ts`, `envelope-scope-roots.ts`, `envelope-scope-slice.ts`, `envelope-datum.ts`, `envelope-relief-math.ts` | Right-handed `Wall` & `Roof` roots, planar/curved axis slicing, `scopePoint`                                   |
| Grammar engine | `grammar-{rules,validate,when-validate,eval,repeat,pack,part,derive}.ts`, `split-axis.ts`, `divide-bays.ts`                                 | JSON-AST validation & evaluation (`split`, `repeat` with `stations`/`stagger`, `pick`, `stack`, `use`, `part`) |

## Using a volume

Use a box for a rectangular footprint or a simple XZ ring for an authored outline. A stepped volume takes a nonempty `tiers` array of rings, each with its own `bottomY` and `topY`. [`steppedVolume()`](../city/stepped-volume.ts) derives one from a footprint and a story count. The primitive shapes are `prism`, `cylinder`, `pyramid` and `sphere`. For a regular polygon pyramid, `width` is the base diameter and `sides` selects the polygon.

A grammar plan replaces `facade`, `params` and `rules`. It never sets `floorHeight`. An Envelope with a `facade` accepts only registered names and valid params of that grammar; `setParams()` merges a patch over its params. See [grammar switching](../../../../docs/facade-grammars.md#from-design-to-drawing) for an example and [exploration status and target architecture](../../../../docs/facade-grammars.md#exploration-status-and-target-architecture) for the longer-term architecture.
