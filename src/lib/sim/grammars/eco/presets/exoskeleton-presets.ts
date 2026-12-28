/** Exoskeleton designs: bolted diagrids with pods and sky forests, and pleated diagrids. */

import { designFor } from './design-for.ts';

const diagridExo = designFor('diagrid-exo');
const pleatedDiagrid = designFor('pleated-diagrid');

/** The primary design of each system, then its catalog studies. */
export const EXOSKELETON_PRESETS = {
	/** G15 v02: two-storey diagrid under a greenhouse. */
	'diagrid-exo': diagridExo({
		pattern: 'diamond',
		field: 'sun',
		bay: 6,
		order: 2,
		depth: 1.6,
		solid: 0.42,
		activity: 0.65,
		greenery: 0.5,
		gradient: 0.1,
		base: 'piloti',
		crown: 'greenhouse',
		tone: 0.55
	}),
	/** G15 v03: three-storey diagrid full of pods and trees. */
	'sky-forest-diagrid': diagridExo({
		pattern: 'triangle',
		field: 'up',
		bay: 8,
		order: 3,
		depth: 2,
		solid: 0.4,
		activity: 0.9,
		greenery: 1,
		gradient: 0.3,
		base: 'terrace',
		crown: 'park',
		finish: 'solarpunk',
		tone: 0.5
	}),
	/** G15 v04: storey-high crosses with exterior stairs. */
	'twin-stair-diagrid': diagridExo({
		pattern: 'cross',
		field: 'east',
		bay: 4.8,
		depth: 1.4,
		solid: 0.45,
		activity: 0.45,
		greenery: 0.4,
		gradient: 0.4,
		base: 'piloti',
		crown: 'greenhouse',
		finish: 'timber',
		tone: 0.6
	}),
	/** G16 v01: timber pleats with perforated prisms. */
	'pleated-diagrid': pleatedDiagrid({
		pattern: 'waffle',
		field: 'up',
		bay: 4.8,
		depth: 1.5,
		solid: 0.5,
		activity: 0.55,
		greenery: 0.35,
		gradient: 0.2,
		base: 'piloti',
		crown: 'overhang',
		finish: 'timber',
		tone: 0.6
	}),
	/** G16 v02: white pleats with glazed wintergardens. */
	'wintergarden-pleats': pleatedDiagrid({
		pattern: 'triangle',
		field: 'sun',
		bay: 5.6,
		depth: 1.7,
		solid: 0.36,
		activity: 0.4,
		greenery: 0.5,
		gradient: 0.3,
		base: 'plinth',
		crown: 'greenhouse',
		tone: 0.35
	}),
	/** G16 v03: fine, deep terracotta pleats that open to the east. */
	'jaali-pleats': pleatedDiagrid({
		pattern: 'waffle',
		field: 'east',
		bay: 3.8,
		depth: 2.1,
		solid: 0.62,
		activity: 0.75,
		greenery: 0.2,
		gradient: 0.6,
		base: 'terrace',
		crown: 'pitch',
		finish: 'terracotta',
		tone: 0.6
	})
};
