/** Curated designs: one reference plate per architectural system and named studies of each. */

import { freezePresets } from '../facade/facade-schema.ts';
import type { BrutalistParams, BrutalistSystem } from './brutalist-params.ts';
import { BRUTALIST_STUDIES } from './brutalist-studies.ts';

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
	latitude: 52,
	azimuth: 0,
	pattern: 'auto',
	finish: 'smooth',
	tone: 0.35,
	glow: 0.1,
	glass: 'opaque'
} as const satisfies BrutalistParams;

/** One reference plate per system, keyed by its name. */
const REFERENCE_PLATES = {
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
	},
	cobogo: {
		...monolith,
		system: 'cobogo',
		depth: 0.9,
		solid: 0.55,
		gradient: 0,
		base: 'piers',
		crown: 1.8,
		tone: 0.5,
		glow: 0.2
	},
	fabric: {
		...monolith,
		system: 'fabric',
		depth: 0.6,
		solid: 0.7,
		gradient: 0,
		base: 'piers',
		crown: 1.8,
		cut: 0,
		finish: 'weave',
		tone: 0.25,
		glow: 0.15
	},
	acoustic: {
		...monolith,
		system: 'acoustic',
		bay: 4.2,
		order: 2,
		depth: 1.2,
		solid: 0.6,
		base: 'piers',
		crown: 2.4,
		cut: 0,
		finish: 'board',
		tone: 0.45,
		glow: 0.15
	},
	origami: {
		...monolith,
		system: 'origami',
		depth: 0.9,
		solid: 0.6,
		gradient: 0.7,
		base: 'piers',
		crown: 2,
		cut: 0,
		tone: 0.3,
		glow: 0.15
	},
	solar: {
		...monolith,
		system: 'solar',
		depth: 1.4,
		solid: 0.5,
		gradient: 0.4,
		base: 'piers',
		crown: 1.8,
		cut: 0,
		tone: 0.65,
		glow: 0.1
	},
	carved: {
		...monolith,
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
		...monolith,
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
		...monolith,
		system: 'metabolist',
		depth: 1.2,
		solid: 0.5,
		base: 'piers',
		crown: 2.4,
		cores: 2,
		tone: 0.3,
		glow: 0.2
	}
} satisfies Record<BrutalistSystem, BrutalistParams>;

/** Complete frozen designs: the reference plates, then the named studies. */
export const BRUTALIST_PRESETS = freezePresets({ ...REFERENCE_PLATES, ...BRUTALIST_STUDIES });

/** Name of a built-in Brutalist preset. */
export type BrutalistPresetName = keyof typeof BRUTALIST_PRESETS;
