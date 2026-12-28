/** Earth designs: porous claustra screens, battered rammed-earth walls and corbelled brick waves. */

import { designFor } from './design-for.ts';

const jaaliClaustra = designFor('jaali-claustra');
const rammedEarth = designFor('rammed-earth');
const brickWave = designFor('brick-wave');

/** The primary design of each system, then its catalog studies. */
export const EARTH_PRESETS = {
	/** G05 v01: even hit-and-miss bond. */
	'jaali-claustra': jaaliClaustra({
		pattern: 'waffle',
		field: 'up',
		bay: 4.8,
		depth: 0.7,
		solid: 0.62,
		activity: 0.45,
		greenery: 0.1,
		gradient: 0.2,
		crown: 'overhang',
		tone: 0.65
	}),
	/** G05 v04: diamond claustra that thins out upward. */
	'diamond-claustra': jaaliClaustra({
		pattern: 'diamond',
		field: 'up',
		bay: 6,
		depth: 0.8,
		solid: 0.6,
		activity: 0.4,
		greenery: 0,
		gradient: 0.4,
		crown: 'pitch',
		finish: 'terracotta',
		tone: 0.7
	}),
	/** G05 v09: ovoid eyes in a claustra field. */
	'ovoid-eyes': jaaliClaustra({
		pattern: 'ovoid',
		field: 'wave',
		bay: 6,
		depth: 0.9,
		solid: 0.58,
		activity: 0.5,
		greenery: 0.6,
		gradient: 0.2,
		crown: 'wave',
		finish: 'terracotta',
		tone: 0.6
	}),
	/** G06 v01: calm block with deep reveals. */
	'rammed-earth': rammedEarth({
		pattern: 'vertical',
		field: 'down',
		bay: 4.8,
		depth: 1,
		solid: 0.72,
		activity: 0.3,
		greenery: 0.1,
		gradient: 0.15,
		base: 'earthberm',
		crown: 'wave',
		tone: 0.6
	}),
	/** G06 v02: parabolic reveals in a battered wall. */
	'parabolic-reveals': rammedEarth({
		pattern: 'arch',
		field: 'down',
		bay: 5.6,
		depth: 1.2,
		solid: 0.72,
		activity: 0.35,
		greenery: 0.1,
		gradient: 0.25,
		crown: 'vault',
		finish: 'earth',
		tone: 0.65
	}),
	/** G06 v07: ovoid pores with nesting niches. */
	'ovoid-pores': rammedEarth({
		pattern: 'ovoid',
		field: 'wave',
		bay: 4.8,
		depth: 1.3,
		solid: 0.75,
		activity: 0.6,
		greenery: 0.4,
		gradient: 0.2,
		base: 'earthberm',
		crown: 'wave',
		finish: 'earth',
		tone: 0.55
	}),
	/** G19 v01: corbelled wave beside a deep planter waffle. */
	'brick-wave': brickWave({
		pattern: 'waffle',
		field: 'wave',
		bay: 5.6,
		depth: 1.3,
		solid: 0.6,
		activity: 0.5,
		greenery: 0.55,
		gradient: 0.3,
		base: 'plinth',
		crown: 'wave',
		finish: 'terracotta',
		tone: 0.55
	}),
	/** G19 v02: wave between braced bamboo frames and mesh balconies. */
	'brass-balcony-wave': brickWave({
		pattern: 'cross',
		field: 'sun',
		bay: 4.8,
		depth: 1.2,
		solid: 0.55,
		activity: 0.7,
		greenery: 0.35,
		gradient: 0.4,
		base: 'piloti',
		crown: 'canopy',
		finish: 'solarpunk',
		tone: 0.65
	}),
	/** G19 v03: planted shelves that dissolve a pale brick wall upward. */
	'planter-waffle-wave': brickWave({
		pattern: 'waffle',
		field: 'up',
		bay: 6.4,
		order: 2,
		depth: 1.6,
		solid: 0.7,
		activity: 0.35,
		greenery: 1,
		gradient: 0.6,
		base: 'earthberm',
		crown: 'park',
		finish: 'earth',
		tone: 0.7
	})
};
