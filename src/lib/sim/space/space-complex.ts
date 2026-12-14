/** Packs cell geometry and provenance-linked portals into a single snapshot. */

import { cellMetrics, faceMetrics, type Vec3 } from './polyhedron.ts';

export { validateSpaceComplex } from './complex-validation.ts';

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
/** Portal between slices of the same block or column. */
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
	/** Stable cell address. Slices use a parent key followed by @ and the floor. */
	readonly key: string;
	/** Terrain relationship as CELL_ZONE_*. */
	readonly zone: number;
	/** Index into districtKeys. */
	readonly districtIndex: number;
	/** Signed world-Y floor index. */
	readonly floor: number;
	/** Exact centroid in meters when computed by the generator. */
	readonly center?: Vec3;
	/** Exact volume in cubic meters when computed by the generator. */
	readonly volume?: number;
}

const noTwin = -1;
const horizontalNormalTolerance = 8 * Number.EPSILON;
/** Packs metric buffers and links each pair of faces by its exact generator tag. */
export function packSpaceComplex(
	cells: readonly DraftCell[],
	floorHeight: number,
	districtKeys: readonly string[]
): SpaceComplex {
	return Object.freeze({
		...packCells(cells),
		...packFaces(cells),
		floorHeight,
		districtKeys: Object.freeze([...districtKeys])
	});
}

function packCells(cells: readonly DraftCell[]) {
	const metrics = cells.map((cell) => {
		const { center, volume } = cell;
		if (center && volume !== undefined) return { centroid: center, volume };
		const measured = cellMetrics(cell);
		return { centroid: center ?? measured.centroid, volume: volume ?? measured.volume };
	});
	return {
		position: Float64Array.from(cells.flatMap((cell) => cell.vertices.flat())),
		cellStart: offsets(cells.map((cell) => cell.faces.length)),
		cellKeys: Object.freeze(cells.map((cell) => cell.key)),
		cellZone: Uint8Array.from(cells, (cell) => cell.zone),
		cellDistrict: Uint16Array.from(cells, (cell) => cell.districtIndex),
		cellFloor: Int32Array.from(cells, (cell) => cell.floor),
		cellCenter: Float64Array.from(metrics.flatMap(({ centroid }) => centroid)),
		cellVolume: Float64Array.from(metrics, ({ volume }) => volume)
	};
}

function packFaces(cells: readonly DraftCell[]) {
	const vertexStart = offsets(cells.map((cell) => cell.vertices.length));
	const faces = cells.flatMap((cell, owner) =>
		cell.faces.map((_, i) => describeFace(cell, owner, vertexStart[owner], i))
	);
	const faceCell = Int32Array.from(faces, ({ owner }) => owner);
	return {
		faceStart: offsets(faces.map(({ loop }) => loop.length)),
		faceVertex: Int32Array.from(faces.flatMap(({ loop }) => loop)),
		faceCell,
		faceNormal: Float64Array.from(faces.flatMap(({ normal }) => normal)),
		faceArea: Float64Array.from(faces, ({ area }) => area),
		faceOrientation: Uint8Array.from(faces, ({ orientation }) => orientation),
		...linkTwins(faces, cells)
	};
}

function describeFace(cell: DraftCell, owner: number, base: number, index: number) {
	const loop = cell.faces[index];
	const { normal, area } = faceMetrics(cell.vertices, loop);
	return {
		loop: loop.map((vertex) => base + vertex),
		tag: cell.tags[index],
		owner,
		normal,
		area,
		orientation: cell.orientations?.[index] ?? faceOrientation(normal[1])
	};
}

function linkTwins(faces: readonly { tag: string; owner: number }[], cells: readonly DraftCell[]) {
	const open = new Map<string, number>();
	const twin = new Int32Array(faces.length).fill(noTwin);
	const faceRole = new Uint8Array(faces.length).fill(FACE_ROLE_BORDER);
	let seamTwinCount = 0;
	faces.forEach(({ tag, owner }, face) => {
		const other = open.get(tag);
		if (other === undefined) {
			open.set(tag, face);
			return;
		}
		open.delete(tag);
		twin[face] = other;
		twin[other] = face;
		const role = linkedRole(cells[owner], cells[faces[other].owner]);
		faceRole[face] = faceRole[other] = role;
		if (role === FACE_ROLE_SEAM) seamTwinCount++;
	});
	return { twin, faceRole, seamTwinCount };
}

function linkedRole(first: DraftCell, second: DraftCell): number {
	if (first.districtIndex !== second.districtIndex) return FACE_ROLE_SEAM;
	return blockKey(first.key) === blockKey(second.key) ? FACE_ROLE_INTERNAL : FACE_ROLE_INTERIOR;
}
function blockKey(key: string): string {
	const slice = key.lastIndexOf('@');
	return slice < 0 ? key : key.slice(0, slice);
}

function faceOrientation(normalY: number): number {
	if (normalY >= 1 - horizontalNormalTolerance) return FACE_ORIENTATION_CEILING;
	if (normalY <= -1 + horizontalNormalTolerance) return FACE_ORIENTATION_FLOOR;
	return FACE_ORIENTATION_WALL;
}

function offsets(sizes: readonly number[]): Int32Array {
	const result = new Int32Array(sizes.length + 1);
	sizes.forEach((size, i) => {
		result[i + 1] = result[i] + size;
	});
	return result;
}
