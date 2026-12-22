/** Writes the indexed cell sweeps of one Spectrum facade into reusable buffers. */

import { emitVertices } from './spectrum-emit.ts';
import type { SpectrumParams } from './spectrum-params.ts';
import { activeStations, createCellPose, solveCellPose } from './spectrum-pose.ts';
import { buildCellSweep } from './spectrum-sweep.ts';
import {
	type CellContext,
	CURVED_STATIONS,
	SLOTS,
	type SpectrumBuffers
} from './spectrum-types.ts';

const MAX_VERTICES = (2 * CURVED_STATIONS + 11) * SLOTS + 1;
const MAX_INDICES = (6 * (CURVED_STATIONS + 3) + 3) * SLOTS;
const TONE_COUNT = CURVED_STATIONS + 4;

/**
 * Reserves geometry for the curved configuration of every cell.
 * Tone channels are frame mix, cove shade, brightness and cap cavity.
 * Cell channels are accent sample, cell fade, mineral index and packed drift/lining.
 */
export function createSpectrumBuffers(capacity: number): SpectrumBuffers {
	if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity * MAX_VERTICES > 0xffffffff) {
		throw new RangeError('Spectrum capacity must fit in the Uint32 vertex address space');
	}
	const lengths = bufferLengths(capacity);
	return {
		positions: new Float32Array(lengths.positions),
		normals: new Float32Array(lengths.normals),
		toneMeta: new Float32Array(lengths.toneMeta),
		cellMeta: new Float32Array(lengths.cellMeta),
		indices: new Uint32Array(lengths.indices),
		contours: new Float64Array(lengths.contours),
		tones: new Float64Array(lengths.tones),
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

function bufferLengths(cells: number) {
	const vertices = cells * MAX_VERTICES;
	return {
		positions: vertices * 3,
		normals: vertices * 3,
		toneMeta: vertices * 4,
		cellMeta: vertices * 4,
		indices: cells * MAX_INDICES,
		contours: TONE_COUNT * SLOTS * 3 + 3,
		tones: TONE_COUNT
	};
}

function validateCapacity(buffers: SpectrumBuffers, cells: number): void {
	const required = bufferLengths(cells);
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
	const x = positions[3 * b] - positions[3 * a];
	const y = positions[3 * b + 1] - positions[3 * a + 1];
	const z = positions[3 * b + 2] - positions[3 * a + 2];
	const u = positions[3 * c] - positions[3 * a];
	const v = positions[3 * c + 1] - positions[3 * a + 1];
	const w = positions[3 * c + 2] - positions[3 * a + 2];
	if (y * w === z * v && z * u === x * w && x * v === y * u) return cursor;
	indices[cursor] = a;
	indices[cursor + 1] = b;
	indices[cursor + 2] = c;
	return cursor + 3;
}
