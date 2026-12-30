/** Grows mosses: carpets along damp joints and clusters of cushions on open masonry. */

import { rng } from '../../../seeded-random.ts';
import type { MossSite, PioneerFounder, PioneerSpot } from './pioneer-types.ts';
import type { MasonryLine, WallMicrosites } from './wall-microsites.ts';

const NICHE = { minMoisture: 0.35, maxLight: 0.72 } as const;
/** Distance in meters over which a founder slips into the next joint. */
const JOINT_REACH = 0.14;
const MIN_RADIUS = 0.045;
/** Most extra pads around one founder. */
const MAX_CLUSTER = 3;
/** Length of joint that one founder covers and stray of its pads across the joint, in meters. */
const CARPET = { span: 0.8, stray: 0.06 } as const;

type MossShape = Pick<MossSite, 'radiusU' | 'radiusV' | 'height'>;

/** Settles one wall. */
export function growMosses(
	microsites: WallMicrosites,
	founders: readonly PioneerFounder[]
): MossSite[] {
	return founders.flatMap((founder) => {
		const joint = microsites.nearestJoint(founder.u, founder.v);
		const isJoint = joint.distance < JOINT_REACH;
		const { u, v } = isJoint ? joint : founder;
		if (!microsites.isClear(u, v, MIN_RADIUS, MIN_RADIUS)) return [];
		const settled = { ...founder, u, v };
		return isJoint
			? growCarpet(microsites, settled, joint.kind)
			: growCushions(microsites, settled);
	});
}

/** Overlapping pads of different size merge into one irregular carpet. */
function growCarpet(
	microsites: WallMicrosites,
	founder: PioneerFounder,
	joint: MasonryLine['kind']
): MossSite[] {
	const random = rng(founder.seed, 'carpet');
	const { u, v, vigor } = founder;
	const count = 2 + Math.floor(MAX_CLUSTER * vigor * random());
	return Array.from({ length: count }, (_, i) => {
		const shift = i === 0 ? 0 : (random() - 0.5) * CARPET.span;
		const stray = i === 0 ? 0 : (random() - 0.5) * CARPET.stray;
		const along = 0.09 + 0.17 * vigor * random();
		const across = 0.045 + 0.07 * vigor * random();
		const [du, dv, radiusU, radiusV] =
			joint === 'bed' ? [shift, stray, along, across] : [stray, shift, across, along];
		const spot = i === 0 ? founder : microsites.shelteredSpotAt(u + du, v + dv);
		if (i > 0 && !isHabitat(spot)) return [];
		return settle(microsites, founder, spot, random(), { radiusU, radiusV, height: across * 0.8 });
	}).flat();
}

function growCushions(microsites: WallMicrosites, founder: PioneerFounder): MossSite[] {
	const random = rng(founder.seed, 'cushions');
	const { u, v, vigor } = founder;
	const count = 1 + Math.floor(MAX_CLUSTER * vigor * random());
	return Array.from({ length: count }, (_, i) => {
		const angle = random() * Math.PI * 2;
		const reach = i === 0 ? 0 : 0.12 + 0.14 * random();
		const radiusU = (i === 0 ? 0.1 : 0.055) + 0.1 * vigor * random();
		const radiusV = radiusU * (0.85 + 0.3 * random());
		const spot =
			i === 0
				? founder
				: microsites.shelteredSpotAt(u + Math.cos(angle) * reach, v + Math.sin(angle) * reach);
		if (i > 0 && !isHabitat(spot)) return [];
		const shape = { radiusU, radiusV, height: radiusU * 0.72 };
		return settle(microsites, founder, spot, random(), shape);
	}).flat();
}

/** A pad that would reach a window or wall edge stays small. */
function settle(
	microsites: WallMicrosites,
	{ vigor, birth }: PioneerFounder,
	{ u, v, moisture, light }: PioneerSpot,
	phase: number,
	shape: MossShape
): MossSite[] {
	const compact = {
		...shape,
		radiusU: Math.min(shape.radiusU, 2 * MIN_RADIUS),
		radiusV: Math.min(shape.radiusV, 2 * MIN_RADIUS)
	};
	const fitting = [shape, compact].find(({ radiusU, radiusV }) =>
		microsites.isClear(u, v, radiusU, radiusV)
	);
	if (!fitting) return [];
	return [{ wall: microsites.wall, u, v, moisture, light, vigor, birth, phase, ...fitting }];
}

function isHabitat({ moisture, light }: PioneerSpot): boolean {
	return moisture > NICHE.minMoisture && light < NICHE.maxLight;
}
