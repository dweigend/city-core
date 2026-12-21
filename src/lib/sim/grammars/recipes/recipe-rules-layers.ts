/**
 * Slot 4 (`layer`) outer skin rule fragments: `none`, `screen`, `veil`, and `folded`.
 * Every layer defines `Wall` wrapping `InnerWall` so it composes cleanly on top of any
 * typology, construction, detail, and palette without clobbering inner rules.
 */

import type { RuleMap } from '../../envelope/grammar-rules.ts';

/** Single-skin facade: forwards `Wall` directly to `InnerWall`. */
export const singleSkinLayerRules: RuleMap = {
	Wall: { use: 'InnerWall' }
};

/**
 * Suspended perforated metal curtain (`offset: 0.55 m`) hovering above the open ground floor.
 * Uses `margin: 'CurtainVoid'` and staggers cutouts on odd floors and narrow smooth facets.
 */
export const screenLayerRules: RuleMap = {
	Wall: {
		stack: [
			{ key: 'inner', use: 'InnerWall' },
			{ key: 'curtain', offset: 0.55, use: 'CurtainWall' }
		]
	},
	CurtainWall: {
		repeat: 'y',
		datum: true,
		index: 'floor',
		parts: [['CurtainFloor', { attr: 'floorHeight' }]],
		margin: 'CurtainVoid'
	},
	CurtainFloor: [
		{ when: { floor: 0 }, use: 'CurtainVoid' },
		{
			when: { span: { min: 0.6 }, tilt: { min: -60, max: 60 } },
			split: 'y',
			parts: [
				['CurtainRail', 0.14],
				['CurtainBand', '1fr'],
				['CurtainRail', 0.12]
			]
		},
		{ use: 'CurtainVoid' }
	],
	CurtainBand: {
		repeat: 'x',
		fit: 'stretch',
		stagger: '50%',
		margin: 'CurtainPanel',
		parts: [
			['CurtainPanel', 1.6],
			['CurtainGap', 1.3]
		]
	},
	CurtainPanel: { part: 'panel', material: 'screen' },
	CurtainRail: { part: 'band', material: 'screenFrame', depth: 0.08 },
	CurtainGap: { part: 'void' },
	CurtainVoid: { part: 'void' }
};

/**
 * Suspended 3D vertical louver veil (`offset: 0.45 m`) hovering above the ground floor.
 * Spaced vertical blades and mitred rails cast rhythmic shadows onto any inner facade behind.
 */
export const veilLayerRules: RuleMap = {
	Wall: {
		stack: [
			{ key: 'inner', use: 'InnerWall' },
			{ key: 'veil', offset: 0.45, use: 'VeilWall' }
		]
	},
	VeilWall: {
		repeat: 'y',
		datum: true,
		index: 'floor',
		parts: [['VeilFloor', { attr: 'floorHeight' }]],
		margin: 'VeilVoid'
	},
	VeilFloor: [
		{ when: { floor: 0 }, use: 'VeilVoid' },
		{
			when: { span: { min: 0.6 }, tilt: { min: -60, max: 60 } },
			split: 'y',
			parts: [
				['VeilRail', 0.12],
				['VeilRow', '1fr'],
				['VeilRail', 0.12]
			]
		},
		{ use: 'VeilVoid' }
	],
	VeilRow: {
		repeat: 'x',
		fit: 'stretch',
		stagger: '50%',
		margin: 'VeilVoid',
		parts: [
			['VeilBlade', 0.08],
			['VeilVoid', 0.28]
		]
	},
	VeilBlade: { part: 'box', material: 'screenFrame', depth: 0.22 },
	VeilRail: { part: 'band', material: 'screenFrame', depth: 0.12 },
	VeilVoid: { part: 'void' }
};

/**
 * Continuous translucent folded glass outer membrane wrapping all corners around any inner facade.
 * Band segments subdivide across curved sphere stations so lower folds never clip into the volume.
 */
export const foldedLayerRules: RuleMap = {
	Wall: {
		stack: [
			{ key: 'inner', use: 'InnerWall' },
			{ key: 'shell', use: 'FoldedOuterShell' }
		]
	},
	FoldedOuterShell: {
		split: 'y',
		parts: [
			['FoldLower', '24%'],
			['FoldMid', '32%'],
			['FoldUpper', '28%'],
			['FoldCrown', '16%']
		]
	},
	FoldLower: { part: 'band', material: 'glassShell', offset: 2.2, topOffset: 0.85, depth: 0.06 },
	FoldMid: { part: 'band', material: 'glassShell', offset: 0.85, topOffset: 1.05, depth: 0.06 },
	FoldUpper: { part: 'band', material: 'glassShell', offset: 1.05, topOffset: 2.05, depth: 0.06 },
	FoldCrown: { part: 'band', material: 'glassShell', offset: 2.05, topOffset: 1.8, depth: 0.06 }
};
