/** Fits signed relief against neighboring profile faces and the ground. */

import { Plane } from 'three/src/math/Plane.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { Scope } from '../../envelope/envelope-scope.ts';
import { hashSeed, rng } from '../../seeded-random.ts';
import type { CellPose } from './spectrum-pose.ts';
import {
	type CellContext,
	type Clearance,
	type ClearancePlane,
	MAX_INWARD_DEPTH,
	SLOTS
} from './spectrum-types.ts';

const EPSILON = 1e-6;
const FLOAT_CLEARANCE = 2e-5;

/** Builds outward supporting planes grouped by profile band. */
export function profilePlanes(profile: Scope['profile']): Plane[][] {
	const first = new Vector3();
	const second = new Vector3();
	const third = new Vector3();
	return profile.slice(1).map((top, row) => {
		const bottom = profile[row];
		return bottom.ring.map(([x, z], edge) => {
			const [nextX, nextZ] = bottom.ring[(edge + 1) % bottom.ring.length];
			const [topX, topZ] = top.ring[edge];
			return new Plane().setFromCoplanarPoints(
				first.set(x, bottom.y, z),
				second.set(nextX, bottom.y, nextZ),
				third.set(topX, top.y, topZ)
			);
		});
	});
}

/** Separates converging inward and outward normal cones at each profile face. */
export function clearanceForScope(scope: Scope, bands = profilePlanes(scope.profile)): Clearance {
	const inward: ClearancePlane[] = [];
	const outward: ClearancePlane[] = [];
	if (bands.length === 0) return { inward, outward };
	const bottom = scope.profile[0].y;
	const top = scope.profile[scope.profile.length - 1].y;
	const ground = new Plane(new Vector3(0, -1, 0), bottom);
	const roof = new Plane(new Vector3(0, 1, 0), -top);
	const uAxis = new Vector3(...scope.u);
	const vAxis = new Vector3(...scope.v);
	const normal = new Vector3(...scope.w);
	const origin = new Vector3(...scope.origin);
	for (const plane of [ground, roof, ...neighborPlanes(scope, bands)]) {
		const u = plane.normal.dot(uAxis);
		const v = plane.normal.dot(vAxis);
		const offset = plane.distanceToPoint(origin);
		const angle = 1 - plane.normal.dot(normal);
		if (angle <= EPSILON) continue;
		const center =
			offset +
			(u * (scope.size[0] + scope.topSpan + 2 * scope.topOffset)) / 4 +
			(v * scope.size[1]) / 2;
		const factor = 0.9 / angle;
		if (center > EPSILON) outward.push([u * factor, v * factor, offset * factor]);
		if (center <= EPSILON) inward.push([-u * factor, -v * factor, -offset * factor]);
	}
	if (scope.w[1] < -EPSILON) {
		const factor = -1 / scope.w[1];
		outward.push([scope.u[1] * factor, scope.v[1] * factor, (scope.origin[1] - bottom) * factor]);
	}
	return { inward, outward };
}

/** Prepares stable per-scope inputs once per Envelope layout. */
export function prepareCellContexts(
	scopes: readonly Scope[],
	seed: number
): readonly CellContext[] {
	const cache = new Map<Scope['profile'], Plane[][]>();
	return scopes.map((scope) => {
		const bands = cache.get(scope.profile) ?? profilePlanes(scope.profile);
		cache.set(scope.profile, bands);
		const sample = rng(hashSeed(seed, 'spectrum', scope.key));
		return {
			scope,
			radius: cellRadius(scope),
			clearance: clearanceForScope(scope, bands),
			activation: sample(),
			handedness: sample(),
			drift: sample(),
			accent: sample(),
			mineral: sample(),
			lining: sample()
		};
	});
}

/** Fits the outer lip against the sign-specific room, reducing inward tilt first. */
export function fitSweepDepth(
	points: Float64Array,
	lip: number,
	pose: CellPose,
	clearance: Clearance
): void {
	const first = lip * SLOTS * 3;
	const end = first + 2 * SLOTS * 3;
	const inward = pose.lipDepth < 0;
	const planes = inward ? clearance.inward : clearance.outward;
	if (!inward && planes.length === 0) return;
	const slope = inward ? fitInwardSlope(points, first, end, pose.lipDepth, planes) : 1;
	let scale = 1;
	for (let i = first; i < end; i += 3) {
		const room = depthRoom(points[i], points[i + 1], planes, inward ? MAX_INWARD_DEPTH : Infinity);
		const depth = Math.abs(pose.lipDepth + slope * (points[i + 2] - pose.lipDepth));
		if (depth > room) scale = Math.min(scale, room / depth);
	}
	const fitted = pose.lipDepth * scale;
	pose.depth *= scale;
	for (let i = first; i < end; i += 3) {
		points[i + 2] = fitted + (points[i + 2] - pose.lipDepth) * slope * scale;
	}
	pose.lipDepth = fitted;
	pose.slopeX *= slope * scale;
	pose.slopeY *= slope * scale;
}

/** Fits an extrusion along -w against inward clearance at the aperture. */
export function fitLiningDepth(
	points: Float64Array,
	opening: number,
	requested: number,
	planes: readonly ClearancePlane[]
): number {
	if (requested <= 0) return 0;
	const start = opening * SLOTS * 3;
	let depth = requested;
	for (let i = start; i < start + SLOTS * 3; i += 3) {
		const room = depthRoom(points[i], points[i + 1], planes, MAX_INWARD_DEPTH);
		depth = Math.min(depth, room + points[i + 2]);
	}
	return Math.max(0, depth);
}

function fitInwardSlope(
	points: Float64Array,
	first: number,
	end: number,
	depth: number,
	planes: readonly ClearancePlane[]
): number {
	let slope = 1;
	for (let i = first; i < end; i += 3) {
		const tilt = depth - points[i + 2];
		if (tilt <= 0) continue;
		const room = depthRoom(points[i], points[i + 1], planes, MAX_INWARD_DEPTH);
		slope = Math.min(slope, (room + depth) / tilt);
	}
	return Math.max(0, slope);
}
function depthRoom(x: number, y: number, planes: readonly ClearancePlane[], max: number): number {
	let room = max;
	for (const plane of planes) room = Math.min(room, x * plane[0] + y * plane[1] + plane[2]);
	return Math.max(0, room - FLOAT_CLEARANCE);
}
function neighborPlanes(scope: Scope, bands: readonly Plane[][]): Plane[] {
	if (bands.length === 1) return bands[0];
	const row = Math.max(0, scope.profile.findIndex(({ y }) => y > scope.y0 + EPSILON) - 1);
	const edge = scope.context.edgeIndex;
	return bands
		.slice(Math.max(0, row - 1), row + 2)
		.flatMap((band) => [
			band[(edge + band.length - 1) % band.length],
			band[edge],
			band[(edge + 1) % band.length]
		]);
}

function cellRadius({ size: [bottom, height], topOffset, topSpan }: Scope): number {
	if (height <= 0) return 0;
	const halfSpan = (bottom + topSpan) / 4;
	const radius = Math.min(
		height / 2,
		(halfSpan * height) / Math.hypot(topOffset, height),
		(halfSpan * height) / Math.hypot(topOffset + topSpan - bottom, height)
	);
	return Math.min(radius, Math.min(bottom, topSpan) / 2 + radius * 0.08);
}
