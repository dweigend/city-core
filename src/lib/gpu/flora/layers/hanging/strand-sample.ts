/** Smooth curve and twist-free frame through the simulated nodes of a hanging strand (A5). */

import { float, floor, select, uint, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { HANGING_NODES } from '../../../../sim/flora/growers/hanging/hanging-types.ts';
import type { InstanceRows } from '../instance-rows.ts';

type Scalar = Node<'float'>;
type Direction = Node<'vec3'>;

/** Buffers of all hanging strands. */
export interface StrandRows {
	/** Four rows per strand, as in `HangingPlan.meta`. */
	readonly meta: InstanceRows;
	/** One row per simulated node. */
	readonly nodes: InstanceRows;
}

/** Frame at one share of a strand. */
export interface StrandFrame {
	readonly pos: Direction;
	readonly dir: Direction;
	/** Away from the wall. */
	readonly out: Direction;
	readonly side: Direction;
	readonly phase: Scalar;
}

const DOWN = vec3(0, -1, 0);

/** Samples `strand` at `share` in [0, 1] of its length. */
export function sampleStrand(rows: StrandRows, strand: Node<'uint'>, share: Scalar): StrandFrame {
	const normal = rows.meta.read(strand, 1).xyz.toVar();
	const { pos, tangent } = hermite(rows.nodes, strand, share);
	const dir = select(tangent.length().greaterThan(1e-5), tangent, DOWN).normalize().toVar();
	// Rotates the resting frame from down to the tangent, even where that points out of the wall.
	const restSide = DOWN.cross(normal);
	const turn = restSide.dot(dir).div(dir.y.oneMinus().max(1e-5));
	const rotated = restSide.sub(DOWN.add(dir).mul(turn));
	const side = select(dir.y.greaterThan(0.999), dir.cross(normal), rotated).normalize().toVar();
	return {
		pos,
		dir,
		side,
		out: side.cross(dir).normalize().toVar(),
		phase: rows.meta.read(strand, 2).w
	};
}

function hermite(nodes: InstanceRows, strand: Node<'uint'>, share: Scalar) {
	const last = uint(HANGING_NODES - 1);
	const scaled = share
		.clamp(0, 0.9999)
		.mul(float(HANGING_NODES - 1))
		.toVar();
	const i = floor(scaled).toUint().toVar();
	const t = scaled.sub(i.toFloat()).toVar();
	const before = select(i.greaterThan(uint(0)), i.sub(uint(1)), uint(0));
	const after = select(i.add(uint(2)).lessThan(last), i.add(uint(2)), last);
	const from = nodes.read(strand, i).xyz.toVar();
	const to = nodes.read(strand, i.add(uint(1))).xyz.toVar();
	const leaving = to.sub(nodes.read(strand, before).xyz).mul(0.5).toVar();
	const arriving = nodes.read(strand, after).xyz.sub(from).mul(0.5).toVar();
	const delta = to.sub(from).toVar();
	const quadratic = delta.mul(3).sub(leaving.mul(2)).sub(arriving).toVar();
	const cubic = leaving.add(arriving).sub(delta.mul(2)).toVar();
	const pos = from.add(leaving.add(quadratic.add(cubic.mul(t)).mul(t)).mul(t)).toVar();
	const tangent = leaving.add(quadratic.mul(2).add(cubic.mul(t).mul(3)).mul(t)).toVar();
	return { pos, tangent };
}
