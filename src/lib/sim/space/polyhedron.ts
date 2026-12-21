/** Clips convex Float64 polyhedra while preserving the generator provenance of each face. */

/** XYZ coordinates of a point in meters or a direction. */
export type Vec3 = readonly [x: number, y: number, z: number];

/** Axis-aligned bounds as minimum XYZ followed by maximum XYZ, in meters. */
export type Bounds = readonly [number, number, number, number, number, number];

/** Vertex loops wound counterclockwise when viewed from outside. */
export interface ConvexCell {
	/** Float64 vertex coordinates in meters. */
	readonly vertices: readonly Vec3[];
	/** Outward face loops, indexing vertices. */
	readonly faces: readonly (readonly number[])[];
	/** Generator provenance, one tag per face. */
	readonly tags: readonly string[];
}

interface ClipVertices {
	readonly vertices: Vec3[];
	readonly onPlane: ReadonlySet<number>;
	readonly keep: (index: number) => number;
	readonly cut: (start: number, end: number) => number;
}

/** Distance in meters within which a vertex is treated as lying on a clip plane. */
export const planeTolerance = 1e-7;

/** Volume in cubic meters below which a clipped slab is degenerate. */
export const minimumVolume = 1e-9;

const minimumFaceSize = 3;
const boxFaces = [
	[0, 4, 6, 2],
	[1, 3, 7, 5],
	[0, 1, 5, 4],
	[2, 6, 7, 3],
	[0, 2, 3, 1],
	[4, 5, 7, 6]
] as const;

/** Constructs a box with distinct face tags under the given prefix. */
export function boxPolyhedron(
	[minX, minY, minZ, maxX, maxY, maxZ]: Bounds,
	tagPrefix: string
): ConvexCell {
	return {
		vertices: [
			[minX, minY, minZ],
			[maxX, minY, minZ],
			[minX, maxY, minZ],
			[maxX, maxY, minZ],
			[minX, minY, maxZ],
			[maxX, minY, maxZ],
			[minX, maxY, maxZ],
			[maxX, maxY, maxZ]
		],
		faces: boxFaces,
		tags: boxFaces.map((_, i) => `${tagPrefix}:${i}`)
	};
}

/** Bounds of a polyhedron along world Y, in meters. */
export function verticalBounds({
	vertices
}: Pick<ConvexCell, 'vertices'>): readonly [number, number] {
	let low = Infinity;
	let high = -Infinity;
	for (const [, y] of vertices) {
		low = Math.min(low, y);
		high = Math.max(high, y);
	}
	return [low, high];
}

/** Tells whether any vertex lies past the plane `normal · point = offset`, beyond the tolerance. */
export function extendsBeyond(
	{ vertices }: Pick<ConvexCell, 'vertices'>,
	[normalX, normalY, normalZ]: Vec3,
	offset: number
): boolean {
	return vertices.some(
		([x, y, z]) => normalX * x + normalY * y + normalZ * z - offset > planeTolerance
	);
}

/**
 * Keeps `normal · point <= offset` for a unit normal and assigns the cap its own tag.
 * Returns null for a rejected or collapsed cell.
 *
 * @source   https://github.com/chr1shr/voro/blob/master/src/cell.cc (voronoicell_base::nplane concept; BSD-3-Clause)
 */
export function clipPolyhedron(
	cell: ConvexCell,
	normal: Vec3,
	offset: number,
	capTag: string
): ConvexCell | null {
	if (!extendsBeyond(cell, normal, offset)) return cell;
	const [normalX, normalY, normalZ] = normal;
	const distance = cell.vertices.map(([x, y, z]) => {
		const signed = normalX * x + normalY * y + normalZ * z - offset;
		return Math.abs(signed) <= planeTolerance ? 0 : signed;
	});
	if (!distance.some((signed) => signed < 0)) return null;

	const placed = placeClipVertices(cell.vertices, distance);
	const faces: number[][] = [];
	const tags: string[] = [];
	cell.faces.forEach((face, i) => {
		const clipped = clipFace(face, distance, placed);
		if (clipped.length < minimumFaceSize || clipped.every((index) => placed.onPlane.has(index)))
			return;
		faces.push(clipped);
		tags.push(cell.tags[i]);
	});
	const cap = chainCap(faces, placed.onPlane);
	return cap && { vertices: placed.vertices, faces: [...faces, cap], tags: [...tags, capTag] };
}

function clipFace(
	face: readonly number[],
	distance: readonly number[],
	placed: ClipVertices
): number[] {
	const loop: number[] = [];
	for (let i = 0; i < face.length; i++) {
		const start = face[i];
		const end = face[(i + 1) % face.length];
		if (distance[start] <= 0) loop.push(placed.keep(start));
		if (distance[start] * distance[end] < 0) loop.push(placed.cut(start, end));
	}
	return loop;
}

/** Uses one output index per original vertex or undirected cut edge. */
function placeClipVertices(points: readonly Vec3[], distance: readonly number[]): ClipVertices {
	const vertices: Vec3[] = [];
	const indices = new Map<number, number>();
	const onPlane = new Set<number>();
	const place = (key: number, point: Vec3): number => {
		const index = vertices.push(point) - 1;
		indices.set(key, index);
		return index;
	};
	const keep = (index: number) => {
		const placed = indices.get(index) ?? place(index, points[index]);
		if (distance[index] === 0) onPlane.add(placed);
		return placed;
	};
	const cut = (start: number, end: number) => {
		const low = Math.min(start, end);
		const high = Math.max(start, end);
		const key = points.length + low * points.length + high;
		const fraction = distance[low] / (distance[low] - distance[high]);
		const placed = indices.get(key) ?? place(key, mix(points[low], points[high], fraction));
		onPlane.add(placed);
		return placed;
	};
	return { vertices, onPlane, keep, cut };
}

function mix([startX, startY, startZ]: Vec3, [endX, endY, endZ]: Vec3, fraction: number): Vec3 {
	return [
		startX + (endX - startX) * fraction,
		startY + (endY - startY) * fraction,
		startZ + (endZ - startZ) * fraction
	];
}

/** Reverses the exposed plane edges of the retained faces to wind the cap outward. */
function chainCap(faces: readonly number[][], onPlane: ReadonlySet<number>): number[] | null {
	const next = new Map<number, number>();
	for (const face of faces) addCapEdges(next, face, onPlane);
	const first = next.keys().next().value;
	if (first === undefined || next.size < minimumFaceSize) return null;
	const loop = [first];
	for (let vertex = next.get(first); vertex !== undefined; vertex = next.get(vertex)) {
		if (vertex === first) return loop.length === next.size ? loop : null;
		if (loop.length >= next.size) return null;
		loop.push(vertex);
	}
	return null;
}

function addCapEdges(
	next: Map<number, number>,
	face: readonly number[],
	onPlane: ReadonlySet<number>
): void {
	for (let i = 0; i < face.length; i++) {
		const start = face[i];
		const end = face[(i + 1) % face.length];
		if (!onPlane.has(start) || !onPlane.has(end)) continue;
		if (next.get(start) === end) next.delete(start);
		else next.set(end, start);
	}
}
