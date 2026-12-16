/** Tessellates a street or its marked walk at demand and stair transitions, once per edit. */

import { MathUtils } from 'three/webgpu';
import { dot, midpoint, mix, type Point, subtract } from '../sim/grid/planar-geometry.ts';
import { direction, normal } from '../sim/paths/planar-axis.ts';
import type { Street } from '../sim/paths/street-graph.ts';
import type { FlowView } from './flow-view.ts';
import { Paint } from './paving-triangles.ts';
import type { Mouth } from './ribbon-hubs.ts';
import type { Run } from './ribbon-runs.ts';
import { ink, stairs } from './ribbon-selection.ts';

type Ends = readonly [Point, Point, Point, Point];
const shortRun = 6;
const minimumTreads = 3;

/** Extends the public margins to either side of the plan axis, except across a civic square. */
export function streetStrip(view: FlowView, edge: Street): Paint {
	const { left, right } = view.widths[edge.index];
	const [u, v] = normal(edge.from.point, edge.to.point);
	const offset = ([x, z]: Point, width: number): Point => [x + width * u, z + width * v];
	const first = view.squares.has(edge.cell) ? 0 : left;
	const last = view.squares.has(edge.other) ? 0 : -right;
	const { from, to } = edge;
	return strip(
		view,
		edge,
		[
			offset(from.point, first),
			offset(from.point, last),
			offset(to.point, first),
			offset(to.point, last)
		],
		ink.stone
	);
}

/** Draws a marked route on the same station axis as its underlying street. */
export function markedStrip(view: FlowView, edge: Street, run?: Run): Paint {
	if (!run) return new Paint();
	const [left, right] = margins(run.end);
	return strip(view, edge, [...margins(run.start), right, left], run.code);
}

/** Left and right limits looking outwards from a junction. */
export function margins({ axis, half, point }: Mouth): [Point, Point] {
	const x = -axis.y * half;
	const z = axis.x * half;
	return [
		[point.x + x, point.y + z],
		[point.x - x, point.y - z]
	];
}

function strip(view: FlowView, edge: Street, ends: Ends, code: number): Paint {
	const paint = new Paint();
	const { from, to, length } = edge;
	const width = view.widths[edge.index];
	const heading = direction(from.point, to.point);
	const angle = (Math.atan2(heading[1], heading[0]) + Math.PI) % Math.PI;
	const stair = (stairs.first + Math.round((stairs.steps * angle) / Math.PI)) << 16;
	const clearance = Math.max(width.left, width.right) + stairs.pitch;
	const low = from.radius + clearance;
	const high = length - to.radius - clearance;
	const climb = edge.profile === 'stair' && high - low >= minimumTreads * stairs.pitch;
	const [first, last] = stations(ends, edge, heading);
	const cuts = climb ? [low, high] : [];
	if (length > shortRun) cuts.push(length / 2);
	const stops = [
		first,
		...cuts.filter((at) => at > first && at < last).sort((left, right) => left - right),
		last
	];
	const section = (at: number) => {
		const share = (at - first) / (last - first);
		const flow = flowAt(edge, MathUtils.clamp(at / length, 0, 1));
		return [0, 1].map((i) => ({ point: mix(ends[i], ends[i + 2], share), flow }));
	};
	let start = section(first);
	for (let i = 1; i < stops.length; i++) {
		const end = section(stops[i]);
		const steps = climb && stops[i - 1] >= low && stops[i] <= high;
		const packed = steps ? code | stair : code;
		for (const { point, flow } of [start[0], end[0], end[1], start[0], end[1], start[1]])
			paint.vertex(point, packed, flow);
		start = end;
	}
	return paint;
}

function flowAt({ length, flow, from, to }: Street, share: number): number {
	if (length <= shortRun) return MathUtils.lerp(from.flow, to.flow, share);
	return MathUtils.lerp(flow, share < 0.5 ? from.flow : to.flow, Math.abs(1 - 2 * share));
}

function stations(ends: Ends, edge: Street, heading: Point): [number, number] {
	const along = (i: number) =>
		dot(heading, subtract(midpoint(ends[i], ends[i + 1]), edge.from.point));
	const near = along(0);
	const far = along(2);
	return far - near > shortRun ? [near, far] : [0, edge.length];
}
