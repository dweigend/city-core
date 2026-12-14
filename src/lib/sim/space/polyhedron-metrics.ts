/** Measures polyhedra in local coordinates and indexes edge stops for topology validation. */

import { Box3 } from 'three/src/math/Box3.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { type ConvexCell, planeTolerance, type Vec3 } from './polyhedron.ts';

/** Signed volume in cubic meters and volume centroid in meters. */
export interface CellMetrics {
	readonly volume: number;
	readonly centroid: Vec3;
}

/** Outward unit normal and area in square meters. */
export interface FaceMetrics {
	readonly normal: Vec3;
	readonly area: number;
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
	for (const index of loop) {
		current.fromArray(vertices[index]).sub(base);
		areaVector.add(cross.crossVectors(previous, current));
		previous.copy(current);
	}
	const length = areaVector.length();
	return { normal: areaVector.normalize().toArray(), area: length / triangleAreaDivisor };
}

const leafSize = 12;

type PointSearch = (bounds: Box3, test: (point: Vector3) => boolean) => boolean;

/** Tests whether any indexed vertex splits the interior of a face edge. */
export function indexEdgeJunctions(points: readonly Vec3[]): (start: Vec3, end: Vec3) => boolean {
	const unique = [...new Map(points.map((point) => [point.join(','), point])).values()];
	const tree = buildPointTree(unique.map((point) => new Vector3(...point)));
	const cache = new Map<string, boolean>();
	return (start, end) => {
		const key = [start.join(','), end.join(',')].sort().join('|');
		const hit = cache.get(key) ?? hasEdgeJunction(tree, start, end);
		cache.set(key, hit);
		return hit;
	};
}

function buildPointTree(points: Vector3[]): PointSearch {
	const bounds = new Box3().setFromPoints(points);
	if (points.length <= leafSize)
		return (box, test) => box.intersectsBox(bounds) && points.some(test);
	const extent = bounds.getSize(new Vector3()).toArray();
	const axis = extent.indexOf(Math.max(...extent));
	points.sort((a, b) => a.getComponent(axis) - b.getComponent(axis));
	const middle = points.length >>> 1;
	const left = buildPointTree(points.slice(0, middle));
	const right = buildPointTree(points.slice(middle));
	return (box, test) => box.intersectsBox(bounds) && (left(box, test) || right(box, test));
}

function hasEdgeJunction(tree: PointSearch, start: Vec3, end: Vec3): boolean {
	const origin = new Vector3(...start);
	const target = new Vector3(...end);
	const direction = target.clone().sub(origin);
	const length = direction.length();
	if (length <= 2 * planeTolerance) return false;
	direction.divideScalar(length);
	const box = new Box3().setFromPoints([origin, target]).expandByScalar(planeTolerance);
	const offset = new Vector3();
	return tree(box, (point) => {
		if (!box.containsPoint(point)) return false;
		offset.copy(point).sub(origin);
		const along = offset.dot(direction);
		return (
			along > planeTolerance &&
			along < length - planeTolerance &&
			offset.addScaledVector(direction, -along).lengthSq() <= planeTolerance ** 2
		);
	});
}
