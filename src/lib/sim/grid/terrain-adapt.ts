/** Adapts the validated planar mesh once per sibling surface, preserving all welded indices. */

import { findSceneTerrain } from '../terrain/terrain.ts';
import type { TerrainSurface } from '../terrain/terrain-surface.ts';
import { frameCell } from './cell-frame.ts';
import type { Grid } from './city-grid.ts';
import type { GridSnapshot } from './district-mesh.ts';
import { type GridMesh, type GridPoint, POSITION_STRIDE } from './grid-mesh.ts';
import type { GridAdaptOptions } from './grid-options.ts';
import { meshPoints, meshSides, verifyAdaptation } from './mesh-boundary.ts';
import { distance, mix, onEdge, type Point, type Ring } from './planar-geometry.ts';
import { PointPool } from './point-pool.ts';
import { groundHeight, nearestCrossing } from './terrain-trace.ts';
import { validRing } from './vertex-snap.ts';

export interface AdaptedSnapshot extends GridSnapshot {
	/** Identity of the stitched planar source, before any XZ or elevation change. */
	readonly base: GridMesh;
	/** Immutable sibling surface used for snapping and optional draping. */
	readonly surface: TerrainSurface;
	/** Immutable neighborhoods and precision reused across moving river phases. */
	readonly layout: ReturnType<typeof planarLayout>;
}

interface Contact {
	/** Adjacent vertices, incident faces and neighboring stops across a district border. */
	readonly neighbors: number[];
	readonly faces: number[];
	readonly seam: number[];
	/** Open edges, including authored gaps, never move. */
	pinned: boolean;
}

/** Limit opposing moves to less than one edge, leaving space even at full strength. */
const travelShare = 0.4;
const damping = [1, 0.5, 0.25, 0.125] as const;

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
	const layout = cached?.base === base ? cached.layout : planarLayout(base, adapt);
	const { original, faces, contacts, epsilon } = layout;
	const points = [...original];
	if (contacts) {
		const targets = contacts.map((contact, i) =>
			snapTarget(contact, original, i, surface, adapt, epsilon)
		);
		targets.forEach((target, i) => {
			if (!target) return;
			const incident = contacts[i].faces.map((cell) => faces[cell]);
			moveVertex(points, original, i, target, incident, epsilon);
		});
		verifyAdaptation(base, original, points);
	}
	const mesh = packMesh(base, points, layout, drape);
	return { ...snapshot, base, surface, drape, layout, mesh };
}

/** The bilinear XZ frame can cross many triangles. Sample ground at the actual query point. */
export function terrainPoint(surface: TerrainSurface, point: GridPoint): GridPoint {
	return { ...point, y: groundHeight(surface, point.x, point.z) };
}

/** Build adjacency only for XZ adaptation. A height-only grid has no probes. */
function planarLayout(base: GridMesh, adapt: GridAdaptOptions) {
	const original = meshPoints(base);
	const epsilon = new PointPool(original).epsilon;
	const faces = base.cellKeys.map((_, cell) =>
		Array.from(base.cellVertex.subarray(base.cellStart[cell], base.cellStart[cell + 1]))
	);
	const snap = adapt.shore === 'morph' || adapt.maxGrade !== undefined;
	return { original, faces, epsilon, contacts: snap ? indexContacts(base) : undefined };
}

function indexContacts(mesh: GridMesh): Contact[] {
	const contacts: Contact[] = mesh.vertexKeys.map(() => ({
		neighbors: [],
		faces: [],
		seam: [],
		pinned: false
	}));
	const districts = new Uint16Array(mesh.twin.length);
	for (const { cell, side } of meshSides(mesh)) districts[side] = mesh.district[cell];
	for (const { cell, side, twin, start, end } of meshSides(mesh)) {
		const contact = contacts[start];
		contact.faces.push(cell);
		contact.neighbors.push(end);
		if (twin < 0) {
			contact.pinned = true;
			contacts[end].pinned = true;
		} else if (districts[side] !== districts[twin]) contact.seam.push(end);
	}
	return contacts;
}

/** Only probe along a straight seam at shared stops. Junctions and seam corners are fixed. */
function snapTarget(
	contact: Contact,
	points: Ring,
	vertex: number,
	surface: TerrainSurface,
	adapt: GridAdaptOptions,
	epsilon: number
): Point | undefined {
	if (contact.pinned) return;
	const start = points[vertex];
	const { neighbors, seam } = contact;
	if (
		seam.length &&
		(seam.length !== 2 || !onEdge(start, [points[seam[0]], points[seam[1]]], epsilon))
	)
		return;
	let crossing: ReturnType<typeof nearestCrossing>;
	for (const index of seam.length ? seam : neighbors) {
		const middle = mix(start, points[index], 0.5);
		crossing = nearestCrossing(surface, adapt, start, middle, crossing);
	}
	if (!crossing || crossing.offset <= epsilon) return;
	const shortest = Math.min(...neighbors.map((index) => distance(start, points[index])));
	return mix(start, crossing.point, Math.min(1, (travelShare * shortest) / crossing.offset));
}

/** Check already accepted neighbors in Float32 precision against the original area budget. */
function moveVertex(
	points: Point[],
	original: Ring,
	vertex: number,
	target: Point,
	incident: number[][],
	epsilon: number
): void {
	const start = original[vertex];
	const accepts = (face: number[]) =>
		validRing(
			face.map((i) => points[i]),
			face.map((i) => original[i]),
			epsilon
		);
	for (const strength of damping) {
		const [x, z] = mix(start, target, strength);
		points[vertex] = [Math.fround(x), Math.fround(z)];
		if (incident.every(accepts)) return;
	}
	points[vertex] = start;
}

/** Reframe moved faces. Reuse each welded corner height, sampling synthetic frame corners separately. */
function packMesh(
	base: GridMesh,
	points: Point[],
	layout: ReturnType<typeof planarLayout>,
	drape?: TerrainSurface
): GridMesh {
	const { faces, epsilon } = layout;
	const position = base.position.slice();
	const frame = base.frame.slice();
	const heights = new Map<Point, number>();
	const height = ([x, z]: Point) =>
		drape ? groundHeight(drape, Math.fround(x), Math.fround(z)) : 0;
	points.forEach((point, index) => {
		const y = height(point);
		heights.set(point, y);
		position.set([point[0], y, point[1]], index * POSITION_STRIDE);
	});
	const corners = faces.flatMap((face, cell) => {
		const ring = face.map((index) => points[index]);
		return frameCell({ key: base.cellKeys[cell], ring }, epsilon).frame;
	});
	corners.forEach((point, index) => {
		const y = heights.get(point) ?? height(point);
		frame.set([point[0], y, point[1]], index * POSITION_STRIDE);
	});
	return Object.freeze({ ...base, position, frame });
}
