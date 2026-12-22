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
	parameters: describeSlots(defaultRecipes, false)
}) satisfies GrammarSchema<RecipesParams>;

/** Menus of the recipe names of one catalog. Tags are accepted as well but not listed. */
export function libraryParameters(library: RecipeLibrary): SlotDescriptors {
	assertRecipeLibrary(library);
	return describeSlots(library, false);
}

/** Schema that accepts every recipe name and tag of `library`. */
export function librarySchema(library: RecipeLibrary): GrammarSchema<RecipesParams> {
	assertRecipeLibrary(library);
	return { ...RECIPES_SCHEMA, parameters: describeSlots(library, true) };
}

/** Throws `RangeError` for slots and choices that `library` does not define. */
export function validateRecipes(patch: unknown, library: RecipeLibrary = defaultRecipes): void {
	validateCoordinates(librarySchema(library), patch);
}

function describeSlots(library: RecipeLibrary, withTags: boolean): SlotDescriptors {
	const menu = (slot: RecipeSlot): readonly string[] => {
		const recipes = library.bySlot(slot);
		const names = ['auto', ...recipes.map(({ name }) => name)];
		return withTags ? [...new Set([...names, ...recipes.flatMap(({ tags }) => tags)])] : names;
	};
	return Object.freeze({
		typology: choiceParam('Typology', menu('typology'), 'layout'),
		construction: choiceParam('Construction', menu('construction'), 'layout'),
		detail: choiceParam('Detail', menu('detail'), 'layout'),
		layer: choiceParam('Layer', menu('layer'), 'layout'),
		palette: choiceParam('Palette', menu('palette'), paletteCadence(library))
	});
}

/** Palettes only repaint, unless one of them also brings rules or params into the plan (A8). */
function paletteCadence(library: RecipeLibrary): FacadeChoiceParameter['cadence'] {
	const structural = library.bySlot('palette').some(({ rules, params }) => rules || params);
	return structural ? 'layout' : 'uniform';
}
