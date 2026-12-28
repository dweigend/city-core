/** Named architectural studies of the systems that perforate, cast or fold the skin of a plain body. */

import { study } from './brutalist-studies.ts';

/** Complete designs by name: two of each skin system and three that raise convex hoods. */
export const BRUTALIST_SKIN_STUDIES = {
	'honeycomb-library': study(
		'cobogo',
		{ bay: 4.2, order: 1, depth: 1, solid: 0.5, gradient: 0 },
		{ base: 'piers', crown: 2.2, cores: 1, cut: 1 },
		{ finish: 'smooth', tone: 0.62, glow: 0.2, glass: 'mixed' },
		{ pattern: 'hexagon', splay: 0.6 }
	),
	'composition-house': study(
		'cobogo',
		{ bay: 4.8, order: 1, depth: 2.4, solid: 0.38, gradient: 0.2 },
		{ base: 'arcade', crown: 1.6, cores: 0, cut: 1 },
		{ finish: 'board', tone: 0.48, glow: 0.16, glass: 'mixed' },
		{ pattern: 'mondrian', splay: 1.1 }
	),
	'hooded-ministry': study(
		'cobogo',
		{ bay: 5.6, order: 1, depth: 2, solid: 0.38, gradient: 0 },
		{ base: 'piers', crown: 1.8, cores: 1, cut: 1 },
		{ finish: 'smooth', tone: 0.44, glow: 0.18, glass: 'mixed' },
		{ pattern: 'hexagon', splay: -1 }
	),
	'pillow-conservatory': study(
		'fabric',
		{ bay: 4.8, order: 2, depth: 0.9, solid: 0.6, gradient: 0.3 },
		{ base: 'arcade', crown: 2.6, cores: 1, cut: 0 },
		{ finish: 'smooth', tone: 0.7, glow: 0.22, glass: 'mixed' }
	),
	'quilted-depot': study(
		'fabric',
		{ bay: 3.2, order: 1, depth: 0.5, solid: 0.8, gradient: -0.4 },
		{ base: 'battered', crown: 1.4, cores: 0, cut: 0 },
		{ finish: 'weave', tone: 0.12, glow: 0.06, glass: 'opaque' }
	),
	'broadcast-house': study(
		'acoustic',
		{ bay: 5.6, order: 3, depth: 1.6, solid: 0.55, gradient: 0.6 },
		{ base: 'piers', crown: 3.4, cores: 2, cut: 0 },
		{ finish: 'hammered', tone: 0.34, glow: 0.14, glass: 'mixed' },
		{ pattern: 'root' }
	),
	'recital-hall': study(
		'acoustic',
		{ bay: 6.8, order: 4, depth: 2, solid: 0.7, gradient: -0.5 },
		{ base: 'arcade', crown: 2, cores: 1, cut: 0 },
		{ finish: 'board', tone: 0.78, glow: 0.08, glass: 'opaque' }
	),
	'folded-chapel': study(
		'origami',
		{ bay: 5.4, order: 2, depth: 1.4, solid: 0.7, gradient: -0.8 },
		{ base: 'battered', crown: 3, cores: 0, cut: 0 },
		{ finish: 'smooth', tone: 0.85, glow: 0.1, glass: 'opaque' }
	),
	'crease-tower': study(
		'origami',
		{ bay: 3.2, order: 1, depth: 0.7, solid: 0.5, gradient: 1 },
		{ base: 'arcade', crown: 2.4, cores: 2, cut: 0 },
		{ finish: 'hammered', tone: 0.2, glow: 0.2, glass: 'mixed' }
	),
	'penrose-observatory': study(
		'quasicrystal',
		{ bay: 4, order: 1, depth: 1.3, solid: 0.5, gradient: 0 },
		{ base: 'piers', crown: 2.8, cores: 1, cut: 0 },
		{ finish: 'smooth', tone: 0.16, glow: 0.12, glass: 'mixed' },
		{ splay: 0.7 }
	),
	'prismatic-observatory': study(
		'quasicrystal',
		{ bay: 4.4, order: 1, depth: 2.2, solid: 0.42, gradient: 0 },
		{ base: 'battered', crown: 2, cores: 0, cut: 0 },
		{ finish: 'smooth', tone: 0.24, glow: 0.14, glass: 'mixed' },
		{ splay: -1 }
	),
	'octagonal-mint': study(
		'quasicrystal',
		{ bay: 3.6, order: 1, depth: 0.7, solid: 0.66, gradient: 0 },
		{ base: 'arcade', crown: 1.6, cores: 2, cut: 0 },
		{ finish: 'aggregate', tone: 0.66, glow: 0.08, glass: 'opaque' },
		{ pattern: 'octagonal' }
	),
	'crystal-exchange': study(
		'foam',
		{ bay: 4.4, order: 1, depth: 1.1, solid: 0.48, gradient: 0 },
		{ base: 'arcade', crown: 2.2, cores: 1, cut: 0 },
		{ finish: 'weathering', tone: 0.4, glow: 0.18, glass: 'mixed' },
		{ pattern: 'a15', splay: 0.5 }
	),
	'crystal-consulate': study(
		'foam',
		{ bay: 4.8, order: 1, depth: 2, solid: 0.46, gradient: 0.2 },
		{ base: 'piers', crown: 1.6, cores: 1, cut: 0 },
		{ finish: 'aggregate', tone: 0.58, glow: 0.12, glass: 'opaque' },
		{ splay: -0.8 }
	),
	'pumice-baths': study(
		'foam',
		{ bay: 5.2, order: 1, depth: 1.5, solid: 0.68, gradient: -0.7 },
		{ base: 'battered', crown: 1.4, cores: 0, cut: 0 },
		{ finish: 'aggregate', tone: 0.74, glow: 0.1, glass: 'opaque' },
		{ splay: 1 }
	),
	'bone-archive': study(
		'trabecular',
		{ bay: 4.6, order: 1, depth: 1.2, solid: 0.68, gradient: -0.5 },
		{ base: 'battered', crown: 1.6, cores: 2, cut: 0 },
		{ finish: 'weathering', tone: 0.54, glow: 0.08, glass: 'opaque' },
		{ splay: 0.45 }
	),
	'marrow-clinic': study(
		'trabecular',
		{ bay: 3.6, order: 1, depth: 0.6, solid: 0.5, gradient: 0.8 },
		{ base: 'arcade', crown: 2.4, cores: 1, cut: 0 },
		{ finish: 'smooth', tone: 0.9, glow: 0.24, glass: 'mixed' },
		{ splay: 0.8 }
	)
};
