/**
 * Slot 1 (`typology`) gallery rule fragment: protruding colored hollow tubes, lilac blocks,
 * yellow roof canopy and sloped orange chute interleaved with active `Bay` windows.
 */

import type { PartRule, PickRule, RuleMap } from '../../envelope/grammar-rules.ts';
import * as parts from './recipe-rule-parts.ts';
import { residential } from './recipe-rules-typology.ts';

const { band, flanked, ground, leaning, opening, repeat, splitX, splitY, windowed } = parts;

/** Gallery typology extending `residential` with sculptural protruding elements. */
export const gallery: RuleMap = {
	...residential,
	BaseRow: [
		...ground('GalleryGroundStreet', 'GalleryCompactGround'),
		{ when: { floor: 0, ...parts.SAFE_SLOPE }, use: 'GalleryGroundSide' },
		{ use: 'Bays' }
	],
	GalleryGroundStreet: splitX(
		['Pier', '1fr'],
		['GalleryDoor', 1.6],
		['Pier', 1.2],
		['GalleryChuteBay', 2.4],
		['Pier', '1fr']
	),
	GalleryCompactGround: flanked('Pier', '15%', 'GalleryDoor'),
	GalleryChuteBay: splitY(['GalleryChute', '78%'], ['Pier', '1fr']),
	GalleryGroundSide: repeat('x', { fit: 'stretch', index: 'bay' }, ['GalleryGroundBay', 3.6]),
	GalleryGroundBay: windowed(pickPerBay({ Bay: 2, Pier: 2, GallerySageBay: 1 }), 'Pier'),
	Bays: repeat('x', { fit: 'stretch', index: 'bay', stagger: '50%', margin: 'Pier' }, [
		'GalleryBay',
		{ param: 'bayWidth' }
	]),
	GalleryBay: windowed(
		pickPerBay({
			Bay: 3,
			GalleryBlueTubeBay: 2,
			GallerySageBay: 2,
			GalleryLilacBay: 1.5,
			Pier: 1.5
		}),
		'Pier'
	),
	GalleryBlueTubeBay: flanked('Pier', '14%', 'GalleryBlueSlot'),
	GalleryBlueSlot: splitY(['Pier', '16%'], ['GalleryBlueTube', '1fr'], ['Pier', '12%']),
	GallerySageBay: flanked('Pier', '16%', 'GallerySageSlot'),
	GallerySageSlot: splitY(['Pier', '14%'], ['GallerySageTube', '1fr'], ['Pier', '16%']),
	GalleryLilacBay: splitY(['Pier', '12%'], ['GalleryLilacBlock', '1fr'], ['Pier', '8%']),
	Cornice: band('accentYellow', 0.42),
	Plinth: band('base', 0.08),
	GalleryDoor: opening('shadowCore', 'wall', 'shadowCore', { frame: 0.08, sill: 0, reveal: 0.65 }),
	GalleryBlueTube: tube('accentBlue', 0.45, 2.05),
	GallerySageTube: tube('accentSage', 0.4, 1.75),
	GalleryLilacBlock: parts.box('accentLilac', 1.9),
	GalleryChute: leaning('box', 'accentOrange', 1.95, 0.15, 0.35)
};

/** Weighted choice of one label per bay. */
function pickPerBay(weights: Readonly<Record<string, number>>): PickRule {
	return { pick: Object.entries(weights), vary: 'bay' };
}

/** Hollow tube with a dark core that projects `depth` meters. */
function tube(material: string, reveal: number, depth: number): PartRule {
	return opening('shadowCore', material, material, { frame: 0.2, reveal, depth });
}
