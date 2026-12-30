/**
 * Moves hanging strands with extended position-based dynamics (XPBD) on the CPU. Forks hang on
 * their moving parents, because parents always come first in the plan.
 */

import {
	HANGING_META_STRIDE,
	HANGING_NODES,
	type HangingPlan
} from '../growers/hanging/hanging-types.ts';
import { FixedStepClock } from './fixed-step-clock.ts';
import { clearWall, followParent, projectStrand } from './strand-constraints.ts';
import type { WindField } from './wind-field.ts';

const LAST = HANGING_NODES - 1;
const STRIDE = HANGING_NODES * 4;
const PROJECTIONS = 2;
const GRAVITY = 9.4;
/** Wind acceleration in m/s² at strength 1: along the wind, across it and upward. */
const PUSH = 11.5;
const SWAY = 2.275;
const LIFT = 0.8;
/** Movement is the squared shift of the fastest node in square meters per step. */
const CLOCK = { stepsPerSecond: 240, maxSteps: 8, restMovement: 1e-8 } as const;

/** Headless strand solver. `positions` can be a GPU upload buffer. */
export class XpbdCpuSolver {
	/** `(x, y, z, segment length)` per node, `HANGING_NODES` nodes per strand. */
	readonly positions: Float32Array;
	private readonly clock = new FixedStepClock(CLOCK);
	private readonly previous: Float32Array;
	/** Constant acceleration and wind exposure per node. */
	private readonly loads: Float64Array;
	private readonly damping: number;
	private readonly bend: number;

	/** Prepares all strands in their curved rest pose. `positions` may be a buffer to write into. */
	constructor(
		private readonly plan: HangingPlan,
		positions = new Float32Array(plan.strandCount * STRIDE)
	) {
		if (positions.length < plan.strandCount * STRIDE) {
			throw new RangeError(`positions needs ${plan.strandCount * STRIDE} floats`);
		}
		const stiffness = 1 - plan.flexibility;
		this.positions = positions;
		this.previous = new Float32Array(plan.strandCount * STRIDE);
		this.loads = new Float64Array(plan.strandCount * STRIDE);
		this.damping = Math.exp((-3 - stiffness * 3) * this.clock.stepSeconds);
		this.bend = stiffness * stiffness * 0.28 + 0.04;
		for (let strand = 0; strand < plan.strandCount; strand++) this.bakeLoads(strand, stiffness);
		this.reset();
	}

	/** Puts all strands back into their rest pose. */
	reset(): void {
		this.clock.reset();
		for (let strand = 0; strand < this.plan.strandCount; strand++) this.restStrand(strand);
	}

	/** Advances by a frame in seconds and returns whether `positions` changed. */
	step(seconds: number, wind: WindField): boolean {
		return this.clock.run(seconds, wind, this.stepAll);
	}

	private readonly stepAll = (wind: WindField): number => {
		const { positions, plan, bend } = this;
		const { meta, strandCount } = plan;
		let movement = 0;
		for (let strand = 0; strand < strandCount; strand++) {
			const segment = segmentOf(meta, strand);
			followParent(positions, meta, strand);
			movement = Math.max(movement, this.integrate(strand, segment, wind));
			for (let i = 0; i < PROJECTIONS; i++) projectStrand(positions, meta, strand, segment, bend);
		}
		return movement;
	};

