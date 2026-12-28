/** Leaves of a bifold screen: slatted, pierced by rhombi, or coffered, at any fold angle. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Vertical hinge axis in meters. */
export type Hinge = readonly [x: number, z: number];

/** Leaf between two vertical hinges, seen from above, in meters. */
export interface LeafSpec {
	/** The left hinge first. */
	readonly from: Hinge;
	readonly to: Hinge;
	readonly y0: number;
	readonly y1: number;
	readonly pattern: LeafPattern;
	/** Slats, or pierced or coffered fields, per leaf. */
	readonly fields: number;
	/** Opaque share of the leaf, `[0.25, 0.85]`. */
	readonly solid: number;
}

export type LeafPattern = 'slats' | 'rhombi' | 'coffers';

/** Point of the leaf by its share along the leaf, its height in meters and its depth share. */
type LeafFrame = (along: number, y: number, depth: number) => Point;
/** Corners of a field, counterclockwise as seen from the front. */
type Outline = readonly (readonly [along: number, y: number])[];

/** Thickness of a leaf. */
const LEAF = 0.07;
const ROLE = MaterialRole.timber;

/** Triangles of one leaf, for budgeting. */
export function leafTriangles(pattern: LeafPattern, fields: number): number {
	if (pattern === 'slats') return 12 * fields;
	return pattern === 'rhombi' ? 8 + 24 * fields : 12 + 10 * fields;
}

/** Builds one closed leaf. */
export function buildLeaf(surface: OrganicSurface, spec: LeafSpec): void {
	const { from, to, y0, y1, pattern, fields } = spec;
	const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
	const thickness = LEAF / Math.hypot(dx, dz);
	const place: LeafFrame = (along, y, depth) => [
		from[0] + dx * along - dz * thickness * depth,
		y,
		from[1] + dz * along + dx * thickness * depth
	];
	if (pattern === 'slats') {
		buildSlats(surface, place, spec);
		return;
	}
	const height = (y1 - y0) / fields;
	for (let i = 0; i < fields; i++) {
		const field = rectangle(0, 1, y0 + i * height, y0 + (i + 1) * height);
		if (pattern === 'rhombi') buildPierced(surface, place, field, spec.solid);
		else buildCoffer(surface, place, field, spec.solid);
	}
	const edge = rectangle(0, 1, y0, y1);
	buildEdges(surface, place, edge);
	if (pattern === 'coffers') buildFace(surface, place, edge, 0);
}

/** Builds a pair of folded leaves as one closed wedge, their coarse form. */
export function buildFoldedPair(
	surface: OrganicSurface,
	hinges: readonly [Hinge, Hinge, Hinge],
	[y0, y1]: readonly [y0: number, y1: number]
): void {
	const [low, high] = [y0, y1].map((y) => hinges.map(([x, z]): Point => [x, y, z]));
	const [a, b, c] = low;
	const [d, e, f] = high;
	surface.loft(ROLE, [low, high]);
	surface.quad(ROLE, ...c, ...a, ...d, ...f);
	surface.quad(ROLE, ...a, ...c, ...b);
	surface.quad(ROLE, ...d, ...e, ...f);
}

/** Upright slats with gaps between them. */
function buildSlats(surface: OrganicSurface, place: LeafFrame, spec: LeafSpec): void {
	const { y0, y1, fields, solid } = spec;
	const half = (0.32 + 0.5 * solid) / fields / 2;
	for (let i = 0; i < fields; i++) {
		const center = (i + 0.5) / fields;
		const slat = rectangle(center - half, center + half, y0, y1);
		buildFace(surface, place, slat, 1);
		buildFace(surface, place, slat, 0);
		buildEdges(surface, place, slat);
	}
}

/** Field with a rhombic hole through the leaf. */
function buildPierced(
	surface: OrganicSurface,
	place: LeafFrame,
	field: Outline,
	solid: number
): void {
	const [[s0, y0], , [s1, y1]] = field;
	const [s, y] = [(s0 + s1) / 2, (y0 + y1) / 2];
	const size = 0.94 - 0.5 * solid;
	const [half, rise] = [((s1 - s0) / 2) * size, ((y1 - y0) / 2) * size];
	const hole: Outline = [
		[s, y - rise],
		[s + half, y],
		[s, y + rise],
		[s - half, y]
	];
	const line = (outline: Outline, depth: number) =>
		closed(outline).map(([along, height]) => place(along, height, depth));
	buildWeb(surface, line(field, 1), line(hole, 1), true);
	surface.loft(ROLE, [line(hole, 1), line(hole, 0)]);
	buildWeb(surface, line(field, 0), line(hole, 0), false);
}

/**
 * Front or rear face between a field and its hole as triangles: the quads between both are concave,
 * and only convex faces survive the cut at a wall corner.
 */
function buildWeb(
	surface: OrganicSurface,
	rim: readonly Point[],
	hole: readonly Point[],
	isFront: boolean
): void {
	for (let i = 0; i + 1 < rim.length; i++) {
		for (const [a, b, c] of [
			[rim[i], rim[i + 1], hole[i]],
			[rim[i + 1], hole[i + 1], hole[i]]
		]) {
			const [first, last] = isFront ? [a, c] : [c, a];
			surface.quad(ROLE, ...first, ...b, ...last);
		}
	}
}

/** Field that falls from its rim to a sunk panel. */
function buildCoffer(
	surface: OrganicSurface,
	place: LeafFrame,
	field: Outline,
	solid: number
): void {
	const [[s0, y0], , [s1, y1]] = field;
	const rim = 0.08 + 0.22 * solid;
	const inner = rectangle(s0 + rim, s1 - rim, y0 + rim, y1 - rim);
	const line = (outline: Outline, depth: number) =>
		closed(outline).map(([along, height]) => place(along, height, depth));
	surface.loft(ROLE, [line(field, 1), line(inner, 0.2)]);
	buildFace(surface, place, inner, 0.2);
}

/** Front (`depth > 0`) or rear face of an outline. */
function buildFace(
	surface: OrganicSurface,
	place: LeafFrame,
	outline: Outline,
	depth: number
): void {
	const corners = outline.map(([along, y]) => place(along, y, depth));
	const [a, b, c, d] = depth > 0 ? corners : corners.toReversed();
	surface.quad(ROLE, ...a, ...b, ...c, ...d);
}

/** Narrow sides around an outline. */
function buildEdges(surface: OrganicSurface, place: LeafFrame, outline: Outline): void {
	const path = closed(outline);
	for (let i = 0; i + 1 < path.length; i++) {
		const [[s0, y0], [s1, y1]] = [path[i], path[i + 1]];
		const [a, b] = [place(s0, y0, 0), place(s1, y1, 0)];
		surface.quad(ROLE, ...a, ...b, ...place(s1, y1, 1), ...place(s0, y0, 1));
	}
}

function rectangle(s0: number, s1: number, y0: number, y1: number): Outline {
	return [
		[s0, y0],
		[s1, y0],
		[s1, y1],
		[s0, y1]
	];
}

function closed(outline: Outline): Outline {
	return [...outline, outline[0]];
}
