/** Measures outward-wound face loops and closed cells in a translated local frame. */

import { Vector3 } from 'three/src/math/Vector3.js';
import type { ConvexCell, Vec3 } from './polyhedron.ts';

/** Signed volume in cubic meters and volume centroid in meters. */
export interface CellMetrics {
	readonly volume: number;
	readonly centroid: Vec3;
}

/** Outward unit normal, area in square meters, and vertex average in meters. */
export interface FaceMetrics {
	readonly normal: Vec3;
	readonly area: number;
	readonly center: Vec3;
}

const tetrahedronVolumeDivisor = 6;
const tetrahedronVertexCount = 4;
const triangleAreaDivisor = 2;

/** Integrates signed tetrahedron volumes and their first moments. */
export function cellMetrics(cell: ConvexCell): CellMetrics {
	const origin = cell.vertices[cell.faces[0]?.[0]] ?? [0, 0, 0];
	const base = new Vector3(...origin);
	const first = new Vector3();
	const second = new Vector3();
	const third = new Vector3();
	const cross = new Vector3();
	const moment = new Vector3();
	let volume = 0;
	cell.faces.forEach((face) => {
		first.fromArray(cell.vertices[face[0]]).sub(base);
		for (let i = 2; i < face.length; i++) {
			second.fromArray(cell.vertices[face[i - 1]]).sub(base);
			third.fromArray(cell.vertices[face[i]]).sub(base);
			const part = first.dot(cross.crossVectors(second, third)) / tetrahedronVolumeDivisor;
			volume += part;
			const weight = part / tetrahedronVertexCount;
			moment.addScaledVector(first, weight);
			moment.addScaledVector(second, weight);
			moment.addScaledVector(third, weight);
		}
	});
	return {
		volume,
		centroid: volume === 0 ? origin : moment.divideScalar(volume).add(base).toArray()
	};
}

/** Uses the signed area vector so concave planar faces also yield their exact area. */
export function faceMetrics(vertices: readonly Vec3[], loop: readonly number[]): FaceMetrics {
	const origin = vertices[loop[0]] ?? [0, 0, 0];
	const base = new Vector3(...origin);
	const previous = new Vector3();
	const current = new Vector3();
	const cross = new Vector3();
	const areaVector = new Vector3();
	const center = new Vector3();
	for (const index of loop) {
		current.fromArray(vertices[index]).sub(base);
		areaVector.add(cross.crossVectors(previous, current));
		center.add(current);
		previous.copy(current);
	}
	const length = areaVector.length();
	return {
		normal: areaVector.normalize().toArray(),
		area: length / triangleAreaDivisor,
		center: center
			.divideScalar(loop.length || 1)
			.add(base)
			.toArray()
	};
}
