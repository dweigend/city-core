/** Sways tree branches on springs that ride on their moving parents: trunk, limb, twig. */

import type { TreePlan } from '../growers/tree/tree-types.ts';
import { BRANCH_SPRING_STRIDE, packBranchSprings } from './branch-springs.ts';
import { FixedStepClock } from './fixed-step-clock.ts';
import type { WindField } from './wind-field.ts';

/** Floats per branch in `TreeMotionSim.motion`. */
const MOTION_STRIDE = 8;
/** Share of the parent acceleration that a branch lags behind. */
const INERTIA = 0.22;
/** Speed that remains when a branch reaches its largest deflection. */
const IMPACT = 0.85;
/** Share of the wind along the grain that a branch does not feel. */
const GRAIN = 0.85;
/** Movement is the sum of speed in m/s and deflection in meters. */
const CLOCK = { stepsPerSecond: 120, maxSteps: 6, restMovement: 1e-5 } as const;

/** Headless simulation of all tree branches. */
export class TreeMotionSim {
	/**
	 * Rows per branch in meters: shift of the base and 0, then deflection of the tip against the base
	 * and its length. A point at curve station `t` moves by `base + tip * bendWeight(t)`.
	 */
	readonly motion: Float32Array;
	private readonly clock = new FixedStepClock(CLOCK);
	private readonly springs: Float32Array;
	private readonly velocity: Float32Array;
	private readonly acceleration: Float32Array;
	private readonly force = new Float64Array(3);

	/** Prepares all branches at rest. `motion` may be a buffer to write into. */
	constructor(
		private readonly plan: TreePlan,
		motion = new Float32Array(plan.branchCount * MOTION_STRIDE)
	) {
		if (motion.length < plan.branchCount * MOTION_STRIDE) {
			throw new RangeError(`motion needs ${plan.branchCount * MOTION_STRIDE} floats`);
		}
		this.motion = motion;
		this.springs = packBranchSprings(plan);
		this.velocity = new Float32Array(plan.branchCount * 3);
		this.acceleration = new Float32Array(plan.branchCount * 3);
		this.reset();
	}

	/** Puts all branches back to rest. */
	reset(): void {
		this.clock.reset();
		this.motion.fill(0);
		this.velocity.fill(0);
		this.acceleration.fill(0);
	}

	/** Advances by a frame in seconds and returns whether `motion` changed. */
	step(seconds: number, wind: WindField): boolean {
		return this.clock.run(seconds, wind, this.stepAll);
	}

	/** Parents always come first, so every branch rides on the current step. */
	private readonly stepAll = (wind: WindField): number => {
		let movement = 0;
		for (let branch = 0; branch < this.plan.branchCount; branch++) {
			this.rideParent(branch);
			this.sampleWind(branch, wind);
			movement = Math.max(movement, this.integrate(branch));
		}
		return movement;
	};

	/** Moves the base with the parent and stores the acceleration found there. */
	private rideParent(branch: number): void {
		const { motion, acceleration } = this;
		const parent = this.plan.parents[branch];
		if (parent < 0) {
			acceleration.fill(0, branch * 3, branch * 3 + 3);
			return;
		}
		const weight = this.springs[branch * BRANCH_SPRING_STRIDE + 11];
		const at = branch * MOTION_STRIDE;
		const from = parent * MOTION_STRIDE;
		for (let axis = 0; axis < 3; axis++) {
			motion[at + axis] = motion[from + axis] + motion[from + 4 + axis] * weight;
			acceleration[branch * 3 + axis] = acceleration[parent * 3 + axis] * weight;
		}
	}

	/** Gust fronts roll over whole streets, and wood hardly yields along its grain. */
	private sampleWind(branch: number, { strength, x, z }: WindField): void {
		const { springs, force } = this;
		const { seconds } = this.clock;
		const at = branch * BRANCH_SPRING_STRIDE;
		const along = springs[at] * x + springs[at + 2] * z;
		const across = springs[at + 2] * x - springs[at] * z;
		const phase = springs[at + 3];
		const front = Math.sin(along * 0.16 - seconds * 1.65);
		const swell = Math.sin(along * 0.09 + across * 0.08 - seconds * 0.92 + springs[at + 1] * 0.14);
		const gust = 0.42 + 0.36 * front + 0.22 * swell;
		const swirl = 0.28 * Math.sin(along * 0.13 - seconds * 1.24 + phase * 0.5);
		const lift = 0.16 * Math.sin(along * 0.15 - seconds * 1.48 + phase * 0.35);
		const scale = strength * (0.45 + 0.55 * strength) * springs[at + 9];
		const forceX = (x * gust - z * swirl) * scale;
		const forceY = lift * scale;
		const forceZ = (z * gust + x * swirl) * scale;
		const grain =
			GRAIN * (forceX * springs[at + 4] + forceY * springs[at + 5] + forceZ * springs[at + 6]);
		force[0] = forceX - grain * springs[at + 4];
		force[1] = forceY - grain * springs[at + 5];
		force[2] = forceZ - grain * springs[at + 6];
	}

	/** Semi-implicit Euler step. Returns the remaining speed and deflection of the tip. */
	private integrate(branch: number): number {
		const { motion, velocity, acceleration, springs, force } = this;
		const { stepSeconds } = this.clock;
		const spring = branch * BRANCH_SPRING_STRIDE;
		const tip = branch * MOTION_STRIDE + 4;
		const own = branch * 3;
		let speed = 0;
		for (let axis = 0; axis < 3; axis++) {
			const inherited = acceleration[own + axis];
			const pull = springs[spring + 7] * motion[tip + axis];
			const drag = springs[spring + 8] * velocity[own + axis];
			const change = force[axis] - INERTIA * inherited - pull - drag;
			acceleration[own + axis] = inherited + change;
			velocity[own + axis] += change * stepSeconds;
			motion[tip + axis] += velocity[own + axis] * stepSeconds;
			speed += Math.abs(velocity[own + axis]);
		}
		const bend = Math.sqrt(motion[tip] ** 2 + motion[tip + 1] ** 2 + motion[tip + 2] ** 2);
		const limit = springs[spring + 10];
		motion[tip + 3] = Math.min(bend, limit);
		if (bend > limit) this.stopAt(limit / bend, tip, own);
		return speed + bend;
	}

	private stopAt(share: number, tip: number, own: number): void {
		for (let axis = 0; axis < 3; axis++) {
			this.motion[tip + axis] *= share;
			this.velocity[own + axis] *= IMPACT;
		}
	}
}
