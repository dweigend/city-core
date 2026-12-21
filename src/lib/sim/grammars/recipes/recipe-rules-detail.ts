/**
 * Slot 3 (`detail`) orthogonal rule fragments: `plain`, `classic`, `factory`, `shading`,
 * and `adaptive-reuse`. Each composes cleanly on top of any typology and construction skin.
 */

import type { RuleMap } from '../../envelope/grammar-rules.ts';
import { WINDOW_GUARD } from './recipe-rules-construction.ts';

/** Clean unsplit glazing detail (keeps the active construction's base `Window`). */
export const plainDetailRules: RuleMap = {};

/** Classical window detail: upper transom and deeper lintel on rich floors. */
export const classicWindowDetailRules: RuleMap = {
	Window: [
		{
			when: { attrs: { ornament: 'rich' }, ...WINDOW_GUARD },
			split: 'y',
			parts: [
				['Glazing', '1fr'],
				['Glazing', '28%']
			]
		},
		{
			when: { height: { min: 1.5 }, ...WINDOW_GUARD },
			split: 'y',
			parts: [
				['Glazing', '1fr'],
				['Glazing', '22%']
			]
		},
		{ use: 'Glazing' }
	],
	Lintel: [
		{ when: { attrs: { ornament: 'rich' } }, part: 'box', material: 'trim', depth: 0.18 },
		{ part: 'box', material: 'trim', depth: 0.08 }
	]
};

/** Industrial steel-sash detail: split vertical mullions with upper transom bars. */
export const factoryGridDetailRules: RuleMap = {
	Window: [
		{
			when: WINDOW_GUARD,
			split: 'x',
			parts: [
				['Pane', '1fr'],
				['Mullion', 0.07],
				['Pane', '1fr']
			]
		},
		{ use: 'Glazing' }
	],
	Pane: {
		split: 'y',
		parts: [
			['Glazing', '1fr'],
			['Glazing', '32%']
		]
	},
	Mullion: { part: 'box', material: 'frame', depth: 0.04 },
	Glazing: {
		part: 'opening',
		material: 'glass',
		frameMaterial: 'frame',
		revealMaterial: 'wall',
		frame: 0.05,
		reveal: 0.28,
		depth: 0.01
	}
};

/** Orientation-aware sun shading: south-facing horizontal brise-soleil louvers. */
export const briseSoleilDetailRules: RuleMap = {
	Window: [
		{
			when: { orientation: 'south', ...WINDOW_GUARD },
			split: 'y',
			parts: [
				['Glazing', '1fr'],
				['Louvers', 0.72]
			]
		},
		{ use: 'Glazing' }
	],
	Louvers: {
		repeat: 'y',
		fit: 'stretch',
		parts: [
			['Slat', 0.07],
			['Gap', 0.11]
		]
	},
	Gap: { part: 'opening', material: 'glass', revealMaterial: 'trim', frame: 0, reveal: 0.14 },
	Slat: { part: 'box', material: 'trim', depth: 0.55 }
};

/** Adaptive-reuse intervention: preserves `BaseRow` below floor 2 + timber addition above. */
export const adaptiveReuseDetailRules: RuleMap = {
	...classicWindowDetailRules,
	Floor: [
		{
			when: { floorFromTop: 0, isTerrace: true },
			split: 'y',
			parts: [
				['Row', '1fr'],
				['Parapet', 0.35]
			]
		},
		{
			when: { floorFromTop: 0 },
			split: 'y',
			parts: [
				['Row', '1fr'],
				['ReuseCornice', 0.3]
			]
		},
		{
			when: { floor: 1 },
			split: 'y',
			parts: [
				['Row', '1fr'],
				['Belt', 0.35]
			]
		},
		{ use: 'Row' }
	],
	Row: [{ when: { floor: { min: 2 } }, use: 'TimberBays' }, { use: 'BaseRow' }],
	TimberBays: { repeat: 'x', index: 'bay', parts: [['TimberBay', 3.4]] },
	TimberBay: [
		{
			when: WINDOW_GUARD,
			split: 'x',
			parts: [
				['TimberFin', 0.18],
				['TimberOpening', '1fr'],
				['TimberFin', 0.18]
			]
		},
		{ use: 'TimberSkin' }
	],
	TimberOpening: {
		split: 'y',
		parts: [
			['TimberSkin', 0.45],
			['TimberGlazing', '1fr'],
			['TimberSkin', 0.3]
		]
	},
	TimberGlazing: {
		part: 'opening',
		material: 'glass',
		frameMaterial: 'frame',
		revealMaterial: 'timber',
		frame: 0.06,
		reveal: 0.1,
		depth: 0.1
	},
	TimberFin: { part: 'box', material: 'timber', depth: 0.32 },
	TimberSkin: { part: 'box', material: 'timber', depth: 0.1 },
	Belt: { part: 'band', material: 'trim', depth: 0.24 },
	ReuseCornice: { part: 'band', material: 'timber', depth: 0.3 }
};
