/** Derives the transition band, thins nearby sites and reflects the volumetric field at walls. */

import { clamp, smoothstep } from 'three/src/math/MathUtils.js';
import { classifyEdges, EDGE_CLASS_BORDER, EDGE_CLASS_SEAM } from '../grid/edge-classes.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import { meshPoints, meshSides } from '../grid/mesh-boundary.ts';
import {
	distance,
	dot,
	type Edge,
	mix,
	type Point,
	parameter,
	subtract
} from '../grid/planar-geometry.ts';
import { planeTolerance, type Vec3 } from './polyhedron.ts';
import type { LiveSite, PowerSite, PowerZone } from './power-sites.ts';

/** Maximum number of synchronous steps with an active seam transition. */
export const morphSteps = 4;
const morphBand = 2.5;
const morphDamping = 0.6;
const morphWeightFade = 0.5;
const reflectionBand = 1.5;
const wallClearance = 4 * planeTolerance;
const minimumSeparation = 0.38;
const bucketOffsets = [-1, 0, 1].flatMap((x) =>
	[-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z): Vec3 => [x, y, z]))
);

interface Boundary {
	readonly side: number;
	readonly edge: Edge;
	readonly inward: Point;
	readonly neighbor?: PowerZone;
}

/** Live site with its original transition strength, held fixed through Lloyd steps. */
export interface MorphSite extends LiveSite {
	readonly falloff: number;
}

/** Groups outer, stack and volumetric seam boundaries by owning district. */
export function readMorphEdges(mesh: GridMesh, zones: readonly PowerZone[]) {
	const byDistrict = new Map(zones.map((zone) => [zone.district, zone]));
	const boundaries = new Map(zones.map(({ district }) => [district, [] as Boundary[]]));
	const { roles } = classifyEdges(mesh);
	const points = meshPoints(mesh);
	const sides = [...meshSides(mesh)];
	for (const { side, twin, cell, start, end } of sides) {
		const district = mesh.district[cell];
		const edges = boundaries.get(district);
		if (!edges || (roles[side] !== EDGE_CLASS_BORDER && roles[side] !== EDGE_CLASS_SEAM)) continue;
		const edge: Edge = [points[start], points[end]];
		const [x, z] = subtract(...edge);
		const length = Math.hypot(x, z);
		const neighbor = twin < 0 ? undefined : byDistrict.get(mesh.district[sides[twin].cell]);
		edges.push({ side, edge, inward: [z / length, -x / length], neighbor });
	}
	return boundaries;
}

/** Drops lower-priority cross-district sites inside the minimum-separation radius. */
export function thinSites(sites: readonly LiveSite[], maxCellSize: number): LiveSite[] {
	const pitch = minimumSeparation * maxCellSize;
	const ordered = sites
		.slice()
		.sort((first, second) => second.priority - first.priority || (first.key < second.key ? -1 : 1));
	const buckets = new Map<string, LiveSite[]>();
	const retained = new Set<LiveSite>();
	for (const site of ordered) {
		const [x, y, z] = site.position.map((coordinate) => Math.floor(coordinate / pitch));
		const crowded = bucketOffsets.some(([dx, dy, dz]) =>
			buckets.get(`${x + dx},${y + dy},${z + dz}`)?.some((other) => tooClose(site, other))
		);
		if (crowded) continue;
		const key = `${x},${y},${z}`;
		const bucket = buckets.get(key) ?? [];
		bucket.push(site);
		buckets.set(key, bucket);
		retained.add(site);
	}
	return sites.filter((site) => retained.has(site));
}

/** Fades Laguerre weights across the nearest volumetric seam. */
export function morphSite(
	site: LiveSite,
	edges: readonly Boundary[],
	maxCellSize: number,
	reflectCaps: boolean
): MorphSite {
	const [x, , z] = site.position;
	const nearest = edges.reduce(
		(best, { edge, neighbor }) => (neighbor ? Math.min(best, edgeDistance([x, z], edge)) : best),
		Infinity
	);
	const falloff = 1 - smoothstep(nearest, 0, morphBand * maxCellSize);
	const position = edges.reduce(moveOffWall, site.position);
	return {
		...site,
		position: reflectCaps ? keepInsideCaps(position, site.zone) : position,
		falloff,
		weight: site.weight * (1 - morphWeightFade * falloff)
	};
}

/** Uses full zone relaxation where active and a damped seam fade on the remaining passes. */
export function morphStepFactor(site: MorphSite, step: number): number {
	const local =
		site.zone.options.pattern !== 'stack' && step < site.zone.options.relaxSteps ? 1 : 0;
	return Math.max(local, step < morphSteps ? morphDamping * site.falloff : 0);
}

/** Mirrors nearby sites into empty space at outer walls and exposed height steps. */
export function reflectBand(
	site: MorphSite,
	edges: readonly Boundary[],
	reflectCaps: boolean
): PowerSite[] {
	const [x, y, z] = site.position;
	const point: Point = [x, z];
	const radius = reflectionBand * site.zone.options.cellSize;
	const ghosts = new Map<string, PowerSite>();
	for (const { edge, inward, neighbor, side } of edges) {
		if (neighbor && y >= neighbor.bounds[1] && y <= neighbor.bounds[4]) continue;
		if (edgeDistance(point, edge) > radius) continue;
		const signed = dot(subtract(point, edge[0]), inward);
		if (signed <= planeTolerance) continue;
		const mirrored: Vec3 = [x - 2 * signed * inward[0], y, z - 2 * signed * inward[1]];
		const image = mirrored.map((value) => Math.round(value / planeTolerance)).join(',');
		if (!ghosts.has(image)) ghosts.set(image, ghost(site, side, mirrored));
	}
	const sides = [...ghosts.values()];
	if (!reflectCaps) return sides;
	const [, low, , , high] = site.zone.bounds;
	// A cap must constrain both sides of every shared power face.
	return [...sides, ...[low, high].map((cap) => ghost(site, `y=${cap}`, [x, 2 * cap - y, z]))];
}

function ghost(site: MorphSite, wall: string | number, position: Vec3): PowerSite {
	return { key: `void:${site.key}:${wall}`, weight: site.weight, position, void: true };
}

/** Keeps a reflected generator distinct when a lattice coordinate lies on a cap. */
export function keepInsideCaps([x, y, z]: Vec3, { bounds: [, low, , , high] }: PowerZone): Vec3 {
	const margin = Math.min(planeTolerance, (high - low) / 2);
	return [x, clamp(y, low + margin, high - margin), z];
}

function moveOffWall(position: Vec3, { edge, inward, neighbor }: Boundary): Vec3 {
	const [x, y, z] = position;
	if (neighbor && y >= neighbor.bounds[1] && y <= neighbor.bounds[4]) return position;
	if (edgeDistance([x, z], edge) > planeTolerance) return position;
	return [x + wallClearance * inward[0], y, z + wallClearance * inward[1]];
}

function edgeDistance(point: Point, edge: Edge): number {
	return distance(point, mix(...edge, clamp(parameter(point, edge), 0, 1)));
}

function tooClose(first: LiveSite, second: LiveSite): boolean {
	if (first.zone === second.zone) return false;
	const [x, y, z] = first.position;
	const [otherX, otherY, otherZ] = second.position;
	const gap =
		minimumSeparation * Math.min(first.zone.options.cellSize, second.zone.options.cellSize);
	return (x - otherX) ** 2 + (y - otherY) ** 2 + (z - otherZ) ** 2 < gap ** 2;
}
