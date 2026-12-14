/** Samples elevation on the containing Grid ring's triangulated height surface. */

import { Earcut } from 'three/src/extras/Earcut.js';
import { type GridMesh, POSITION_STRIDE } from '../grid/grid-mesh.ts';
import { type Point, turn } from '../grid/planar-geometry.ts';
import { planeTolerance } from './polyhedron.ts';

interface Corner {
	readonly point: Point;
	readonly height: number;
}

type Triangle = readonly [Corner, Corner, Corner];

const triangleSize = 3;
const surfaces = new WeakMap<GridMesh, Map<number, Triangle[]>>();

/** Samples the piecewise-linear ground height at a point in a surviving Grid ring. */
export function sampleGround(
	mesh: GridMesh,
	cell: number,
	x: number,
	z: number
): number | undefined {
	const surface = surfaces.get(mesh) ?? new Map<number, Triangle[]>();
	surfaces.set(mesh, surface);
	const triangles = surface.get(cell) ?? triangulateRing(mesh, cell);
	surface.set(cell, triangles);
	for (const triangle of triangles) {
		const height = sampleTriangle(triangle, [x, z]);
		if (height !== undefined) return height;
	}
	return undefined;
}

function triangulateRing(mesh: GridMesh, cell: number): Triangle[] {
	const sides = mesh.cellVertex.subarray(mesh.cellStart[cell], mesh.cellStart[cell + 1]);
	const corners = Array.from(sides, (vertex): Corner => {
		const index = vertex * POSITION_STRIDE;
		return {
			point: [mesh.position[index], mesh.position[index + 2]],
			height: mesh.position[index + 1]
		};
	});
	const indices = Earcut.triangulate(corners.flatMap(({ point }) => point));
	const triangles: Triangle[] = [];
	for (let i = 0; i < indices.length; i += triangleSize) {
		triangles.push([corners[indices[i]], corners[indices[i + 1]], corners[indices[i + 2]]]);
	}
	return triangles;
}

function sampleTriangle([first, second, third]: Triangle, point: Point): number | undefined {
	const base = turn(first.point, second.point, third.point);
	if (base === 0) return undefined;
	const u = turn(point, second.point, third.point) / base;
	const v = turn(first.point, point, third.point) / base;
	const w = 1 - u - v;
	if (Math.min(u, v, w) < -planeTolerance) return undefined;
	return u * first.height + v * second.height + w * third.height;
}
