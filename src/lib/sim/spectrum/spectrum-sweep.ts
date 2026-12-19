/** Samples the nested contours into flat reusable metric scratch storage. */

import { lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { fitLiningDepth, fitSweepDepth } from './spectrum-clearance.ts';
import { type CellPose, stationWeights } from './spectrum-pose.ts';
import {
	type CellContext,
	type ClearancePlane,
	SLOTS,
	type SpectrumBuffers
} from './spectrum-types.ts';

const WALL_THICKNESS = 0.055;
const DIRECTIONS = new Float64Array(SLOTS * 3);
for (let slot = 0; slot < SLOTS; slot++) {
	const angle = (-3 * Math.PI) / 4 + (2 * Math.PI * slot) / SLOTS;
	const x = Math.cos(angle);
	const y = Math.sin(angle);
	const scale = Math.max(Math.abs(x), Math.abs(y));
	DIRECTIONS[slot * 3] = slot % 5 === 0 ? Math.sign(x) : x / scale;
	DIRECTIONS[slot * 3 + 1] = slot % 5 === 0 ? Math.sign(y) : y / scale;
	DIRECTIONS[slot * 3 + 2] = Math.hypot(DIRECTIONS[slot * 3], DIRECTIONS[slot * 3 + 1]);
}

/** Fills contour samples and ring-level shade scalars for one solved cell. */
export function buildCellSweep(
	context: CellContext,
	buffers: SpectrumBuffers,
	stations: number
): void {
	const { pose, contours, tones } = buffers;
	const lip = stations + 1;
	const aperture = lip + 1;
	const back = lip + 2;
	writeContours(context, pose, contours, lip);
	fitSweepDepth(contours, lip, pose, context.clearance);
	const limits = pose.depth < 0 ? context.clearance.inward : context.clearance.outward;
	const lead = stations > 1 ? coveLead(contours, lip, limits) : 1;
	const lining = fitLiningDepth(contours, aperture, pose.drop, context.clearance.inward);
	for (let step = 1; step <= stations; step++) {
		stationWeights(step / stations, pose.curve, pose.elbow, tones, 0);
		const forward = Math.min(tones[1], lerp(lead, 1, tones[0]));
		const depth = Math.max(0, -pose.depth) * forward;
		const shade = depth / (depth + 0.4);
		if (step < stations) writeStation(contours, step + 1, lip, tones[0], forward);
		tones[3 + step] = shade;
	}
	copyBacking(contours, aperture, lining);
	tones[3] = lip;
	tones[0] = 1 - pose.joint;
	tones[1] = lerp(1, 0.96, pose.cavity);
	tones[2] = lerp(1, lerp(0.96, 0.34, smoothstep(lining, 0.02, 0.5)), pose.cavity);
	contours[(back + 1) * SLOTS * 3] = pose.centerX;
	contours[(back + 1) * SLOTS * 3 + 1] = pose.centerY;
	contours[(back + 1) * SLOTS * 3 + 2] = pose.lipDepth - lining;
}

// The tangent-plane room is affine on every foot-to-lip ray. Reserve its
// foot intercept for the part of depth progress that runs ahead of radial travel.
function coveLead(points: Float64Array, lip: number, planes: readonly ClearancePlane[]): number {
	const stride = 3 * SLOTS;
	let lead = 1;
	for (let slot = 0; slot < stride; slot += 3) {
		const tip = lip * stride + slot;
		const depth = Math.abs(points[tip + 2]);
		if (depth === 0) continue;
		const foot = stride + slot;
		const x = points[tip];
		const y = points[tip + 1];
		for (const [u, v, offset] of planes) {
			const lipRoom = x * u + y * v + offset;
			const radialGain = (x - points[foot]) * u + (y - points[foot + 1]) * v;
			lead = Math.min(lead, (lipRoom - radialGain) / depth);
		}
	}
	return Math.max(0, lead);
}

function writeContours(
	{ scope, radius }: CellContext,
	pose: CellPose,
	points: Float64Array,
	lip: number
): void {
	const span = (scope.size[0] + scope.topSpan) / 4;
	const flare = (scope.topSpan - scope.size[0]) / 4;
	const shear = scope.topOffset / 2 + flare;
	const wall = Math.min(
		0.99,
		Math.max(pose.bevel * 2, WALL_THICKNESS / Math.max(0.01, radius * pose.tip))
	);
	const slit = 0.54 * pose.hollow * Math.min(2 * span, 2 * pose.centerY);
	const circle = pose.hollow ** 0.88;
	const width = openingAxis(pose, slit, 2 * span, 1.45, circle) * (1 - wall);
	const height = openingAxis(pose, slit, 2 * pose.centerY, 0.72, circle) * (1 - wall);
	for (let i = 0; i < SLOTS * 3; i += 3) {
		const u = DIRECTIONS[i];
		const v = DIRECTIONS[i + 1];
		const x = (span + flare * v) * u + shear * v;
		const y = pose.centerY * v;
		const chamfer = Math.min(1, (2 - 2 * pose.bevel) / (Math.abs(u) + Math.abs(v)));
		const circular =
			pose.round === 0
				? 1
				: Math.min(1, radius / Math.max(Math.sqrt(x * x + y * y), Number.EPSILON));
		const shape = lerp(chamfer, circular, pose.round);
		const inverse = (u / width) ** 2 + (v / height) ** 2;
		const hole = width > 0 && height > 0 ? DIRECTIONS[i + 2] / Math.sqrt(inverse) : 0;
		const foot = pose.foot * lerp(1, shape, 0.25 * pose.round);
		const rim = pose.tip * shape;
		writePoint(points, i, pose, x, y, 0);
		writePoint(points, i + SLOTS * 3, pose, x * foot, y * foot, 0);
		writeLip(points, i + lip * SLOTS * 3, pose, x * rim, y * rim);
		writeLip(points, i + (lip + 1) * SLOTS * 3, pose, x * rim * hole, y * rim * hole);
	}
}

function openingAxis(
	pose: CellPose,
	slit: number,
	size: number,
	exponent: number,
	circle: number
): number {
	return lerp(
		lerp(pose.hollow ** exponent, slit / Math.max(size, 1e-6), pose.window),
		circle,
		pose.round
	);
}

function writePoint(
	points: Float64Array,
	i: number,
	pose: CellPose,
	x: number,
	y: number,
	w: number
): void {
	points[i] = pose.centerX + x;
	points[i + 1] = pose.centerY + y;
	points[i + 2] = w;
}

function writeLip(points: Float64Array, i: number, pose: CellPose, x: number, y: number): void {
	writePoint(points, i, pose, x, y, pose.lipDepth + x * pose.slopeX + y * pose.slopeY);
}

function writeStation(
	points: Float64Array,
	ring: number,
	lip: number,
	radial: number,
	depth: number
): void {
	const stride = 3 * SLOTS;
	for (let i = 0; i < stride; i += 3) {
		const target = ring * stride + i;
		const tip = lip * stride + i;
		points[target] = lerp(points[stride + i], points[tip], radial);
		points[target + 1] = lerp(points[stride + i + 1], points[tip + 1], radial);
		points[target + 2] = points[tip + 2] * depth;
	}
}

function copyBacking(points: Float64Array, aperture: number, depth: number): void {
	const stride = 3 * SLOTS;
	for (let i = aperture * stride; i < (aperture + 1) * stride; i += 3) {
		points[i + stride] = points[i];
		points[i + stride + 1] = points[i + 1];
		points[i + stride + 2] = points[i + 2] - depth;
	}
}
