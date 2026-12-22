/**
 * Slot 4 (`layer`) outer skin rule fragments. Every layer defines `Wall` around `InnerWall`, so
 * it composes on top of any typology, construction and detail without clobbering inner rules.
 */

import type { Piece, Rule, RuleMap } from '../../envelope/grammar-rules.ts';
import { band, box, floors, leaning, repeat, splitY } from './recipe-rule-parts.ts';

/** Single-skin facade: forwards `Wall` directly to `InnerWall`. */
export const none: RuleMap = { Wall: { use: 'InnerWall' } };

/** Perforated metal curtain with staggered cutouts, hovering above the open ground floor. */
export const screen: RuleMap = {
	...hovering('Curtain', 0.55, 'CurtainBand', [0.14, 0.12]),
	CurtainBand: staggered('CurtainPanel', ['CurtainPanel', 1.6], ['CurtainGap', 1.3]),
	CurtainPanel: { part: 'panel', material: 'screen' },
	CurtainRail: band('screenFrame', 0.08),
	CurtainGap: { part: 'void' },
	CurtainVoid: { part: 'void' }
};

/** Vertical louver veil whose spaced blades and mitred rails cast shadows onto the inner facade. */
export const veil: RuleMap = {
	...hovering('Veil', 0.45, 'VeilRow', [0.12, 0.12]),
	VeilRow: staggered('VeilVoid', ['VeilBlade', 0.08], ['VeilVoid', 0.28]),
	VeilBlade: box('screenFrame', 0.22),
	VeilRail: band('screenFrame', 0.12),
	VeilVoid: { part: 'void' }
};

/**
 * Continuous translucent folded glass membrane wrapping all corners around any inner facade.
 * Bands subdivide across curved sphere stations so lower folds never clip into the volume.
 */
export const folded: RuleMap = {
	Wall: {
		stack: [
			{ key: 'inner', use: 'InnerWall' },
			{ key: 'shell', use: 'FoldedOuterShell' }
		]
	},
	FoldedOuterShell: splitY(
		['FoldLower', '24%'],
		['FoldMid', '32%'],
		['FoldUpper', '28%'],
		['FoldCrown', '16%']
	),
	FoldLower: leaning('band', 'glassShell', 2.2, 0.85, 0.06),
	FoldMid: leaning('band', 'glassShell', 0.85, 1.05, 0.06),
	FoldUpper: leaning('band', 'glassShell', 1.05, 2.05, 0.06),
	FoldCrown: leaning('band', 'glassShell', 2.05, 1.8, 0.06)
};

/** Skin `offset` meters in front of the wall, open at the ground floor, railed on every other. */
function hovering(
	name: 'Curtain' | 'Veil',
	offset: number,
	field: string,
	[lower, upper]: readonly [number, number]
): RuleMap {
	const [wall, floor, rail, gap] = [`${name}Wall`, `${name}Floor`, `${name}Rail`, `${name}Void`];
	return {
		Wall: {
			stack: [
				{ key: 'inner', use: 'InnerWall' },
				{ key: name.toLowerCase(), offset, use: wall }
			]
		},
		[wall]: floors(floor, gap),
		[floor]: [
			{ when: { floor: 0 }, use: gap },
			{
				when: { span: { min: 0.6 }, tilt: { min: -60, max: 60 } },
				...splitY([rail, lower], [field, '1fr'], [rail, upper])
			},
			{ use: gap }
		]
	};
}

/** Row of evenly stretched pieces that shifts by half a cycle on odd floors. */
function staggered(margin: string, ...pieces: readonly Piece[]): Rule {
	return repeat('x', { fit: 'stretch', stagger: '50%', margin }, ...pieces);
}
