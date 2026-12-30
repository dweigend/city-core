/** Moves the hanging strands with compute passes on WebGPU and with the CPU solver on WebGL2. */

import type { WebGPURenderer } from 'three/webgpu';
import {
	HANGING_NODES,
	type HangingPlan
} from '../../../../sim/flora/growers/hanging/hanging-types.ts';
import { FixedStepClock } from '../../../../sim/flora/physics/fixed-step-clock.ts';
import type { WindField } from '../../../../sim/flora/physics/wind-field.ts';
import { XpbdCpuSolver } from '../../../../sim/flora/physics/xpbd-solver.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import { InstanceRows } from '../instance-rows.ts';
import type { StrandRows } from './strand-sample.ts';
import { createStrandPass, StrandInputs, type StrandPass } from './strand-solver.ts';

/** A calm curtain comes to rest within this time and then stops costing compute passes. */
const SETTLE_SECONDS = 5;
const CLOCK = { stepsPerSecond: 240, maxSteps: 8, restMovement: 1 } as const;

/** Writes the node positions of all strands. */
export interface StrandMotion {
	/** Puts all strands of a new plan into their rest pose. */
	reset(plan: HangingPlan): void;
	/** Advances by a frame in seconds. */
	step(renderer: WebGPURenderer, seconds: number, wind: WindField): void;
	/** Releases what the motion owns besides the shared rows. */
	dispose(): void;
}

/** Steps the headless solver and uploads its nodes while they move. */
export class CpuStrandMotion implements StrandMotion {
	private solver?: XpbdCpuSolver;

	constructor(private readonly rows: StrandRows) {}

	reset(plan: HangingPlan): void {
		this.solver = restStrands(this.rows, plan);
	}

	step(_renderer: WebGPURenderer, seconds: number, wind: WindField): void {
		if (this.solver?.step(seconds, wind)) this.rows.nodes.upload();
	}

	dispose(): void {
		this.solver = undefined;
	}
}

/** Runs one compute pass per branch depth and time step, roots before their forks. */
export class GpuStrandMotion implements StrandMotion {
	private readonly inputs = new StrandInputs();
	private readonly previous = new InstanceRows(HANGING_NODES, true);
	private readonly clock = new FixedStepClock(CLOCK);
	private readonly passes: readonly StrandPass[];
	private active: readonly StrandPass[] = [];
	private calmSeconds = 0;
	private renderer?: WebGPURenderer;

	constructor(
		private readonly rows: StrandRows,
		uniforms: FloraUniforms
	) {
		const buffers = { ...rows, previous: this.previous, uniforms };
		this.passes = [false, true, true].map((isFork) =>
			createStrandPass(buffers, this.inputs, isFork)
		);
	}

	reset(plan: HangingPlan): void {
		const { depthEnds, strandCount, organic, flexibility } = plan;
		restStrands(this.rows, plan);
		this.previous.replace(strandCount, this.rows.nodes.data);
		this.inputs.organic.value = organic;
		this.inputs.flexibility.value = flexibility;
		this.clock.reset();
		this.calmSeconds = 0;
		const starts = [0, ...depthEnds];
		this.active = this.passes.filter((pass, depth) => {
			pass.setRange(starts[depth], depthEnds[depth]);
			return depthEnds[depth] > starts[depth];
		});
	}

	step(renderer: WebGPURenderer, seconds: number, wind: WindField): void {
		if (this.active.length === 0) return;
		this.renderer = renderer;
		this.clock.run(seconds, wind, this.stepAll);
	}

	dispose(): void {
		for (const { node } of this.passes) node.dispose();
		this.previous.dispose();
		this.renderer = undefined;
		this.active = [];
	}

	private readonly stepAll = ({ strength }: WindField): number => {
		this.inputs.elapsed.value = this.clock.seconds;
		for (const { node } of this.active) this.renderer?.compute(node);
		this.calmSeconds = strength === 0 ? this.calmSeconds + this.clock.stepSeconds : 0;
		// Positions stay on the GPU, so rest is assumed after a time instead of measured.
		return this.calmSeconds < SETTLE_SECONDS ? Infinity : 0;
	};
}

/** Uploads a plan in its curved rest pose, which both backends share. */
function restStrands({ meta, nodes }: StrandRows, plan: HangingPlan): XpbdCpuSolver {
	meta.replace(plan.strandCount, plan.meta);
	nodes.replace(plan.strandCount);
	return new XpbdCpuSolver(plan, nodes.data);
}
