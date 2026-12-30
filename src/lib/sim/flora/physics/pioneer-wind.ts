/** Bends the joint tufts of all walls. Every blade stays in front of its masonry. */

import { type PioneerPlan, TUFT_BODY_STRIDE } from '../growers/pioneer/pioneer-types.ts';
import { FixedStepClock } from './fixed-step-clock.ts';
import type { WindField } from './wind-field.ts';

const TAU = Math.PI * 2;
/** Slow turn of the wind direction in radians and its frequency in rad/s. */
const MEANDER = { angle: 0.26, frequency: 0.43 } as const;
/** Extra stiffness at full deflection. */
const STIFFENING = 1.6;
/** Share of an oncoming wind that still pushes into the wall and share that turns upward. */
const INFLOW = 0.35;
const UPDRAFT = 0.4;
/** Movement is the sum of speed in m/s and deflection in meters. */
const CLOCK = { stepsPerSecond: 120, maxSteps: 6, restMovement: 1e-5 } as const;

/** Headless simulation of all joint grasses and wall ferns. */
export class PioneerWindSim {
	/** `(bend along A, bend along B, bend share in [0, 1], gust)` per tuft; bends in meters. */
	readonly motion: Float32Array;
	private readonly clock = new FixedStepClock(CLOCK);
	private readonly velocity: Float32Array;
	/** Wind force along both bend axes of the current tuft. */
	private readonly force = new Float64Array(2);

	/** Prepares all tufts at rest. `motion` may be a buffer to write into. */
	constructor(
		private readonly plan: PioneerPlan,
		motion = new Float32Array(plan.tuftCount * 4)
	) {
		if (motion.length < plan.tuftCount * 4) {
			throw new RangeError(`motion needs ${plan.tuftCount * 4} floats`);
		}
		this.motion = motion;
		this.velocity = new Float32Array(plan.tuftCount * 2);
		this.reset();
	}

	/** Puts all tufts back to rest. */
	reset(): void {
		this.clock.reset();
		this.motion.fill(0);
		this.velocity.fill(0);
	}

	/** Advances by a frame in seconds and returns whether `motion` changed. */
	step(seconds: number, wind: WindField): boolean {
		return this.clock.run(seconds, wind, this.stepAll);
	}

	private readonly stepAll = ({ strength, x, z }: WindField): number => {
		const turn = MEANDER.angle * Math.sin(this.clock.seconds * MEANDER.frequency);
		const cos = Math.cos(turn);
		const sin = Math.sin(turn);
		const windX = x * cos - z * sin;
		const windZ = x * sin + z * cos;
		let movement = 0;
		for (let i = 0; i < this.plan.tuftCount; i++) {
			this.sampleWind(i, strength, windX, windZ);
			movement = Math.max(movement, this.integrate(i));
		}
		return movement;
	};

	/** Turns the wind that meets the wall into updraft and projects it onto both bend axes. */
	private sampleWind(tuft: number, strength: number, windX: number, windZ: number): void {
		const { force, motion } = this;
		const { tuftBodies: bodies } = this.plan;
		const at = tuft * TUFT_BODY_STRIDE;
		const gust = strength * travelingGust(bodies, at, windX, windZ, this.clock.seconds);
		const inflow = Math.max(0, -(windX * bodies[at + 12] + windZ * bodies[at + 14]));
		const relief = inflow * (1 - INFLOW);
		const flowX = windX + bodies[at + 12] * relief;
		const flowY = bodies[at + 13] * relief + inflow * UPDRAFT;
		const flowZ = windZ + bodies[at + 14] * relief;
		const load = gust * bodies[at + 15];
		force[0] = load * (flowX * bodies[at + 4] + flowY * bodies[at + 5] + flowZ * bodies[at + 6]);
		force[1] = load * (flowX * bodies[at + 8] + flowY * bodies[at + 9] + flowZ * bodies[at + 10]);
		motion[tuft * 4 + 3] = gust;
	}

	/** Semi-implicit Euler step with inelastic contact at the wall and at the largest bend. */
	private integrate(tuft: number): number {
		const { motion, velocity, force } = this;
		const { tuftBodies: bodies } = this.plan;
		const { stepSeconds } = this.clock;
		const at = tuft * TUFT_BODY_STRIDE;
		const pose = tuft * 4;
		const speed = tuft * 2;
		const frequency = bodies[at + 7];
		const limit = bodies[at + 16];
		const bendA = motion[pose];
		const bendB = motion[pose + 1];
		const load = (bendA * bendA + bendB * bendB) / (limit * limit);
		const spring = frequency * frequency * (1 + STIFFENING * load);
		const drag = 2 * bodies[at + 11] * frequency;
		const changeA = force[0] - spring * bendA - drag * velocity[speed];
		const changeB = force[1] - spring * bendB - drag * velocity[speed + 1];
		const nextA = bendA + (velocity[speed] + changeA * stepSeconds) * stepSeconds;
		const nextB = bendB + (velocity[speed + 1] + changeB * stepSeconds) * stepSeconds;
		const cap = Math.min(1, limit / Math.max(Math.sqrt(nextA * nextA + nextB * nextB), 1e-6));
		motion[pose] = nextA * cap;
		motion[pose + 1] = Math.max(bodies[at + 17], nextB * cap);
		// Speed that follows from the clamped motion removes the impulse into the wall.
		velocity[speed] = (motion[pose] - bendA) / stepSeconds;
		velocity[speed + 1] = (motion[pose + 1] - bendB) / stepSeconds;
		const bend = Math.sqrt(motion[pose] ** 2 + motion[pose + 1] ** 2);
		motion[pose + 2] = bend / limit;
		return bend + Math.abs(velocity[speed]) + Math.abs(velocity[speed + 1]);
	}
}

/** Gust fronts that travel along the wall and vary with height. */
function travelingGust(
	bodies: Float32Array,
	at: number,
	windX: number,
	windZ: number,
	seconds: number
): number {
	const x = bodies[at];
	const y = bodies[at + 1];
	const z = bodies[at + 2];
	const along = x * windX + z * windZ;
	const across = z * windX - x * windZ;
	const front = Math.sin(along * 0.62 - seconds * 2.1 + across * 0.16 + y * 0.35);
	const swell = Math.sin(along * 0.27 - seconds * 0.95 - across * 0.21 - y * 0.18 + 1.3);
	const eddy = Math.sin(seconds * 5.2 + bodies[at + 3] * TAU + along * 0.8);
	return 0.58 + 0.26 * front + 0.18 * swell + 0.1 * eddy;
}
