/** Slot descriptors (A8 cadence) and validation of recipe choices against a library. */

import { choiceParam, type GrammarSchema, validateCoordinates } from '../facade/facade-schema.ts';
import type { FacadeChoiceParameter } from '../facade/facade-types.ts';
import { defaultRecipes } from './recipe-catalog.ts';
import { assertRecipeLibrary, type RecipeLibrary } from './recipe-library.ts';
import type { RecipeSlot } from './recipe-types.ts';
import { RECIPES_DEFAULTS, type RecipesParams } from './recipes-params.ts';

/** One menu per slot. */
type SlotDescriptors = Readonly<Record<RecipeSlot, FacadeChoiceParameter>>;

/** Name, defaults and one menu of recipe names per slot of the built-in catalog. */
export const RECIPES_SCHEMA = Object.freeze({
	name: 'recipes',
	defaults: RECIPES_DEFAULTS,
	parameters: describeSlots(defaultRecipes, recipeNames)
}) satisfies GrammarSchema<RecipesParams>;

/**
 * Describes the slots of one catalog like `recipes.parameters` does for the built-in one.
 *
 * @param library - `recipes.library` or an extension of it.
 * @returns One menu of recipe names per slot. Tags are accepted as well but not listed.
 * @throws RangeError for anything but a recipe library.
 */
export function libraryParameters(library: RecipeLibrary): SlotDescriptors {
	assertRecipeLibrary(library);
	return describeSlots(library, recipeNames);
}

/** Schema that accepts every recipe name and tag of `library`. */
export function librarySchema(library: RecipeLibrary): GrammarSchema<RecipesParams> {
	assertRecipeLibrary(library);
	return { ...RECIPES_SCHEMA, parameters: describeSlots(library, recipeNamesAndTags) };
}

/**
 * Rejects unknown slots and choices.
 *
 * @param patch - Untrusted partial slot choices.
 * @param library - Catalog that defines the accepted names and tags.
 * @throws RangeError naming the slot and its accepted choices, or for an invalid library.
 */
export function validateRecipes(patch: unknown, library: RecipeLibrary = defaultRecipes): void {
	validateCoordinates(librarySchema(library), patch);
}

function recipeNames(library: RecipeLibrary, slot: RecipeSlot): readonly string[] {
	return ['auto', ...library.bySlot(slot).map((recipe) => recipe.name)];
}

function recipeNamesAndTags(library: RecipeLibrary, slot: RecipeSlot): readonly string[] {
	const tags = library.bySlot(slot).flatMap((recipe) => recipe.tags);
	return [...new Set([...recipeNames(library, slot), ...tags])];
}

function describeSlots(
	library: RecipeLibrary,
	list: (library: RecipeLibrary, slot: RecipeSlot) => readonly string[]
): SlotDescriptors {
	const choices = (slot: RecipeSlot) => list(library, slot);
	return Object.freeze({
		typology: choiceParam('Typology', choices('typology'), 'layout'),
		construction: choiceParam('Construction', choices('construction'), 'layout'),
		detail: choiceParam('Detail', choices('detail'), 'layout'),
		layer: choiceParam('Layer', choices('layer'), 'layout'),
		palette: choiceParam('Palette', choices('palette'), paletteCadence(library))
	});
}

/** Palettes only repaint, unless one of them also brings rules or params into the plan (A8). */
function paletteCadence(library: RecipeLibrary): FacadeChoiceParameter['cadence'] {
	const structural = library.bySlot('palette').some(({ rules, params }) => rules || params);
	return structural ? 'layout' : 'uniform';
}
