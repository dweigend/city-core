/**
 * Slot 1 (`typology`) residential and industrial rule fragments (`residentialRules`,
 * `industrialRules`). Defines `InnerWall` and `BaseRow` so outer skins compose cleanly.
 */

import type { Rule, RuleMap } from '../../envelope/grammar-rules.ts';

/** Slope guard preventing pinched openings on near-horizontal roof or pole faces. */
export const SAFE_SLOPE = { tilt: { min: -55, max: 55 } } as const;

const baseFloorRule: readonly Rule[] = [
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
			['Cornice', 0.45]
		]
	},
	{ use: 'Row' }
];

const sharedGroundRules: readonly Rule[] = [
	{ when: { floor: 0, edgeRole: 'street', span: { min: 6 }, ...SAFE_SLOPE }, use: 'Shopfront' },
	{
		when: { floor: 0, edgeIndex: 0, smoothEdge: true, span: { min: 1.4 }, ...SAFE_SLOPE },
		use: 'CompactPortal'
	},
	{
		when: { floor: 0, edgeRole: 'street', smoothEdge: true, span: { min: 1.4 }, ...SAFE_SLOPE },
		use: 'ShopBay'
	}
];

/** Macro residential rules: datum floors, street shopfront/portal, and rich 1st floor. */
export const residentialRules: RuleMap = {
	InnerWall: {
		repeat: 'y',
		datum: true,
		index: 'floor',
		parts: [['Floor', { attr: 'floorHeight' }]],
		margin: 'Plinth'
	},
	Floor: baseFloorRule,
	Row: { use: 'BaseRow' },
	BaseRow: [
		...sharedGroundRules,
		{ when: { floor: 1 }, attrs: { ornament: 'rich' }, use: 'Bays' },
		{ use: 'Bays' }
	],
	Shopfront: {
		split: 'x',
		parts: [
			['Pier', 0.6],
			['Shop', '1fr'],
			['Pier', 0.5],
			['Portal', 2.2],
			['Pier', 0.5],
			['Shop', '1fr'],
			['Pier', 0.6]
		]
	},
	CompactPortal: {
		split: 'x',
		parts: [
			['Pier', '16%'],
			['Portal', '1fr'],
			['Pier', '16%']
		]
	},
	ShopBay: {
		split: 'x',
		parts: [
			['Pier', '14%'],
			['Shop', '1fr'],
			['Pier', '14%']
		]
	},
	Bays: { repeat: 'x', index: 'bay', parts: [['Bay', { param: 'bayWidth' }]] },
	Pier: { part: 'panel', material: 'wall' },
	Apron: { part: 'panel', material: 'wall' },
	Spandrel: { part: 'panel', material: 'wall' },
	Shop: {
		part: 'opening',
		material: 'glass',
		frameMaterial: 'frame',
		revealMaterial: 'base',
		frame: 0.12,
		sill: 0.4,
		reveal: 0.45
	},
	Portal: {
		part: 'opening',
		material: 'entry',
		frameMaterial: 'trim',
		revealMaterial: 'base',
		frame: 0.22,
		sill: 0,
		reveal: 0.6,
		depth: 0.08
	},
	Parapet: { part: 'band', material: 'trim', depth: 0.14 },
	Cornice: { part: 'band', material: 'trim', depth: 0.4 },
	Plinth: { part: 'band', material: 'base', depth: 0.12 },
	TopMargin: { part: 'band', material: 'trim', depth: 0.06 }
};

/** Macro industrial loft rules: wider street loading portal and clean warehouse bay rhythm. */
export const industrialRules: RuleMap = {
	...residentialRules,
	BaseRow: [...sharedGroundRules, { use: 'Bays' }],
	Shopfront: {
		split: 'x',
		parts: [
			['Pier', 0.5],
			['Shop', '1fr'],
			['Pier', 0.45],
			['Portal', 2.8],
			['Pier', 0.45],
			['Shop', '1fr'],
			['Pier', 0.5]
		]
	},
	Cornice: { part: 'band', material: 'trim', depth: 0.28 }
};
