/** Slot 2 (`construction`) rule fragments; steep or narrow faces stay solid panels. */

import type { RuleMap } from '../../envelope/grammar-rules.ts';
import {
	band,
	box,
	crowned,
	flanked,
	opening,
	splitY,
	topped,
	windowed
} from './recipe-rule-parts.ts';

/** Solid stone masonry with projecting sills and lintels. */
export const masonry: RuleMap = {
	Bay: windowed(flanked('Pier', { param: 'pier' }, 'Opening'), 'Pier'),
	Opening: splitY(
		['Apron', { param: 'apron' }],
		['Sill', 0.1],
		['Window', '1fr'],
		['Lintel', 0.3],
		['Spandrel', 0.25]
	),
	Window: { use: 'Glazing' },
	Glazing: opening('glass', 'frame', 'wall', { frame: 0.09, reveal: 0.26, depth: 0.03 }),
	Sill: box('trim', 0.14),
	Lintel: box('trim', 0.08)
};

/** Brick masonry with deeper reveals and soldier lintels. */
export const brick: RuleMap = {
	...masonry,
	Glazing: opening('glass', 'frame', 'wall', { frame: 0.07, reveal: 0.32, depth: 0.02 }),
	Sill: box('trim', 0.12),
	Lintel: box('trim', 0.12),
	Plinth: band('base', 0.14)
};

/** Timber frame with projecting vertical fins and floor bands. */
export const timber: RuleMap = {
	Floor: crowned(0.28, ['Cornice', 0.32], topped(['FloorBand', 0.22])),
	Bay: windowed(flanked('Fin', { param: 'pier' }, 'Opening'), 'Pier'),
	Opening: splitY(['Apron', { param: 'apron' }], ['Window', '1fr'], ['Spandrel', 0.2]),
	Window: { use: 'Glazing' },
	Glazing: opening('glass', 'frame', 'trim', { frame: 0.05, reveal: 0.14, depth: 0.02 }),
	Fin: box('trim', 0.34),
	FloorBand: band('trim', 0.16)
};

/** Raw concrete with deep brutalist recesses and projecting slab bands. */
export const concrete: RuleMap = {
	Floor: crowned(0.3, ['Cornice', 0.28], topped(['FloorBand', 0.24])),
	Bay: windowed(flanked('Pier', { param: 'pier' }, 'Opening'), 'Pier'),
	Opening: splitY(['Apron', { param: 'apron' }], ['Window', '1fr'], ['Spandrel', 0.18]),
	Window: { use: 'Glazing' },
	Glazing: opening('glass', 'frame', 'wall', { frame: 0.07, reveal: 0.38, depth: 0.04 }),
	FloorBand: band('trim', 0.22),
	Plinth: band('base', 0.08)
};
