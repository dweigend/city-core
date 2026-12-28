/** Terrace designs: undulating planters, co-habitation walls, cable trellises and clay chalices. */

import { designFor } from './design-for.ts';

const waveTerrace = designFor('wave-terrace');
const cohabitation = designFor('cohabitation');
const cableTrellis = designFor('cable-trellis');
const chaliceTerrace = designFor('chalice-terrace');

/** The primary design of each system, then its catalog studies. */
export const TERRACE_PRESETS = {
	/** G07 v01: calm long wave. */
	'wave-terrace': waveTerrace({
		pattern: 'vertical',
		field: 'wave',
		bay: 6,
		depth: 1.5,
		solid: 0.4,
		activity: 0.4,
		greenery: 0.5,
		gradient: 0.1,
		base: 'terrace',
		crown: 'park',
		tone: 0.5
	}),
	/** G07 v05: sky-loggias over three storeys. */
	'tree-loggias': waveTerrace({
		pattern: 'diamond',
		field: 'wave',
		bay: 6,
		order: 3,
		depth: 1.6,
		solid: 0.38,
		activity: 0.6,
		greenery: 0.7,
		gradient: 0,
		base: 'piloti',
		crown: 'park',
		finish: 'solarpunk',
		tone: 0.5
	}),
	/** G07 v09: lush hanging garden in opposite phase. */
	'hanging-garden': waveTerrace({
		pattern: 'diamond',
		field: 'down',
		bay: 7.6,
		order: 2,
		depth: 1.8,
		solid: 0.35,
		activity: 0.75,
		greenery: 1,
		gradient: 0.2,
		base: 'terrace',
		crown: 'park',
		finish: 'solarpunk',
		tone: 0.45
	}),
	/** G08 v01: balanced pores for plants and animals. */
	cohabitation: cohabitation({
		pattern: 'voronoi',
		field: 'up',
		bay: 6,
		depth: 1,
		solid: 0.55,
		activity: 0.5,
		greenery: 0.6,
		gradient: 0.1,
		crown: 'overhang',
		tone: 0.55
	}),
	/** G08 v08: ovoid nesting cavities. */
	'fauna-wall': cohabitation({
		pattern: 'ovoid',
		field: 'down',
		bay: 6,
		depth: 0.9,
		solid: 0.65,
		activity: 0.9,
		greenery: 0.5,
		gradient: 0.1,
		base: 'earthberm',
		crown: 'park',
		finish: 'terracotta',
		tone: 0.55
	}),
	/** G08 v10: fine and coarse pores in one reef. */
	'double-scale-reef': cohabitation({
		pattern: 'voronoi',
		field: 'wave',
		bay: 7.6,
		depth: 1.3,
		solid: 0.5,
		activity: 0.65,
		greenery: 0.85,
		gradient: 0.5,
		crown: 'vault',
		finish: 'earth',
		tone: 0.45
	}),
	/** G09 v01: vertical cables per storey. */
	'cable-trellis': cableTrellis({
		pattern: 'vertical',
		field: 'up',
		bay: 4.8,
		depth: 1.2,
		solid: 0.4,
		activity: 0.4,
		greenery: 0.68,
		gradient: 0.2,
		crown: 'canopy',
		tone: 0.5
	}),
	/** G09 v02: diamond net over two storeys with sails. */
	'diamond-trellis': cableTrellis({
		pattern: 'diamond',
		field: 'east',
		bay: 6,
		order: 2,
		depth: 1.4,
		solid: 0.4,
		activity: 0.7,
		greenery: 0.9,
		gradient: 0.5,
		base: 'terrace',
		crown: 'park',
		finish: 'solarpunk',
		tone: 0.5
	}),
	/** G09 v09: crossing cables, densest at the ground. */
	'crossed-cable-garden': cableTrellis({
		pattern: 'cross',
		field: 'down',
		bay: 6,
		order: 2,
		depth: 1.3,
		solid: 0.42,
		activity: 0.1,
		greenery: 1,
		gradient: 0.6,
		base: 'terrace',
		crown: 'greenhouse',
		finish: 'solarpunk',
		tone: 0.45
	}),
	/** G18 v01: staggered clay chalices with planted bowls. */
	'chalice-terrace': chaliceTerrace({
		pattern: 'arch',
		field: 'up',
		bay: 6,
		depth: 1.7,
		solid: 0.5,
		activity: 0.4,
		greenery: 0.7,
		gradient: 0.2,
		base: 'terrace',
		crown: 'park',
		finish: 'terracotta',
		tone: 0.6
	}),
	/** G18 v02: chalices interwoven with a colony of bio-bubbles. */
	'symbiotic-chalices': chaliceTerrace({
		pattern: 'voronoi',
		field: 'wave',
		bay: 6,
		order: 2,
		depth: 1.8,
		solid: 0.48,
		activity: 0.75,
		greenery: 0.8,
		gradient: 0.3,
		base: 'piloti',
		crown: 'greenhouse',
		finish: 'solarpunk',
		tone: 0.6,
		glow: 0.2
	}),
	/** G18 v03: funnels over three storeys. */
	'mega-funnels': chaliceTerrace({
		pattern: 'arch',
		field: 'down',
		bay: 7.6,
		order: 3,
		depth: 2.2,
		solid: 0.55,
		activity: 0.55,
		greenery: 0.9,
		gradient: 0.4,
		base: 'earthberm',
		crown: 'wave',
		finish: 'earth',
		tone: 0.5
	})
};
