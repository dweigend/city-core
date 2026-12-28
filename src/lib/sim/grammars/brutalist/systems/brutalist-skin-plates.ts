/** Reference plates of the systems that perforate, cast or fold the skin of a plain body. */

import { type BrutalistParams, MONOLITH } from '../brutalist-params.ts';

/** One reference plate per skin system, keyed by its name. */
export const SKIN_PLATES = {
	cobogo: {
		...MONOLITH,
		system: 'cobogo',
		bay: 7.2,
		order: 2,
		depth: 1.8,
		solid: 0.38,
		gradient: 0,
		splay: 0.55,
		base: 'piers',
		crown: 1.8,
		tone: 0.5,
		glow: 0.2
	},
	fabric: {
		...MONOLITH,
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
		...MONOLITH,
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
		...MONOLITH,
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
	quasicrystal: {
		...MONOLITH,
		system: 'quasicrystal',
		bay: 3.2,
		depth: 1.6,
		solid: 0.38,
		gradient: 0,
		splay: 0.7,
		crown: 1.8,
		cut: 0,
		tone: 0.4,
		glow: 0.15
	},
	foam: {
		...MONOLITH,
		system: 'foam',
		depth: 1.7,
		solid: 0.4,
		gradient: 0.4,
		splay: 0.4,
		base: 'piers',
		crown: 1.8,
		cut: 0,
		tone: 0.25,
		glow: 0.2
	},
	trabecular: {
		...MONOLITH,
		system: 'trabecular',
		depth: 0.8,
		solid: 0.6,
		gradient: 0.5,
		base: 'piers',
		crown: 1.8,
		cut: 0,
		finish: 'aggregate',
		tone: 0.35,
		glow: 0.15
	}
} as const satisfies Partial<Record<BrutalistParams['system'], BrutalistParams>>;
