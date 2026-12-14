/** Intersects convex face outlines in a local 2D frame, pairs them into portals and rebuilds cut faces. */

import {
	area,
	type Edge,
	edges,
	mix,
	type Point,
	type Ring,
	turn
} from '../grid/planar-geometry.ts';
import type { Vec3 } from './polyhedron.ts';
import type { DraftCell } from './space-complex.ts';

/** Polygon in a face's local frame, retaining provenance and any explicit twin address. */
export interface FacePiece {
	readonly tag: string;
	readonly outline: Ring;
	readonly pairKey?: string;
}

/** A projected face of one cell and the portal pieces cut from it so far. */
export interface PortalFace {
	readonly owner: number;
	readonly face: number;
	readonly outline: Ring;
	readonly portals: FacePiece[];
}

/** A convex clip and its disjoint outside polygons, in the subject winding. */
export interface OutlineSplit {
	readonly inside: Ring;
	readonly outside: readonly Ring[];
}

/** Replacement polygons per face index, grouped by owning cell, with their lift to world XYZ. */
export type FaceReplacements = Map<number, Map<number, FaceReplacement>>;

interface FaceReplacement {
	readonly pieces: readonly FacePiece[];
	readonly lift: (point: Point) => Vec3;
}

const minimumArea = 1e-12;
const areaRoundoff = 64 * Number.EPSILON;

/** Intersects a face with each opposite face and returns the number of new portal pairs. */
export function pairPortals<Face extends PortalFace>(
	first: Face,
	opposites: readonly Face[],
	start: number,
	label: (face: Face, pair: number) => Omit<FacePiece, 'outline'>
): number {
	let count = 0;
	for (const second of opposites) {
		const outline = clipConvexPolygon(first.outline, second.outline);
		if (!outline.length) continue;
		const pair = start + count++;
		first.portals.push({ ...label(first, pair), outline });
		second.portals.push({ ...label(second, pair), outline: [...outline].reverse() });
	}
	return count;
}

/** Tags every convex remainder of a face that its portals leave uncovered. */
export function uncoveredPieces({ outline, portals }: PortalFace, tag: string): FacePiece[] {
	const total = Math.abs(area(outline));
	const covered = portals.reduce((sum, { outline }) => sum + Math.abs(area(outline)), 0);
	if (total - covered <= Math.max(minimumArea, areaRoundoff * total)) return [];
	const remainders = portals.reduce<readonly Ring[]>(
		(parts, portal) => parts.flatMap((part) => splitOutline(part, portal.outline).outside),
		[outline]
	);
	return remainders.map((remainder) => ({ outline: remainder, tag }));
}

/** Queues the pieces that replace one face of its owner. */
export function queueReplacement(
	replacements: FaceReplacements,
	{ owner, face }: PortalFace,
	pieces: readonly FacePiece[],
	lift: (point: Point) => Vec3
): void {
	const faces = replacements.get(owner) ?? new Map<number, FaceReplacement>();
	faces.set(face, { pieces, lift });
	replacements.set(owner, faces);
}

/** Rebuilds every queued cell once, lifting outward-wound pieces back to world coordinates. */
export function applyReplacements(cells: DraftCell[], replacements: FaceReplacements): void {
	replacements.forEach((faces, owner) => {
		cells[owner] = replaceFaces(cells[owner], faces);
	});
}

/** Clips to a rectangle or portal and retains each complementary convex strip. */
export function splitOutline(subject: Ring, clip: Ring): OutlineSplit {
	const outside: Ring[] = [];
	let inside = subject;
	for (const [start, end] of edges(counterclockwise(clip))) {
		if (!inside.length) break;
		const piece = clipHalfPlane(inside, [end, start]);
		if (piece.length) outside.push(piece);
		inside = clipHalfPlane(inside, [start, end]);
	}
	return { inside, outside };
}

/** Returns whether a projected face has area beyond numeric roundoff. */
export function hasArea(ring: Ring): boolean {
	return Math.abs(area(ring)) > minimumArea;
}

/** Replaces selected face loops while retaining the provenance of every other face. */
function replaceFaces(
	cell: DraftCell,
	replacements: ReadonlyMap<number, FaceReplacement>
): DraftCell {
	const vertices = [...cell.vertices];
	const faces: (readonly number[])[] = [];
	const tags: string[] = [];
	const orientations: (number | undefined)[] = [];
	const pairKeys: (string | undefined)[] = [];
	const append = (loop: readonly number[], tag: string, face: number, pairKey?: string) => {
		faces.push(loop);
		tags.push(tag);
		orientations.push(cell.orientations?.[face]);
		pairKeys.push(pairKey);
	};
	cell.faces.forEach((loop, face) => {
		const replacement = replacements.get(face);
		if (!replacement) {
			append(loop, cell.tags[face], face, cell.pairKeys?.[face]);
			return;
		}
		replacement.pieces.forEach(({ outline, tag, pairKey }) => {
			const start = vertices.length;
			vertices.push(...outline.map(replacement.lift));
			append(
				outline.map((_, i) => start + i),
				tag,
				face,
				pairKey
			);
		});
	});
	return { ...cell, vertices, faces, tags, orientations, pairKeys };
}

/** Intersects two convex rings, preserving the subject's winding. */
function clipConvexPolygon(subject: Ring, clip: Ring): Ring {
	if (!hasArea(subject) || !hasArea(clip)) return [];
	return edges(counterclockwise(clip)).reduce<Ring>(
		(outline, edge) => clipHalfPlane(outline, edge),
		subject
	);
}

function counterclockwise(ring: Ring): Ring {
	return area(ring) < 0 ? [...ring].reverse() : ring;
}

function clipHalfPlane(polygon: Ring, [start, end]: Edge): Ring {
	const result: Point[] = [];
	const tolerance = areaRoundoff * Math.hypot(end[0] - start[0], end[1] - start[1]);
	const signed = (point: Point) => {
		const value = turn(start, end, point);
		return Math.abs(value) <= tolerance ? 0 : value;
	};
	const distances = polygon.map(signed);
	polygon.forEach((point, i) => {
		const next = (i + 1) % polygon.length;
		const first = distances[i];
		const second = distances[next];
		if (first >= 0) result.push(point);
		const crosses = first < 0 ? second > 0 : first > 0 && second < 0;
		if (crosses) result.push(mix(point, polygon[next], first / (first - second)));
	});
	return hasArea(result) ? result : [];
}
