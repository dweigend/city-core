/** Bends grasses, cushions and roof shrubs as damped cantilevers in a traveling gust. */

import { ELASTIC_BODY_STRIDE, type ElasticBodies } from '../contracts/elastic-bodies.ts';
import { FixedStepClock } from './fixed-step-clock.ts';
import type { WindField } from './wind-field.ts';

const TAU = Math.PI * 2;
/** Slow turn of the wind direction in radians and its frequency in rad/s. */
const MEANDER = { angle: 0.26, frequency: 0.43 } as const;
/** Extra stiffness at full deflection. */
const STIFFENING = 1.6;
/** Largest deflection as a share of `maxBend`. */
const OVERSHOOT = 1.15;
/** Movement is the sum of speed in m/s and deflection in meters. */
const CLOCK = { stepsPerSecond: 120, maxSteps: 6, restMovement: 1e-5 } as const;

/** Headless simulation of all elastic bodies on the decks. */
export class ElasticWindSim {
	/** `(bend x, bend z, bend share in [0, 1], gust)` per body; bends in meters. */
	readonly motion: Float32Array;
	private readonly clock = new FixedStepClock(CLOCK);
	private readonly velocity: Float32Array;

	/** Prepares all bodies at rest. `motion` may be a buffer to write into. */
	constructor(
		private readonly bodies: ElasticBodies,
		motion = new Float32Array(bodies.count * 4)
	) {
		if (motion.length < bodies.count * 4) {
			throw new RangeError(`motion needs ${bodies.count * 4} floats`);
		}
		this.motion = motion;
		this.velocity = new Float32Array(bodies.count * 2);
		this.reset();
	}

	/** Puts all bodies back to rest. */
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
		for (let i = 0; i < this.bodies.count; i++) {
			movement = Math.max(movement, this.stepBody(i, strength, windX, windZ));
		}
		return movement;
	};

	/** Semi-implicit Euler step. Returns the remaining speed and deflection of the body. */
	private stepBody(index: number, strength: number, windX: number, windZ: number): number {
		const { motion, velocity } = this;
		const { data } = this.bodies;
		const { seconds, stepSeconds } = this.clock;
		const body = index * ELASTIC_BODY_STRIDE;
		const at = index * 4;
		const along = data[body] * windX + data[body + 1] * windZ;
		const across = data[body + 1] * windX - data[body] * windZ;
		const phase = data[body + 6] * TAU;
		const gust = strength * travelingGust(along, across, seconds, phase);
		const force = gust * data[body + 4];
		const swirl = 0.22 * Math.sin(along * 0.42 - seconds * 1.45 + phase);
		const frequency = data[body + 2];
		const limit = data[body + 5];
		const bendX = motion[at];
		const bendZ = motion[at + 1];
		const load = (bendX * bendX + bendZ * bendZ) / (limit * limit);
		const spring = frequency * frequency * (1 + STIFFENING * load);
		const drag = 2 * data[body + 3] * frequency;
		const vx = velocity[index * 2];
		const vz = velocity[index * 2 + 1];
		const nextVx =
			vx + (force * (windX - windZ * swirl) - spring * bendX - drag * vx) * stepSeconds;
		const nextVz =
			vz + (force * (windZ + windX * swirl) - spring * bendZ - drag * vz) * stepSeconds;
		const nextX = bendX + nextVx * stepSeconds;
		const nextZ = bendZ + nextVz * stepSeconds;
		const bend = Math.sqrt(nextX * nextX + nextZ * nextZ);
		const cap = Math.min(1, (limit * OVERSHOOT) / Math.max(bend, 1e-6));
		velocity[index * 2] = nextVx;
		velocity[index * 2 + 1] = nextVz;
		motion[at] = nextX * cap;
		motion[at + 1] = nextZ * cap;
		motion[at + 2] = Math.min(1, bend / limit);
		motion[at + 3] = gust;
		return Math.abs(nextVx) + Math.abs(nextVz) + bend;
	}
}

/** Gust fronts that travel with the wind, with a swell across it and a small local eddy. */
function travelingGust(along: number, across: number, seconds: number, phase: number): number {
	const front = Math.sin(along * 0.48 - seconds * 1.85 + across * 0.14);
	const swell = Math.sin(along * 0.24 - seconds * 0.92 - across * 0.18 + 1.3);
	const eddy = Math.sin(seconds * 1.15 + phase + along * 0.35);
	return Math.max(0.12, 0.52 + 0.32 * front + 0.24 * swell + 0.1 * eddy);
}
