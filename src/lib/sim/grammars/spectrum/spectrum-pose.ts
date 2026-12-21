/** Fits a tilted lip to the cell's projected and depth extents. */

import { clamp, lerp, smoothstep } from 'three/src/math/MathUtils.js';
import type { SpectrumParams } from './spectrum-params.ts';
import {
	type CellContext,
	CURVED_STATIONS,
	LIP_DEPTH_SHARE,
	MAX_INWARD_DEPTH
} from './spectrum-types.ts';

/** Metric sweep and cavity controls with reusable scalar fields. */
export interface CellPose {
	centerX: number;
	centerY: number;
	depth: number;
	lipDepth: number;
	slopeX: number;
	slopeY: number;
	foot: number;
	tip: number;
	bevel: number;
	curve: number;
	elbow: number;
	round: number;
	hollow: number;
	window: number;
	drop: number;
	cavity: number;
	joint: number;
}

const STATION_THRESHOLD = 1e-3;
const MAX_TURN = (78 * Math.PI) / 180;
const MAX_BEND = (38 * Math.PI) / 180;

/** Creates reusable scalar storage for the per-cell pose. */
export function createCellPose(): CellPose {
	return {
		centerX: 0,
		centerY: 0,
		depth: 0,
		lipDepth: 0,
		slopeX: 0,
		slopeY: 0,
		foot: 0,
		tip: 0,
		bevel: 0,
		curve: 0,
		elbow: 0,
		round: 0,
		hollow: 0,
		window: 0,
		drop: 0,
		cavity: 0,
		joint: 0
	};
}

/** Limits tilt by the symmetric foot/tip hinge and returns its slope. */
export function fitAxis(
	foot: number,
	tip: number,
	depth: number,
	room: number,
	angle: number
): number {
	const maxRise = Math.min(room, (2 * tip * depth) / (foot + tip));
	const extent = 2 * tip;
	return (
		-Math.sign(angle) *
		Math.min(Math.tan(Math.abs(angle)), maxRise / Math.max(extent, Number.EPSILON))
	);
}

/** Fits the geometry controls, optionally writing into caller-owned storage. */
export function solveCellPose(
	context: CellContext,
	params: Readonly<SpectrumParams>,
	pose = createCellPose()
): CellPose {
	const { scope, radius } = context;
	const fade = smoothstep(radius, 0.04, 0.28);
	const active = smoothstep(
		context.activation,
		0.32 * params.variation,
		0.32 * params.variation + 0.34
	);
	const varied = smoothstep(params.variation, 0, 0.6);
	const flush = varied * (1 - smoothstep(active, 0.05, 0.5));
	const amount = params.relief * lerp(1, active * 1.28, params.variation) * (1 - flush);
	const inward = Math.min(MAX_INWARD_DEPTH, radius * 1.12) * fade;
	const outward = Math.min(2.55, radius * 1.65) * fade;
	pose.depth =
		Math.sign(amount) * Math.min(1, Math.abs(amount)) ** 1.35 * (amount < 0 ? inward : outward);
	const gap = Math.max(params.gap, Math.min(0.06, Math.max(0, -pose.depth) * 0.1));
	const mask = smoothstep(-params.relief, 0, 0.18) * (1 - active);
	pose.hollow = params.hollow * fade * (1 - mask * varied);
	pose.window = flush * smoothstep(params.hollow, 0.25, 0.55) * smoothstep(params.relief, 0, 0.24);
	const recess = Math.min(0.56 * fade, Math.max(0, inward + Math.min(0, pose.depth)));
	const drop = pose.hollow * (1 - params.taper * 0.92) * (Math.max(0, pose.depth) + recess);
	pose.drop = lerp(drop, recess, pose.window);
	pose.cavity = smoothstep(pose.hollow, 0.06, 0.38) * (1 - mask);
	pose.joint = 0.2 * smoothstep(gap, 0.03, 0.2);
	pose.foot = 1 - gap;
	const contraction = amount < 0 ? 0.77 : 1 - pose.hollow * 0.47;
	const scale =
		1 - smoothstep(Math.abs(amount), 0, 0.24) * fade * params.taper ** 1.2 * contraction;
	pose.tip = Math.min(pose.foot * Math.max(0.08, scale), pose.foot - 0.07);
	pose.bevel = chamfer(params) * fade * (1 - flush);
	pose.centerX = (scope.size[0] + scope.topSpan + 2 * scope.topOffset) / 4;
	pose.centerY = scope.size[1] / 2;
	pose.round = params.round;
	fitLipPlane(context, params, pose);
	return pose;
}

/** Picks the subdivision count at the planar end of the spectrum. */
export function activeStations({ curve, elbow }: CellPose): number {
	return curve < STATION_THRESHOLD && elbow < STATION_THRESHOLD ? 1 : CURVED_STATIONS;
}

/** Writes radial and depth weights into adjacent scalar locations. */
export function stationWeights(
	t: number,
	curve: number,
	elbow: number,
	weights: Float64Array,
	offset: number
): void {
	const cove = curve * smoothstep(curve, STATION_THRESHOLD, 4 * STATION_THRESHOLD);
	const bend = elbow * smoothstep(elbow, STATION_THRESHOLD, 4 * STATION_THRESHOLD);
	const angle = (t * Math.PI) / 2;
	weights[offset] = lerp(lerp(t, 1 - Math.cos(angle), cove), t * t * (3 - 2 * t), bend);
	weights[offset + 1] = lerp(lerp(t, Math.sin(angle), cove), t, bend);
}

function fitLipPlane(
	{ scope, handedness, radius }: CellContext,
	params: Readonly<SpectrumParams>,
	pose: CellPose
): void {
	pose.curve = curveWeight(params);
	pose.elbow = smoothstep(Math.abs(params.bend), 0, 0.24);
	const halfWidth = Math.max(scope.size[0], scope.topSpan) / 2 + Math.abs(scope.topOffset);
	const distance = Math.abs(pose.depth);
	const room = 2 * distance * (1 - LIP_DEPTH_SHARE);
	const activity = smoothstep(distance, 0, 0.11) * smoothstep(radius, 0, 0.08);
	const direction = handedness < 0.5 ? lerp(1, -1, smoothstep(params.variation, 0.15, 0.55)) : 1;
	const x = fitAxis(
		halfWidth * pose.foot,
		halfWidth * pose.tip,
		distance,
		room,
		direction * params.turn * MAX_TURN * activity
	);
	const y = fitAxis(
		pose.centerY * pose.foot,
		pose.centerY * pose.tip,
		distance,
		room,
		-params.bend * MAX_BEND * activity
	);
	const support = pose.tip * (Math.abs(x) * halfWidth + Math.abs(y) * pose.centerY);
	const share = (Math.sign(pose.depth) * room) / Math.max(room, 2 * support, Number.EPSILON);
	pose.slopeX = x * share;
	pose.slopeY = y * share;
	pose.lipDepth = pose.depth - support * share;
}

function curveWeight({ relief, taper, round }: Readonly<SpectrumParams>): number {
	const cove = smoothstep(-relief, 0, 0.04) * smoothstep(taper, 0.3, 1);
	return lerp(cove, 1, 0.68 * round * smoothstep(-relief, 0, 0.24));
}

function chamfer(params: Readonly<SpectrumParams>): number {
	return (
		0.32 *
		params.stagger *
		(1 - params.hollow) *
		clamp(params.taper * 1.4, 0, 1) *
		clamp(params.relief * 1.5, 0, 1)
	);
}
