/** Indexes volumetric cells by district and tests their outward half-spaces. */

import { POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { containingFloor } from './floor-slices.ts';
import { planeTolerance, verticalBounds } from './polyhedron.ts';
import type { DraftCell, SpaceComplex } from './space-complex.ts';
import type { SpacePoint } from './space-queries.ts';

interface Candidate {
	readonly cell: number;
	readonly minY: number;
	readonly maxY: number;
	readonly sliced: boolean;
}

const indexes = new WeakMap<SpaceComplex, ReadonlyMap<number, readonly Candidate[]>>();

/** Registers only volumetric cell ranges, leaving the stack lookup in the Grid index. */
export function indexVolumeCells(complex: SpaceComplex, cells: readonly DraftCell[]): void {
	const districts = new Map<number, Candidate[]>();
	cells.forEach((draft, cell) => {
		const { districtIndex, sliced } = draft;
		if (sliced === undefined) return;
		const candidates = districts.get(districtIndex) ?? [];
		const [minY, maxY] = verticalBounds(draft);
		candidates.push({ cell, minY, maxY, sliced });
		districts.set(districtIndex, candidates);
	});
	indexes.set(complex, districts);
}

/** Returns the first containing power cell in the given Grid district. */
export function locateVolumeCell(
	complex: SpaceComplex,
	district: number,
	point: SpacePoint
): string | undefined {
	const candidates = indexes.get(complex)?.get(district);
	if (!candidates) return undefined;
	const floor = containingFloor(point.y, complex.floorHeight);
	let boundary: string | undefined;
	for (const { minY, maxY, cell, sliced } of candidates) {
		if (point.y < minY - planeTolerance || point.y > maxY + planeTolerance) continue;
		if (!containsVolume(complex, cell, point)) continue;
		const key = complex.cellKeys[cell];
		if (!sliced || complex.cellFloor[cell] === floor) return key;
		boundary ??= key;
	}
	return boundary;
}

/** Tests the point against all outward planes of a convex cell. */
export function containsVolume(complex: SpaceComplex, cell: number, point: SpacePoint): boolean {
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
