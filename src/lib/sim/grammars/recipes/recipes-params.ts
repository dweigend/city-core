/** Slot choices of the recipe grammar and their defaults. */

/** One choice per slot: a recipe name, one of its tags, or `'auto'` to follow the seed. */
export interface RecipesParams {
	/** Building type that sets floors and bays. */
	typology: string;
	/** Load-bearing system of the bay. */
	construction: string;
	/** Openings and infill of the bay. */
	detail: string;
	/** Outer skin in front of the wall. */
	layer: string;
	/** Material finishes; the default catalog keeps them free of params and rules. */
	palette: string;
}

/** Every slot follows the seed unless chosen. */
export const RECIPES_DEFAULTS: Readonly<RecipesParams> = Object.freeze({
	typology: 'auto',
	construction: 'auto',
	detail: 'auto',
	layer: 'auto',
	palette: 'auto'
});
