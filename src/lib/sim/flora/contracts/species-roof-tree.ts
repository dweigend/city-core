/**
 * Traits of roof species and urban trees.
 * Pigments are a graphic gouache palette: in summer, species stay at least 0.07 apart in OKLab and
 * 0.04 in every other season, so neighbors read as separate inks.
 */

import { calendarOf, type SpeciesTraits } from './species-types.ts';

/** Roof and tree species with the indices 7 to 11. */
export const ROOF_TREE_SPECIES: readonly SpeciesTraits[] = Object.freeze([
	{
		id: 'sedum',
		index: 7,
		label: 'Sedum Roof Mat',
		archetype: 'deck',
		evergreen: 0.75,
		moistureOpt: 0.34,
		moistureTol: 0.28,
		lightOpt: 0.85,
		lightTol: 0.26,
		substrateMin: 0.08,
		growthRate: 0.56,
		canopyLai: 0.3,
		prefersJoints: false,
		clusterKind: 3,
		calendar: calendarOf(72, 118, 255, 325, 35, 145, 162, 218, 225, 255, 295),
		pigments: {
			springHex: 0x93cba6,
			summerHex: 0x6fb7a4,
			autumnHex: 0xb9555c,
			winterHex: 0x94726c,
			evergreenTint: 0.42,
			flowerHex: 0xf2cd4f,
			flowerScale: 0.75,
			fruitHex: 0xbb6449,
			fruitScale: 0.48
		}
	},
	{
		id: 'dachgras',
		index: 8,
		label: 'Ornamental Roof Grass',
		archetype: 'deck',
		evergreen: 0.2,
		moistureOpt: 0.48,
		moistureTol: 0.28,
		lightOpt: 0.76,
		lightTol: 0.28,
		substrateMin: 0.14,
		growthRate: 0.62,
		canopyLai: 0.55,
		prefersJoints: false,
		clusterKind: 0,
		calendar: calendarOf(80, 126, 248, 320, 40, 160, 176, 225, 230, 265, 310),
		pigments: {
			springHex: 0xa5b855,
			summerHex: 0xb8b260,
			autumnHex: 0xe5a54e,
			winterHex: 0xc4a876,
			evergreenTint: 0.2,
			flowerHex: 0xead8a0,
			flowerScale: 0,
			fruitHex: 0xc9ac6c,
			fruitScale: 0
		}
	},
	{
		id: 'dachstrauch',
		index: 9,
		label: 'Amelanchier Roof Shrub',
		archetype: 'deck',
		evergreen: 0,
		moistureOpt: 0.58,
		moistureTol: 0.25,
		lightOpt: 0.68,
		lightTol: 0.28,
		substrateMin: 0.28,
		growthRate: 0.4,
		canopyLai: 1.15,
		prefersJoints: false,
		clusterKind: 3,
		calendar: calendarOf(86, 128, 256, 300, 28, 95, 108, 138, 158, 196, 248),
		pigments: {
			springHex: 0x98c875,
			summerHex: 0x5e9a6d,
			autumnHex: 0xe06c30,
			winterHex: 0x815c4e,
			evergreenTint: 0,
			flowerHex: 0xfcf6ee,
			flowerScale: 0.92,
			fruitHex: 0x6a2a55,
			fruitScale: 0.85
		}
	},
	{
		id: 'stadt-linde',
		index: 10,
		label: 'Tilia cordata (Urban Linden)',
		archetype: 'tree',
		evergreen: 0,
		moistureOpt: 0.58,
		moistureTol: 0.28,
		lightOpt: 0.72,
		lightTol: 0.3,
		substrateMin: 0.35,
		growthRate: 0.34,
		canopyLai: 2.1,
		prefersJoints: false,
		clusterKind: 3,
		calendar: calendarOf(94, 136, 262, 304, 28, 152, 165, 195, 205, 248, 295),
		pigments: {
			springHex: 0xa3d259,
			summerHex: 0x4ba33c,
			autumnHex: 0xfcb32c,
			winterHex: 0x6f664c,
			evergreenTint: 0,
			flowerHex: 0xf0e69c,
			flowerScale: 0.82,
			fruitHex: 0xa99a5e,
			fruitScale: 0.55
		}
	},
	{
		id: 'birke',
		index: 11,
		label: 'Betula pendula (Silver Birch)',
		archetype: 'tree',
		evergreen: 0,
		moistureOpt: 0.5,
		moistureTol: 0.28,
		lightOpt: 0.8,
		lightTol: 0.26,
		substrateMin: 0.3,
		growthRate: 0.42,
		canopyLai: 1.65,
		prefersJoints: false,
		clusterKind: 2,
		calendar: calendarOf(84, 124, 256, 298, 26, 90, 104, 132, 150, 195, 255),
		pigments: {
			springHex: 0xc8de64,
			summerHex: 0xa1c643,
			autumnHex: 0xf7ce3b,
			winterHex: 0x8e8069,
			evergreenTint: 0,
			flowerHex: 0xd2c46f,
			flowerScale: 0.65,
			fruitHex: 0xa88c52,
			fruitScale: 0.45
		}
	}
]);
