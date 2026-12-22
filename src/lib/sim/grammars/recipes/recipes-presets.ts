/** Five curated slot combinations of the built-in recipe catalog. */

import { freezePresets } from '../facade/facade-schema.ts';
import type { RecipesParams } from './recipes-params.ts';

/** Complete slot choices without `'auto'`; the seed still varies bay, pier and apron sizes. */
export const RECIPES_PRESETS = freezePresets({
	'limestone-classic': {
		typology: 'residential',
		construction: 'masonry',
		detail: 'classic',
		layer: 'none',
		palette: 'limestone'
	},
	'red-brick-factory': {
		typology: 'industrial',
		construction: 'brick',
		detail: 'factory',
		layer: 'none',
		palette: 'red-brick'
	},
	'timber-screen': {
		typology: 'residential',
		construction: 'timber',
		detail: 'plain',
		layer: 'screen',
		palette: 'warm-timber'
	},
	'concrete-folded': {
		typology: 'industrial',
		construction: 'concrete',
		detail: 'shading',
		layer: 'folded',
		palette: 'raw-concrete'
	},
	'gallery-veil': {
		typology: 'gallery',
		construction: 'concrete',
		detail: 'plain',
		layer: 'veil',
		palette: 'folded-model'
	}
} satisfies Record<string, Readonly<RecipesParams>>);

/** Name of a built-in recipe preset. */
export type RecipesPresetName = keyof typeof RECIPES_PRESETS;
