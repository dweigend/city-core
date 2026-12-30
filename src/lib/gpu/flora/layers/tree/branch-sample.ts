/** Frame on a swaying tree branch. Bark, leaves, crowns and blossoms share it (A5, A8). */

import { attribute, max, mix, select, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { InstanceRows } from '../instance-rows.ts';

type Scalar = Node<'float'>;
type Direction = Node<'vec3'>;

/** Buffers of all branches. */
export interface BranchRows {
	/** Four rows per branch, as in `TreePlan.curves`. */
	readonly curves: InstanceRows;
	/** Two rows per branch, as in `TreePlan.meta`. */
	readonly meta: InstanceRows;
	/** Two rows per branch, as in `TreeMotionSim.motion`. */
	readonly motion: InstanceRows;
}

/** Bent branch at one share of its grown length. */
export interface BranchFrame {
	readonly pos: Direction;
	readonly dir: Direction;
	readonly side: Direction;
	readonly out: Direction;
	/** Radius in meters with growth. */
	readonly radius: Scalar;
	readonly localGrowth: Scalar;
	/** `0` trunk, `1` limb, `2` twig. */
	readonly depth: Scalar;
	/** Radius of the foliage pad in meters, `0` without one. */
	readonly padRadius: Scalar;
	readonly length: Scalar;
	readonly phase: Scalar;
}

/** Branch and species of the current instance from attribute `aBranch`. */
export function drawnBranch(): { readonly branch: Node<'uint'>; readonly species: Scalar } {
	const pair = attribute<'vec2'>('aBranch', 'vec2');
	return { branch: pair.x.add(0.5).toUint(), species: pair.y };
}

/** Samples `branch` at `share` in [0, 1] of its live length. */
export function sampleBranch(
	{ curves, meta, motion }: BranchRows,
	growth: Scalar,
	branch: Node<'uint'>,
	share: Scalar
): BranchFrame {
	const points = [0, 1, 2, 3].map((row) => curves.read(branch, row).toVar());
	const [start, first, second, end] = points;
	const [grain, form] = [0, 1].map((row) => meta.read(branch, row).toVar());
	const localGrowth = growth
		.sub(second.w)
		.div(max(end.w.sub(second.w), 0.04))
		.clamp()
		.toVar();
	const t = share.mul(localGrowth).clamp(0, 0.9999).toVar();
	const rest = bezier(points, t);
	const tip = motion.read(branch, 1).xyz.mul(localGrowth).toVar();
	// Shape and slope of a beam that is fixed at its base and loaded at its tip.
	const shape = t.mul(t).mul(t.mul(-0.5).add(1.5));
	const slope = t.mul(t.mul(-1.5).add(3));
	const dir = rest.tangent.add(tip.mul(slope)).normalize().toVar();
	const rawSide = dir.cross(grain.xyz).toVar();
	const hasSide = rawSide.length().greaterThan(1e-3);
	const side = select(hasSide, rawSide.normalize(), vec3(1, 0, 0)).toVar();
	return {
		pos: rest.pos.add(motion.read(branch).xyz).add(tip.mul(shape)).toVar(),
		dir,
		side,
		out: side.cross(dir).normalize().toVar(),
		radius: mix(start.w, first.w, t).mul(localGrowth.sqrt()),
		localGrowth,
		depth: grain.w,
		padRadius: form.x,
		length: form.y,
		phase: form.z
	};
}

function bezier([start, first, second, end]: readonly Node<'vec4'>[], t: Scalar) {
	const s = t.oneMinus().toVar();
	const [ss, tt] = [s.mul(s).toVar(), t.mul(t).toVar()];
	return {
		pos: start.xyz
			.mul(ss.mul(s))
			.add(first.xyz.mul(ss.mul(t).mul(3)))
			.add(second.xyz.mul(s.mul(tt).mul(3)))
			.add(end.xyz.mul(tt.mul(t))),
		tangent: first.xyz
			.sub(start.xyz)
			.mul(ss.mul(3))
			.add(second.xyz.sub(first.xyz).mul(s.mul(t).mul(6)))
			.add(end.xyz.sub(second.xyz).mul(tt.mul(3)))
	};
}
