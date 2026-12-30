/** Curve, wall relief, sway and growth of climbing vines (A5, A8). */

import {
	cos,
	float,
	floor,
	max,
	mix,
	mx_noise_float,
	select,
	sin,
	time,
	uint,
	vec3
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { CLIMB_NODES } from '../../../../sim/flora/growers/climbing/climb-types.ts';
import type { FloraUniforms } from '../../flora-uniforms.ts';
import type { InstanceRows } from '../instance-rows.ts';

type Scalar = Node<'float'>;
type Direction = Node<'vec3'>;

/** Largest lift of free shoots off the wall in meters. */
const RELIEF = 0.14;

/** Buffers of all climbing vines. */
export interface VineRows {
	/** Three rows per vine, as in `ClimbPlan.meta`. */
	readonly meta: InstanceRows;
	/** One row per node, position and relief. */
	readonly nodes: InstanceRows;
}

/** Frame at one share of the grown part of a vine. */
export interface VineFrame {
	readonly pos: Direction;
	readonly dir: Direction;
	/** Outward wall normal, which never flips. */
	readonly wallNormal: Direction;
	readonly side: Direction;
	/** `0` on clinging stems, `1` on free shoots. */
	readonly relief: Scalar;
	readonly localGrowth: Scalar;
	readonly phase: Scalar;
	readonly depth: Scalar;
}

/** Samples `vine` at `share` in [0, 1] of its live length. */
export function sampleVine(
	{ meta, nodes }: VineRows,
	{ growth, windStrength }: FloraUniforms,
	vine: Node<'uint'>,
	share: Scalar
): VineFrame {
	const [wall, along, life] = [0, 1, 2].map((row) => meta.read(vine, row).toVar());
	const span = max(life.y.sub(life.x), 0.04);
	const localGrowth = growth.climbers.sub(life.x).div(span).clamp().toVar();
	const { pos, tangent, relief } = hermite(nodes, vine, share.mul(localGrowth));
	const lifted = pos.add(wall.xyz.mul(relief.mul(RELIEF))).toVar();
	const dir = tangent.normalize().toVar();
	const rawSide = dir.cross(wall.xyz);
	const freedom = relief.pow(1.5).mul(windStrength).mul(0.16);
	return {
		pos: lifted.add(sway(lifted, wall.xyz, along).mul(freedom)).toVar(),
		dir,
		wallNormal: wall.xyz,
		side: select(rawSide.length().greaterThan(1e-3), rawSide.normalize(), along.xyz).toVar(),
		relief,
		localGrowth,
		phase: along.w,
		depth: life.z
	};
}

function hermite(nodes: InstanceRows, vine: Node<'uint'>, share: Scalar) {
	const last = uint(CLIMB_NODES - 1);
	const scaled = share
		.clamp(0, 0.9999)
		.mul(float(CLIMB_NODES - 1))
		.toVar();
	const i = floor(scaled).toUint().toVar();
	const t = scaled.sub(i.toFloat()).toVar();
	const before = nodes.read(vine, select(i.greaterThan(uint(0)), i.sub(uint(1)), uint(0)));
	const from = nodes.read(vine, i).toVar();
	const to = nodes.read(vine, i.add(uint(1))).toVar();
	const after = nodes.read(vine, select(i.lessThan(last.sub(uint(1))), i.add(uint(2)), last));
	const leaving = to.xyz.sub(before.xyz).mul(0.5).toVar();
	const arriving = after.xyz.sub(from.xyz).mul(0.5).toVar();
	const delta = to.xyz.sub(from.xyz).toVar();
	const quadratic = delta.mul(3).sub(leaving.mul(2)).sub(arriving).toVar();
	const cubic = leaving.add(arriving).sub(delta.mul(2)).toVar();
	return {
		pos: from.xyz.add(leaving.add(quadratic.add(cubic.mul(t)).mul(t)).mul(t)),
		tangent: leaving.add(quadratic.mul(2).add(cubic.mul(t).mul(3)).mul(t)),
		relief: mix(from.w, to.w, t).toVar()
	};
}

/** Slow wave along the wall that breathes with passing gusts, in shares of the freedom. */
function sway(pos: Direction, wallNormal: Direction, along: Node<'vec4'>): Direction {
	const drift = vec3(time.mul(-0.38), time.mul(0.12), time.mul(-0.24));
	const gust = mx_noise_float(pos.mul(vec3(0.16, 0.14, 0.16)).add(drift))
		.mul(0.5)
		.add(0.5);
	const turn = along.w.mul(Math.PI * 2);
	const wave = sin(time.mul(1.85).add(turn).add(pos.y.mul(0.45))).toVar();
	const breath = cos(time.mul(1.35).add(along.w.mul(5.3)).add(pos.x.mul(0.35)));
	return along.xyz
		.mul(gust.saturate().mul(0.6).add(0.4).mul(wave))
		.add(wallNormal.mul(breath.mul(0.45).add(0.25)))
		.add(vec3(0, wave.mul(0.22), 0));
}
