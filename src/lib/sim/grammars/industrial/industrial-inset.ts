/** Limits inward mitres at reflex corners and protects slab rings from inversion. */

import {
	isSelfIntersectingRing,
	mitreOffset,
	ringMeanRadius,
	ringSignedArea2
} from '../../envelope/ring-mitre.ts';
import type { Vec2 } from '../../ports.ts';
import { edgeWidth } from './industrial-topology.ts';

const CORNER_SHARE = 0.2;

/** Offsets one corner, limiting the travel of reflex mitres on short neighboring edges. */
export function insetCorner(ring: readonly Vec2[], corner: number, depth: number): Vec2 {
	const prev = (corner + ring.length - 1) % ring.length;
	const before = ring[prev];
	const point = ring[corner];
	const after = ring[(corner + 1) % ring.length];
	const turn =
		(point[0] - before[0]) * (after[1] - point[1]) - (point[1] - before[1]) * (after[0] - point[0]);
	const limit = CORNER_SHARE * Math.min(edgeWidth(ring, prev), edgeWidth(ring, corner));
	return mitreOffset(ring, corner, -Math.min(depth, turn > 0 ? limit : depth));
}

/** Insets a slab footprint; retains the source section if the inset pinches through itself. */
export function insetSlab(ring: readonly Vec2[], depth: number): readonly Vec2[] {
	const inset = Math.min(depth, ringMeanRadius(ring) * CORNER_SHARE);
	const inner = ring.map((_, corner) => insetCorner(ring, corner, inset));
	if (ringSignedArea2(inner) >= 0 || isSelfIntersectingRing(inner)) return ring;
	const forward = inner.every((point, i) => {
		const next = (i + 1) % ring.length;
		return (
			(inner[next][0] - point[0]) * (ring[next][0] - ring[i][0]) +
				(inner[next][1] - point[1]) * (ring[next][1] - ring[i][1]) >
			0
		);
	});
	return forward ? inner : ring;
}
