/** Restores exact power-face pairs when a floor snap absorbs a degenerate end slab. */

import { Vector3 } from 'three/src/math/Vector3.js';
import { area, type Point } from '../grid/planar-geometry.ts';
import type { Vec3 } from './polyhedron.ts';
import { faceMetrics } from './polyhedron-metrics.ts';
import {
	applyReplacements,
	type FaceReplacements,
	type PortalFace,
	pairPortals,
	queueReplacement,
	uncoveredPieces
} from './portal-outlines.ts';
import type { DraftCell } from './space-complex.ts';

interface FaceRef {
	readonly owner: number;
	readonly face: number;
	readonly tag: string;
}

type PlaneFace = PortalFace & FaceRef;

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
	const replacements: FaceReplacements = new Map();
	let sequence = 0;
	for (const refs of byPlane.values()) {
		sequence += stitchPlane(cells, refs, sequence, replacements);
	}
	applyReplacements(cells, replacements);
}

function groupKey(cell: DraftCell, tag: string): string {
	return cell.part === undefined ? tag : `${tag}/${cell.part}`;
}

function stitchPlane(
	cells: readonly DraftCell[],
	refs: readonly FaceRef[],
	start: number,
	replacements: FaceReplacements
): number {
	if (refs.length < 2) return 0;
	const reference = refs.reduce((best, ref) =>
		faceArea(cells, ref) > faceArea(cells, best) ? ref : best
	);
	const { project, lift } = faceFrame(cells[reference.owner], reference.face);
	const faces = refs.map((ref): PlaneFace => {
		const { vertices, faces } = cells[ref.owner];
		const outline = faces[ref.face].map((index) => project(vertices[index]));
		return { ...ref, outline, portals: [] };
	});
	const positive = faces.filter(({ outline }) => area(outline) > 0);
	const negative = faces.filter(({ outline }) => area(outline) < 0);
	let count = 0;
	for (const face of positive) {
		count += pairPortals(face, negative, start + count, ({ tag }, pair) => ({
			tag,
			pairKey: `snapped-pair:${pair}`
		}));
	}
	for (const face of faces) {
		if (!face.portals.length) continue;
		const pieces = [...face.portals, ...uncoveredPieces(face, 'border:snap')];
		queueReplacement(replacements, face, pieces, lift);
	}
	return count;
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
