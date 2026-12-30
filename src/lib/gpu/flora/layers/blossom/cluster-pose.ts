/** Hangs a cluster on its parent curve and swings it along an arc of fixed length (A8, A9). */

import { cos, float, normalize, select, sin, time, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { FloraUniforms } from '../../flora-uniforms.ts';

type Scalar = Node<'float'>;
type Direction = Node<'vec3'>;

/** Rest frame of a cluster in world axes. */
export interface ClusterFrame {
	readonly side: Direction;
	/** From the attachment to the far end of the cluster. */
	readonly axis: Direction;
	readonly outward: Direction;
	/** Horizontal direction away from the wall or stem. */
	readonly heading: Direction;
}

/** Swing of one cluster. */
export interface Swing {
	/** Unit direction of the deflection, perpendicular to the axis. */
	readonly toward: Direction;
	/** Angle between the attachment and the far end in radians. */
	readonly angle: Scalar;
	/** Cluster length in meters. */
	readonly length: Scalar;
}

/** Position and timing of one cluster in the wind. */
export interface SwingInput {
	readonly phase: Scalar;
	readonly length: Scalar;
	/** Swing angle in radians in a full wind. */
	readonly softness: Scalar;
}

/**
 * Frame of a hanging cluster, or of an upright head that leans along its heading. `azimuth` is in
 * radians; `lean` is the outward share of an upright axis.
 */
export function clusterFrame(azimuth: Scalar, isPendant: Node<'bool'>, lean: Scalar): ClusterFrame {
	const heading = vec3(cos(azimuth), 0, sin(azimuth)).toVar();
	const side = vec3(heading.z.negate(), 0, heading.x).toVar();
	const upright = normalize(vec3(0, 1, 0).add(heading.mul(lean)));
	const axis = select(isPendant, vec3(0, -1, 0), upright).toVar();
	// Side, axis and outward stay right-handed, so upright heads count outward toward the wall.
	const outward = select(isPendant, heading, side.cross(axis)).toVar();
	return { side, axis, outward, heading };
}

/** Steady lean downwind plus a slow oscillation. */
export function clusterSwing(
	{ axis }: ClusterFrame,
	{ windDirection, windStrength }: FloraUniforms,
	{ phase, length, softness }: SwingInput
): Swing {
	const flow = vec3(windDirection.x, 0, windDirection.y);
	const across = flow.sub(axis.mul(flow.dot(axis))).toVar();
	const gust = sin(time.mul(2.1).add(phase))
		.mul(0.5)
		.add(sin(time.mul(0.83).add(phase.mul(1.7))).mul(0.28));
	return {
		toward: across.div(across.length().max(1e-4)).toVar(),
		angle: windStrength.mul(softness).mul(gust.add(0.45)).toVar(),
		length
	};
}

/** Turns a vector that is fixed to the axis at share `along` of its length. */
export function swingVector(
	vector: Direction,
	{ axis }: ClusterFrame,
	{ toward, angle }: Swing,
	along: Scalar
): Direction {
	const turn = angle.mul(along).toVar();
	const [c, s] = [cos(turn).toVar(), sin(turn).toVar()];
	const [onAxis, onToward] = [vector.dot(axis).toVar(), vector.dot(toward).toVar()];
	return vector
		.add(axis.mul(onAxis.mul(c.sub(1)).sub(onToward.mul(s))))
		.add(toward.mul(onToward.mul(c.sub(1)).add(onAxis.mul(s))));
}

/** Point of the bent axis at share `along`. The arc keeps the rest length at every angle. */
export function swingAxis(
	{ axis }: ClusterFrame,
	{ toward, angle, length }: Swing,
	along: Scalar
): Direction {
	const half = angle.mul(along).mul(0.5).toVar();
	const isStraight = half.abs().lessThan(1e-3);
	const ratio = select(isStraight, float(1), sin(half).div(select(isStraight, float(1), half)));
	return axis
		.mul(cos(half))
		.add(toward.mul(sin(half)))
		.mul(length.mul(along).mul(ratio));
}
