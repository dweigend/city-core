/** Fits a horizontal bridge axis between the centers of its two approach streets. */

import { CubicBezierCurve } from 'three/src/extras/curves/CubicBezierCurve.js';
import { smoothstep } from 'three/src/math/MathUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import { direction, dot, type Point } from '../grid/planar-geometry.ts';
import { across, type Junction, type Street } from './street-graph.ts';
import type { StreetWidth } from './street-widths.ts';

/** Survey station measured along a bridge from the first ramp foot. */
export interface BridgeSection {
	/** Center in world XZ meters. */
	readonly point: Point;
	/** Unit left normal in plan. */
	readonly normal: Point;
	/** Distance along the curved axis in meters. */
	readonly at: number;
	/** Half-width in meters, including any flare at the street. */
	readonly half: number;
	/** Supporting street index at a fitted foot, if present. */
	readonly street?: number;
}

/** Direction and space available to reach one landing from inland. */
export interface Approach {
	readonly point: Point;
	/** Unit heading toward water. */
	readonly axis: Point;
	/** Available approach length in meters. */
	readonly available: number;
	/** Street and its width in the direction toward water. */
	readonly link?: Street;
	readonly width?: StreetWidth;
}

/** Axis geometry before vertical fitting. */
export interface BridgeAxis {
	readonly sections: readonly BridgeSection[];
	/** Central length in meters, excluding the ramps. */
	readonly span: number;
	readonly curved: boolean;
}

/** Horizontal length of either ramp in meters. */
export const ramp = 9;
const stationSpacing = 0.75;
const continuationTurn = { minCosine: 0.25, maxCosine: 0.97, cornerShare: 0.7 };

/** Applies the asymmetric setback of the selected inland street. */
export function approach(node: Junction, axis: Point, widths: readonly StreetWidth[]): Approach {
	for (const link of node.links) {
		if (!link.open || link.rank === 'bridge') continue;
		const heading = direction(across(link, node).point, node.point);
		if (dot(heading, axis) < 1 - 1e-6) continue;
		const cut = widths[link.index];
		const width = link.to === node ? cut : { left: cut.right, right: cut.left };
		return { point: node.point, axis, available: link.length, link, width };
	}
	return { point: node.point, axis, available: ramp };
}

/** A short bank connector can seat its foot one bend inland on the continuous quay. */
export function continueQuay(
	node: Junction,
	head: Approach,
	widths: readonly StreetWidth[]
): Approach {
	const { link } = head;
	if (!link || link.other >= 0 || link.length > node.radius) return head;
	const bend = across(link, node);
	const street = bend.links.find(
		(edge) => edge !== link && edge.open && edge.rank === 'quay' && edge.side >= 0 && edge.other < 0
	);
	if (!street) return head;
	const axis = direction(across(street, bend).point, bend.point);
	const cosine = dot(axis, head.axis);
	const { minCosine, maxCosine, cornerShare } = continuationTurn;
	if (cosine < minCosine || cosine > maxCosine) return head;
	const turn = approach(bend, axis, widths);
	return { ...turn, available: Math.min(turn.available, cornerShare * bend.radius) };
}

/** Keeps the two grade breaks and the exact approach tangents as explicit stations. */
export function bridgeAxis(first: Approach, last: Approach, width: number): BridgeAxis {
	const start = seat(first, width);
	const end = seat(last, width);
	const chord = end.point.clone().sub(start.point);
	const handle = chord.length() / 3;
	// No hardcoded C/S bend caps here: fitDeck() rejects folded rails and grade violations.
	const curve = new CubicBezierCurve(
		start.point,
		start.point.clone().addScaledVector(start.tangent, handle),
		end.point.clone().addScaledVector(end.tangent, handle),
		end.point
	);
	const length = curve.getLength();
	const span = length - 2 * ramp;
	const sections: BridgeSection[] = [];
	if (span <= 0) return { span, sections, curved: false };
	for (const at of stations(length)) {
		const fraction = at / length;
		const point = curve.getPointAt(fraction).toArray();
		const foot = at < length / 2 ? start : end;
		const half = foot.half + (width / 2 - foot.half) * taper(at, span);
		let axis = curve.getTangentAt(fraction);
		if (at === 0) axis = start.tangent;
		if (at === length) axis = end.tangent.clone().negate();
		const street = at === 0 || at === length ? foot.street : undefined;
		sections.push({ point, normal: [-axis.y, axis.x], at, half, street });
	}
	const curved =
		Math.abs(start.tangent.cross(chord)) > 1e-6 ||
		Math.abs(start.tangent.cross(end.tangent)) > 1e-6;
	return { sections, span, curved };
}

/** Smooth transition from the foot to the full slab width and curb height. */
export function taper(at: number, span: number): number {
	return smoothstep(Math.min(at, span + 2 * ramp - at), 0, ramp);
}

/** Offsets a station in meters toward its left rail. */
export function offset({ point, normal }: BridgeSection, shift: number): Point {
	return [point[0] + normal[0] * shift, point[1] + normal[1] * shift];
}

function seat(head: Approach, width: number) {
	const { left, right } = head.width ?? { left: width / 2, right: width / 2 };
	const tangent = new Vector2(...head.axis);
	const lateral = new Vector2(-tangent.y, tangent.x);
	const point = new Vector2(...head.point)
		.addScaledVector(tangent, -Math.min(head.available, ramp))
		.addScaledVector(lateral, (left - right) / 2);
	return { point, tangent, half: (left + right) / 2, street: head.link?.index };
}

function* stations(length: number): Generator<number> {
	let start = 0;
	for (const stop of [ramp, length - ramp, length]) {
		const count = Math.ceil((stop - start) / stationSpacing);
		for (let i = 0; i < count; i++) yield start + ((stop - start) * i) / count;
		start = stop;
	}
	yield length;
}
