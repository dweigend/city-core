/** Reads cell metrics, portal neighbors and world-coordinate addresses. */

import { locateCell } from '../grid/cell-lookup.ts';
import { type GridMesh, POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { planeTolerance } from './polyhedron.ts';
import {
	FACE_ORIENTATION_CEILING,
	FACE_ORIENTATION_FLOOR,
	type SpaceComplex
} from './space-complex.ts';

/** World coordinates in meters. */
export interface SpacePoint {
	readonly x: number;
	readonly y: number;
	readonly z: number;
}

/** Relation of an entire cell to its local ground elevation range. */
export type SpaceZoneName = 'above' | 'cut' | 'buried';

/** Cell addresses joined by reciprocal portals. */
export interface SpaceNeighbors {
	/** Cell across the ceiling, if present. */
	readonly up: string | null;
	/** Cell across the floor, if present. */
	readonly down: string | null;
	/** Distinct neighbors across walls, in face order. */
	readonly sides: readonly string[];
}

/** Metrics and district address of a single Space cell. */
export interface SpaceCell {
	readonly key: string;
	readonly district: string;
	readonly zone: SpaceZoneName;
	readonly floor: number;
	/** Volume centroid in world meters. */
	readonly center: SpacePoint;
	/** Volume in cubic meters. */
	readonly volume: number;
}

const zoneNames: readonly SpaceZoneName[] = ['above', 'cut', 'buried'];
const indexes = new WeakMap<SpaceComplex, ReadonlyMap<string, number>>();

/** Reads stored cell metrics. Throws RangeError for an unknown address. */
export function readSpaceCell(complex: SpaceComplex, key: string): SpaceCell {
	const index = cellIndex(complex, key);
	const offset = index * POSITION_STRIDE;
	return {
		key,
		district: complex.districtKeys[complex.cellDistrict[index]],
		zone: zoneNames[complex.cellZone[index]],
		floor: complex.cellFloor[index],
		center: {
			x: complex.cellCenter[offset],
			y: complex.cellCenter[offset + 1],
			z: complex.cellCenter[offset + 2]
		},
		volume: complex.cellVolume[index]
	};
}

/** Reads neighbors through twin faces only. Throws RangeError for an unknown address. */
export function readSpaceNeighbors(complex: SpaceComplex, key: string): SpaceNeighbors {
	const { cellStart, twin, faceCell, faceOrientation, cellKeys } = complex;
	const index = cellIndex(complex, key);
	let up: string | null = null;
	let down: string | null = null;
	const sides = new Set<string>();
	for (let face = cellStart[index]; face < cellStart[index + 1]; face++) {
		const other = twin[face];
		if (other < 0) continue;
		const neighbor = cellKeys[faceCell[other]];
		if (faceOrientation[face] === FACE_ORIENTATION_CEILING) up = neighbor;
		else if (faceOrientation[face] === FACE_ORIENTATION_FLOOR) down = neighbor;
		else sides.add(neighbor);
	}
	return { up, down, sides: [...sides] };
}

/**
 * Finds a stack cell through its Grid column and half-open floor interval.
 * With no Grid mesh, scans the half-spaces of convex cells.
 * Throws RangeError for nonfinite coordinates.
 */
export function locateSpaceCell(
	complex: SpaceComplex,
	gridMesh: GridMesh | undefined,
	x: number,
	y: number,
	z: number
): string | undefined {
	if (![x, y, z].every(Number.isFinite)) throw new RangeError('Space x, y and z must be finite');
	if (!gridMesh) return complex.cellKeys.find((_, cell) => contains(complex, cell, { x, y, z }));
	const column = gridMesh.cellKeys[locateCell(gridMesh, x, z)];
	if (column === undefined) return undefined;
	const { floorHeight } = complex;
	const approximate = Math.floor(y / floorHeight);
	// Compare against the same rounded datum used to construct the prism.
	let floor = approximate;
	if (y < approximate * floorHeight) floor--;
	else if (y >= (approximate + 1) * floorHeight) floor++;
	const key = `${column}@${floor}`;
	return keyIndex(complex).has(key) ? key : undefined;
}

function keyIndex(complex: SpaceComplex): ReadonlyMap<string, number> {
	const known = indexes.get(complex);
	if (known) return known;
	const index = new Map(complex.cellKeys.map((key, i) => [key, i]));
	indexes.set(complex, index);
	return index;
}

function cellIndex(complex: SpaceComplex, key: string): number {
	const index = keyIndex(complex).get(key);
	if (index === undefined) throw new RangeError(`Unknown Space cell key: ${key}`);
	return index;
}

function contains(complex: SpaceComplex, cell: number, point: SpacePoint): boolean {
	const { cellStart, faceStart, faceVertex, faceNormal, position } = complex;
	for (let face = cellStart[cell]; face < cellStart[cell + 1]; face++) {
		const vertex = faceVertex[faceStart[face]] * POSITION_STRIDE;
		const normal = face * POSITION_STRIDE;
		const distance =
			(point.x - position[vertex]) * faceNormal[normal] +
			(point.y - position[vertex + 1]) * faceNormal[normal + 1] +
			(point.z - position[vertex + 2]) * faceNormal[normal + 2];
		if (distance > planeTolerance) return false;
	}
	return true;
}
