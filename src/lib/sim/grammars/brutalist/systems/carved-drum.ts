/** Cuts deep wedges with glazed flanks out of a faceted drum, each one within its own sector. */

import { Plane } from 'three/src/math/Plane.js';
import type { Vector3 } from 'three/src/math/Vector3.js';
import { rng } from '../../../seeded-random.ts';
import { type FoldBounds, type WallFrame, wallPoint } from '../core/brutalist-frame.ts';
import { UP } from '../core/brutalist-patch.ts';
import type { TierDesign } from '../core/brutalist-tier.ts';
import { convexSolid } from '../core/convex-solid.ts';
import type { DrumFrame } from '../core/drum-shell.ts';
import { lies } from './carved-faces.ts';
import { type CarvedVoid, levelPlanes, type VoidPlan } from './carved-voids.ts';

/** Sectors of the plan, one per possible cut; the number of facets is a multiple of `DOZEN`. */
const SECTORS = 3;
const DOZEN = 12;
/** Preferred width of a facet in meters, and the fewest and most dozens of facets. */
const FACET = 2.9;
const DOZENS = [2, 4] as const;
/** Smallest drum radius in meters that holds a void. */
const MIN_RADIUS = 2.2;
/** Distance of the inner edge of a wedge from the axis as a share of the radius: base value, loss per meter of `depth`, seeded range and least value. */
const EDGE = { base: 0.52, depth: 0.13, range: 0.08, least: 0.2 } as const;

/** Number of flat facets that stand in for the round wall. */
export function carvedFacets({ width }: DrumFrame): number {
	const dozens = Math.round(width / (DOZEN * FACET));
	return DOZEN * Math.max(DOZENS[0], Math.min(DOZENS[1], dozens));
}

/**
 * Cuts up to `cut` wedges. Each one opens a seeded range of facets between two upright flanks, which
 * meet deep inside its sector, so voids never meet. The first one opens the roof.
 */
export function drumVoids(
	{ circle }: DrumFrame,
	frames: readonly WallFrame[],
	bounds: FoldBounds,
	design: TierDesign,
	seed: number
): CarvedVoid[] {
	if (circle.radius < MIN_RADIUS) return [];
	const first = Math.floor(rng(seed, 'drum-cut')() * frames.length);
	return Array.from({ length: design.cut }, (_, i): CarvedVoid[] => {
		const random = rng(seed, `drum-cut/${i}`);
		const middle = first + (i * frames.length) / SECTORS;
		const plan = wedgePlan(circle.center, frames, middle, design.depth, random);
		const levels = levelPlanes(plan, bounds, design, i === 0, random);
		if (levels.length === 0) return [];
		const outer = frames.filter(({ normal }) => normal.dot(plan.outward) > 0);
		const planes = [...flankPlanes(plan), ...levels, ...outer.map(framePlane)];
		const solid = convexSolid(planes, plan.tip, bounds.height * 4 + circle.radius);
		if (!solid) return [];
		const rings = solid.faces.map((face) => face.map((id) => solid.points[id]));
		const walls = [...frames.keys()].filter((at) => rings.some((ring) => lies(ring, frames[at])));
		return [{ solid, walls }];
	}).flat();
}

/** Inner edge and both ends of a wedge; its flanks end in the middle of a facet, clear of all corners. */
function wedgePlan(
	center: Vector3,
	frames: readonly WallFrame[],
	middle: number,
	depth: number,
	random: () => number
): VoidPlan {
	const { length } = frames;
	const half = Math.floor((length / SECTORS - 1) / 2);
	const reach = () => half - Math.floor((random() * length) / DOZEN);
	const end = (index: number) => {
		const frame = frames[(index + length) % length];
		return wallPoint(frame, frame.width / 2, 0).point;
	};
	const [left, right] = [end(middle - reach()), end(middle + reach())];
	const tip = end(middle);
	const outward = frames[middle % length].normal;
	const share = Math.max(EDGE.least, EDGE.base - EDGE.depth * depth) + EDGE.range * random();
	const edge = center.clone().lerp(tip, share);
	return { corners: [left, right, edge], tip, outward };
}

/** Upright planes from the inner edge of a wedge to both of its ends, facing away from the void. */
function flankPlanes({ corners: [left, right, edge] }: VoidPlan): Plane[] {
	return [
		[right, edge],
		[edge, left]
	].map(([from, to]) => {
		const normal = to.clone().sub(from).normalize().cross(UP);
		return new Plane().setFromNormalAndCoplanarPoint(normal, from);
	});
}

function framePlane({ normal, origin }: WallFrame): Plane {
	return new Plane().setFromNormalAndCoplanarPoint(normal, origin);
}
