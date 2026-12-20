# Envelope

Headless declarative facade engine (`Envelope`) and the discrete 5-slot `RecipeLibrary` (`defaultRecipes`). Style grammars that build their own meshes, live in [`sim/grammars/`](../grammars/README.md) and only read `Envelope` roots (`edgeRole` includes `party` for blind shared walls). Derives deterministic local `(u, v, w)` trapezoid scopes from authored 3D volumes without any GPU or DOM dependencies (A5, A9, B7).

For the broader multi-style architecture plan, see [docs/facade-grammars.md](../../../../docs/facade-grammars.md) and [docs/syntax.md](../../../../docs/syntax.md).

## What Lives Here

| Group          | Files                                                                                                                                       | Responsibility                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Entry          | `index.ts`                                                                                                                                  | Public re-exports (`Envelope`, `EnvelopeSet`, `PartKind`, `RecipeLibrary`, `defaultRecipes`, `resolveRecipe`)   |
| Node & inputs  | `envelope.ts`, `envelope-options.ts`                                                                                                        | `Envelope` `CityNode`, atomic `setValues()`, inputs-only `toJSON()` (A3), `roofs` opt-in, `facade` grammar name |
| Instancing     | `envelope-set.ts`, `envelope-placement.ts`                                                                                                  | `EnvelopeSet`: prototype `Envelope` children, validated placements, params overlay, derived matrices & spheres  |
| Volumes        | `envelope-volume.ts`, `volume-primitives.ts`, `volume-profile.ts`, `ring-mitre.ts`                                                          | Box, ring, stepped tiers, prism, cylinder, pyramid, sphere profiles & mitred insets                             |
| Scopes         | `scope-frame.ts`, `envelope-scope.ts`, `envelope-scope-roots.ts`, `envelope-scope-slice.ts`, `envelope-datum.ts`, `envelope-relief-math.ts` | Right-handed `Wall` & `Roof` roots, planar/curved axis slicing, `scopePoint`                                    |
| Grammar engine | `grammar-{rules,validate,when-validate,eval,repeat,pack,part,derive}.ts`, `split-axis.ts`, `divide-bays.ts`                                 | JSON-AST validation & evaluation (`split`, `repeat` with `stations`/`stagger`, `pick`, `stack`, `use`, `part`)  |
| 5-slot recipes | `recipe-{types,library,resolve,palettes,catalog}.ts`, `recipe-rules-*.ts`                                                                   | Orthogonal `typology × construction × detail × layer × palette` grammar set (zero forbidden combos)             |

## Architecture Target

- Keep `sim/envelope/` strictly as the style-agnostic core engine plus a closed set of geometric parts (`sim/envelope/parts/`).
- Move `recipe-*` into a dedicated `sim/grammars/recipes/` folder alongside other grammar sets once the next style experiments validate the shared core.
- Replace `part: 'spectrum'` with a neutral parametric `sweep` part validated per leaf (strict A1); Spectrum coordinate bounds already live in `sim/spectrum/`.
- Support per-`Envelope` `palette` inputs (A3) with live A8 uniform uploads so multi-building `City` scenes can render distinct palettes simultaneously.

## Next Steps

1. Validate missing grammar operators and parts via contrasting style experiments (`experiments/gruenderzeit/`, `experiments/postmodern/`), e.g. extruded `molding` profiles, arched openings, symmetry/risalit rules, and multi-floor motifs.
2. Promote only proven primitives into `sim/envelope/parts/` and move `recipe-*` into `sim/grammars/recipes/`.
3. Add per-`Envelope` `palette` support and migrate `gpu/envelope-*` into `gpu/envelope/` (one draw module per part under `parts/`).
