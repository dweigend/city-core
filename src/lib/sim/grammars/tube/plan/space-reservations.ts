/** Atomic space claims of one tier: whoever claims first keeps the place, later parts give way. */

import type { Vec3 } from '../../../ports.ts';
import {
	boxesOverlap,
	type Capsule,
	entersBox,
	footprintOf,
	type PlacedBox,
	segmentDistance
} from './solid-clearance.ts';

/** Space that one part occupies. */
export interface SpaceClaim {
	/** Parts of one group may touch, for example the runs of one duct network. */
	readonly group: string;
	readonly capsules?: readonly Capsule[];
	readonly boxes?: readonly PlacedBox[];
	/** Groups that this part is meant to enter, for example the plant room of a duct. */
	readonly joins?: readonly string[];
}

/** Lower and upper corner of an axis-aligned bounding box. */
type Bounds = readonly [low: readonly number[], high: readonly number[]];

interface AcceptedClaim {
	readonly claim: SpaceClaim;
	readonly bounds: Bounds;
}

/** Clearance between a duct and its neighbors in meters. */
const CLEARANCE = 0.03;

/** Collision registry over all walls and the roof of a tier. */
export class SpaceReservations {
	private accepted: AcceptedClaim[] = [];

	/** Reserves all shapes of a part, or nothing when one of them is blocked. */
	claim(claim: SpaceClaim): boolean {
		if (!this.isFree(claim)) return false;
		this.accepted.push({ claim, bounds: boundsOf(claim) });
		return true;
	}

	/** Claims the first variant that fits; `undefined` when all of them are blocked. */
	claimFirst<T>(variants: readonly T[], claimOf: (variant: T) => SpaceClaim): T | undefined {
		return variants.find((variant) => this.claim(claimOf(variant)));
	}

	/** Gives up all claims of a group, for example to claim it again with its final size. */
	release(group: string): void {
		this.accepted = this.accepted.filter(({ claim }) => claim.group !== group);
	}

	/** Whether no foreign part occupies the shapes. */
	isFree(claim: SpaceClaim): boolean {
		const bounds = boundsOf(claim);
		return this.accepted.every((other) => {
			const { group } = other.claim;
			const isRelated = group === claim.group || claim.joins?.includes(group);
			return isRelated || !isNear(bounds, other.bounds) || !collide(claim, other.claim);
		});
	}
}

/** Bounding box of all shapes including the clearance. */
function boundsOf({ capsules = [], boxes = [] }: SpaceClaim): Bounds {
	const low = [Infinity, Infinity, Infinity];
	const high = [-Infinity, -Infinity, -Infinity];
	const include = (point: Vec3, reach: number) => {
		point.forEach((value, i) => {
			low[i] = Math.min(low[i], value - reach);
			high[i] = Math.max(high[i], value + reach);
		});
	};
	for (const { from, to, radius } of capsules) {
		include(from, radius + CLEARANCE);
		include(to, radius + CLEARANCE);
	}
	for (const placed of boxes) {
		const { y0, y1 } = placed.box;
		for (const [x, z] of footprintOf(placed)) {
			include([x, y0, z], 0);
			include([x, y1, z], 0);
		}
	}
	return [low, high];
}

function isNear([lowA, highA]: Bounds, [lowB, highB]: Bounds): boolean {
	return lowA.every((low, i) => low < highB[i] && lowB[i] < highA[i]);
}

/** Whether two claims share space. */
function collide(first: SpaceClaim, second: SpaceClaim): boolean {
	const { capsules: pipes = [], boxes = [] } = first;
	const { capsules: otherPipes = [], boxes: otherBoxes = [] } = second;
	return (
		pipes.some((a) => otherPipes.some((b) => isTouching(a, b))) ||
		pipes.some((a) => otherBoxes.some((box) => entersBox(a, box))) ||
		otherPipes.some((a) => boxes.some((box) => entersBox(a, box))) ||
		boxes.some((a) => otherBoxes.some((b) => boxesOverlap(a, b)))
	);
}

function isTouching(first: Capsule, second: Capsule): boolean {
	const reach = first.radius + second.radius + CLEARANCE;
	return segmentDistance(first, second) < reach;
}
