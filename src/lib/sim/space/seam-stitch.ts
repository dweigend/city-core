/** Replaces overlapping district walls with reciprocal portals and convex border remainders. */

import {
	area,
	type Bounds,
	bounds,
	dot,
	overlaps,
	type Point,
	type Ring,
	subtract
} from '../grid/planar-geometry.ts';
import { type FacePiece, type FaceReplacement, replaceFaces } from './face-replacement.ts';
import { planeTolerance, type Vec3 } from './polyhedron.ts';
import { clipConvexPolygon, hasArea, splitOutline, uncoveredOutline } from './seam-outlines.ts';
import { type SeamSegment, seamDistance } from './seam-segments.ts';
import type { DraftCell } from './space-complex.ts';

interface SeamFace {
	readonly owner: number;
	readonly face: number;
	readonly outline: Ring;
	readonly bounds: Bounds;
	readonly portals: FacePiece[];
}

/** Stitches each finite seam against the current faces of its two owners. */
export function stitchSpaceSeams(
	cells: DraftCell[],
	segments: readonly SeamSegment[]
): DraftCell[] {
	const districts = new Map<number, number[]>();
	const parts = new Map<string, number[]>();
	cells.forEach(({ districtIndex, part }, i) => {
		indexCell(districts, districtIndex, i);
		if (part !== undefined) indexCell(parts, part, i);
	});
	let pairCount = 0;
	for (const segment of segments) {
		const [first, second] = segment.parts
			? segment.parts.map((key) => parts.get(key) ?? [])
			: segment.districts.map((key) => districts.get(key) ?? []);
		if (!first.length || !second.length) continue;
		const low = collectFaces(cells, first, segment, 1);
		const high = collectFaces(cells, second, segment, -1);
		const count = stitchSegment(cells, segment, low, high, pairCount);
		pairCount += count;
	}
	return cells;
}

function indexCell<Key>(index: Map<Key, number[]>, key: Key, cell: number): void {
	const matches = index.get(key) ?? [];
	matches.push(cell);
	index.set(key, matches);
}

function collectFaces(
	cells: readonly DraftCell[],
	owners: readonly number[],
	segment: SeamSegment,
	direction: number
): SeamFace[] {
	const faces: SeamFace[] = [];
	for (const owner of owners) {
		const { faces: loops, vertices, tags } = cells[owner];
		loops.forEach((loop, face) => {
			if (tags[face].startsWith('seam-pair:')) return;
			const points = loop.map((index) => vertices[index]);
			if (
				!points.every(
					([x, , z]) =>
						Math.abs(dot(subtract([x, z], segment.origin), segment.normal)) <= planeTolerance
				)
			)
				return;
			const outline: Ring = points.map(([x, y, z]) => [seamDistance(segment, [x, z]), y]);
			// The (tangent, up) cross product points into the first district.
			if (!hasArea(outline) || area(outline) * direction >= 0) return;
			const extent = bounds(outline);
			if (extent.max[0] <= 0 || extent.min[0] >= segment.length) return;
			faces.push({ owner, face, outline, bounds: extent, portals: [] });
		});
	}
	return faces;
}

function stitchSegment(
	cells: DraftCell[],
	segment: SeamSegment,
	first: readonly SeamFace[],
	second: readonly SeamFace[],
	pairCount: number
): number {
	const low = Math.max(heightBound(first, false), heightBound(second, false));
	const high = Math.min(heightBound(first, true), heightBound(second, true));
	if (low >= high) return 0;
	const band: Ring = [
		[0, low],
		[segment.length, low],
		[segment.length, high],
		[0, high]
	];
	const left = first.map((face) => enterBand(face, band));
	const right = second.map((face) => enterBand(face, band));
	let pairs = 0;
	for (const face of left) pairs += matchPortals(face, right, pairCount + pairs);

	replaceMatchedFaces(cells, [...left, ...right], segment);
	return pairs;
}

function replaceMatchedFaces(
	cells: DraftCell[],
	faces: readonly ReturnType<typeof enterBand>[],
	{ origin, tangent }: SeamSegment
): void {
	const lift = ([s, y]: Point): Vec3 => [origin[0] + s * tangent[0], y, origin[1] + s * tangent[1]];
	const changed = new Map<number, Map<number, FaceReplacement>>();
	faces.forEach(({ face, middle, outside }) => {
		if (!face.portals.length) return;
		const remainders = [
			...outside,
			...uncoveredOutline(
				middle,
				face.portals.map(({ outline }) => outline)
			)
		];
		const pieces = [
			...remainders.map((outline) => ({ outline, tag: 'border:seam' })),
			...face.portals
		];
		const replacements = changed.get(face.owner) ?? new Map<number, FaceReplacement>();
		replacements.set(face.face, { pieces, lift });
		changed.set(face.owner, replacements);
	});
	changed.forEach((replacements, owner) => {
		cells[owner] = replaceFaces(cells[owner], replacements);
	});
}

function enterBand(face: SeamFace, band: Ring) {
	const { inside: middle, outside } = splitOutline(face.outline, band);
	return { face, middle, outside };
}

function heightBound(faces: readonly SeamFace[], top: boolean): number {
	return faces.reduce(
		(bound, { bounds }) => (top ? Math.max(bound, bounds.max[1]) : Math.min(bound, bounds.min[1])),
		top ? -Infinity : Infinity
	);
}

function matchPortals(
	first: ReturnType<typeof enterBand>,
	opposites: readonly ReturnType<typeof enterBand>[],
	start: number
): number {
	if (!first.middle.length) return 0;
	let count = 0;
	for (const second of opposites) {
		if (!second.middle.length || !overlaps(first.face.bounds, second.face.bounds, 0)) continue;
		const outline = clipConvexPolygon(first.middle, second.middle);
		if (!outline.length) continue;
		const tag = `seam-pair:${start + count++}`;
		first.face.portals.push({ tag, outline });
		second.face.portals.push({ tag, outline: [...outline].reverse() });
	}
	return count;
}
