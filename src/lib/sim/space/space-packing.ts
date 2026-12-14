/** Packs geometry and links reciprocal faces by exact generator provenance. */

import { cellMetrics, faceMetrics } from './polyhedron.ts';
import {
	type DraftCell,
	FACE_ORIENTATION_CEILING,
	FACE_ORIENTATION_FLOOR,
	FACE_ORIENTATION_WALL,
	FACE_ROLE_BORDER,
	FACE_ROLE_INTERIOR,
	FACE_ROLE_INTERNAL,
	FACE_ROLE_SEAM,
	type SpaceComplex
} from './space-complex.ts';
import { indexVolumeCells } from './volume-lookup.ts';

const noTwin = -1;
const horizontalNormalTolerance = 8 * Number.EPSILON;
/** Packs metric buffers and links each pair of faces by its exact generator tag. */
export function packSpaceComplex(
	cells: readonly DraftCell[],
	floorHeight: number,
	districtKeys: readonly string[]
): SpaceComplex {
	const complex = Object.freeze({
		...packCells(cells),
		...packFaces(cells),
		floorHeight,
		districtKeys: Object.freeze([...districtKeys])
	});
	indexVolumeCells(complex, cells);
	return complex;
}

function packCells(cells: readonly DraftCell[]) {
	const metrics = cells.map((cell) => {
		const { center, volume } = cell;
		if (center && volume !== undefined) return { centroid: center, volume };
		const measured = cellMetrics(cell);
		return { centroid: center ?? measured.centroid, volume: volume ?? measured.volume };
	});
	return {
		position: Float64Array.from(cells.flatMap((cell) => cell.vertices).flat()),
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
		tag: cell.pairKeys?.[index] ?? twinKey(cell, cell.tags[index], normal[1]),
		owner,
		normal,
		area,
		orientation: cell.orientations?.[index] ?? faceOrientation(normal[1])
	};
}

/** Keeps power provenance canonical while distinguishing sliced and partitioned faces. */
function twinKey(cell: DraftCell, tag: string, normalY: number): string | undefined {
	if (tag.startsWith('power:')) {
		const part = cell.part === undefined ? '' : `/${cell.part}`;
		const floor =
			cell.sliced && faceOrientation(normalY) === FACE_ORIENTATION_WALL ? `@${cell.floor}` : '';
		return `${tag}${part}${floor}`;
	}
	if (tag.startsWith('floor:') || tag.startsWith('wall:') || tag.startsWith('seam-pair:'))
		return tag;
	return undefined;
}

function linkTwins(faces: readonly { tag?: string; owner: number }[], cells: readonly DraftCell[]) {
	const open = new Map<string, number>();
	const twin = new Int32Array(faces.length).fill(noTwin);
	const faceRole = new Uint8Array(faces.length).fill(FACE_ROLE_BORDER);
	let seamTwinCount = 0;
	faces.forEach(({ tag, owner }, face) => {
		if (tag === undefined) return;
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
