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
 * @returns A plan ready to spread into `new Envelope({...})`.
 * @throws RangeError for unknown presets, slots, recipes or tags and invalid options.
 */
function resolve(input: RecipesInput = {}, options: RecipesOptions = {}): RecipesPlan {
	const checked = checkOptions(options);
	return composePlan(chooseRecipes(slotChoices(input, checked.library), checked), checked);
}

/**
 * Reports the recipes that `resolve()` uses for the same arguments, with their merged palette.
 *
 * @param input - Preset name, or slot choices merged over `defaults`. Open slots follow the seed.
 * @param options - The options passed to `resolve()`, plus optional `palette` overrides.
 * @returns Picked names and tags for readouts and `palette` for `renderer.envelopeStyle`.
 * @throws RangeError for unknown presets, slots, recipes or tags and invalid options.
 */
function pick(input: RecipesInput = {}, options: RecipesOptions = {}): RecipesPick {
	const checked = checkOptions(options);
	return composePick(chooseRecipes(slotChoices(input, checked.library), checked), checked);
}

function slotChoices(input: RecipesInput, library: typeof defaultRecipes): Readonly<RecipesParams> {
	return resolvePresetOrPatch<RecipesParams, RecipesPresetName>(
		librarySchema(library),
		RECIPES_PRESETS,
		input
	);
}
