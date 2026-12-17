/**
 * Pure 2D SAT convex-polygon overlap, bounding-box, and street-strip geometry for clearance.ts.
 */

import type { Section, Vec2 } from '../ports.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { sampleGround } from '../terrain/waterline.ts';

/** Axis-aligned XZ bounding rectangle. */
export interface Rect2 {
	readonly minX: number;
	readonly maxX: number;
	readonly minZ: number;
	readonly maxZ: number;
}

/** Precomputed open street strip for verifying >= 2.6 m elevated street headroom. */
export interface StreetStrip {
	readonly quad: readonly Vec2[];
	readonly minX: number;
	readonly maxX: number;
	readonly minZ: number;
	readonly maxZ: number;
	readonly topY: number;
}

const satEpsilon = 1e-6;

/** Exact 2D convex polygon intersection test via separating-axis theorem (SAT). */
export function polygonsOverlap(a: readonly Vec2[], b: readonly Vec2[]): boolean {
	return !separated(a, b) && !separated(b, a);
}

/** Computes the XZ axis-aligned bounding box of a 2D polygon. */
export function polyBounds(poly: readonly Vec2[]): Rect2 {
	let minX = Infinity;
	let maxX = -Infinity;
	let minZ = Infinity;
	let maxZ = -Infinity;
	for (const [x, z] of poly) {
		if (x < minX) minX = x;
		if (x > maxX) maxX = x;
		if (z < minZ) minZ = z;
		if (z > maxZ) maxZ = z;
	}
	return { minX, maxX, minZ, maxZ };
}

/** Returns true when two XZ axis-aligned bounding boxes strictly overlap. */
export function boxesOverlap(a: Rect2, b: Rect2): boolean {
	return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

/** Builds the 2D footprint quad of one Section[] segment between a and b. */
export function sectionQuad(a: Section, b: Section): Vec2[] {
	return [
		[a.point[0] - a.normal[0] * a.left, a.point[2] - a.normal[1] * a.left],
		[b.point[0] - b.normal[0] * b.left, b.point[2] - b.normal[1] * b.left],
		[b.point[0] + b.normal[0] * b.right, b.point[2] + b.normal[1] * b.right],
		[a.point[0] + a.normal[0] * a.right, a.point[2] + a.normal[1] * a.right]
	];
}

/** Returns polygon corners, edge midpoints, and centroid for surface and water probing. */
export function samplePolygonPoints(polygon: readonly Vec2[]): Vec2[] {
	const pts: Vec2[] = [...polygon];
	let cx = 0;
	let cz = 0;
	for (let i = 0; i < polygon.length; i++) {
		const cur = polygon[i];
		const next = polygon[(i + 1) % polygon.length];
		cx += cur[0];
		cz += cur[1];
		pts.push([(cur[0] + next[0]) * 0.5, (cur[1] + next[1]) * 0.5]);
	}
	pts.push([cx / polygon.length, cz / polygon.length]);
	return pts;
}

/** Precomputes the horizontal footprint and peak ground elevation of an open dry street. */
export function buildStreetStrip(
	from: Vec2,
	to: Vec2,
	left: number,
	right: number,
	surface: TerrainSurface
): StreetStrip | undefined {
	const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
	if (len < 1e-4) return undefined;
	const nx = -(to[1] - from[1]) / len;
	const nz = (to[0] - from[0]) / len;
	const quad: Vec2[] = [
		[from[0] + nx * left, from[1] + nz * left],
		[to[0] + nx * left, to[1] + nz * left],
		[to[0] - nx * right, to[1] - nz * right],
		[from[0] - nx * right, from[1] - nz * right]
	];
	const mid: Vec2 = [(from[0] + to[0]) * 0.5, (from[1] + to[1]) * 0.5];
	const topY = Math.max(
		sampleGround(surface, from).height,
		sampleGround(surface, to).height,
		sampleGround(surface, mid).height
	);
	return Object.freeze({ quad: Object.freeze(quad), ...polyBounds(quad), topY });
}

function separated(shape: readonly Vec2[], other: readonly Vec2[]): boolean {
	for (let i = 0; i < shape.length; i++) {
		const a = shape[i];
		const b = shape[(i + 1) % shape.length];
		const ex = b[1] - a[1];
		const ez = -(b[0] - a[0]);
		if (Math.hypot(ex, ez) < satEpsilon) continue;
		const [minA, maxA] = projectRange(shape, a, ex, ez);
		const [minB, maxB] = projectRange(other, a, ex, ez);
		if (maxA <= minB + satEpsilon || minA >= maxB - satEpsilon) return true;
	}
	return false;
}

function projectRange(
	poly: readonly Vec2[],
	origin: Vec2,
	ex: number,
	ez: number
): [number, number] {
	let low = Infinity;
	let high = -Infinity;
	for (const pt of poly) {
		const proj = (pt[0] - origin[0]) * ex + (pt[1] - origin[1]) * ez;
		if (proj < low) low = proj;
		if (proj > high) high = proj;
	}
	return [low, high];
}
