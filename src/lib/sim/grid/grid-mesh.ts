/** Packs welded cell rings, reciprocal half-edges and bilinear frames into one mesh snapshot. */

import type { FramedCell } from './cell-frame.ts';
import type { Point } from './planar-geometry.ts';

interface MeshCell extends FramedCell {
	readonly district: number;
}

export interface GridMesh {
	/** Interleaved X, Y, Z in meters per vertex. Treat all buffers as read-only. */
	readonly position: Float32Array;
	/** First half-edge per cell, followed by the total half-edge count. */
	readonly cellStart: Uint32Array;
	/** Origin vertex per half-edge, in counterclockwise ring order. */
	readonly cellVertex: Uint32Array;
	/** Opposite half-edge or -1 on the outer boundary. */
	readonly twin: Int32Array;
	/** Four ring-relative offsets per cell. Triangles repeat the last corner. */
	readonly corners: Uint32Array;
	/** Owning district index per cell. */
	readonly district: Uint16Array;
	/** District paths in alphabetical preorder starting with the root. */
	readonly districtKeys: readonly string[];
	/** Stable address per cell in the current topology. */
	readonly cellKeys: readonly string[];
	/** Welded XZ coordinate key per vertex. */
	readonly vertexKeys: readonly string[];
}

export interface GridPoint {
	/** Horizontal position in meters. */
	readonly x: number;
	/** Elevation in meters. */
	readonly y: number;
	/** Depth in meters. */
	readonly z: number;
}

export interface GridCell {
	/** District-qualified cell address. */
	readonly key: string;
	/** Index into the mesh's district keys. */
	readonly district: number;
	/** All vertices, including intermediate seam stops. */
	readonly ring: readonly GridPoint[];
	/** Four ring offsets in (0,0), (1,0), (1,1), (0,1) order. */
	readonly corners: readonly number[];
	/** Distinct cells sharing an edge, in ring order. */
	readonly neighbors: readonly string[];
}

const POSITION_STRIDE = 3;
const CORNER_STRIDE = 4;

/** Assigns one index to each welded point and pairs oppositely directed half-edges. */
export function buildMesh(cells: readonly MeshCell[], districtKeys: string[]): GridMesh {
	const vertices = new Map<Point, number>();
	const position: number[] = [];
	const cellVertex: number[] = [];
	const cellStart = [0];
	for (const cell of cells) {
		for (const point of cell.ring) {
			cellVertex.push(indexVertex(point, vertices, position));
		}
		cellStart.push(cellVertex.length);
	}
	return Object.freeze({
		position: Float32Array.from(position),
		cellVertex: Uint32Array.from(cellVertex),
		cellStart: Uint32Array.from(cellStart),
		twin: pairTwins(cellStart, cellVertex),
		corners: Uint32Array.from(cells.flatMap((cell) => cell.corners)),
		district: Uint16Array.from(cells.map((cell) => cell.district)),
		districtKeys: Object.freeze(districtKeys),
		cellKeys: Object.freeze(cells.map((cell) => cell.key)),
		vertexKeys: Object.freeze(Array.from(vertices.keys(), String))
	});
}

/** Finds the first containing frame by mesh index, or -1 outside the grid. */
export function locateCell(mesh: GridMesh, x: number, z: number): number {
	if (!Number.isFinite(x) || !Number.isFinite(z)) return -1;
	for (let cell = 0; cell < mesh.cellKeys.length; cell++) {
		if (insideFrame(mesh, cell, x, z)) return cell;
	}
	return -1;
}

/** Reads the full topology of a cell, including neighbors across subdivided sides. */
export function readCell(mesh: GridMesh, cell: number): GridCell {
	const start = mesh.cellStart[cell];
	const end = mesh.cellStart[cell + 1];
	const neighbors = new Set<string>();
	const ring: GridPoint[] = [];
	for (let side = start; side < end; side++) {
		const offset = POSITION_STRIDE * mesh.cellVertex[side];
		const { position } = mesh;
		ring.push({ x: position[offset], y: position[offset + 1], z: position[offset + 2] });
		const twin = mesh.twin[side];
		if (twin >= 0) neighbors.add(mesh.cellKeys[sideCell(mesh, twin)]);
	}
	const corners = mesh.corners.subarray(CORNER_STRIDE * cell, CORNER_STRIDE * (cell + 1));
	return {
		key: mesh.cellKeys[cell],
		district: mesh.district[cell],
		ring,
		corners: Array.from(corners),
		neighbors: [...neighbors]
	};
}

/** Maps a point in the unit square into the cell's bilinear frame. */
export function sampleCell(mesh: GridMesh, cell: number, u: number, v: number): GridPoint {
	if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) {
		throw new RangeError('Grid coordinates u and v must be in [0, 1]');
	}
	const weights = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v];
	let x = 0;
	let y = 0;
	let z = 0;
	for (const [i, weight] of weights.entries()) {
		const offset = cornerOffset(mesh, cell, i);
		x += mesh.position[offset] * weight;
		y += mesh.position[offset + 1] * weight;
		z += mesh.position[offset + 2] * weight;
	}
	return { x, y, z };
}

function indexVertex(point: Point, vertices: Map<Point, number>, position: number[]): number {
	const known = vertices.get(point);
	if (known !== undefined) return known;
	const index = vertices.size;
	vertices.set(point, index);
	position.push(point[0], 0, point[1]);
	return index;
}

function pairTwins(starts: number[], vertices: number[]): Int32Array {
	const sides = new Map<string, number>();
	const twins = new Int32Array(vertices.length).fill(-1);
	let cell = 0;
	for (const [side, start] of vertices.entries()) {
		if (side === starts[cell + 1]) cell++;
		const end = vertices[side + 1 === starts[cell + 1] ? starts[cell] : side + 1];
		const key = `${start}/${end}`;
		if (start === end || sides.has(key))
			throw new RangeError('Grid sides must be distinct and nonzero');
		sides.set(key, side);
		const twin = sides.get(`${end}/${start}`);
		if (twin === undefined) continue;
		twins[side] = twin;
		twins[twin] = side;
	}
	return twins;
}

function cornerOffset(mesh: GridMesh, cell: number, corner: number): number {
	const side = mesh.cellStart[cell] + mesh.corners[cell * CORNER_STRIDE + corner];
	return POSITION_STRIDE * mesh.cellVertex[side];
}

function insideFrame(mesh: GridMesh, cell: number, x: number, z: number): boolean {
	const { position } = mesh;
	let start = cornerOffset(mesh, cell, CORNER_STRIDE - 1);
	for (let i = 0; i < CORNER_STRIDE; i++) {
		const end = cornerOffset(mesh, cell, i);
		const width = position[end] - position[start];
		const depth = position[end + 2] - position[start + 2];
		if (width * (z - position[start + 2]) < depth * (x - position[start])) return false;
		start = end;
	}
	return true;
}

function sideCell(mesh: GridMesh, side: number): number {
	let first = 0;
	let end = mesh.cellKeys.length;
	while (first + 1 < end) {
		const middle = (first + end) >>> 1;
		if (mesh.cellStart[middle] <= side) first = middle;
		else end = middle;
	}
	return first;
}
