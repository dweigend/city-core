/** Adapts the validated planar mesh once per sibling surface, always from the stitched source. */

import { findSceneTerrain } from '../terrain/terrain.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { type AdaptLayout, type Contact, planarLayout } from './adapt-layout.ts';
import { packMesh } from './adapted-mesh.ts';
import type { Grid } from './city-grid.ts';
import type { GridSnapshot } from './district-mesh.ts';
import type { GridMesh, GridPoint } from './grid-mesh.ts';
import type { GridAdaptOptions } from './grid-options.ts';
import { verifyAdaptation } from './mesh-boundary.ts';
import { distance, mix, type Point, type Ring } from './planar-geometry.ts';
import { clipShore } from './shore-clip.ts';
import { groundHeight, nearestCrossing } from './terrain-trace.ts';
import { validRing } from './vertex-snap.ts';

export interface AdaptedSnapshot extends GridSnapshot {
	/** Identity of the stitched planar source, before any XZ, elevation or clipping change. */
	readonly base: GridMesh;
	/** Immutable sibling surface used for snapping, clipping and optional draping. */
	readonly surface: TerrainSurface;
	/** Immutable neighborhoods and precision reused across moving river phases. */
	readonly layout?: AdaptLayout;
}

/** Limit opposing moves to less than one edge, leaving space even at full strength. */
const TRAVEL_SHARE = 0.4;

/** Successively weaker fractions of a move, tried until every incident face stays valid. */
const DAMPING = [1, 0.5, 0.25, 0.125] as const;

/** Pulls from the original mesh on every cache miss so successive ticks never accumulate drift. */
export function adaptGrid(
	root: Grid,
	snapshot: GridSnapshot,
	adapt: GridAdaptOptions,
	cached?: AdaptedSnapshot
): AdaptedSnapshot | undefined {
	const surface = findSceneTerrain(root)?.currentSurface() ?? null;
	if (!surface) return;
	const base = snapshot.mesh;
	if (cached?.base === base && cached.surface === surface) return cached;
	const drape = adapt.terrain === 'height' ? surface : undefined;
	const reuse = cached?.base === base && sameRaster(cached.surface, surface);
	const snap = adapt.shore === 'morph' || adapt.maxGrade !== undefined;
	let layout = reuse ? cached.layout : undefined;
	if (snap) layout ??= planarLayout(base, surface);
	const shifts = layout && { layout, points: snapVertices(base, layout, surface, adapt) };
	const packed = packMesh(base, drape, shifts);
	const mesh = adapt.shore === 'clip' ? clipShore(packed, surface) : packed;
	// Clipping renumbers cells, so their addresses need a matching lookup.
	const indices =
		mesh === packed ? snapshot.indices : new Map(mesh.cellKeys.map((key, cell) => [key, cell]));
	return { ...snapshot, base, surface, drape, layout, mesh, indices };
}

/** The bilinear XZ frame can cross many triangles. Sample ground at the actual query point. */
export function terrainPoint(surface: TerrainSurface, point: GridPoint): GridPoint {
	return { ...point, y: groundHeight(surface, point.x, point.z) };
}

/** Probe traces follow raster lines only, so a moving river reuses them at a fixed pitch. */
function sameRaster(first: TerrainSurface, second: TerrainSurface): boolean {
	return first.size === second.size && first.spacing === second.spacing;
}

/** Moves each free vertex toward its nearest crossing. */
function snapVertices(
	base: GridMesh,
	layout: AdaptLayout,
	surface: TerrainSurface,
	adapt: GridAdaptOptions
): Ring {
	const { original, contacts } = layout;
	const points = [...original];
	contacts.forEach((contact, vertex) => {
		const target = snapTarget(contact, layout, vertex, surface, adapt);
		if (target) moveVertex(points, layout, contact, vertex, target);
	});
	if (points.every((point, vertex) => point === original[vertex])) return original;
	verifyAdaptation(base, original, points);
	return points;
}

/** Travels toward the nearest crossing by a share of the shortest incident edge. */
function snapTarget(
	contact: Contact,
	layout: AdaptLayout,
	vertex: number,
	surface: TerrainSurface,
	adapt: GridAdaptOptions
): Point | undefined {
	const { original: points, epsilon } = layout;
	const start = points[vertex];
	let crossing: ReturnType<typeof nearestCrossing>;
	for (const trace of contact.traces) {
		crossing = nearestCrossing(surface, adapt, start, trace, epsilon, crossing);
	}
	if (!crossing) return;
	const shortest = Math.min(...contact.neighbors.map((index) => distance(start, points[index])));
	return mix(start, crossing.point, Math.min(1, (TRAVEL_SHARE * shortest) / crossing.offset));
}

/** Check already accepted neighbors in Float32 precision against the original area budget. */
function moveVertex(
	points: Point[],
	layout: AdaptLayout,
	contact: Contact,
	vertex: number,
	target: Point
): void {
	const start = layout.original[vertex];
	for (const strength of DAMPING) {
		const [x, z] = mix(start, target, strength);
		const next: Point = [Math.fround(x), Math.fround(z)];
		if (distance(start, next) <= layout.epsilon) break;
		points[vertex] = next;
		if (facesValid(points, layout, contact)) return;
	}
	points[vertex] = start;
}

function facesValid(points: Ring, layout: AdaptLayout, contact: Contact): boolean {
	const { original, faces, epsilon } = layout;
	const ringOf = (source: Ring, cell: number) => faces[cell].map((index) => source[index]);
	return contact.faces.every((cell) =>
		validRing(ringOf(points, cell), ringOf(original, cell), epsilon)
	);
}
