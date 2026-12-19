/** Public headless facade grammar and indexed geometry API. */

import { emitVertices } from './spectrum-emit.ts';
import { activeStations, createCellPose, solveCellPose } from './spectrum-pose.ts';
import { buildCellSweep } from './spectrum-sweep.ts';
import {
	type CellContext,
	CURVED_STATIONS,
	SLOTS,
	type SpectrumBuffers,
	type SpectrumParams
} from './spectrum-types.ts';

export { clearanceForScope, prepareCellContexts, profilePlanes } from './spectrum-clearance.ts';
export {
	type CellContext,
	type Clearance,
	type ClearancePlane,
	CURVED_STATIONS,
	extractSpectrumParams,
	LIP_DEPTH_SHARE,
	MAX_INWARD_DEPTH,
	resolveSpectrum,
	SLOTS,
	SPECTRUM_DEFAULTS,
	SPECTRUM_PRESETS,
	SPECTRUM_RANGES,
	SPECTRUM_RULES,
	type SpectrumBuffers,
	type SpectrumParams,
	type SpectrumPlan,
	type SpectrumPresetName,
	sphereRings,
	validateSpectrumParams
} from './spectrum-types.ts';

const MAX_VERTICES = (2 * CURVED_STATIONS + 11) * SLOTS + 1;
const MAX_INDICES = (6 * (CURVED_STATIONS + 3) + 3) * SLOTS;

const TONE_COUNT = CURVED_STATIONS + 4;
const CONTOUR_LENGTH = TONE_COUNT * SLOTS * 3 + 3;

/**
 * Reserves geometry for the curved configuration of every cell.
 * Tone channels are frame mix, cove shade, brightness and cap cavity.
 * Cell channels are accent sample, cell fade, mineral index and packed drift/lining.
 */
export function createSpectrumBuffers(capacity: number): SpectrumBuffers {
	if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity * MAX_VERTICES > 0xffffffff) {
		throw new RangeError('Spectrum capacity must fit in the Uint32 vertex address space');
	}
	return {
		positions: new Float32Array(capacity * MAX_VERTICES * 3),
		normals: new Float32Array(capacity * MAX_VERTICES * 3),
		toneMeta: new Float32Array(capacity * MAX_VERTICES * 4),
		cellMeta: new Float32Array(capacity * MAX_VERTICES * 4),
		indices: new Uint32Array(capacity * MAX_INDICES),
		contours: new Float64Array(CONTOUR_LENGTH),
		tones: new Float64Array(TONE_COUNT),
		pose: createCellPose()
	};
}

/** Rebuilds the draw prefix using contexts derived from the caller's Envelope seed. */
export function writeSpectrumGeometry(
	contexts: readonly CellContext[],
	params: Readonly<SpectrumParams>,
	buffers: SpectrumBuffers
): { vertexCount: number; indexCount: number } {
	validateCapacity(buffers, contexts.length);
	let vertexCount = 0;
	let indexCount = 0;
	for (const context of contexts) {
		const pose = solveCellPose(context, params, buffers.pose);
		const stations = activeStations(pose);
		buildCellSweep(context, buffers, stations);
		const base = vertexCount;
		vertexCount = emitVertices(context, buffers, stations, base);
		indexCount = emitIndices(buffers, stations, base, indexCount);
	}
	return { vertexCount, indexCount };
}

function validateCapacity(buffers: SpectrumBuffers, cells: number): void {
	const vertices = cells * MAX_VERTICES;
	const required = {
		positions: vertices * 3,
		normals: vertices * 3,
		toneMeta: vertices * 4,
		cellMeta: vertices * 4,
		indices: cells * MAX_INDICES,
		contours: CONTOUR_LENGTH,
		tones: TONE_COUNT
	};
	for (const key of Object.keys(required) as (keyof typeof required)[]) {
		if (buffers[key].length < required[key])
			throw new RangeError(`Spectrum ${key} requires at least ${required[key]} elements`);
	}
}

function emitIndices(
	buffers: SpectrumBuffers,
	stations: number,
	base: number,
	cursor: number
): number {
	cursor = stripIndices(buffers, base, base + SLOTS, 1, cursor);
	let ring = base + 2 * SLOTS;
	for (let step = 0; step < stations; step++) {
		cursor = stripIndices(buffers, ring, ring + 2 * SLOTS, 2, cursor);
		ring += 2 * SLOTS;
	}
	ring += 2 * SLOTS;
	cursor = stripIndices(buffers, ring, ring + SLOTS, 1, cursor);
	ring += 2 * SLOTS;
	cursor = stripIndices(buffers, ring, ring + 2 * SLOTS, 2, cursor);
	ring += 4 * SLOTS;
	for (let edge = 0; edge < SLOTS; edge++) {
		cursor = triangle(buffers, cursor, ring + edge, ring + ((edge + 1) % SLOTS), ring + SLOTS);
	}
	return cursor;
}

function stripIndices(
	buffers: SpectrumBuffers,
	low: number,
	high: number,
	stride: number,
	cursor: number
): number {
	for (let edge = 0; edge < SLOTS; edge++) {
		const first = stride * edge;
		const next = stride === 1 ? (edge + 1) % SLOTS : first + 1;
		cursor = triangle(buffers, cursor, low + first, low + next, high + next);
		cursor = triangle(buffers, cursor, low + first, high + next, high + first);
	}
	return cursor;
}

function triangle(
	{ positions, indices }: SpectrumBuffers,
	cursor: number,
	a: number,
	b: number,
	c: number
): number {
	const first = 3 * a;
	const second = 3 * b;
	const third = 3 * c;
	const x = positions[second] - positions[first];
	const y = positions[second + 1] - positions[first + 1];
	const z = positions[second + 2] - positions[first + 2];
	const u = positions[third] - positions[first];
	const v = positions[third + 1] - positions[first + 1];
	const w = positions[third + 2] - positions[first + 2];
	if (y * w === z * v && z * u === x * w && x * v === y * u) return cursor;
	indices[cursor] = a;
	indices[cursor + 1] = b;
	indices[cursor + 2] = c;
	return cursor + 3;
}
