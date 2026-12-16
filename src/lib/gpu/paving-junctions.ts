/** Fills pavement corners and joins trimmed ribbon ends with curved shoulders at structural edits. */

import { CubicBezierCurve, MathUtils, QuadraticBezierCurve, Vector2 } from 'three/webgpu';
import type { Point, Ring } from '../sim/grid/planar-geometry.ts';
import { across, type Junction, type Street } from '../sim/paths/street-graph.ts';
import type { FlowView } from './flow-view.ts';
import { Paint } from './paving-triangles.ts';
import type { Hub, Mouth } from './ribbon-hubs.ts';
import { ink } from './ribbon-selection.ts';
import { margins } from './street-strip.ts';

type Front = ReturnType<typeof front>;
const smoothSamples = 6;
const straight = MathUtils.degToRad(175);
const shoulder = { share: 0.43, samples: 10 };

/** Rounds a corner only when successive margins border the same parcel. */
export function streetJunction(view: FlowView, node: Junction): Paint {
	const paint = new Paint();
	const fronts = node.links
		.filter((edge) => edge.open && edge.rank !== 'bridge')
		.map((edge) => front(view, node, edge))
		.sort((first, last) => first.angle - last.angle);
	if (fronts.length < 2) return paint;
	for (const [i, first] of fronts.entries()) {
		if (view.squares.has(first.cell)) continue;
		const last = fronts[(i + 1) % fronts.length];
		paint.fan(node.point, corner(first, last, node.radius), ink.stone, node.flow);
	}
	return paint;
}

/** Uses a terminal cap, a continuous bend or a fan according to the number of open arms. */
export function ribbonJunction(node: Junction, hub: Hub): Paint {
	const paint = new Paint();
	const { arms, point, code } = hub;
	if (arms.length === 1) terminal(paint, node, hub, arms[0]);
	if (arms.length === 2) bend(paint, node, hub);
	if (arms.length < 3) return paint;
	const angle = (arm: Mouth) => arm.point.clone().sub(point).angle();
	arms.sort((first, last) => angle(first) - angle(last));
	for (const [i, arm] of arms.entries()) {
		const next = arms[(i + 1) % arms.length];
		paint.fan(point.toArray(), fillet(arm, next), code, node.flow);
	}
	return paint;
}

function front(view: FlowView, node: Junction, edge: Street) {
	const point = new Vector2(...node.point);
	const axis = new Vector2(...across(edge, node).point).sub(point).normalize();
	const lateral = new Vector2(-axis.y, axis.x);
	const { left, right } = view.widths[edge.index];
	const forward = node === edge.from;
	return {
		axis,
		angle: axis.angle(),
		length: edge.length,
		cell: forward ? edge.cell : edge.other,
		other: forward ? edge.other : edge.cell,
		left: point.clone().addScaledVector(lateral, forward ? left : right),
		right: point.clone().addScaledVector(lateral, forward ? -right : -left)
	};
}

function corner(first: Front, last: Front, radius: number): Ring {
	const start = first.left;
	const end = last.right;
	const bevel = [start.toArray(), end.toArray()];
	const angle = MathUtils.euclideanModulo(last.angle - first.angle, 2 * Math.PI);
	if (angle >= straight || angle < 1e-5 || first.cell < 0 || first.cell !== last.other)
		return bevel;
	const along = end.clone().sub(start);
	const before = along.cross(last.axis) / Math.sin(angle);
	const after = along.cross(first.axis) / Math.sin(angle);
	const entry = Math.min(radius, first.length - before);
	const exit = Math.min(radius, last.length - after);
	if (Math.min(entry, exit, before + entry, after + exit) <= 0) return bevel;
	const pivot = start.clone().addScaledVector(first.axis, before);
	const curve = new QuadraticBezierCurve(
		pivot.clone().addScaledVector(first.axis, entry),
		pivot,
		pivot.clone().addScaledVector(last.axis, exit)
	);
	return [bevel[0], ...curve.getPoints(smoothSamples).map((point) => point.toArray()), bevel[1]];
}

function fillet(first: Mouth, last: Mouth): Ring {
	const [left, right] = margins(first);
	const start = new Vector2(...left);
	const end = new Vector2(...margins(last)[1]);
	const handle = shoulder.share * start.distanceTo(end);
	const curve = new CubicBezierCurve(
		start,
		start.clone().addScaledVector(first.axis, -handle),
		end.clone().addScaledVector(last.axis, -handle),
		end
	);
	return [right, ...curve.getPoints(shoulder.samples).map((point) => point.toArray())];
}

function bend(paint: Paint, node: Junction, { point, arms, code }: Hub): void {
	const [first, last] = arms;
	const curve = new QuadraticBezierCurve(first.point, point, last.point);
	const angle = Math.acos(MathUtils.clamp(-first.axis.dot(last.axis), -1, 1));
	const steps = Math.max(2, Math.ceil(angle * 9));
	let [right, left] = margins(first);
	for (let i = 1; i <= steps; i++) {
		const share = i / steps;
		const half = MathUtils.lerp(first.half, last.half, share);
		const next = margins({ point: curve.getPoint(share), axis: curve.getTangent(share), half });
		paint.fan(right, [left, next[0], next[1]], code, node.flow);
		[left, right] = next;
	}
}

function terminal(paint: Paint, node: Junction, hub: Hub, arm: Mouth): void {
	const { point, code } = hub;
	if (arm.point.clone().sub(point).dot(arm.axis) <= 0) return;
	const flare = hub.square || node.landing;
	const base = point.clone();
	if (!flare) base.addScaledVector(arm.axis, arm.half * 0.7);
	const spread = flare ? Math.min(arm.half, base.distanceTo(arm.point) * 0.45) : -arm.half * 0.25;
	let [left, right] = margins(arm);
	for (let i = 1; i <= smoothSamples; i++) {
		const share = i / smoothSamples;
		const center = arm.point.clone().lerp(base, share);
		const next = margins({ ...arm, point: center, half: arm.half + spread * share ** 2 });
		paint.fan(right, [left, next[0], next[1]], code, node.flow);
		[left, right] = next;
	}
	const tip = base.clone().addScaledVector(arm.axis, -arm.half);
	const cap = new QuadraticBezierCurve(new Vector2(...left), tip, new Vector2(...right));
	paint.fan(
		base.toArray(),
		cap.getPoints(smoothSamples).map((vertex): Point => vertex.toArray()),
		code,
		node.flow
	);
}
