/** Validates and samples a root Space's world-Y ceiling. */

import { planeTolerance, verticalBounds } from './polyhedron.ts';
import type { DraftCell } from './space-complex.ts';

/** World coordinates in meters, Y up. */
export type CeilingPoint = readonly [x: number, y: number, z: number];

/** Authored height field shared by a root Space and its zones. */
export interface CeilingOptions {
	/** Distinct XZ sites with absolute world Y in meters. */
	readonly points: readonly CeilingPoint[];
	/** Background world Y in meters. Defaults to 4. */
	readonly base?: number;
}

/** Background world Y in meters. */
export const defaultBase = 4;
/** Influence length in meters, shared with the contour shader. */
export const influenceLength = 21;
const logInfluenceLength = Math.log(influenceLength);
const logSmallestWeight = Math.log(Number.MIN_VALUE);

/** Validates the whole input, returning an independent, deeply frozen profile. */
export function readCeiling(input: unknown): Required<CeilingOptions> | undefined {
	if (input === undefined) return undefined;
	if (!isRecord(input)) throw new RangeError('ceiling must be a plain object');
	for (const key of Reflect.ownKeys(input)) {
		if (key !== 'points' && key !== 'base')
			throw new RangeError(`Unknown field ceiling.${String(key)}`);
	}
	const { points, base = defaultBase } = input;
	if (!Object.hasOwn(input, 'points') || !Array.isArray(points))
		throw new RangeError('ceiling.points must be a dense array');
	const baseHeight = finite(base, 'ceiling.base');
	const sites = new Map<number, Set<number>>();
	const copy = Array.from({ length: points.length }, (_, i) => {
		const path = `ceiling.points[${i}]`;
		const [x, y, z] = readPoint(Object.hasOwn(points, i) ? points[i] : undefined, path);
		const depths = sites.get(x) ?? new Set<number>();
		if (depths.has(z)) throw new RangeError(`${path} must have distinct XZ coordinates`);
		depths.add(z);
		sites.set(x, depths);
		return Object.freeze([x, y, z] as const);
	});
	return Object.freeze({ points: Object.freeze(copy), base: baseHeight });
}

/** Compares profiles by normalized base and ordered point coordinates. */
export function sameCeiling(
	first: Required<CeilingOptions> | undefined,
	second: Required<CeilingOptions> | undefined
): boolean {
	if (first === second) return true;
	if (
		!first ||
		!second ||
		first.base !== second.base ||
		first.points.length !== second.points.length
	)
		return false;
	return first.points.every(([x, y, z], i) => {
		const [otherX, otherY, otherZ] = second.points[i];
		return x === otherX && y === otherY && z === otherZ;
	});
}

/** Serializes a profile while eliding the default base. */
export function ceilingToJSON({ points, base }: Required<CeilingOptions>): CeilingOptions {
	return base === defaultBase ? { points } : { points, base };
}

/** Samples the weighted world-Y field, or returns undefined for an inactive ceiling. */
export function sampleCeiling(
	ceiling: Required<CeilingOptions> | undefined,
	x: number,
	z: number
): number | undefined {
	finite(x, 'x');
	finite(z, 'z');
	return ceiling && sampleHeight(ceiling, x, z);
}

/** Keeps a cell when its highest vertex fits the ceiling at its XZ centroid. */
export function fitsCeiling(cell: DraftCell, ceiling: Required<CeilingOptions>): boolean {
	const [x, , z] = cell.center;
	return verticalBounds(cell)[1] <= sampleHeight(ceiling, x, z) + planeTolerance;
}

function sampleHeight({ base, points }: Required<CeilingOptions>, x: number, z: number): number {
	let mean = base;
	let logTotal = 0;
	for (const [pinX, pinY, pinZ] of points) {
		if (x === pinX && z === pinZ) return pinY;
		const logDistance = 2 * (logRadius(x, z, pinX, pinZ) - logInfluenceLength);
		// In log space, 1 / (d * (1 + d)) stays finite for the entire input range.
		const logWeight =
			-logDistance - Math.max(0, logDistance) - Math.log1p(Math.exp(-Math.abs(logDistance)));
		const logRatio = logWeight - logTotal;
		mean = logRatio <= 0 ? blend(mean, pinY, logRatio) : blend(pinY, mean, -logRatio);
		logTotal = Math.max(logWeight, logTotal) + Math.log1p(Math.exp(-Math.abs(logRatio)));
	}
	return mean;
}

function logRadius(x: number, z: number, pinX: number, pinZ: number): number {
	const deltaX = x - pinX;
	const deltaZ = z - pinZ;
	if (Number.isFinite(deltaX) && Number.isFinite(deltaZ)) return logHypot(deltaX, deltaZ);
	return logHypot(x / 2 - pinX / 2, z / 2 - pinZ / 2) + Math.LN2;
}

function logHypot(x: number, z: number): number {
	const scale = Math.max(Math.abs(x), Math.abs(z));
	return Math.log(scale) + Math.log1p((Math.min(Math.abs(x), Math.abs(z)) / scale) ** 2) / 2;
}

function blend(strong: number, weak: number, logRatio: number): number {
	// A vanishing weight may still make a representable contribution at extreme heights.
	if (logRatio < logSmallestWeight)
		return strong + Math.sign(weak) * Math.exp(Math.log(Math.abs(weak)) + logRatio);
	const ratio = Math.exp(logRatio);
	const share = ratio / (1 + ratio);
	if (Math.sign(strong) === Math.sign(weak)) return strong + (weak - strong) * share;
	return strong * (1 - share) + weak * share;
}

function readPoint(input: unknown, path: string): CeilingPoint {
	if (!Array.isArray(input) || input.length !== 3)
		throw new RangeError(`${path} must be a tuple of 3 numbers`);
	return [coordinate(input, 0, path), coordinate(input, 1, path), coordinate(input, 2, path)];
}

function coordinate(point: readonly unknown[], i: number, path: string): number {
	return finite(Object.hasOwn(point, i) ? point[i] : undefined, `${path}[${i}]`);
}

function finite(value: unknown, path: string): number {
	if (typeof value !== 'number' || !Number.isFinite(value))
		throw new RangeError(`${path} must be a finite number`);
	return value;
}

function isRecord(input: unknown): input is Record<string, unknown> {
	if (typeof input !== 'object' || input === null || Array.isArray(input)) return false;
	const prototype = Object.getPrototypeOf(input);
	return prototype === Object.prototype || prototype === null;
}
