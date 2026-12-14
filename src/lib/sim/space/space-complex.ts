/** Snapshot contracts of the packed cell complex and the checks of its closed, reciprocal topology. */

import { type EdgeStops, indexEdgeStops } from './edge-refinement.ts';
import type { Vec3 } from './polyhedron.ts';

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
export interface DraftCell {
	/** XYZ coordinates in meters. */
	readonly vertices: readonly Vec3[];
	/** Outward face loops. */
	readonly faces: readonly (readonly number[])[];
	/** Exact provenance tag per face. */
	readonly tags: readonly string[];
	/** Optional orientation per face; omitted entries use the normal. */
	readonly orientations?: readonly (number | undefined)[];
	/** Explicit twin address for faces split by floor snapping. */
	readonly pairKeys?: readonly (string | undefined)[];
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
	/** Grid column owning a piece of a nonconvex district, if partitioned. */
	readonly part?: string;
	/** Whether a power cell has a world-datum slice. Omitted on stack cells. */
	readonly sliced?: boolean;
	/** Whether a degenerate end slab was absorbed at a snapped floor plane. */
	readonly snapped?: boolean;
	/** Exact centroid in meters when computed by the generator. */
	readonly center?: Vec3;
	/** Exact volume in cubic meters when computed by the generator. */
	readonly volume?: number;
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
	const stops = indexEdgeStops(points);
	complex.faceArea.forEach((area, face) => {
		validateFace(complex, face, area, errors);
		if (hasTJunction(complex.faceStart, points, face, stops))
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
	stops: EdgeStops
): boolean {
	const from = faceStart[face];
	const to = faceStart[face + 1];
	for (let i = from; i < to; i++) {
		if (stops(points[i], points[i + 1 === to ? from : i + 1]).length) return true;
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
