/** Writes the indexed cell sweeps of one Spectrum facade into reusable buffers. */

import { VertexEmitter } from './spectrum-emit.ts';
import type { SpectrumParams } from './spectrum-params.ts';
import { activeStations, createCellPose, solveCellPose } from './spectrum-pose.ts';
import { buildCellSweep } from './spectrum-sweep.ts';
import {
	type CellContext,
	CONTOUR,
	CURVED_STATIONS,
	SLOTS,
	type SpectrumBuffers
} from './spectrum-types.ts';

const MAX_VERTICES = (2 * CURVED_STATIONS + 11) * SLOTS + 1;
const MAX_INDICES = (6 * (CURVED_STATIONS + 3) + 3) * SLOTS;
/** Contour rings of a curved cell; the center of its cap follows them. */
const MAX_RINGS = CURVED_STATIONS + 4;

/**
 * Reserves geometry for the curved configuration of every cell.
 * Tone channels are frame mix, cove shade, brightness and cap cavity.
 * Cell channels are accent sample, cell fade, mineral index and packed drift/lining.
 */
export function createSpectrumBuffers(capacity: number): SpectrumBuffers {
	if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity * MAX_VERTICES > 0xffffffff) {
		throw new RangeError('Spectrum capacity must fit in the Uint32 vertex address space');
	}
	const vertices = capacity * MAX_VERTICES;
	return {
		positions: new Float32Array(vertices * 3),
		normals: new Float32Array(vertices * 3),
		toneMeta: new Float32Array(vertices * 4),
		cellMeta: new Float32Array(vertices * 4),
		indices: new Uint32Array(capacity * MAX_INDICES),
		contours: new Float64Array(MAX_RINGS * CONTOUR + 3),
		tones: new Float64Array(MAX_RINGS),
		pose: createCellPose()
	};
}

/** Rebuilds the draw prefix using contexts derived from the caller's Envelope seed. */
export function writeSpectrumGeometry(
	contexts: readonly CellContext[],
	params: Readonly<SpectrumParams>,
	buffers: SpectrumBuffers
): { vertexCount: number; indexCount: number } {
	if (buffers.indices.length < contexts.length * MAX_INDICES) {
		throw new RangeError(
			`Spectrum buffers must have a capacity of at least ${contexts.length} cells`
		);
	}
	const vertices = new VertexEmitter(buffers);
	const triangles = new IndexEmitter(buffers);
	for (const context of contexts) {
		const stations = activeStations(solveCellPose(context, params, buffers.pose));
		buildCellSweep(context, buffers, stations);
		const base = vertices.count;
		vertices.emitCell(context, stations);
		triangles.emitCell(base, stations);
	}
	return { vertexCount: vertices.count, indexCount: triangles.count };
}

/** Appends the index strips of cell after cell and skips degenerate triangles. */
class IndexEmitter {
	/** Indices written so far. */
	count = 0;

	/** Starts at the first index of caller-owned buffers, whose positions are already written. */
	constructor(private readonly buffers: SpectrumBuffers) {}

	/** Joins the vertex rings of `VertexEmitter.emitCell()`; smooth rings hold pairs per slot. */
	emitCell(base: number, stations: number): void {
		this.strip(base, base + SLOTS, 1);
		let ring = base + 2 * SLOTS;
		for (let step = 0; step < stations; step++) {
			this.strip(ring, ring + 2 * SLOTS, 2);
			ring += 2 * SLOTS;
		}
		ring += 2 * SLOTS;
		this.strip(ring, ring + SLOTS, 1);
		ring += 2 * SLOTS;
		this.strip(ring, ring + 2 * SLOTS, 2);
		ring += 4 * SLOTS;
		for (let edge = 0; edge < SLOTS; edge++) {
			this.triangle(ring + edge, ring + ((edge + 1) % SLOTS), ring + SLOTS);
		}
	}

	private strip(low: number, high: number, stride: 1 | 2): void {
		for (let edge = 0; edge < SLOTS; edge++) {
			const first = stride * edge;
			const next = stride === 1 ? (edge + 1) % SLOTS : first + 1;
			this.triangle(low + first, low + next, high + next);
			this.triangle(low + first, high + next, high + first);
		}
	}

	private triangle(a: number, b: number, c: number): void {
		const { positions, indices } = this.buffers;
		const x = positions[3 * b] - positions[3 * a];
		const y = positions[3 * b + 1] - positions[3 * a + 1];
		const z = positions[3 * b + 2] - positions[3 * a + 2];
		const u = positions[3 * c] - positions[3 * a];
		const v = positions[3 * c + 1] - positions[3 * a + 1];
		const w = positions[3 * c + 2] - positions[3 * a + 2];
		if (y * w === z * v && z * u === x * w && x * v === y * u) return;
		indices[this.count++] = a;
		indices[this.count++] = b;
		indices[this.count++] = c;
	}
}
