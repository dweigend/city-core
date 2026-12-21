/**
 * Slot 2 (`construction`) orthogonal rule fragments: `masonry`, `brick`, `timber`, and `concrete`.
 * Includes `span` and `tilt` guards so steep pyramid tips and sphere polar caps emit solid panels.
 */

import type { RuleMap } from '../../envelope/grammar-rules.ts';

/** Minimum horizontal span and slope guard shared across opening-bearing rules. */
export const WINDOW_GUARD = { span: { min: 0.9 }, tilt: { min: -55, max: 55 } } as const;

/** Solid stone masonry construction skin with projecting sills and lintels. */
export const masonryConstructionRules: RuleMap = {
	Bay: [
		{
			when: WINDOW_GUARD,
			split: 'x',
			parts: [
				['Pier', { param: 'pier' }],
				['Opening', '1fr'],
				['Pier', { param: 'pier' }]
			]
		},
		{ use: 'Pier' }
	],
	Opening: {
		split: 'y',
		parts: [
			['Apron', { param: 'apron' }],
			['Sill', 0.1],
			['Window', '1fr'],
			['Lintel', 0.3],
			['Spandrel', 0.25]
		]
	},
	Window: { use: 'Glazing' },
	Glazing: {
		part: 'opening',
		material: 'glass',
		frameMaterial: 'frame',
		revealMaterial: 'wall',
		frame: 0.09,
		reveal: 0.26,
		depth: 0.03
	},
	Sill: { part: 'box', material: 'trim', depth: 0.14 },
	Lintel: { part: 'box', material: 'trim', depth: 0.08 }
};

/** Brick masonry construction skin with deeper reveals and soldier lintels. */
export const brickConstructionRules: RuleMap = {
	...masonryConstructionRules,
	Glazing: {
		part: 'opening',
		material: 'glass',
		frameMaterial: 'frame',
		revealMaterial: 'wall',
		frame: 0.07,
		reveal: 0.32,
		depth: 0.02
	},
	Sill: { part: 'box', material: 'trim', depth: 0.12 },
	Lintel: { part: 'box', material: 'trim', depth: 0.12 },
	Plinth: { part: 'band', material: 'base', depth: 0.14 }
};

/** Timber frame construction skin with projecting vertical fins and floor bands. */
export const timberConstructionRules: RuleMap = {
	Floor: [
		{
			when: { floorFromTop: 0, isTerrace: true },
			split: 'y',
			parts: [
				['Row', '1fr'],
				['Parapet', 0.28]
			]
		},
		{
			when: { floorFromTop: 0 },
			split: 'y',
			parts: [
				['Row', '1fr'],
				['Cornice', 0.32]
			]
		},
		{
			split: 'y',
			parts: [
				['Row', '1fr'],
				['FloorBand', 0.22]
			]
		}
	],
	Bay: [
		{
			when: WINDOW_GUARD,
			split: 'x',
			parts: [
				['Fin', { param: 'pier' }],
				['Opening', '1fr'],
				['Fin', { param: 'pier' }]
			]
		},
		{ use: 'Pier' }
	],
	Opening: {
		split: 'y',
		parts: [
			['Apron', { param: 'apron' }],
			['Window', '1fr'],
			['Spandrel', 0.2]
		]
	},
	Window: { use: 'Glazing' },
	Glazing: {
		part: 'opening',
		material: 'glass',
		frameMaterial: 'frame',
		revealMaterial: 'trim',
		frame: 0.05,
		reveal: 0.14,
		depth: 0.02
	},
	Fin: { part: 'box', material: 'trim', depth: 0.34 },
	FloorBand: { part: 'band', material: 'trim', depth: 0.16 }
};

/** Raw concrete construction skin with deep brutalist recesses and projecting slab bands. */
export const concreteConstructionRules: RuleMap = {
	Floor: [
		{
			when: { floorFromTop: 0, isTerrace: true },
			split: 'y',
			parts: [
				['Row', '1fr'],
				['Parapet', 0.3]
			]
		},
		{
			when: { floorFromTop: 0 },
			split: 'y',
			parts: [
				['Row', '1fr'],
				['Cornice', 0.28]
			]
		},
		{
			split: 'y',
			parts: [
				['Row', '1fr'],
				['FloorBand', 0.24]
			]
		}
	],
	Bay: [
		{
			when: WINDOW_GUARD,
			split: 'x',
			parts: [
				['Pier', { param: 'pier' }],
				['Opening', '1fr'],
				['Pier', { param: 'pier' }]
			]
		},
		{ use: 'Pier' }
	],
	Opening: {
		split: 'y',
		parts: [
			['Apron', { param: 'apron' }],
			['Window', '1fr'],
			['Spandrel', 0.18]
		]
	},
	Window: { use: 'Glazing' },
	Glazing: {
		part: 'opening',
		material: 'glass',
		frameMaterial: 'frame',
		revealMaterial: 'wall',
		frame: 0.07,
		reveal: 0.38,
		depth: 0.04
	},
	FloorBand: { part: 'band', material: 'trim', depth: 0.22 },
	Plinth: { part: 'band', material: 'base', depth: 0.08 }
};
