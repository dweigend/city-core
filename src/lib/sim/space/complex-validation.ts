/** Checks finite metric data, reciprocal portals, and closed cell boundaries. */

import type { SpaceComplex } from './space-complex.ts';

const xyzStride = 3;
const normalTolerance = 1e-8;
const relativeClosureTolerance = 1e-8;

/** Returns a diagnostic for each invalid coordinate, face, or cell invariant. */
export function validateSpaceComplex(complex: SpaceComplex): string[] {
	const errors: string[] = [];
	if (!complex.position.every(Number.isFinite)) errors.push('Vertex coordinates must be finite');
	if (!complex.cellCenter.every(Number.isFinite)) errors.push('Cell centroids must be finite');
	complex.faceArea.forEach((area, face) => {
		validateFace(complex, face, area, errors);
	});
	complex.cellVolume.forEach((volume, cell) => {
		if (!Number.isFinite(volume) || volume <= 0) errors.push(`Cell ${cell} has invalid volume`);
		if (!closes(complex, cell)) errors.push(`Cell ${cell} does not close`);
	});
	return errors;
}

function validateFace(complex: SpaceComplex, face: number, area: number, errors: string[]): void {
	const { twin, faceNormal, faceCell } = complex;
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
		!normal.every(
			(value, i) => Math.abs(value + faceNormal[opposite * xyzStride + i]) <= normalTolerance
		)
	)
		errors.push(`Face ${face} and twin ${opposite} must have opposing normals`);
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
