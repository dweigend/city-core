/** Ground floor of the solar gallery: inclined steel struts and one elevated entry deck with steps. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { EcoTier } from '../core/eco-layout.ts';
import { buildMember, buildPier } from '../core/eco-member.ts';
import type { Section } from '../core/eco-surface.ts';
import type { EcoBase } from '../eco-params.ts';
import { type GalleryFrame, STEEL } from './solar-gallery-frame.ts';

/** Lowest ground floor that struts can span, in meters. */
const MIN_HALL = 2.4;
/** Height of the entry deck and its projection, just beyond the base below it. */
const ENTRY: Readonly<Record<EcoBase, readonly [height: number, reach: number]>> = {
	plinth: [0.95, 1.7],
	piloti: [0.45, 1.6],
	terrace: [1.42, 3],
	earthberm: [1.58, 3.3]
};
/** Rise and run of an entry step, and half width of the flight. */
const RISER = 0.18;
const TREAD = 0.29;
const FLIGHT = 0.9;

/** Builds struts below every post of a ground tier, and the entry on its sunniest wall. */
export function buildGalleryGround(frame: GalleryFrame): void {
	const { tier } = frame;
	if (!tier.isGround || tier.facadeY0 < MIN_HALL) return;
	buildStruts(frame);
	if (frame.wall === sunniest(tier, frame)) buildEntry(frame);
}

/**
 * V-shaped pairs that lean out from one foot to the gallery edge; corners keep their inner strut. A
 * piloti hall brings pairs of its own, so single struts prop the edge there.
 */
function buildStruts({ context, tier, wall, opaque, borders, front, post }: GalleryFrame): void {
	const isPaired = context.lod === 0 && context.params.base !== 'piloti';
	const spread = Math.min(0.9, (borders[1] - borders[0]) * 0.18);
	const heads = borders.flatMap((foot) =>
		(isPaired ? [-spread, spread] : [0]).map((side) => ({ foot, x: foot + side }))
	);
	const isInside = (x: number) => wall.facets > 1 || (x >= 0 && x <= wall.width);
	opaque.paint(0.55, STEEL, 0.88);
	for (const { foot, x } of heads.filter((head) => isInside(head.x))) {
		buildMember(opaque, {
			path: [
				[foot, 0, 0.12],
				[x, tier.facadeY0 - 0.12, front - post]
			],
			radius: post * 1.5,
			sides: context.lod === 0 ? 5 : 3,
			role: MaterialRole.metal
		});
	}
}

/** Raised deck with a straight flight down to the ground, in front of the middle bay. */
function buildEntry({ context, tier, wall, opaque, bays }: GalleryFrame): void {
	const [height, projection] = ENTRY[context.params.base];
	const reach = Math.min(projection, tier.outReach);
	const own = bays.filter(({ isOwned }) => isOwned);
	const { x, width } = own[Math.floor(own.length / 2)] ?? bays[0];
	const half = Math.min(width * 0.48, wall.width / 2);
	const { metal, timber } = MaterialRole;
	opaque.paint(0.55, STEEL, 0.95);
	opaque.sweep([metal, metal, timber, null], [x - half, x + half], () => [
		[-0.02, height - 0.2],
		[reach, height - 0.2],
		[reach, height],
		[-0.02, height]
	]);
	for (const side of [-1, 1]) {
		const leg = { x: x + side * half * 0.9, half: 0.06, y: [0, height - 0.1] as const };
		buildPier(opaque, { ...leg, z: [reach - 0.3, reach - 0.18], role: metal });
	}
	const count = context.lod === 0 ? Math.max(1, Math.round(height / RISER) - 1) : 1;
	const steps = Array.from({ length: count }, (_, i): Section => {
		const [z, y] = [reach + (count - i) * TREAD, (height * (i + 1)) / (count + 1)];
		return [
			[z, (height * i) / (count + 1)],
			[z, y]
		];
	}).flat();
	opaque.paint(0.45, 0.1, 0.92);
	const flight: Section = [
		[reach - 0.05, 0],
		...steps,
		[reach - 0.05, (height * count) / (count + 1)]
	];
	opaque.sweep(MaterialRole.trim, [x - FLIGHT, x + FLIGHT], () => flight);
}

function sunniest(tier: EcoTier, { wall }: GalleryFrame): GalleryFrame['wall'] | undefined {
	const best = Math.max(...tier.dressed.map(({ sunDot }) => sunDot));
	const host = tier.dressed.find(({ sunDot }) => sunDot > best - 1e-6);
	return host?.edgeIndex === wall.edgeIndex ? wall : undefined;
}
