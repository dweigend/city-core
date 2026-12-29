/**
 * Loft of tapered and curved tiers. Plans live on an upright reference prism; the stations sampled
 * here let `loft-map.ts` carry them onto the real profile.
 */

import type { TierVolume } from '../../../envelope/envelope-volume.ts';
import { edgeNormal, ringMeanRadius } from '../../../envelope/ring-mitre.ts';
import {
	type ProfileStation,
	sampleProfileRing,
	tierProfile,
	widestProfileRing
} from '../../../envelope/volume-profile.ts';
import type { Vec2 } from '../../../ports.ts';
import { mix } from './vector-math.ts';

/** Ring of the profile with the horizontal step per meter of offset at every corner. */
export interface LoftStation {
	/** Tier-local height in meters. */
	readonly y: number;
	readonly ring: readonly Vec2[];
	readonly mitres: readonly Vec2[];
	/** Horizontal meters per meter of distance from each wall. */
	readonly stretch: readonly number[];
}

/** Tapered or curved tier; below its foot and above its head, everything continues upright. */
export interface TierLoft {
	readonly stations: readonly LoftStation[];
	/** Widest ring, on which the tier is planned. */
	readonly reference: readonly Vec2[];
	/** Heights between which the facade follows the profile, tier-local in meters. */
	readonly foot: number;
	readonly head: number;
	/** Rings above the head, tier-local. */
	readonly tip: readonly ProfileStation[];
	/** Highest floor that external circulation reaches in meters. */
	readonly served: number;
	/** Mean floor area relative to the reference ring. */
	readonly fullness: number;
}

/** Relative ring sizes at which facades of curved tiers start, end and receive circulation. */
const CURVED = { foot: 0.5, head: 0.36 } as const;
const SERVED = 0.6;
/** Relative size and inner radius in meters of the narrowest ring under a straight facade. */
const TAPERED = { scale: 0.25, radius: 3 } as const;
/** Largest horizontal step per meter of offset, which bounds overhangs on flat slopes. */
const MAX_STRETCH = 1.6;
/** Intervals over which the mean floor area is sampled. */
const AREA_STEPS = 32;

/** Prepares the loft of a tier; upright tiers have none. */
export function planLoft(volume: TierVolume): TierLoft | undefined {
	const profile = tierProfile(volume);
	const reference = widestProfileRing(profile);
	const size = ringMeanRadius(reference);
	const scales = profile.map(({ ring }) => ringMeanRadius(ring) / size);
	if (Math.min(...scales) > 1 - 1e-6) return undefined;
	const isCurved = profile.length > 2;
	const apothem = Math.min(...reference.map((_, i) => apothemOf(reference, i)));
	const narrowest = Math.min(TAPERED.scale, TAPERED.radius / apothem);
	const low = volume.bottomY;
	const fromTop = (scale: number) => crossing(profile.toReversed(), scales.toReversed(), scale);
	const foot = isCurved ? crossing(profile, scales, CURVED.foot) : low;
	const head = fromTop(isCurved ? CURVED.head : narrowest);
	const heights = [foot, ...profile.map(({ y }) => y).filter((y) => y > foot && y < head), head];
	return {
		stations: stationsAt(profile, heights, reference, low),
		reference,
		foot: foot - low,
		head: Math.min(head, volume.topY) - low,
		tip: profile.filter(({ y }) => y > head + 1e-3).map(({ y, ring }) => ({ y: y - low, ring })),
		served: fromTop(SERVED) - low,
		fullness: meanArea(profile, [foot, head], size)
	};
}

/** Mean squared ring size between two heights, relative to the reference size. */
function meanArea(
	profile: readonly ProfileStation[],
	[foot, head]: readonly [number, number],
	size: number
): number {
	let sum = 0;
	for (let i = 0; i <= AREA_STEPS; i++) {
		const ring = sampleProfileRing(profile, foot + ((head - foot) * i) / AREA_STEPS);
		sum += (ringMeanRadius(ring) / size) ** 2;
	}
	return sum / (AREA_STEPS + 1);
}

/** Height in meters at which the profile first reaches a relative size. */
function crossing(
	profile: readonly ProfileStation[],
	scales: readonly number[],
	size: number
): number {
	if (scales[0] >= size - 1e-6) return profile[0].y;
	const i = scales.findIndex((scale) => scale >= size);
	const t = (size - scales[i - 1]) / (scales[i] - scales[i - 1]);
	return mix(profile[i - 1].y, profile[i].y, t);
}

function stationsAt(
	profile: readonly ProfileStation[],
	heights: readonly number[],
	reference: readonly Vec2[],
	bottomY: number
): LoftStation[] {
	const normals = reference.map((_, i) => edgeNormal(reference, i));
	const rings = heights.map((y) => sampleProfileRing(profile, y));
	const depths = rings.map((ring) => ring.map((_, i) => apothemOf(ring, i, reference)));
	/** Horizontal meters per meter of offset on the slope between two rings. */
	const slope = (k: number, i: number) =>
		Math.hypot(1, (depths[k + 1][i] - depths[k][i]) / (heights[k + 1] - heights[k]));
	return heights.map((height, k) => {
		const [below, above] = [Math.max(0, k - 1), Math.min(k, heights.length - 2)];
		const stretch = normals.map((_, i) =>
			Math.min(MAX_STRETCH, (slope(below, i) + slope(above, i)) / 2)
		);
		const mitres = normals.map((normal, i): Vec2 => {
			const last = (i + normals.length - 1) % normals.length;
			return meet(normals[last], stretch[last], normal, stretch[i]);
		});
		return { y: height - bottomY, ring: rings[k], mitres, stretch };
	});
}

/** Vector whose projections on two unit normals are `a` and `b`. */
function meet(first: Vec2, a: number, second: Vec2, b: number): Vec2 {
	const area = first[0] * second[1] - first[1] * second[0];
	if (Math.abs(area) < 1e-6) return [first[0] * a, first[1] * a];
	return [(a * second[1] - b * first[1]) / area, (b * first[0] - a * second[0]) / area];
}

/** Distance of an edge from the center of its ring; collapsed rings borrow the normal. */
function apothemOf(ring: readonly Vec2[], i: number, reference = ring): number {
	const [x, z] = edgeNormal(reference, i);
	const center = ring.reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0]);
	const [dx, dz] = [ring[i][0] - center[0] / ring.length, ring[i][1] - center[1] / ring.length];
	return dx * x + dz * z;
}
