/** Named architectural studies of the systems that shape a whole body, and the maker of a study. */

import type { BrutalistParams, BrutalistSystem } from './brutalist-params.ts';

type Relief = Pick<BrutalistParams, 'bay' | 'order' | 'depth' | 'solid' | 'gradient'>;
type Massing = Pick<BrutalistParams, 'base' | 'crown' | 'cores' | 'cut'>;
type Surface = Pick<BrutalistParams, 'finish' | 'tone' | 'glow' | 'glass'>;
type Detail = Pick<BrutalistParams, 'pattern' | 'splay' | 'latitude' | 'azimuth'>;

/** Site, aperture pattern and reveal of a study that names no others. */
const PLAIN: Detail = { latitude: 52, azimuth: 0, pattern: 'auto', splay: 0 };

/** Complete designs by name: three of each of the first six systems, two of each stepped or cut one. */
export const BRUTALIST_STUDIES = {
	'coastal-bunker': study(
		'monolith',
		{ bay: 4.8, order: 2, depth: 2.2, solid: 0.84, gradient: -0.4 },
		{ base: 'battered', crown: 1.4, cores: 0, cut: 0 },
		{ finish: 'weathering', tone: 0.3, glow: 0.05, glass: 'opaque' }
	),
	'civic-archive': study(
		'monolith',
		{ bay: 5.4, order: 3, depth: 1.6, solid: 0.76, gradient: 0.5 },
		{ base: 'piers', crown: 2.6, cores: 2, cut: 0 },
		{ finish: 'aggregate', tone: 0.62, glow: 0.12, glass: 'opaque' }
	),
	'textile-block': study(
		'monolith',
		{ bay: 3.9, order: 1, depth: 1.1, solid: 0.66, gradient: 0 },
		{ base: 'arcade', crown: 1.8, cores: 1, cut: 1 },
		{ finish: 'weave', tone: 0.8, glow: 0.16, glass: 'mixed' }
	),
	'fluted-bank': study(
		'pleat',
		{ bay: 4.2, order: 4, depth: 1.3, solid: 0.7, gradient: 0.35 },
		{ base: 'piers', crown: 3, cores: 1, cut: 0 },
		{ finish: 'hammered', tone: 0.5, glow: 0.1, glass: 'mixed' }
	),
	'organ-tower': study(
		'pleat',
		{ bay: 3.6, order: 6, depth: 2.1, solid: 0.74, gradient: 1 },
		{ base: 'battered', crown: 5.6, cores: 2, cut: 0 },
		{ finish: 'board', tone: 0.28, glow: 0.08, glass: 'opaque' }
	),
	'pilgrim-hall': study(
		'pleat',
		{ bay: 6, order: 3, depth: 1.5, solid: 0.58, gradient: -0.3 },
		{ base: 'arcade', crown: 3.6, cores: 0, cut: 0 },
		{ finish: 'aggregate', tone: 0.72, glow: 0.22, glass: 'mixed' }
	),
	'shell-market': study(
		'hypar',
		{ bay: 9.6, order: 3, depth: 1, solid: 0.45, gradient: 0.2 },
		{ base: 'piers', crown: 2.4, cores: 0, cut: 0 },
		{ finish: 'smooth', tone: 0.55, glow: 0.2, glass: 'mixed' }
	),
	'saddle-institute': study(
		'hypar',
		{ bay: 7.2, order: 4, depth: 1.5, solid: 0.6, gradient: -0.25 },
		{ base: 'arcade', crown: 1.6, cores: 1, cut: 0 },
		{ finish: 'weathering', tone: 0.38, glow: 0.1, glass: 'opaque' }
	),
	'kite-pavilion': study(
		'hypar',
		{ bay: 6.6, order: 2, depth: 0.8, solid: 0.5, gradient: 0.5 },
		{ base: 'battered', crown: 2.2, cores: 0, cut: 0 },
		{ finish: 'weave', tone: 0.68, glow: 0.18, glass: 'mixed' }
	),
	'cloister-screen': study(
		'continua',
		{ bay: 4.8, order: 1, depth: 1.1, solid: 0.72, gradient: 0 },
		{ base: 'arcade', crown: 1.8, cores: 0, cut: 0 },
		{ finish: 'aggregate', tone: 0.75, glow: 0.18, glass: 'mixed' }
	),
	'coral-laboratory': study(
		'continua',
		{ bay: 6.9, order: 2, depth: 1.7, solid: 0.68, gradient: 0.6 },
		{ base: 'piers', crown: 3, cores: 2, cut: 0 },
		{ finish: 'weathering', tone: 0.42, glow: 0.14, glass: 'mixed' }
	),
	'lunar-embassy': study(
		'continua',
		{ bay: 7.8, order: 3, depth: 1.3, solid: 0.82, gradient: -0.3 },
		{ base: 'battered', crown: 2, cores: 1, cut: 0 },
		{ finish: 'smooth', tone: 0.08, glow: 0.06, glass: 'opaque' }
	),
	'terrace-housing': study(
		'overhang',
		{ bay: 6, order: 1, depth: 1.5, solid: 0.5, gradient: 0.6 },
		{ base: 'piers', crown: 2.4, cores: 1, cut: 1 },
		{ finish: 'board', tone: 0.7, glow: 0.24, glass: 'mixed' }
	),
	'inverted-townhall': study(
		'overhang',
		{ bay: 8.4, order: 2, depth: 1.8, solid: 0.64, gradient: 1 },
		{ base: 'arcade', crown: 4, cores: 2, cut: 0 },
		{ finish: 'aggregate', tone: 0.48, glow: 0.14, glass: 'opaque' }
	),
	'harbour-decks': study(
		'overhang',
		{ bay: 7.2, order: 1, depth: 1, solid: 0.56, gradient: 0.3 },
		{ base: 'battered', crown: 1.8, cores: 0, cut: 0 },
		{ finish: 'weathering', tone: 0.25, glow: 0.18, glass: 'mixed' }
	),
	'stress-library': study(
		'isostatic',
		{ bay: 6, order: 2, depth: 1.2, solid: 0.58, gradient: 0.7 },
		{ base: 'piers', crown: 2.4, cores: 1, cut: 0 },
		{ finish: 'smooth', tone: 0.3, glow: 0.22, glass: 'mixed' }
	),
	'ribbed-terminal': study(
		'isostatic',
		{ bay: 7.2, order: 3, depth: 1.6, solid: 0.5, gradient: 1 },
		{ base: 'arcade', crown: 3.6, cores: 0, cut: 0 },
		{ finish: 'hammered', tone: 0.52, glow: 0.16, glass: 'mixed' }
	),
	'basket-tower': study(
		'isostatic',
		{ bay: 4.8, order: 2, depth: 1, solid: 0.62, gradient: 0.4 },
		{ base: 'battered', crown: 2, cores: 2, cut: 0 },
		{ finish: 'weave', tone: 0.64, glow: 0.12, glass: 'opaque' }
	),
	'noon-ministry': study(
		'solar',
		{ bay: 4.8, order: 1, depth: 1.8, solid: 0.6, gradient: 0.8 },
		{ base: 'arcade', crown: 2.4, cores: 1, cut: 0 },
		{ finish: 'board', tone: 0.58, glow: 0.12, glass: 'mixed' },
		{ latitude: 38, azimuth: 30 }
	),
	'polar-institute': study(
		'solar',
		{ bay: 3.6, order: 1, depth: 1, solid: 0.7, gradient: -0.5 },
		{ base: 'battered', crown: 1.4, cores: 2, cut: 0 },
		{ finish: 'weathering', tone: 0.18, glow: 0.24, glass: 'opaque' },
		{ latitude: 60, azimuth: 315 }
	),
	'quarry-museum': study(
		'carved',
		{ bay: 7.2, order: 2, depth: 2.2, solid: 0.85, gradient: -0.2 },
		{ base: 'battered', crown: 3, cores: 0, cut: 3 },
		{ finish: 'hammered', tone: 0.5, glow: 0.06, glass: 'opaque' }
	),
	'split-courthouse': study(
		'carved',
		{ bay: 4.8, order: 4, depth: 1.2, solid: 0.7, gradient: 0.5 },
		{ base: 'piers', crown: 1.8, cores: 2, cut: 1 },
		{ finish: 'smooth', tone: 0.76, glow: 0.16, glass: 'mixed' }
	),
	'terraced-campus': study(
		'ziggurat',
		{ bay: 6, order: 1, depth: 1.6, solid: 0.5, gradient: 1 },
		{ base: 'arcade', crown: 1.4, cores: 1, cut: 0 },
		{ finish: 'board', tone: 0.68, glow: 0.2, glass: 'mixed' }
	),
	'inverted-granary': study(
		'ziggurat',
		{ bay: 4.2, order: 2, depth: 0.9, solid: 0.72, gradient: -0.8 },
		{ base: 'battered', crown: 2.6, cores: 0, cut: 0 },
		{ finish: 'weathering', tone: 0.32, glow: 0.08, glass: 'opaque' }
	),
	'capsule-hotel': study(
		'metabolist',
		{ bay: 3.2, order: 1, depth: 1.4, solid: 0.35, gradient: 0 },
		{ base: 'piers', crown: 3.2, cores: 2, cut: 2 },
		{ finish: 'smooth', tone: 0.22, glow: 0.28, glass: 'mixed' }
	),
	'plug-in-laboratory': study(
		'metabolist',
		{ bay: 4.8, order: 2, depth: 1, solid: 0.65, gradient: 0.4 },
		{ base: 'arcade', crown: 1.8, cores: 1, cut: 0 },
		{ finish: 'aggregate', tone: 0.6, glow: 0.14, glass: 'mixed' }
	)
};

/** Completes one design; `detail` names what differs from the plain site, pattern and reveal. */
export function study(
	system: BrutalistSystem,
	relief: Relief,
	massing: Massing,
	surface: Surface,
	detail: Partial<Detail> = {}
): BrutalistParams {
	return { system, ...relief, ...massing, ...PLAIN, ...detail, ...surface };
}
