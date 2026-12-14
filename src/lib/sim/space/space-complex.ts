/** Snapshot contracts of the packed cell complex and the checks of its closed, reciprocal topology. */

import type { ConvexCell, Vec3 } from './polyhedron.ts';
import { indexEdgeJunctions } from './polyhedron-metrics.ts';

/** Face that is neither a floor nor a ceiling. */
export const FACE_ORIENTATION_WALL = 0;
/** Outward face pointing downward. */
export const FACE_ORIENTATION_FLOOR = 1;
/** Outward face pointing upward. */
export const FACE_ORIENTATION_CEILING = 2;
/** Face without a neighboring cell. */
export const FACE_ROLE_BORDER = 0;
/** Portal between different blocks in one district. */
export const FACE_ROLE_INTERIOR = 1;
/** Portal across a district boundary. */
export const FACE_ROLE_SEAM = 2;
/** Portal between slices or fragments of the same block or column. */
export const FACE_ROLE_INTERNAL = 3;
/** Cell entirely at or above the local ground range. */
export const CELL_ZONE_ABOVE = 0;
/** Cell spans part of the local ground range. */
export const CELL_ZONE_CUT = 1;
/** Cell entirely below the local ground range. */
export const CELL_ZONE_BURIED = 2;
/** Frozen snapshot. Treat its typed-array buffers as read-only. */
export interface SpaceComplex {
	/** Interleaved XYZ in meters per vertex. */
	readonly position: Float64Array;
	/** First face of each cell, followed by the total face count. */
	readonly cellStart: Int32Array;
	/** First vertex index of each face, followed by the total index count. */
	readonly faceStart: Int32Array;
	/** Vertex indices of outward-wound face loops. */
	readonly faceVertex: Int32Array;
	/** Owning cell index per face. */
	readonly faceCell: Int32Array;
	/** Opposing face index, or -1 at an open boundary. */
	readonly twin: Int32Array;
	/** Interleaved XYZ unit outward normals per face. */
	readonly faceNormal: Float64Array;
	/** Area in square meters per face. */
	readonly faceArea: Float64Array;
	/** Geometric orientation per face, as FACE_ORIENTATION_*. */
	readonly faceOrientation: Uint8Array;
	/** Topological role per face, as FACE_ROLE_*. */
	readonly faceRole: Uint8Array;
	/** Stable address per cell. */
	readonly cellKeys: readonly string[];
	/** Terrain relationship per cell, as CELL_ZONE_*. */
	readonly cellZone: Uint8Array;
	/** Index into districtKeys per cell. */
	readonly cellDistrict: Uint16Array;
	/** Grid district keys in mesh order. */
	readonly districtKeys: readonly string[];
	/** Signed world-Y floor index per cell. */
	readonly cellFloor: Int32Array;
	/** Interleaved XYZ centroids in meters per cell. */
	readonly cellCenter: Float64Array;
	/** Volume in cubic meters per cell. */
	readonly cellVolume: Float64Array;
	/** World-Y floor spacing in meters. */
	readonly floorHeight: number;
	/** Number of distinct twin pairs across district boundaries. */
	readonly seamTwinCount: number;
}

/** Geometry and metadata from one generator cell, with local vertex indices. */
export interface DraftCell extends ConvexCell {
	/** Stable cell address. Slices use a parent key followed by @ and the floor. */
	readonly key: string;
	/** Generator block or grid column address shared by its fragments and slices. */
	readonly blockKey: string;
	/** Terrain relationship as CELL_ZONE_*. */
	readonly zone: number;
	/** Index into districtKeys. */
	readonly districtIndex: number;
	/** Signed world-Y floor index. */
	readonly floor: number;
	/** Whether a power cell has a world-datum slice. Omitted on stack cells. */
	readonly sliced?: boolean;
	/** Exact centroid in meters. */
	readonly center: Vec3;
	/** Exact volume in cubic meters. */
	readonly volume: number;
}

const xyzStride = 3;
const normalTolerance = 1e-8;
const relativeClosureTolerance = 1e-8;

/** Returns a diagnostic for each invalid coordinate, face, or cell invariant. */
export function validateSpaceComplex(complex: SpaceComplex): string[] {
	const errors: string[] = [];
	if (!complex.position.every(Number.isFinite)) errors.push('Vertex coordinates must be finite');
	if (!complex.cellCenter.every(Number.isFinite)) errors.push('Cell centroids must be finite');
	const points = readFacePoints(complex);
	const component = connectedComponents(complex);
	const stops = componentJunctions(complex, points, component);
	complex.faceArea.forEach((area, face) => {
		validateFace(complex, face, area, errors);
		const check = stops[component[complex.faceCell[face]]];
		if (hasTJunction(complex.faceStart, points, face, check))
			errors.push(`Face ${face} has an edge T-junction`);
	});
	complex.cellVolume.forEach((volume, cell) => {
		if (!Number.isFinite(volume) || volume <= 0) errors.push(`Cell ${cell} has invalid volume`);
		if (!closes(complex, cell)) errors.push(`Cell ${cell} does not close`);
	});
	return errors;
}

