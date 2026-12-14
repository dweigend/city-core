/** Derives the seam transition band, thins nearby sites and fades power weights. */

import { clamp, smoothstep } from 'three/src/math/MathUtils.js';
import { classifyEdges, EDGE_CLASS_BORDER, EDGE_CLASS_SEAM } from '../grid/edge-classes.ts';
import type { GridMesh } from '../grid/grid-mesh.ts';
import { meshPoints, meshSides } from '../grid/mesh-boundary.ts';
import { distance, type Edge, mix, type Point, parameter } from '../grid/planar-geometry.ts';
import type { Vec3 } from './polyhedron.ts';
import type { LiveSite, PowerZone } from './power-sites.ts';

/** Maximum number of synchronous steps with an active seam transition. */
export const morphSteps = 4;
const morphBand = 2.5;
const morphDamping = 0.6;
const morphWeightFade = 0.5;
const minimumSeparation = 0.38;
const bucketOffsets = [-1, 0, 1].flatMap((x) =>
	[-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z): Vec3 => [x, y, z]))
);

/** Live site with its original transition strength, held fixed through Lloyd steps. */
export interface MorphSite extends LiveSite {
	readonly falloff: number;
}

/** Groups shared volumetric seam edges by owning district. */
export function readMorphEdges(mesh: GridMesh, zones: readonly PowerZone[]): Map<number, Edge[]> {
	const active = new Set(zones.map(({ district }) => district));
	const seams = new Map(zones.map(({ district }) => [district, [] as Edge[]]));
	const { roles } = classifyEdges(mesh);
	const points = meshPoints(mesh);
	const sides = [...meshSides(mesh)];
	for (const { side, twin, cell, start, end } of sides) {
		if (roles[side] !== EDGE_CLASS_SEAM && roles[side] !== EDGE_CLASS_BORDER) continue;
		if (twin < 0) continue;
		const district = mesh.district[cell];
		const edges = seams.get(district);
		if (!edges || !active.has(mesh.district[sides[twin].cell])) continue;
		edges.push([points[start], points[end]]);
	}
	return seams;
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
export function morphSite(site: LiveSite, edges: readonly Edge[], maxCellSize: number): MorphSite {
	const [x, , z] = site.position;
	const nearest = edges.reduce(
		(best, edge) => Math.min(best, edgeDistance([x, z], edge)),
		Infinity
	);
	const falloff = 1 - smoothstep(nearest, 0, morphBand * maxCellSize);
	return {
		...site,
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
