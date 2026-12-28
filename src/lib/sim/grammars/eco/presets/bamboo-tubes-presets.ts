/** Timber designs of the bamboo tubes: stacked, woven cylindrical capsules. */

import { designFor } from './design-for.ts';

const bambooTubes = designFor('bamboo-tubes');

/** The primary design of the system, then its catalog studies. */
export const BAMBOO_TUBES_PRESETS = {
	/** G17 v01: forward and cross barrels in a checkerboard. */
	'bamboo-tubes': bambooTubes({
		pattern: 'ovoid',
		field: 'wave',
		bay: 4.2,
		depth: 1.5,
		solid: 0.5,
		activity: 0.5,
		greenery: 0.3,
		gradient: 0.2,
		base: 'piloti',
		crown: 'overhang',
		finish: 'timber',
		tone: 0.65
	}),
	/** G17 v02: clustered mouths that open toward the sun. */
	'clustered-barrels': bambooTubes({
		pattern: 'vertical',
		field: 'sun',
		bay: 3.6,
		depth: 1.9,
		solid: 0.42,
		activity: 0.7,
		greenery: 0.45,
		gradient: 0.5,
		base: 'terrace',
		crown: 'canopy',
		finish: 'solarpunk',
		tone: 0.6
	}),
	/** G17 v03: wide, closed barrels below a vault. */
	'woven-lookouts': bambooTubes({
		pattern: 'ovoid',
		field: 'up',
		bay: 6,
		depth: 1.2,
		solid: 0.68,
		activity: 0.3,
		greenery: 0.15,
		gradient: 0.4,
		base: 'plinth',
		crown: 'vault',
		tone: 0.7
	})
};
