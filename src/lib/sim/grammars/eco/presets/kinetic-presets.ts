/** Kinetic designs: folding irises, auxetic skins and cellular shells. */

import { designFor } from './design-for.ts';

const kineticIris = designFor('kinetic-iris');
const auxeticSkin = designFor('auxetic-skin');
const cellularShell = designFor('cellular-shell');

/** The primary design of each system, then its catalog studies. */
export const KINETIC_PRESETS = {
	/** G12 v01: hexagonal irises that follow the sun. */
	'kinetic-iris': kineticIris({
		pattern: 'hex',
		field: 'sun',
		bay: 4.8,
		depth: 0.7,
		solid: 0.45,
		activity: 0.5,
		greenery: 0.1,
		gradient: 0.4,
		crown: 'overhang',
		tone: 0.5
	}),
	/** G12 v02: triangular irises opening upward. */
	'triangle-iris': kineticIris({
		pattern: 'triangle',
		field: 'up',
		bay: 5.6,
		depth: 0.9,
		solid: 0.42,
		activity: 0.5,
		greenery: 0.1,
		gradient: 0.8,
		base: 'piloti',
		crown: 'canopy',
		finish: 'solarpunk',
		tone: 0.4
	}),
	/** G12 v05: small irises opening to the west. */
	'fine-hex-iris': kineticIris({
		pattern: 'hex',
		field: 'west',
		bay: 3.4,
		depth: 0.5,
		solid: 0.5,
		activity: 0.45,
		greenery: 0.2,
		gradient: 0.8,
		crown: 'vault',
		finish: 'terracotta',
		tone: 0.55
	}),
	/** G13 v01: rotating squares. */
	'auxetic-skin': auxeticSkin({
		pattern: 'waffle',
		field: 'up',
		bay: 4.8,
		depth: 0.6,
		solid: 0.5,
		activity: 0.5,
		greenery: 0.1,
		gradient: 0.4,
		crown: 'overhang',
		tone: 0.5
	}),
	/** G13 v02: stars that open toward the sun. */
	'auxetic-stars': auxeticSkin({
		pattern: 'cross',
		field: 'sun',
		bay: 6,
		depth: 0.8,
		solid: 0.45,
		activity: 0.5,
		greenery: 0.1,
		gradient: 0.9,
		crown: 'wave',
		finish: 'terracotta',
		tone: 0.55
	}),
	/** G13 v03: re-entrant honeycomb opening to the east. */
	'auxetic-honeycomb': auxeticSkin({
		pattern: 'hex',
		field: 'east',
		bay: 4.8,
		depth: 0.7,
		solid: 0.48,
		activity: 0.5,
		greenery: 0.2,
		gradient: 0.8,
		base: 'piloti',
		crown: 'canopy',
		finish: 'solarpunk',
		tone: 0.45
	}),
	/** G14 v01: deep hexagonal cells. */
	'cellular-shell': cellularShell({
		pattern: 'hex',
		field: 'up',
		bay: 4.8,
		depth: 1,
		solid: 0.5,
		activity: 0.5,
		greenery: 0.1,
		gradient: 0.3,
		crown: 'overhang',
		tone: 0.5
	}),
	/** G14 v02: irregular cells, closing upward. */
	'voronoi-relief': cellularShell({
		pattern: 'voronoi',
		field: 'up',
		bay: 6,
		depth: 1.2,
		solid: 0.42,
		activity: 0.75,
		greenery: 0.2,
		gradient: -0.5,
		base: 'earthberm',
		crown: 'vault',
		finish: 'earth',
		tone: 0.5
	}),
	/** G14 v04: orthogonal waffle opening to the west. */
	'waffle-relief': cellularShell({
		pattern: 'waffle',
		field: 'west',
		bay: 4.8,
		depth: 1.1,
		solid: 0.4,
		activity: 0.8,
		greenery: 0.2,
		gradient: 0.5,
		base: 'piloti',
		crown: 'greenhouse',
		finish: 'terracotta',
		tone: 0.55
	})
};
