/** Seasonal size of an organ and its morph between bud, open floret and fruit (A8, A9). */

import {
	cos,
	float,
	mix,
	normalize,
	positionGeometry,
	select,
	sin,
	smoothstep,
	vec2,
	vec3
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { BloomSample } from '../../craft/season-tsl.ts';
import { ORGANS } from './cluster-forms.ts';
import type { ClusterFrame } from './cluster-pose.ts';
import type { StalkNodes } from './cluster-table.ts';

type Scalar = Node<'float'>;

/** Rim corners sit slightly outside the painted unit circle. */
const RIM_REACH = 1.08;

/** Seasonal state of one organ. */
export interface OrganState {
	/** `0` closed, `1` flat. */
	readonly open: Scalar;
	readonly fruiting: Scalar;
	readonly ripe: Scalar;
	/** Share of the cluster radius. */
	readonly radius: Scalar;
}

/** Shape of one organ around the end of its stalk. */
export interface OrganSurface {
	/** Offset in organ radii. */
	readonly offset: Node<'vec3'>;
	readonly normal: Node<'vec3'>;
	/** Position on the unfolded organ; the painted rim lies at length `1`. */
	readonly at: Node<'vec2'>;
}

/** Size and openness of the organ at the end of `stalk`. Scales come from the species table. */
export function organState(
	{ start, end }: StalkNodes,
	{ budWeight, bloomWeight, fruitWeight, ripeWeight }: BloomSample,
	{ flower: flowerScale, fruit: fruitScale }: Record<'flower' | 'fruit', Scalar>
): OrganState {
	const is = (organ: keyof typeof ORGANS) => start.w.sub(ORGANS[organ]).abs().lessThan(0.5);
	const [isBeads, isBract] = [is('beads'), is('bract')];
	// Racemes and cymes open from the base, so the far end still carries buds.
	const late = smoothstep(0.62, 1.05, end.y.add(end.x.mul(0.1))).mul(0.75);
	const open = smoothstep(0.15, 0.75, bloomWeight.sub(late.mul(bloomWeight))).toVar();
	const total = budWeight.add(bloomWeight).add(fruitWeight).max(1e-4);
	const fruiting = smoothstep(0.35, 0.65, fruitWeight.div(total)).toVar();
	const flower = budWeight.mul(0.5).add(bloomWeight.mul(mix(float(0.62), float(1), open)));
	const flowerRadius = flower.min(1).mul(flowerScale.sqrt());
	const fruitRadius = fruitWeight.sqrt().mul(fruitScale.sqrt()).mul(0.8);
	const lasting = budWeight.max(bloomWeight).max(fruitWeight);
	const radius = select(isBeads.or(isBract), lasting, flowerRadius.max(fruitRadius));
	return {
		open: select(isBeads, float(0), select(isBract, float(1), open.mul(fruiting.oneMinus()))),
		fruiting: select(isBeads, fruiting.mul(0.6), fruiting),
		ripe: ripeWeight.div(fruitWeight.max(1e-4)),
		radius: end.w.mul(radius)
	};
}

/** Vertex of a sphere that unfolds into a shallow cup. */
export function organSurface(
	{ start, end }: StalkNodes,
	frame: ClusterFrame,
	{ open, fruiting }: OrganState
): OrganSurface {
	const { x, y, z: ring } = positionGeometry;
	const latitude = ring.mul(ring.mul(0.17).add(0.7)).toVar();
	const flat = ring.mul(0.5 * RIM_REACH);
	const radius = mix(sin(latitude), flat, open).toVar();
	const depth = mix(cos(latitude), ring.mul(ring).mul(0.05).add(0.05), open);
	const isBract = start.w.greaterThan(1.5).and(start.w.lessThan(2.5));
	const isLong = isBract.or(start.w.greaterThan(2.5).and(fruiting.greaterThan(0.5)));
	const { facing, right, up } = organFrame(end.xyz.sub(start.xyz), frame, isLong);
	const stretch = select(isLong, vec2(0.34, 1.5), vec2(1)).toVar();
	const local = positionGeometry.xy.mul(radius).mul(stretch).toVar();
	const tilt = mix(radius, radius.mul(-0.35), open).toVar();
	return {
		offset: right
			.mul(local.x)
			.add(up.mul(local.y))
			.add(facing.mul(depth.mul(stretch.x))),
		normal: facing
			.mul(mix(cos(latitude), float(1), open).add(0.001))
			.add(right.mul(x.mul(tilt)))
			.add(up.mul(y.mul(tilt))),
		at: positionGeometry.xy.mul(flat)
	};
}

/** Florets look along their pedicel and away from the wall; straps and pods hang flat. */
function organFrame(along: Node<'vec3'>, frame: ClusterFrame, isLong: Node<'bool'>) {
	const pedicel = frame.side
		.mul(along.x)
		.add(frame.axis.mul(along.y))
		.add(frame.outward.mul(along.z));
	const open = pedicel.mul(1.1).add(frame.heading.mul(0.55));
	const facing = normalize(select(isLong, frame.heading, open)).toVar();
	// Tilted off every pedicel direction, so the cross product never vanishes.
	const right = normalize(vec3(0.013, 1, 0.021).cross(facing).add(frame.side.mul(1e-3))).toVar();
	return { facing, right, up: facing.cross(right).toVar() };
}
