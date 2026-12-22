/** Five curated slot combinations of the built-in recipe catalog. */

import { freezePresets } from '../facade/facade-schema.ts';
import type { RecipesParams } from './recipes-params.ts';

/** Complete slot choices without `'auto'`; the seed still varies bay, pier and apron sizes. */
export const RECIPES_PRESETS = freezePresets({
	'limestone-classic': choices('residential', 'masonry', 'classic', 'none', 'limestone'),
	'red-brick-factory': choices('industrial', 'brick', 'factory', 'none', 'red-brick'),
	'timber-screen': choices('residential', 'timber', 'plain', 'screen', 'warm-timber'),
	'concrete-folded': choices('industrial', 'concrete', 'shading', 'folded', 'raw-concrete'),
	'gallery-veil': choices('gallery', 'concrete', 'plain', 'veil', 'folded-model')
});

/** Name of a built-in recipe preset. */
export type RecipesPresetName = keyof typeof RECIPES_PRESETS;

function choices(
	typology: string,
	construction: string,
	detail: string,
	layer: string,
	palette: string
): RecipesParams {
	return { typology, construction, detail, layer, palette };
}
