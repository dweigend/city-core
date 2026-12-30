/**
 * Traits of climbing species.
 * Pigments are a graphic gouache palette: in summer, species stay at least 0.07 apart in OKLab and
 * 0.04 in every other season, so neighbors read as separate inks.
 */

import { calendarOf, type SpeciesTraits } from './species-types.ts';

/** Climbing species with the indices 3 to 6. */
export const CLIMBING_SPECIES: readonly SpeciesTraits[] = Object.freeze([
	{
		id: 'efeu',
		index: 3,
		label: 'Hedera helix (Ivy)',
		archetype: 'climbing',
		evergreen: 1,
		moistureOpt: 0.58,
		moistureTol: 0.28,
		lightOpt: 0.42,
		lightTol: 0.35,
		substrateMin: 0.2,
		growthRate: 0.46,
		canopyLai: 1.4,
		prefersJoints: false,
		clusterKind: 1,
		calendar: calendarOf(85, 130, 280, 345, 25, 235, 255, 295, 295, 345, 65),
		pigments: {
			springHex: 0x6aa055,
			summerHex: 0x1f5a50,
			autumnHex: 0x24504e,
			winterHex: 0x274842,
			evergreenTint: 0.14,
			flowerHex: 0xcdd67c,
			flowerScale: 0.65,
			fruitHex: 0x2b3350,
			fruitScale: 0.72
		}
	},
	{
		id: 'wilder-wein',
		index: 4,
		label: 'Parthenocissus (Virginia Creeper)',
		archetype: 'climbing',
		evergreen: 0,
		moistureOpt: 0.52,
		moistureTol: 0.28,
		lightOpt: 0.72,
		lightTol: 0.3,
		substrateMin: 0.2,
		growthRate: 0.64,
		canopyLai: 1.5,
		prefersJoints: false,
		clusterKind: 1,
		calendar: calendarOf(92, 135, 255, 302, 28, 148, 162, 185, 195, 245, 318),
		pigments: {
			springHex: 0xb9c242,
			summerHex: 0x4e8934,
			autumnHex: 0xc83b39,
			winterHex: 0x914e3f,
			evergreenTint: 0,
			flowerHex: 0xdbe38c,
			flowerScale: 0.58,
			fruitHex: 0x34518f,
			fruitScale: 1.0
		}
	},
	{
		id: 'blauregen',
		index: 5,
		label: 'Wisteria sinensis',
		archetype: 'climbing',
		evergreen: 0,
		moistureOpt: 0.56,
		moistureTol: 0.25,
		lightOpt: 0.82,
		lightTol: 0.25,
		substrateMin: 0.24,
		growthRate: 0.58,
		canopyLai: 1.25,
		prefersJoints: false,
		clusterKind: 2,
		calendar: calendarOf(96, 140, 266, 308, 26, 105, 122, 164, 175, 235, 305),
		pigments: {
			springHex: 0xbacc74,
			summerHex: 0x86ad4f,
			autumnHex: 0xdab42a,
			winterHex: 0x7e6f5e,
			evergreenTint: 0,
			flowerHex: 0x8f72cf,
			flowerScale: 1.15,
			fruitHex: 0x8da05a,
			fruitScale: 0.78
		}
	},
	{
		id: 'kletterhortensie',
		index: 6,
		label: 'Hydrangea petiolaris',
		archetype: 'climbing',
		evergreen: 0,
		moistureOpt: 0.72,
		moistureTol: 0.22,
		lightOpt: 0.38,
		lightTol: 0.28,
		substrateMin: 0.22,
		growthRate: 0.42,
		canopyLai: 1.35,
		prefersJoints: false,
		clusterKind: 3,
		calendar: calendarOf(88, 132, 262, 305, 28, 135, 152, 205, 215, 260, 315),
		pigments: {
			springHex: 0x7fbb5f,
			summerHex: 0x2c7346,
			autumnHex: 0xe0c566,
			winterHex: 0x906546,
			evergreenTint: 0,
			flowerHex: 0xf7f3e4,
			flowerScale: 1.05,
			fruitHex: 0xb08a5c,
			fruitScale: 0.6
		}
	}
]);
