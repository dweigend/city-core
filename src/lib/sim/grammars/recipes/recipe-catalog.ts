/**
 * Default 5-slot orthogonal `RecipeLibrary`: 3 typologies x 4 constructions x 5 details x
 * 4 outer layers x 5 palettes = 1,200 grammar combos (x 5 volumes = 6,000 total) with zero forbids.
 */

import { RecipeLibrary } from './recipe-library.ts';
import {
	brickPalette,
	concretePalette,
	foldedModelPalette,
	limestonePalette,
	timberPalette
} from './recipe-palettes.ts';
import {
	brickConstructionRules,
	concreteConstructionRules,
	masonryConstructionRules,
	timberConstructionRules
} from './recipe-rules-construction.ts';
import {
	adaptiveReuseDetailRules,
	briseSoleilDetailRules,
	classicWindowDetailRules,
	factoryGridDetailRules,
	plainDetailRules
} from './recipe-rules-detail.ts';
import { galleryRules } from './recipe-rules-gallery.ts';
import {
	foldedLayerRules,
	screenLayerRules,
	singleSkinLayerRules,
	veilLayerRules
} from './recipe-rules-layers.ts';
import { industrialRules, residentialRules } from './recipe-rules-typology.ts';
import type { Recipe } from './recipe-types.ts';

const DEFAULT_RECIPES: readonly Recipe[] = [
	{
		name: 'residential',
		slot: 'typology',
		tags: ['house', 'residential'],
		weight: 1.2,
		params: { bayWidth: [2.5, 3.1], apron: [0.75, 0.95] },
		rules: residentialRules
	},
	{
		name: 'industrial',
		slot: 'typology',
		tags: ['house', 'industrial'],
		weight: 1.0,
		params: { bayWidth: [3.2, 4.0], apron: [0.42, 0.62] },
		rules: industrialRules
	},
	{
		name: 'gallery',
		slot: 'typology',
		tags: ['house', 'gallery'],
		weight: 0.8,
		params: { bayWidth: [3.2, 3.8], apron: [0.5, 0.7] },
		rules: galleryRules
	},
	{
		name: 'masonry',
		slot: 'construction',
		tags: ['masonry', 'stone'],
		weight: 1.1,
		params: { pier: [0.36, 0.48] },
		rules: masonryConstructionRules
	},
	{
		name: 'brick',
		slot: 'construction',
		tags: ['brick', 'masonry'],
		weight: 1.0,
		params: { pier: [0.32, 0.44] },
		rules: brickConstructionRules
	},
	{
		name: 'timber',
		slot: 'construction',
		tags: ['timber', 'wood'],
		weight: 0.9,
		params: { pier: [0.14, 0.2], apron: [0.28, 0.42] },
		rules: timberConstructionRules
	},
	{
		name: 'concrete',
		slot: 'construction',
		tags: ['concrete', 'modern'],
		weight: 0.9,
		params: { pier: [0.28, 0.4], apron: [0.35, 0.55] },
		rules: concreteConstructionRules
	},
	{ name: 'plain', slot: 'detail', tags: ['plain'], weight: 0.9, rules: plainDetailRules },
	{
		name: 'classic',
		slot: 'detail',
		tags: ['classic'],
		weight: 1.1,
		rules: classicWindowDetailRules
	},
	{
		name: 'factory',
		slot: 'detail',
		tags: ['factory'],
		weight: 1.0,
		rules: factoryGridDetailRules
	},
	{
		name: 'shading',
		slot: 'detail',
		tags: ['shading'],
		weight: 1.0,
		rules: briseSoleilDetailRules
	},
	{
		name: 'adaptive-reuse',
		slot: 'detail',
		tags: ['adaptive-reuse'],
		weight: 0.8,
		rules: adaptiveReuseDetailRules
	},
	{
		name: 'none',
		slot: 'layer',
		tags: ['none', 'single-skin'],
		weight: 1.3,
		rules: singleSkinLayerRules
	},
	{
		name: 'screen',
		slot: 'layer',
		tags: ['screen', 'curtain'],
		weight: 0.9,
		rules: screenLayerRules
	},
	{ name: 'veil', slot: 'layer', tags: ['veil', 'curtain'], weight: 0.9, rules: veilLayerRules },
	{
		name: 'folded',
		slot: 'layer',
		tags: ['folded', 'shell'],
		weight: 0.8,
		rules: foldedLayerRules
	},
	{ name: 'limestone', slot: 'palette', tags: ['limestone'], palette: limestonePalette },
	{ name: 'red-brick', slot: 'palette', tags: ['red-brick'], palette: brickPalette },
	{ name: 'warm-timber', slot: 'palette', tags: ['warm-timber'], palette: timberPalette },
	{ name: 'raw-concrete', slot: 'palette', tags: ['raw-concrete'], palette: concretePalette },
	{ name: 'folded-model', slot: 'palette', tags: ['folded-model'], palette: foldedModelPalette }
];

/** Default immutable 5-slot architectural `RecipeLibrary`. */
export const defaultRecipes = new RecipeLibrary(DEFAULT_RECIPES);
