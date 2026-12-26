/** Complete architectural reference plates selected in the Avant-Garde experiment. */

import { freezePresets } from '../facade/facade-schema.ts';
import type { BrutalistParams } from './brutalist-params.ts';

const monolith = {
	system: 'monolith',
	bay: 3.6,
	order: 1,
	depth: 1.85,
	solid: 0.72,
	gradient: 0.3,
	base: 'battered',
	crown: 1.2,
	cores: 1,
	cut: 1,
	finish: 'smooth',
	tone: 0.35,
	glow: 0.1
} as const satisfies BrutalistParams;

/** Built-in preset coordinates for the six architectural systems. */
export const BRUTALIST_PRESETS = freezePresets({
	monolith,
	pleat: {
		...monolith,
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
		...monolith,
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
		...monolith,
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
		...monolith,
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
		...monolith,
		system: 'isostatic',
		bay: 5.4,
		order: 2,
		depth: 1.4,
		solid: 0.53,
		gradient: 1,
		base: 'arcade',
		crown: 3,
		cores: 0,
		cut: 0,
		finish: 'board',
		tone: 0.4,
		glow: 0.2
	}
} satisfies Record<BrutalistParams['system'], BrutalistParams>);

/** Name of a built-in Brutalist preset. */
export type BrutalistPresetName = keyof typeof BRUTALIST_PRESETS;
