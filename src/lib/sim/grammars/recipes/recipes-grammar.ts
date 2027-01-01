/** Public `grammars.recipes` namespace: discrete facades composed from five orthogonal slots. */

import { resolvePresetOrPatch } from '../facade/facade-schema.ts';
import type { GrammarDefinition } from '../facade/facade-types.ts';
import { defaultRecipes } from './recipe-catalog.ts';
import { checkOptions, chooseRecipes, composePick, composePlan } from './recipe-resolve.ts';
import type { RecipesOptions, RecipesPick, RecipesPlan } from './recipe-types.ts';
import type { RecipesParams } from './recipes-params.ts';
import { RECIPES_PRESETS, type RecipesPresetName } from './recipes-presets.ts';
import {
	libraryParameters,
	librarySchema,
	RECIPES_SCHEMA,
	validateRecipes
} from './recipes-schema.ts';

/** Composes typology, construction, detail, layer and palette into Envelope rules. */
export const recipes = Object.freeze({
	...RECIPES_SCHEMA,
	/** Five curated combinations. */
	presets: RECIPES_PRESETS,
	/** Built-in catalog. `library.extend([...])` returns a catalog with own recipes. */
	library: defaultRecipes,
	/** Slot descriptors of a catalog, e.g. of `library.extend([...])`. */
	parametersFor: libraryParameters,
	/** Throws `RangeError` for unknown slots, recipes or tags and invalid libraries. */
	validate: validateRecipes,
	resolve,
	pick
}) satisfies GrammarDefinition<RecipesParams, RecipesPresetName, RecipesPlan>;

type RecipesInput = RecipesPresetName | Partial<RecipesParams>;

/**
 * Resolves a preset name or slot patch into Envelope inputs.
 *
 * @param input - Preset name, or slot choices merged over `defaults`. Open slots follow the seed.
 * @param options - Seed, preferred tags, library and overrides of the derived params and rules.
 * @throws RangeError for unknown presets, slots, recipes or tags and invalid options.
 */
function resolve(input: RecipesInput = {}, options: RecipesOptions = {}): RecipesPlan {
	const { checked, chosen } = choose(input, options);
	return composePlan(chosen, checked);
}

/**
 * Reports the recipes that `resolve()` uses for the same arguments, with their merged palette.
 *
 * @returns Picked names and tags for readouts and the `palette` that plans carry as `surfaces`.
 * @throws RangeError for unknown presets, slots, recipes or tags and invalid options.
 */
function pick(input: RecipesInput = {}, options: RecipesOptions = {}): RecipesPick {
	const { checked, chosen } = choose(input, options);
	return composePick(chosen, checked);
}

function choose(input: RecipesInput, options: RecipesOptions) {
	const checked = checkOptions(options);
	const schema = librarySchema(checked.library);
	const params = resolvePresetOrPatch<RecipesParams, RecipesPresetName>(
		schema,
		RECIPES_PRESETS,
		input
	);
	return { checked, chosen: chooseRecipes(params, checked) };
}