	/** Verlet step under gravity and wind. Returns the largest squared movement of a node. */
	private integrate(strand: number, segment: number, wind: WindField): number {
		const { positions, previous, loads, damping } = this;
		const { seconds, stepSeconds } = this.clock;
		const phase = this.plan.meta[strand * HANGING_META_STRIDE + 11] * Math.PI * 2;
		const square = stepSeconds * stepSeconds;
		const reach = segment * 0.44;
		let fastest = 0;
		for (let i = 1; i <= LAST; i++) {
			const at = strand * STRIDE + i * 4;
			const vx = (positions[at] - previous[at]) * damping;
			const vy = (positions[at + 1] - previous[at + 1]) * damping;
			const vz = (positions[at + 2] - previous[at + 2]) * damping;
			const speed = vx * vx + vy * vy + vz * vz;
			const limit = speed > reach * reach ? reach / Math.sqrt(speed) : 1;
			const wave = Math.sin(seconds * 1.7 + (positions[at] + positions[at + 2]) * 0.28);
			const eddy = Math.sin(seconds * 3.1 + phase + (i / LAST) * 4.2);
			const load = wind.strength * loads[at + 3];
			const push = (0.625 + 0.15 * wave) * load * PUSH;
			const flutter = eddy * load * wind.turbulence;
			previous[at] = positions[at];
			previous[at + 1] = positions[at + 1];
			previous[at + 2] = positions[at + 2];
			positions[at] += vx * limit + (wind.x * push - wind.z * flutter * SWAY + loads[at]) * square;
			positions[at + 1] += vy * limit + (loads[at + 1] + flutter * LIFT) * square;
			positions[at + 2] +=
				vz * limit + (wind.z * push + wind.x * flutter * SWAY + loads[at + 2]) * square;
			fastest = Math.max(fastest, speed);
		}
		return fastest;
	}

	/** Gravity, the arch away from the wall and the sideways curl do not change over time. */
	private bakeLoads(strand: number, stiffness: number): void {
		const { meta, organic, flexibility } = this.plan;
		const row = strand * HANGING_META_STRIDE;
		const depth = meta[row + 14];
		for (let i = 1; i <= LAST; i++) {
			const at = strand * STRIDE + i * 4;
			const t = i / LAST;
			const nearRoot = Math.exp(-t * 2.6);
			const arch = (0.18 + stiffness * 0.55 + depth * 0.14) * nearRoot * (12 + stiffness * 24);
			const meander = Math.sin(t * 5.2 + meta[row + 11] * Math.PI * 2);
			const curl = meta[row + 15] * (nearRoot * 14 + meander * (2.5 + organic * 4.5));
			this.loads[at] = meta[row + 4] * arch + meta[row + 8] * curl;
			this.loads[at + 1] = -GRAVITY * (1 - depth * 0.08) + nearRoot * stiffness * 4.2;
			this.loads[at + 2] = meta[row + 6] * arch + meta[row + 10] * curl;
			this.loads[at + 3] = (0.35 + 0.65 * t) * (1 + depth * 0.22) * (0.55 + flexibility * 0.75);
		}
	}

	private restStrand(strand: number): void {
		const { positions, previous } = this;
		const { meta, flexibility } = this.plan;
		const row = strand * HANGING_META_STRIDE;
		const base = strand * STRIDE;
		const segment = segmentOf(meta, strand);
		const arch = 0.16 + (1 - flexibility) * 0.55 + meta[row + 14] * 0.14;
		const curl = meta[row + 15] * 0.65;
		positions[base] = meta[row];
		positions[base + 1] = meta[row + 1];
		positions[base + 2] = meta[row + 2];
		positions[base + 3] = segment;
		followParent(positions, meta, strand);
		for (let i = 1; i <= LAST; i++) {
			const at = base + i * 4;
			const taper = 1 - (i / LAST) * 0.7;
			const dx = (meta[row + 4] * arch + meta[row + 8] * curl) * taper;
			const dz = (meta[row + 6] * arch + meta[row + 10] * curl) * taper;
			const drop = segment / Math.hypot(dx, 1, dz);
			positions[at] = positions[at - 4] + dx * drop;
			positions[at + 1] = positions[at - 3] - drop;
			positions[at + 2] = positions[at - 2] + dz * drop;
			positions[at + 3] = segment;
			clearWall(positions, at, meta, row);
		}
		for (let i = base; i < base + STRIDE; i++) previous[i] = positions[i];
	}
}

function segmentOf(meta: Float32Array, strand: number): number {
	return Math.max(0.25, meta[strand * HANGING_META_STRIDE + 3]) / LAST;
}
