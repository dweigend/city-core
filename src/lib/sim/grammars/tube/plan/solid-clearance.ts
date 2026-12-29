/** Overlap tests between capsules and boxes; XZ is world space and y is tier-local. */

import type { Vec2, Vec3 } from '../../../ports.ts';
import { clamp } from '../../facade/storey-bays.ts';
import { clipLine, type Slab } from '../core/slab-clip.ts';
import type { BoxSpec, TubeWall } from '../core/tube-types.ts';
import { dot, minus } from '../core/vector-math.ts';
import { fromTier, toPlan } from '../core/wall-frame.ts';

/** Straight pipe segment with round ends. */
export interface Capsule {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly radius: number;
}

/** Box in the frame of a wall. */
export interface PlacedBox {
	readonly wall: TubeWall;
	readonly box: BoxSpec;
}

/** Overlaps below this depth count as touching, in meters. */
const CONTACT = 1e-3;

/** Shortest distance between two segments (Ericson, Real-Time Collision Detection, 5.1.9). */
export function segmentDistance(first: Capsule, second: Capsule): number {
	const [d1, d2] = [minus(first.to, first.from), minus(second.to, second.from)];
	const gap = minus(first.from, second.from);
	const [a, e, f] = [dot(d1, d1), dot(d2, d2), dot(d2, gap)];
	const [c, b] = [dot(d1, gap), dot(d1, d2)];
	const denominator = a * e - b * b;
	const start = denominator > 1e-9 ? clamp((b * f - c * e) / denominator, 0, 1) : 0;
	const t = e > 1e-9 ? clamp((b * start + f) / e, 0, 1) : 0;
	const s = a > 1e-9 ? clamp((b * t - c) / a, 0, 1) : 0;
	return Math.hypot(...gap.map((value, i) => value + d1[i] * s - d2[i] * t));
}

/** Whether a capsule enters a box that is grown by the radius of the capsule. */
export function entersBox({ from, to, radius }: Capsule, { wall, box }: PlacedBox): boolean {
	const [start, end] = [fromTier(wall, from), fromTier(wall, to)];
	const low = [box.x0, box.y0, box.z0];
	const high = [box.x1, box.y1, box.z1];
	const slabs = start.map((at, i): Slab => {
		return [at, end[i] - at, low[i] - radius, high[i] + radius];
	});
	const [near, far] = clipLine(slabs, 1);
	return near < far;
}

/** Whether two upright boxes overlap. */
export function boxesOverlap(first: PlacedBox, second: PlacedBox): boolean {
	const [a, b] = [first.box, second.box];
	if (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) < CONTACT) return false;
	const rings = [footprintOf(first), footprintOf(second)];
	const axes = [first, second].flatMap(({ wall: { scope } }) => [scope.u, scope.w]);
	return axes.every(([x, , z]) => {
		const spans = rings.map((ring) => ring.map(([px, pz]) => px * x + pz * z));
		const low = Math.max(...spans.map((span) => Math.min(...span)));
		const high = Math.min(...spans.map((span) => Math.max(...span)));
		return high - low > CONTACT;
	});
}

/** World XZ corners of a box. */
export function footprintOf({ wall, box: { x0, x1, z0, z1 } }: PlacedBox): Vec2[] {
	const corners: Vec2[] = [
		[x0, z0],
		[x1, z0],
		[x1, z1],
		[x0, z1]
	];
	return corners.map((corner) => toPlan(wall, corner));
}
