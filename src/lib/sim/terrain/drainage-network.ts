/** Incises two orders of tributaries using a bounded search in oblique strips on each bank. */

import { lerp, smoothstep } from 'three/src/math/MathUtils.js';
import { rng } from '../seeded-random.ts';
import { divideDistance, type ValleySection } from './valley-course.ts';

/** Common strip geometry. Spacing in meters, offsets and amplitude in strip widths. */
const tributary = {
	spacing: 300,
	jitter: 0.29,
	amplitude: 0.105,
	period: 485,
	head: [455, 645],
	divide: [590, divideDistance],
	bedRadius: 19, // meters of rounding at the valley bottom
	slope: 0.0056, // relief fractions per meter from the thalweg
	shoulder: 0.055, // relief fraction rounded off each spur
	bankOffset: 0.25
} as const;

/** Upper-slope hollow spacing, reach and width in meters, incision in relief fractions. */
const hollow = {
	spacing: 85,
	jitter: 0.32,
	amplitude: 0.1,
	period: 156,
	onset: [0.26, 0.46], // fraction of tributary length
	reach: [12, 72, 162],
	width: 32,
	depth: 0.12
} as const;

/** Cotangent of the junction angle, full turn in radians and independent signed cell strides. */
const strips = {
	obliquity: Math.tan(Math.PI / 8),
	turn: 2 * Math.PI,
	neighbors: [-1, 0, 1],
	cellSalt: 73856093,
	bankSalt: 19349663
} as const;

type Family = typeof tributary | typeof hollow;

/** Polynomial minimum with a continuous first derivative across a divide. */
export function smoothMinimum(first: number, second: number, blend: number): number {
	const overlap = Math.max(0, blend - Math.abs(first - second));
	return Math.min(first, second) - (overlap * overlap) / (4 * blend);
}

/** Cuts only above the receiving floor. All vertical quantities are fractions of relief. */
export function drainSlopes(
	seed: number,
	section: ValleySection,
	mouth: number,
	plateau: number,
	roughness: number,
	warp: number
): number {
	const { basin, lateral, downstream } = section;
	const side = Math.sign(lateral);
	const bank = seed + Math.imul(2 * basin + Number(side > 0), strips.bankSalt);
	const upstream = Math.abs(lateral);
	const station = downstream + side * tributary.bankOffset * tributary.spacing + warp;
	const depth = plateau - mouth;
	const branch = nearestBranch(bank, station, upstream, depth);
	// Even a full hollow cut must clear the plateau blend at the divide.
	const divideHeight = plateau + hollow.depth;
	const bed = mouth + branch.height;
	if (bed - hollow.depth >= divideHeight) return bed;
	const { offset, head, key, margin } = branch;
	// Fade the local coordinate frame out before another tributary takes over.
	const strength =
		smoothstep(margin, 0, hollow.depth) * smoothstep(upstream / head, ...hollow.onset);
	const incision =
		strength && roughness ? strength * roughness * gullyDepth(key, upstream, offset) : 0;
	// At the shared divide both catchments must meet the uncut plateau exactly.
	const blend = smoothstep(upstream, ...tributary.divide);
	return lerp(bed - incision, divideHeight, blend);
}

/** Compares cone heights so a long valley can outlast a shorter, closer neighbor. */
function nearestBranch(bank: number, station: number, upstream: number, depth: number) {
	const { spacing, slope, shoulder } = tributary;
	const along = station + upstream * strips.obliquity;
	const nearest = Math.round(along / spacing);
	let height = Infinity;
	let runnerUp = Infinity;
	let offset = 0;
	let head = 0;
	let key = 0;
	for (const delta of strips.neighbors) {
		const cell = nearest + delta;
		const seed = bank + Math.imul(cell, strips.cellSalt);
		const draw = rng(seed);
		const length = lerp(...tributary.head, draw());
		const distance = stripOffset(tributary, draw, along - cell * spacing, upstream);
		const run = Math.sqrt(distance * distance + tributary.bedRadius ** 2) - tributary.bedRadius;
		const rise = depth * (upstream / length) ** 2 + slope * run;
		runnerUp = Math.min(runnerUp, Math.max(height, rise));
		if (rise >= height) continue;
		height = rise;
		offset = distance;
		head = length;
		key = seed;
	}
	return {
		height: smoothMinimum(height, runnerUp, shoulder),
		margin: runnerUp - height,
		offset,
		head,
		key
	};
}

/** A second, separate three-cell search runs in the winning tributary's local frame. */
function gullyDepth(key: number, station: number, offset: number): number {
	const distance = Math.abs(offset);
	const [foot, middle, crest] = hollow.reach;
	if (distance <= foot || distance >= crest) return 0;
	const bank = key ^ (Math.sign(offset) * strips.bankSalt);
	const along = station + distance * strips.obliquity;
	const nearest = Math.round(along / hollow.spacing);
	let gap = Infinity;
	for (const delta of strips.neighbors) {
		const cell = nearest + delta;
		const draw = rng(bank + Math.imul(cell, strips.cellSalt));
		const cross = stripOffset(hollow, draw, along - cell * hollow.spacing, distance);
		gap = Math.min(gap, Math.abs(cross));
	}
	const mask = smoothstep(distance, foot, middle) * (1 - smoothstep(distance, middle, crest));
	return hollow.depth * mask * (1 - smoothstep(gap, 0, hollow.width));
}

/** Combined displacement stays below half a strip, keeping all candidates in the local stencil. */
function stripOffset(family: Family, draw: () => number, along: number, upstream: number): number {
	const { spacing, jitter, amplitude, period } = family;
	const shift = lerp(-jitter, jitter, draw());
	const phase = strips.turn * (upstream / period + draw());
	return along - spacing * (shift + amplitude * Math.sin(phase));
}
