/** Curated designs: one reference plate per architectural system and named studies of each. */

import { freezePresets } from '../facade/facade-schema.ts';
import { type BrutalistParams, type BrutalistSystem, MONOLITH } from './brutalist-params.ts';
import { BRUTALIST_SKIN_STUDIES } from './brutalist-skin-studies.ts';
import { BRUTALIST_STUDIES } from './brutalist-studies.ts';
import { SKIN_PLATES } from './systems/brutalist-skin-plates.ts';

/** One reference plate per system, keyed by its name. */
const REFERENCE_PLATES = {
	monolith: MONOLITH,
	pleat: {
		...MONOLITH,
		system: 'pleat',
		order: 6,
		depth: 1.8,
		solid: 0.65,
		gradient: 0.8,
		base: 'arcade',
		crown: 4.2,
		cores: 2,
		cut: 0,
		finish: 'hammered',
		tone: 0.6
	},
	hypar: {
		...MONOLITH,
		system: 'hypar',
		bay: 8.4,
		order: 5,
		depth: 1.2,
		solid: 0.55,
		gradient: 0,
		base: 'piers',
		crown: 1.8,
		cores: 0,
		cut: 0,
		finish: 'board',
		tone: 0.45,
		glow: 0.15
	},
	continua: {
		...MONOLITH,
		system: 'continua',
		bay: 6.3,
		order: 2,
		depth: 1.4,
		solid: 0.8,
		base: 'piers',
		crown: 2.4,
		cut: 0,
		tone: 0.2,
		glow: 0.15
	},
	overhang: {
		...MONOLITH,
		system: 'overhang',
		bay: 7.2,
		depth: 1.2,
		solid: 0.6,
		gradient: 1,
		base: 'piers',
		crown: 3.4,
		cores: 2,
		finish: 'board',
		tone: 0.55,
		glow: 0.15
	},
	isostatic: {
		...MONOLITH,
		system: 'isostatic',
		bay: 3.2,
		order: 2,
		depth: 2,
		solid: 0.38,
		gradient: 1,
		base: 'arcade',
		crown: 3,
		cores: 0,
		cut: 0,
		finish: 'board',
		tone: 0.4,
		glow: 0.2
	},
	...SKIN_PLATES,
	solar: {
		...MONOLITH,
		system: 'solar',
		depth: 2,
		solid: 0.5,
		gradient: 0.4,
		base: 'piers',
		crown: 1.8,
		cut: 0,
		azimuth: 35,
		tone: 0.65,
		glow: 0.1
	},
	carved: {
		...MONOLITH,
		system: 'carved',
		bay: 6,
		order: 3,
		depth: 1.6,
		solid: 0.8,
		crown: 2.4,
		cut: 2,
		finish: 'board',
		tone: 0.4
	},
	ziggurat: {
		...MONOLITH,
		system: 'ziggurat',
		bay: 4.8,
		depth: 1.2,
		solid: 0.6,
		gradient: 0.6,
		base: 'piers',
		crown: 1.8,
		cut: 0,
		finish: 'aggregate',
		tone: 0.55,
		glow: 0.15
	},
	metabolist: {
		...MONOLITH,
		system: 'metabolist',
		depth: 2.4,
		solid: 0.35,
		base: 'piers',
		crown: 2.4,
		cores: 2,
		tone: 0.3,
		glow: 0.2
	}
} satisfies Record<BrutalistSystem, BrutalistParams>;

/** Complete frozen designs: the reference plates, then the named studies. */
export const BRUTALIST_PRESETS = freezePresets({
	...REFERENCE_PLATES,
	...BRUTALIST_STUDIES,
	...BRUTALIST_SKIN_STUDIES
});

/** Name of a built-in Brutalist preset. */
export type BrutalistPresetName = keyof typeof BRUTALIST_PRESETS;
