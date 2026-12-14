/** Rebuilds the selected faces of a convex cell while retaining unrelated provenance. */

import type { Point, Ring } from '../grid/planar-geometry.ts';
import type { Vec3 } from './polyhedron.ts';
import type { DraftCell } from './space-complex.ts';

/** Polygon in a face's local frame, retaining provenance and any explicit twin address. */
export interface FacePiece {
	readonly tag: string;
	readonly outline: Ring;
	readonly pairKey?: string;
}

/** Replacement polygons and their lift into the cell's world frame. */
export interface FaceReplacement {
	readonly pieces: readonly FacePiece[];
	readonly lift: (point: Point) => Vec3;
}

/** Replaces selected face loops with outward-wound polygons lifted back to world coordinates. */
export function replaceFaces(
	cell: DraftCell,
	replacements: ReadonlyMap<number, FaceReplacement>
): DraftCell {
	const vertices = [...cell.vertices];
	const faces: (readonly number[])[] = [];
	const tags: string[] = [];
	const orientations: (number | undefined)[] = [];
	const pairKeys: (string | undefined)[] = [];
	cell.faces.forEach((loop, face) => {
		const replacement = replacements.get(face);
		const orientation = cell.orientations?.[face];
		if (!replacement) {
			faces.push(loop);
			tags.push(cell.tags[face]);
			orientations.push(orientation);
			pairKeys.push(cell.pairKeys?.[face]);
			return;
		}
		replacement.pieces.forEach(({ outline, tag, pairKey }) => {
			const start = vertices.length;
			vertices.push(...outline.map(replacement.lift));
			faces.push(outline.map((_, i) => start + i));
			tags.push(tag);
			orientations.push(orientation);
			pairKeys.push(pairKey);
		});
	});
	return { ...cell, vertices, faces, tags, orientations, pairKeys };
}
