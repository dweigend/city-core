/** Restores exact power-face pairs when a floor snap absorbs a degenerate end slab. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { area, type Point, type Ring } from '../grid/planar-geometry.ts';
import { type FacePiece, type FaceReplacement, replaceFaces } from './face-replacement.ts';
import { faceMetrics, type Vec3 } from './polyhedron.ts';
import { clipConvexPolygon, uncoveredOutline } from './seam-outlines.ts';
import type { DraftCell } from './space-complex.ts';

interface FaceRef {
	readonly owner: number;
	readonly face: number;
	readonly tag: string;
}

interface ProjectedFace {
	readonly ref: FaceRef;
	readonly outline: Ring;
	readonly shared: FacePiece[];
}

type Replacements = Map<number, Map<number, FaceReplacement>>;

interface FaceFrame {
	readonly project: (point: Vec3) => Point;
	readonly lift: (point: Point) => Vec3;
}

/** Splits only affected power faces, preserving their canonical bisector provenance. */
export function stitchSnappedPortals(cells: DraftCell[]): void {
	const affected = new Set<string>();
	for (const cell of cells) {
		if (!cell.snapped) continue;
		cell.tags.forEach((tag) => {
			if (tag.startsWith('power:')) affected.add(groupKey(cell, tag));
		});
	}
	if (!affected.size) return;
	const byPlane = new Map<string, FaceRef[]>();
	cells.forEach((cell, owner) => {
		cell.tags.forEach((tag, face) => {
			const key = groupKey(cell, tag);
			if (!affected.has(key)) return;
			const group = byPlane.get(key) ?? [];
			group.push({ owner, face, tag });
			byPlane.set(key, group);
		});
	});
	const replacements: Replacements = new Map();
	let sequence = 0;
	for (const refs of byPlane.values()) {
		sequence += stitchPlane(cells, refs, sequence, replacements);
	}
	replacements.forEach((faces, owner) => {
		cells[owner] = replaceFaces(cells[owner], faces);
	});
}

function groupKey(cell: DraftCell, tag: string): string {
	return cell.part === undefined ? tag : `${tag}/${cell.part}`;
}

function stitchPlane(
	cells: readonly DraftCell[],
	refs: readonly FaceRef[],
	start: number,
	replacements: Replacements
): number {
	if (refs.length < 2) return 0;
	const reference = refs.reduce((best, ref) =>
		faceArea(cells, ref) > faceArea(cells, best) ? ref : best
	);
	const frame = faceFrame(cells[reference.owner], reference.face);
	const faces = refs.map((ref): ProjectedFace => {
		const { vertices, faces } = cells[ref.owner];
		return {
			ref,
			outline: faces[ref.face].map((index) => frame.project(vertices[index])),
			shared: []
		};
	});
	const positive = faces.filter(({ outline }) => area(outline) > 0);
	const negative = faces.filter(({ outline }) => area(outline) < 0);
	let count = 0;
	for (const face of positive) count += intersectOpposites(face, negative, start + count);
	for (const face of faces) queuePortals(replacements, face, frame);
	return count;
}

function intersectOpposites(
	first: ProjectedFace,
	others: readonly ProjectedFace[],
	start: number
): number {
	let count = 0;
	for (const other of others) {
		const outline = clipConvexPolygon(first.outline, other.outline);
		if (!outline.length) continue;
		const pairKey = `snapped-pair:${start + count++}`;
		first.shared.push({ outline, pairKey, tag: first.ref.tag });
		other.shared.push({ outline: [...outline].reverse(), pairKey, tag: other.ref.tag });
	}
	return count;
}

function queuePortals(
	replacements: Replacements,
	{ ref, outline, shared }: ProjectedFace,
	{ lift }: FaceFrame
): void {
	if (!shared.length) return;
	const outside = uncoveredOutline(
		outline,
		shared.map(({ outline }) => outline)
	);
	const pieces = [...shared, ...outside.map((outline) => ({ outline, tag: 'border:snap' }))];
	const faces = replacements.get(ref.owner) ?? new Map<number, FaceReplacement>();
	faces.set(ref.face, { pieces, lift });
	replacements.set(ref.owner, faces);
}

function faceArea(cells: readonly DraftCell[], { owner, face }: FaceRef): number {
	const { vertices, faces } = cells[owner];
	return faceMetrics(vertices, faces[face]).area;
}

function faceFrame(cell: DraftCell, face: number): FaceFrame {
	const loop = cell.faces[face];
	const {
		normal: [x, y, z]
	} = faceMetrics(cell.vertices, loop);
	const normal = new Vector3(x, y, z);
	const reference = Math.abs(x) < Math.abs(y) ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
	const tangent = reference.cross(normal).normalize();
	const across = new Vector3().crossVectors(normal, tangent);
	const origin = new Vector3(...cell.vertices[loop[0]]);
	const point = new Vector3();
	return {
		project: (vertex) => {
			point.fromArray(vertex).sub(origin);
			return [point.dot(tangent), point.dot(across)];
		},
		lift: ([u, v]) =>
			point.copy(origin).addScaledVector(tangent, u).addScaledVector(across, v).toArray()
	};
}
