/** Slot descriptors (A8 cadence) and validation of recipe choices against a library. */

import { choiceParam, type GrammarSchema, validateCoordinates } from '../facade/facade-schema.ts';
import type { FacadeChoiceParameter } from '../facade/facade-types.ts';
import { defaultRecipes } from './recipe-catalog.ts';
import type { RecipeLibrary } from './recipe-library.ts';
import type { RecipeSlot } from './recipe-types.ts';
import { RECIPES_DEFAULTS, type RecipesParams } from './recipes-params.ts';

/** Name, defaults and one menu of recipe names per slot of the built-in catalog. */
export const RECIPES_SCHEMA = Object.freeze({
	name: 'recipes',
	defaults: RECIPES_DEFAULTS,
	parameters: describeSlots((slot) => recipeNames(defaultRecipes, slot))
}) satisfies GrammarSchema<RecipesParams>;

/** Schema that accepts every recipe name and tag of `library`. */
export function librarySchema(library: RecipeLibrary): GrammarSchema<RecipesParams> {
	const parameters = describeSlots((slot) => {
		const tags = library.bySlot(slot).flatMap((recipe) => recipe.tags);
		return [...new Set([...recipeNames(library, slot), ...tags])];
	});
	return { ...RECIPES_SCHEMA, parameters };
}

/**
 * Rejects unknown slots and choices.
 *
 * @param patch - Untrusted partial slot choices.
 * @param library - Catalog that defines the accepted names and tags.
 * @throws RangeError naming the slot and its accepted choices.
 */
export function validateRecipes(
	patch: unknown,
	library: RecipeLibrary = defaultRecipes
): asserts patch is Partial<RecipesParams> {
	validateCoordinates(librarySchema(library), patch);
}

function recipeNames(library: RecipeLibrary, slot: RecipeSlot): readonly string[] {
	return ['auto', ...library.bySlot(slot).map((recipe) => recipe.name)];
}

function describeSlots(
	choices: (slot: RecipeSlot) => readonly string[]
): Readonly<Record<RecipeSlot, FacadeChoiceParameter>> {
	return Object.freeze({
		typology: choiceParam('Typology', choices('typology'), 'layout'),
		construction: choiceParam('Construction', choices('construction'), 'layout'),
		detail: choiceParam('Detail', choices('detail'), 'layout'),
		layer: choiceParam('Layer', choices('layer'), 'layout'),
		palette: choiceParam('Palette', choices('palette'), 'uniform')
	});
}
