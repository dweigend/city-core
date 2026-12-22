/**
 * Built-in 5-slot catalog: 3 typologies x 4 constructions x 5 details x 4 outer layers x
 * 5 palettes = 1,200 grammar combinations without a forbidden one.
 */

import type { RuleMap } from '../../envelope/grammar-rules.ts';
import { RecipeLibrary } from './recipe-library.ts';
import * as palettes from './recipe-palettes.ts';
import * as construction from './recipe-rules-construction.ts';
import * as detail from './recipe-rules-detail.ts';
import { gallery } from './recipe-rules-gallery.ts';
import * as layer from './recipe-rules-layers.ts';
import * as typology from './recipe-rules-typology.ts';
import type { Recipe } from './recipe-types.ts';

/** Default immutable 5-slot architectural `RecipeLibrary`. */
export const defaultRecipes = new RecipeLibrary([
	recipe('typology', 'residential', ['house', 'residential'], 1.2, typology.residential, {
		bayWidth: [2.5, 3.1],
		apron: [0.75, 0.95]
	}),
	recipe('typology', 'industrial', ['house', 'industrial'], 1, typology.industrial, {
		bayWidth: [3.2, 4.0],
		apron: [0.42, 0.62]
	}),
	recipe('typology', 'gallery', ['house', 'gallery'], 0.8, gallery, {
		bayWidth: [3.2, 3.8],
		apron: [0.5, 0.7]
	}),
	recipe('construction', 'masonry', ['masonry', 'stone'], 1.1, construction.masonry, {
		pier: [0.36, 0.48]
	}),
	recipe('construction', 'brick', ['brick', 'masonry'], 1, construction.brick, {
		pier: [0.32, 0.44]
	}),
	recipe('construction', 'timber', ['timber', 'wood'], 0.9, construction.timber, {
		pier: [0.14, 0.2],
		apron: [0.28, 0.42]
	}),
	recipe('construction', 'concrete', ['concrete', 'modern'], 0.9, construction.concrete, {
		pier: [0.28, 0.4],
		apron: [0.35, 0.55]
	}),
	recipe('detail', 'plain', ['plain'], 0.9, detail.plain),
	recipe('detail', 'classic', ['classic'], 1.1, detail.classic),
	recipe('detail', 'factory', ['factory'], 1, detail.factory),
	recipe('detail', 'shading', ['shading'], 1, detail.shading),
	recipe('detail', 'adaptive-reuse', ['adaptive-reuse'], 0.8, detail.adaptiveReuse),
	recipe('layer', 'none', ['none', 'single-skin'], 1.3, layer.none),
	recipe('layer', 'screen', ['screen', 'curtain'], 0.9, layer.screen),
	recipe('layer', 'veil', ['veil', 'curtain'], 0.9, layer.veil),
	recipe('layer', 'folded', ['folded', 'shell'], 0.8, layer.folded),
	{ name: 'limestone', slot: 'palette', tags: ['limestone'], palette: palettes.limestone },
	{ name: 'red-brick', slot: 'palette', tags: ['red-brick'], palette: palettes.brick },
	{ name: 'warm-timber', slot: 'palette', tags: ['warm-timber'], palette: palettes.timber },
	{ name: 'raw-concrete', slot: 'palette', tags: ['raw-concrete'], palette: palettes.concrete },
	{ name: 'folded-model', slot: 'palette', tags: ['folded-model'], palette: palettes.foldedModel }
]);

function recipe(
	slot: Recipe['slot'],
	name: string,
	tags: readonly string[],
	weight: number,
	rules: RuleMap,
	params?: Recipe['params']
): Recipe {
	return { name, slot, tags, weight, params, rules };
}
