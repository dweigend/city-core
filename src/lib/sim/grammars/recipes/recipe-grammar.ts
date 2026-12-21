/** Public `grammars.recipes` namespace: discrete facades composed from five orthogonal slots. */

import { defaultRecipes } from './recipe-catalog.ts';
import type { RecipeLibrary } from './recipe-library.ts';
import { resolveRecipe } from './recipe-resolve.ts';
import type { RecipeQuery, ResolvedRecipe } from './recipe-types.ts';

/** Composes typology, construction, detail, layer and palette into Envelope rules. */
export const recipes = Object.freeze({
	name: 'recipes',
	/** Built-in catalog. `library.extend([...])` returns a catalog with own recipes. */
	library: defaultRecipes,
	resolve
});

/**
 * Picks one recipe per slot and merges them.
 *
 * @param query - Slot choices, preferred tags, seed and overrides. Open slots follow the seed.
 * @param library - Catalog to choose from.
 * @returns `envelope` for `new Envelope({...})` and `palette` for `renderer.envelopeStyle`.
 * @throws RangeError for unknown slots, recipes or tags and invalid overrides.
 */
function resolve(query: RecipeQuery = {}, library: RecipeLibrary = defaultRecipes): ResolvedRecipe {
	return resolveRecipe(library, query);
}
