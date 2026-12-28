/** Timber designs: bundled bamboo arches, hyperboloid lattices, tree columns and bifold screens. */

import { designFor } from './design-for.ts';

const bambooArch = designFor('bamboo-arch');
const hyperboloid = designFor('hyperboloid');
const treeColumn = designFor('tree-column');
const bifoldScreen = designFor('bifold-screen');

/** The primary design of each system, then its catalog studies. */
export const TIMBER_PRESETS = {
	/** G01 v01: storey arches in a calm bay rhythm. */
	'bamboo-arch': bambooArch({
		pattern: 'arch',
		field: 'up',
		bay: 4.8,
		depth: 1,
		solid: 0.5,
		activity: 0.45,
		greenery: 0.3,
		gradient: 0.1,
		crown: 'vault',
		tone: 0.6
	}),
	/** G01 v02: wide parabolas over two storeys. */
	'double-parabola': bambooArch({
		pattern: 'arch',
		field: 'up',
		bay: 8,
		order: 2,
		depth: 1.3,
		solid: 0.48,
		activity: 0.7,
		greenery: 0.3,
		gradient: 0.15,
		crown: 'vault',
		finish: 'timber',
		tone: 0.65
	}),
	/** G01 v03: catenaries over three storeys. */
	'triple-catenary': bambooArch({
		pattern: 'ovoid',
		field: 'sun',
		bay: 6,
		order: 3,
		depth: 1.2,
		solid: 0.5,
		activity: 0.6,
		greenery: 0.4,
		gradient: 0.2,
		base: 'piloti',
		crown: 'wave',
		finish: 'timber',
		tone: 0.55
	}),
	/** G02 v01: one mantle with a calm waist. */
	hyperboloid: hyperboloid({
		pattern: 'diamond',
		field: 'up',
		bay: 6,
		order: 2,
		depth: 0.9,
		solid: 0.42,
		activity: 0.4,
		greenery: 0.1,
		gradient: 0.1,
		crown: 'wave',
		tone: 0.55
	}),
	/** G02 v03: paired shells over the full height. */
	'twin-hyperboloids': hyperboloid({
		pattern: 'diamond',
		field: 'sun',
		bay: 9,
		order: 4,
		depth: 1.4,
		solid: 0.45,
		activity: 0.55,
		greenery: 0.2,
		gradient: 0,
		base: 'piloti',
		crown: 'canopy',
		finish: 'timber',
		tone: 0.6
	}),
	/** G02 v10: stacked chalices under a vault. */
	'six-chalices': hyperboloid({
		pattern: 'cross',
		field: 'up',
		bay: 6,
		order: 2,
		depth: 1.3,
		solid: 0.4,
		activity: 0.7,
		greenery: 0.35,
		gradient: 0.45,
		crown: 'vault',
		finish: 'timber',
		tone: 0.5
	}),
	/** G03 v01: one forked Y per storey. */
	'tree-column': treeColumn({
		pattern: 'vertical',
		field: 'up',
		bay: 4.8,
		depth: 1,
		solid: 0.45,
		activity: 0.35,
		greenery: 0.2,
		gradient: 0,
		base: 'piloti',
		crown: 'pitch',
		tone: 0.6
	}),
	/** G03 v02: great trees over three storeys. */
	'two-great-trees': treeColumn({
		pattern: 'vertical',
		field: 'up',
		bay: 9,
		order: 3,
		depth: 1.4,
		solid: 0.4,
		activity: 0.8,
		greenery: 0.3,
		gradient: 0.1,
		crown: 'canopy',
		finish: 'timber',
		tone: 0.65
	}),
	/** G03 v10: a planted grove of crossing trees. */
	'green-grove': treeColumn({
		pattern: 'cross',
		field: 'wave',
		bay: 6,
		order: 3,
		depth: 1.3,
		solid: 0.35,
		activity: 0.55,
		greenery: 1,
		gradient: 0.2,
		crown: 'park',
		finish: 'solarpunk',
		tone: 0.5
	}),
	/** G04 v02: slatted shutters, half folded. */
	'bifold-screen': bifoldScreen({
		pattern: 'vertical',
		field: 'sun',
		bay: 4.8,
		depth: 0.8,
		solid: 0.5,
		activity: 0.5,
		greenery: 0.3,
		gradient: 0.25,
		crown: 'overhang',
		tone: 0.6
	}),
	/** G04 v05: fold angles run as a diagonal wave. */
	'diagonal-bifold-wave': bifoldScreen({
		pattern: 'diamond',
		field: 'wave',
		bay: 4.8,
		depth: 0.9,
		solid: 0.52,
		activity: 0.45,
		greenery: 0.2,
		gradient: 0.8,
		crown: 'wave',
		finish: 'timber',
		tone: 0.55
	}),
	/** G04 v10: open arcade behind an AAB rhythm. */
	'arcade-bifold': bifoldScreen({
		pattern: 'waffle',
		field: 'down',
		bay: 4,
		depth: 1.4,
		solid: 0.4,
		activity: 0.65,
		greenery: 0.8,
		gradient: 0.5,
		base: 'piloti',
		crown: 'wave',
		finish: 'timber',
		tone: 0.5
	})
};
