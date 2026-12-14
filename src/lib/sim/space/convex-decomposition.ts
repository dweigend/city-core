/** Triangulates simple loops with holes and merges adjacent triangles into strictly convex pieces. */

import { Earcut } from 'three/src/extras/Earcut.js';
import { contains, distance, type Point, turn } from '../grid/planar-geometry.ts';
import { minimumVolume } from './polyhedron.ts';

const triangleStride = 3;
const collinearTolerance = 1e-6;

/** Returns true when every corner of a vertex loop turns strictly counterclockwise. */
export function strictlyConvex(vertices: readonly number[], points: readonly Point[]): boolean {
	return vertices.every((vertex, i) => {
		const prev = points[vertices[(i + vertices.length - 1) % vertices.length]];
		const next = points[vertices[(i + 1) % vertices.length]];
		return turn(prev, points[vertex], next) > collinearTolerance * distance(prev, next);
	});
}

/** Assigns each hole loop to its smallest enclosing outer loop and decomposes all pieces. */
export function decomposeOutersWithHoles(
	outers: readonly { readonly vertices: readonly number[]; readonly signedArea: number }[],
	holes: readonly { readonly vertices: readonly number[] }[],
	points: readonly Point[]
): number[][] {
	const assigned: (readonly number[])[][] = outers.map(() => []);
	const rings = outers.map(({ vertices }) => vertices.map((index) => points[index]));
	for (const hole of holes) {
		const sample = points[hole.vertices[0]];
		let owner = -1;
		outers.forEach(({ signedArea }, index) => {
			if (!contains(rings[index], sample)) return;
			if (owner < 0 || signedArea < outers[owner].signedArea) owner = index;
		});
		if (owner >= 0) assigned[owner].push(hole.vertices);
	}
	return outers.flatMap((outer, index) =>
		mergeConvexPolygons(triangulateWithHoles(outer.vertices, assigned[index], points), points)
	);
}

function triangulateWithHoles(
	outer: readonly number[],
	holes: readonly (readonly number[])[],
	points: readonly Point[]
): number[][] {
	const vertices = [...outer];
	const holeIndices: number[] = [];
	for (const hole of holes) {
		holeIndices.push(vertices.length);
		vertices.push(...hole);
	}
	const indices = Earcut.triangulate(
		vertices.flatMap((vertex) => points[vertex]),
		holeIndices.length ? holeIndices : undefined
	);
	const triangles: number[][] = [];
	for (let i = 0; i < indices.length; i += triangleStride) {
		const a = vertices[indices[i]];
		const b = vertices[indices[i + 1]];
		const c = vertices[indices[i + 2]];
		const signed = turn(points[a], points[b], points[c]);
		if (Math.abs(signed) <= minimumVolume) continue;
		triangles.push(signed > 0 ? [a, b, c] : [a, c, b]);
	}
	return triangles;
}

function mergeConvexPolygons(triangles: readonly number[][], points: readonly Point[]): number[][] {
	const polygons: (number[] | null)[] = triangles.map((triangle) => [...triangle]);
	const owner = new Map<string, number>();
	const indexPolygon = (id: number): void => {
		const polygon = polygons[id];
		if (!polygon) return;
		polygon.forEach((u, i) => {
			owner.set(`${u}:${polygon[(i + 1) % polygon.length]}`, id);
		});
	};
	polygons.forEach((_, id) => {
		indexPolygon(id);
	});
	for (const [edge, firstId] of [...owner.entries()]) {
		const [u, v] = edge.split(':').map(Number);
		const secondId = owner.get(`${v}:${u}`);
		if (secondId === undefined || secondId === firstId || owner.get(edge) !== firstId) continue;
		const first = polygons[firstId];
		const second = polygons[secondId];
		if (!first || !second) continue;
		const merged = splicePolygons(first, second, u, v);
		if (!strictlyConvex(merged, points)) continue;
		owner.delete(edge);
		owner.delete(`${v}:${u}`);
		polygons[firstId] = merged;
		polygons[secondId] = null;
		indexPolygon(firstId);
	}
	return polygons.filter((polygon): polygon is number[] => polygon !== null);
}

function splicePolygons(
	first: readonly number[],
	second: readonly number[],
	u: number,
	v: number
): number[] {
	const iA = first.indexOf(u);
	const iB = second.indexOf(v);
	const walkA = [...first.slice(iA + 1), ...first.slice(0, iA + 1)];
	const walkB = [...second.slice(iB + 1), ...second.slice(0, iB + 1)];
	return [...walkA, ...walkB.slice(1, -1)];
}
