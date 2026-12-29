/** Exposed trusses over framed and filled buildings. */

import { roofField } from '../core/roof-field.ts';
import type { Point, TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { toTier } from '../core/wall-frame.ts';
import { LOWER_CHORD } from '../kit/truss-kit.ts';
import { ramp, rollOf } from './part-ranks.ts';
import type { SpaceReservations } from './space-reservations.ts';
import type { TubeAxes } from './tube-axes.ts';

/** Truss across the roof between two ends at roof height. */
export interface RoofTrussPlan {
	readonly key: string;
	readonly wall: TubeWall;
	readonly from: Point;
	readonly to: Point;
	/** Height of the upper chord. */
	readonly y1: number;
	readonly radius: number;
}

/** Free strip between trusses and the walls in meters. */
const MARGIN = 0.35;

/** Plans one truss per bay; each one gives way to plant and ducts. */
export function planTrusses(
	tier: TubeTier,
	{ frame, infill, crown, bay, tubeScale }: TubeAxes,
	reservations: SpaceReservations
): RoofTrussPlan[] {
	const share = ramp(frame * infill, 0.2, 0.5);
	const field = roofField(tier, MARGIN);
	if (!field || share === 0) return [];
	const { wall, x0, x1, z0, z1 } = field;
	const count = Math.max(1, Math.round((x1 - x0) / bay));
	const radius = 0.12 * tubeScale;
	const y0 = tier.height;
	const y1 = y0 + mix(0.7, 1.3, crown);
	const trusses = Array.from({ length: count + 1 }, (_, i): RoofTrussPlan => {
		const x = x0 + ((x1 - x0) * i) / count;
		return { key: `truss/${i}`, wall, from: [x, y0, z0], to: [x, y0, z1], y1, radius };
	});
	return trusses.filter(({ key, from: [x] }) => {
		if (rollOf(tier, 'truss', key) >= share) return false;
		const capsules = [y0 + LOWER_CHORD, y1].map((y) => ({
			from: toTier(wall, [x, y, z0]),
			to: toTier(wall, [x, y, z1]),
			radius
		}));
		return reservations.claim({ group: 'truss', capsules });
	});
}