function validateFace(complex: SpaceComplex, face: number, area: number, errors: string[]): void {
	const { twin, faceNormal, faceCell, faceStart } = complex;
	const offset = face * xyzStride;
	const normal = faceNormal.subarray(offset, offset + xyzStride);
	if (!Number.isFinite(area) || area <= 0) errors.push(`Face ${face} has invalid area`);
	if (Math.abs(Math.hypot(...normal) - 1) > normalTolerance || !normal.every(Number.isFinite))
		errors.push(`Face ${face} has an invalid normal`);
	const opposite = twin[face];
	if (opposite === -1) return;
	if (twin[opposite] !== face || faceCell[opposite] === faceCell[face]) {
		errors.push(`Face ${face} has an invalid reciprocal twin`);
		return;
	}
	if (
		face < opposite &&
		faceStart[face + 1] - faceStart[face] !== faceStart[opposite + 1] - faceStart[opposite]
	)
		errors.push(`Face ${face} and twin ${opposite} must have matching vertex counts`);
	if (
		!normal.every(
			(value, i) => Math.abs(value + faceNormal[opposite * xyzStride + i]) <= normalTolerance
		)
	)
		errors.push(`Face ${face} and twin ${opposite} must have opposing normals`);
}

function connectedComponents(complex: SpaceComplex): Int32Array {
	const component = new Int32Array(complex.cellVolume.length).fill(-1);
	let nextId = 0;
	for (let start = 0; start < component.length; start++) {
		if (component[start] < 0) visitComponent(complex, component, start, nextId++);
	}
	return component;
}

function visitComponent(
	complex: SpaceComplex,
	component: Int32Array,
	start: number,
	id: number
): void {
	const queue = [start];
	component[start] = id;
	for (let head = 0; head < queue.length; head++) {
		enqueueNeighbors(complex, component, queue, queue[head], id);
	}
}

function enqueueNeighbors(
	{ cellStart, twin, faceCell }: SpaceComplex,
	component: Int32Array,
	queue: number[],
	cell: number,
	id: number
): void {
	for (let face = cellStart[cell]; face < cellStart[cell + 1]; face++) {
		const other = twin[face] < 0 ? -1 : faceCell[twin[face]];
		if (other < 0 || component[other] >= 0) continue;
		component[other] = id;
		queue.push(other);
	}
}

function componentJunctions(
	complex: SpaceComplex,
	points: readonly Vec3[],
	component: Int32Array
): ReturnType<typeof indexEdgeJunctions>[] {
	const groups: Vec3[][] = [];
	complex.faceCell.forEach((cell, face) => {
		const id = component[cell];
		if (!groups[id]) groups[id] = [];
		groups[id].push(...points.slice(complex.faceStart[face], complex.faceStart[face + 1]));
	});
	return groups.map(indexEdgeJunctions);
}

function readFacePoints({ position, faceVertex }: SpaceComplex): Vec3[] {
	return Array.from(faceVertex, (vertex): Vec3 => {
		const offset = vertex * xyzStride;
		return [position[offset], position[offset + 1], position[offset + 2]];
	});
}

function hasTJunction(
	faceStart: Int32Array,
	points: readonly Vec3[],
	face: number,
	stops: ReturnType<typeof indexEdgeJunctions>
): boolean {
	const from = faceStart[face];
	const to = faceStart[face + 1];
	for (let i = from; i < to; i++) {
		if (stops(points[i], points[i + 1 === to ? from : i + 1])) return true;
	}
	return false;
}

function closes({ cellStart, faceArea, faceNormal }: SpaceComplex, cell: number): boolean {
	let x = 0;
	let y = 0;
	let z = 0;
	let totalArea = 0;
	for (let face = cellStart[cell]; face < cellStart[cell + 1]; face++) {
		const area = faceArea[face];
		const offset = face * xyzStride;
		totalArea += area;
		x += area * faceNormal[offset];
		y += area * faceNormal[offset + 1];
		z += area * faceNormal[offset + 2];
	}
	return totalArea > 0 && Math.hypot(x, y, z) <= relativeClosureTolerance * totalArea;
}
