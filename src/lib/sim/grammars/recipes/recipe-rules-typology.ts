/** Slot 1 (`typology`) rule fragments; `InnerWall` and `BaseRow` let outer skins compose. */

import type { Rule, RuleMap } from '../../envelope/grammar-rules.ts';
import * as parts from './recipe-rule-parts.ts';

const { band, flanked, ground, opening, repeat, SAFE_SLOPE, splitX } = parts;

const groundRules: readonly Rule[] = [
	...ground('Shopfront', 'CompactPortal'),
	{
		when: { floor: 0, edgeRole: 'street', smoothEdge: true, span: { min: 1.4 }, ...SAFE_SLOPE },
		use: 'ShopBay'
	}
];

/** Residential: datum floors, street shopfront or portal, and a rich first floor. */
export const residential: RuleMap = {
	InnerWall: parts.floors('Floor', 'Plinth'),
	Floor: parts.crowned(0.35, ['Cornice', 0.45], { use: 'Row' }),
	Row: { use: 'BaseRow' },
	BaseRow: [
		...groundRules,
		{ when: { floor: 1 }, attrs: { ornament: 'rich' }, use: 'Bays' },
		{ use: 'Bays' }
	],
	Shopfront: shopfront(0.6, 0.5, 2.2),
	CompactPortal: flanked('Pier', '16%', 'Portal'),
	ShopBay: flanked('Pier', '14%', 'Shop'),
	Bays: repeat('x', { index: 'bay' }, ['Bay', { param: 'bayWidth' }]),
	Pier: { part: 'panel', material: 'wall' },
	Apron: { part: 'panel', material: 'wall' },
	Spandrel: { part: 'panel', material: 'wall' },
	Shop: opening('glass', 'frame', 'base', { frame: 0.12, sill: 0.4, reveal: 0.45 }),
	Portal: opening('entry', 'trim', 'base', { frame: 0.22, sill: 0, reveal: 0.6, depth: 0.08 }),
	Parapet: band('trim', 0.14),
	Cornice: band('trim', 0.4),
	Plinth: band('base', 0.12),
	TopMargin: band('trim', 0.06)
};

/** Industrial loft: wider street loading portal and a plain warehouse bay rhythm. */
export const industrial: RuleMap = {
	...residential,
	BaseRow: [...groundRules, { use: 'Bays' }],
	Shopfront: shopfront(0.5, 0.45, 2.8),
	Cornice: band('trim', 0.28)
};

/** Two shops around a central portal, with pier widths in meters. */
function shopfront(outer: number, inner: number, portal: number): Rule {
	return splitX(
		['Pier', outer],
		['Shop', '1fr'],
		['Pier', inner],
		['Portal', portal],
		['Pier', inner],
		['Shop', '1fr'],
		['Pier', outer]
	);
}
