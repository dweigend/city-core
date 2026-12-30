/**
 * Traits of pioneer species that settle on bare masonry.
 * Pigments are a graphic gouache palette: in summer, species stay at least 0.07 apart in OKLab and
 * 0.04 in every other season, so neighbors read as separate inks.
 */

import { calendarOf, type SpeciesTraits } from './species-types.ts';

/** Pioneer species with the indices 0 to 2. */
export const PIONEER_SPECIES: readonly SpeciesTraits[] = Object.freeze([
	{
		id: 'krustenflechte',
		index: 0,
		label: 'Crustose Lichen',
		archetype: 'pioneer',
		evergreen: 1,
		moistureOpt: 0.28,
		moistureTol: 0.26,
		lightOpt: 0.72,
		lightTol: 0.34,
		substrateMin: 0.0,
		growthRate: 0.36,
		canopyLai: 0.05,
		prefersJoints: false,
		clusterKind: 0,
		calendar: calendarOf(60, 110, 270, 330, 35, 120, 140, 150, 160, 180, 190),
		pigments: {
			springHex: 0xd1cc4a,
			summerHex: 0xe3a02e,
			autumnHex: 0xc88933,
			winterHex: 0xa9b596,
			evergreenTint: 0.16,
			flowerHex: 0xf0dc8a,
			flowerScale: 0,
			fruitHex: 0xb3702f,
			fruitScale: 0
		}
	},
	{
		id: 'polstermoos',
		index: 1,
		label: 'Cushion Moss',
		archetype: 'pioneer',
		evergreen: 1,
		moistureOpt: 0.76,
		moistureTol: 0.24,
		lightOpt: 0.3,
		lightTol: 0.28,
		substrateMin: 0.05,
		growthRate: 0.44,
		canopyLai: 0.18,
		prefersJoints: true,
		clusterKind: 0,
		calendar: calendarOf(50, 100, 240, 320, 30, 90, 110, 130, 135, 160, 180),
		pigments: {
			springHex: 0x99c238,
			summerHex: 0x889310,
			autumnHex: 0x8a9136,
			winterHex: 0x5b7a33,
			evergreenTint: 0.22,
			flowerHex: 0xc6d45c,
			flowerScale: 0,
			fruitHex: 0xcf6a2e,
			fruitScale: 0
		}
	},
	{
		id: 'fugengras',
		index: 2,
		label: 'Fissure Fern & Grass',
		archetype: 'pioneer',
		evergreen: 0.45,
		moistureOpt: 0.62,
		moistureTol: 0.25,
		lightOpt: 0.54,
		lightTol: 0.32,
		substrateMin: 0.16,
		growthRate: 0.52,
		canopyLai: 0.35,
		prefersJoints: true,
		clusterKind: 0,
		calendar: calendarOf(78, 122, 258, 318, 38, 145, 162, 195, 195, 225, 265),
		pigments: {
			springHex: 0x5fae7c,
			summerHex: 0x2c8978,
			autumnHex: 0xc89f3a,
			winterHex: 0x9f8552,
			evergreenTint: 0.35,
			flowerHex: 0xe3b95f,
			flowerScale: 0,
			fruitHex: 0xb98a45,
			fruitScale: 0
		}
	}
]);
