/**
 * Compute pass of the hanging strands: one invocation moves one strand by one time step with the
 * loads and constraints of `XpbdCpuSolver`, in a wind with spatial gusts.
 */

import {
	cos,
	Fn,
	instanceIndex,
	Loop,
	max,
	mx_noise_float,
	sin,
	uint,
	uniform,
	vec2,
	vec3,
	vec4
} from 'three/tsl';
import type { ComputeNode, Node, StorageBufferNode } from 'three/webgpu';
import { HANGING_NODES } from '../../../../sim/flora/growers/hanging/hanging-types.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';
import { projectStrand, type StrandState } from './strand-constraints.ts';

type Scalar = Node<'float'>;

const LAST = HANGING_NODES - 1;
const PROJECTIONS = 2;
const GRAVITY = 9.4;
/** Size of a gust in 1/m and its drift with the wind in m/s. */
const GUST = { frequency: 0.14, drift: 0.65 } as const;

/** Buffers and live inputs of the solver. */
export interface StrandBuffers {
	readonly meta: InstanceRows;
	readonly nodes: InstanceRows;
	readonly previous: InstanceRows;
	readonly uniforms: FloraUniforms;
}

/** Growth form and clock of all strands, constant over a pass. */
export class StrandInputs {
	/** Simulated seconds. */
	readonly elapsed = uniform(0);
	readonly stepSeconds = uniform(1 / 240);
	/** Irregularity and suppleness in [0, 1]. */
	readonly organic = uniform(0);
	readonly flexibility = uniform(0);
}

/** Strands of one branch depth, which move at the same time. */
export interface StrandPass {
	readonly node: ComputeNode;
	/** Limits the pass to the strands from `start` to `end`. */
	setRange(start: number, end: number): void;
}

/** Builds the pass for roots, or for forks that follow their moving parents. */
export function createStrandPass(
	buffers: StrandBuffers,
	inputs: StrandInputs,
	isFork: boolean
): StrandPass {
	const start = uniform(0, 'uint');
	const nodes = buffers.nodes.writable();
	const previous = buffers.previous.writable();
	const node = Fn(() => {
		const id = instanceIndex.add(start).toVar();
		const [anchor, wall, branch, family] = [0, 1, 2, 3].map((row) =>
			buffers.meta.read(id, row).toVar()
		);
		const segment = anchor.w.max(0.25).div(LAST).toVar();
		const base = id.mul(HANGING_NODES).toVar();
		const parentNode = family.x.max(0).toUint().mul(HANGING_NODES).add(family.y.toUint());
		const root = isFork ? nodes.element(parentNode).xyz.toVar() : anchor.xyz;
		nodes.element(base).assign(vec4(root, segment));
		const strand: StrandState = {
			...{ nodes, base, segment },
			...{ normal: wall.xyz, wallOffset: wall.w },
			...{ tangent: branch.xyz, phase: branch.w, depth: family.z, kick: family.w }
		};
		integrate(strand, previous, inputs, buffers.uniforms);
		const stiffness = inputs.flexibility.oneMinus();
		const bend = stiffness.mul(stiffness).mul(0.28).add(0.04).toVar();
		for (let i = 0; i < PROJECTIONS; i++) projectStrand(strand, bend);
	})().compute(1);
	return {
		node,
		setRange(from, to) {
			start.value = from;
			node.count = Math.max(1, to - from);
		}
	};
}

/** Verlet step under gravity, the arch away from the wall, the sideways curl and wind. */
function integrate(
	strand: StrandState,
	previous: StorageBufferNode<'vec4'>,
	inputs: StrandInputs,
	uniforms: FloraUniforms
): void {
	const { nodes, base, segment } = strand;
	const { stepSeconds, flexibility } = inputs;
	const damping = flexibility.oneMinus().mul(3).add(3).mul(stepSeconds).negate().exp().toVar();
	const reach = segment.mul(0.44).toVar();
	Loop({ start: uint(1), end: uint(HANGING_NODES), type: 'uint' }, ({ i }) => {
		const at = base.add(i);
		const share = i.toFloat().div(LAST).toVar();
		const pos = nodes.element(at).xyz.toVar();
		const velocity = pos.sub(previous.element(at).xyz).mul(damping).toVar();
		const limited = velocity.mul(reach.div(max(velocity.length(), reach)));
		const gain = strand.depth.mul(0.22).add(1).mul(flexibility.mul(0.75).add(0.55));
		const load = restLoad(strand, share, inputs)
			.add(windLoad(pos, strand.phase, share, inputs.elapsed, uniforms).mul(gain))
			.mul(stepSeconds.mul(stepSeconds));
		previous.element(at).assign(vec4(pos, segment));
		nodes.element(at).assign(vec4(pos.add(limited).add(load), segment));
	});
}

/** Acceleration without wind in m/s² at a share of the strand. */
function restLoad(
	{ normal, tangent, phase, depth, kick }: StrandState,
	share: Scalar,
	{ organic, flexibility }: StrandInputs
): Node<'vec3'> {
	const stiffness = flexibility.oneMinus();
	const nearRoot = share.mul(-2.6).exp().toVar();
	const arch = stiffness
		.mul(0.55)
		.add(0.18)
		.add(depth.mul(0.14))
		.mul(nearRoot)
		.mul(stiffness.mul(24).add(12));
	const turn = phase.mul(Math.PI * 2);
	const meander = sin(share.mul(5.2).add(turn)).mul(organic.mul(4.5).add(2.5));
	const curl = kick.mul(nearRoot.mul(14).add(meander));
	const wave = cos(share.mul(7.5).add(turn)).mul(organic).mul(1.8);
	const fall = depth.mul(0.08).oneMinus().mul(-GRAVITY).add(nearRoot.mul(stiffness).mul(4.2));
	return vec3(0, fall, 0)
		.add(normal.mul(arch))
		.add(tangent.mul(curl.add(wave)));
}

/** Wind acceleration in m/s². Gusts travel with the wind, eddies differ from strand to strand. */
function windLoad(
	pos: Node<'vec3'>,
	phase: Scalar,
	share: Scalar,
	elapsed: Scalar,
	{ windDirection, windStrength, turbulence }: FloraUniforms
): Node<'vec3'> {
	const travel = windDirection.mul(elapsed.mul(GUST.drift));
	const at = vec3(
		pos.x.mul(GUST.frequency).sub(travel.x),
		pos.y.mul(0.11).add(elapsed.mul(0.16)),
		pos.z.mul(GUST.frequency).sub(travel.y)
	).toVar();
	const gust = mx_noise_float(at).mul(0.5).add(0.5).saturate();
	const eddy = mx_noise_float(at.mul(2.3).add(vec3(phase.mul(7.1), 0, phase.mul(11.3)))).toVar();
	const flutter = sin(
		elapsed
			.mul(3.6)
			.add(phase.mul(Math.PI * 2))
			.add(share.mul(4.5))
	);
	const rough = turbulence.mul(windStrength).toVar();
	const push = windDirection.mul(gust.mul(0.75).add(0.25).mul(windStrength).mul(11.5));
	const across = vec2(windDirection.y.negate(), windDirection.x);
	const flow = push.add(across.mul(eddy.mul(0.65).add(flutter.mul(0.35)).mul(rough).mul(6.5)));
	const exposure = share.mul(0.65).add(0.35);
	return vec3(flow.x, eddy.mul(rough).mul(2.8), flow.y).mul(exposure);
}
