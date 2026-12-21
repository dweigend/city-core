/**
 * Slot 1 (`typology`) gallery rule fragment: protruding colored hollow tubes, lilac blocks,
 * yellow roof canopy, and sloped orange chute interleaved with active `Bay` windows.
 */

import type { RuleMap } from '../../envelope/grammar-rules.ts';
import { residentialRules, SAFE_SLOPE } from './recipe-rules-typology.ts';

/** Gallery typology rules extending `residentialRules` with sculptural protruding elements. */
export const galleryRules: RuleMap = {
	...residentialRules,
	BaseRow: [
		{
			when: { floor: 0, edgeRole: 'street', span: { min: 6 }, ...SAFE_SLOPE },
			use: 'GalleryGroundStreet'
		},
		{
			when: { floor: 0, edgeIndex: 0, smoothEdge: true, span: { min: 1.4 }, ...SAFE_SLOPE },
			use: 'GalleryCompactGround'
		},
		{ when: { floor: 0, ...SAFE_SLOPE }, use: 'GalleryGroundSide' },
		{ use: 'Bays' }
	],
	GalleryGroundStreet: {
		split: 'x',
		parts: [
			['Pier', '1fr'],
			['GalleryDoor', 1.6],
			['Pier', 1.2],
			['GalleryChuteBay', 2.4],
			['Pier', '1fr']
		]
	},
	GalleryCompactGround: {
		split: 'x',
		parts: [
			['Pier', '15%'],
			['GalleryDoor', '1fr'],
			['Pier', '15%']
		]
	},
	GalleryChuteBay: {
		split: 'y',
		parts: [
			['GalleryChute', '78%'],
			['Pier', '1fr']
		]
	},
	GalleryGroundSide: {
		repeat: 'x',
		fit: 'stretch',
		index: 'bay',
		parts: [['GalleryGroundBay', 3.6]]
	},
	GalleryGroundBay: [
		{
			when: { span: { min: 0.9 }, ...SAFE_SLOPE },
			pick: [
				['Bay', 2],
				['Pier', 2],
				['GallerySageBay', 1]
			],
			vary: 'bay'
		},
		{ use: 'Pier' }
	],
	Bays: {
		repeat: 'x',
		fit: 'stretch',
		index: 'bay',
		stagger: '50%',
		margin: 'Pier',
		parts: [['GalleryBay', { param: 'bayWidth' }]]
	},
	GalleryBay: [
		{
			when: { span: { min: 0.9 }, ...SAFE_SLOPE },
			pick: [
				['Bay', 3],
				['GalleryBlueTubeBay', 2],
				['GallerySageBay', 2],
				['GalleryLilacBay', 1.5],
				['Pier', 1.5]
			],
			vary: 'bay'
		},
		{ use: 'Pier' }
	],
	GalleryBlueTubeBay: {
		split: 'x',
		parts: [
			['Pier', '14%'],
			['GalleryBlueSlot', '1fr'],
			['Pier', '14%']
		]
	},
	GalleryBlueSlot: {
		split: 'y',
		parts: [
			['Pier', '16%'],
			['GalleryBlueTube', '1fr'],
			['Pier', '12%']
		]
	},
	GallerySageBay: {
		split: 'x',
		parts: [
			['Pier', '16%'],
			['GallerySageSlot', '1fr'],
			['Pier', '16%']
		]
	},
	GallerySageSlot: {
		split: 'y',
		parts: [
			['Pier', '14%'],
			['GallerySageTube', '1fr'],
			['Pier', '16%']
		]
	},
	GalleryLilacBay: {
		split: 'y',
		parts: [
			['Pier', '12%'],
			['GalleryLilacBlock', '1fr'],
			['Pier', '8%']
		]
	},
	Cornice: { part: 'band', material: 'accentYellow', depth: 0.42 },
	Plinth: { part: 'band', material: 'base', depth: 0.08 },
	GalleryDoor: {
		part: 'opening',
		material: 'shadowCore',
		frameMaterial: 'wall',
		revealMaterial: 'shadowCore',
		frame: 0.08,
		sill: 0,
		reveal: 0.65
	},
	GalleryBlueTube: {
		part: 'opening',
		material: 'shadowCore',
		frameMaterial: 'accentBlue',
		revealMaterial: 'accentBlue',
		frame: 0.2,
		reveal: 0.45,
		depth: 2.05
	},
	GallerySageTube: {
		part: 'opening',
		material: 'shadowCore',
		frameMaterial: 'accentSage',
		revealMaterial: 'accentSage',
		frame: 0.2,
		reveal: 0.4,
		depth: 1.75
	},
	GalleryLilacBlock: { part: 'box', material: 'accentLilac', depth: 1.9 },
	GalleryChute: {
		part: 'box',
		material: 'accentOrange',
		offset: 1.95,
		topOffset: 0.15,
		depth: 0.35
	}
};
