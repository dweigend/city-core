/** Collects read-only snapshots for the active Paths and its optional City. No GPU allocations. */

import type { CityBlock } from '../sim/city/blocks.ts';
import { City } from '../sim/city/city.ts';
import type { CitySnapshot } from '../sim/city/city-snapshot.ts';
import type { CityScene } from '../sim/city-scene.ts';
import type { GridMesh } from '../sim/grid/grid-mesh.ts';
import type { Ring } from '../sim/grid/planar-geometry.ts';
import type { PathPlan } from '../sim/paths/path-plan.ts';
import type { PathTraffic } from '../sim/paths/path-traffic.ts';
import { Paths, planning } from '../sim/paths/paths.ts';
import type { StreetWidth } from '../sim/paths/street-widths.ts';
import { findNearest, sceneRoots } from '../sim/scene-query.ts';
import type { TerrainSurface } from '../sim/terrain/terrain-surface.ts';

/** Common inputs to the mask and solid batches, also valid for streets without blocks. */
export interface FlowView extends PathTraffic {
	readonly mesh: GridMesh;
	readonly surface: TerrainSurface;
	readonly rings: readonly Ring[];
	readonly laneWidth: number;
	readonly original: PathPlan;
	readonly plan: PathPlan;
	readonly widths: readonly StreetWidth[];
	readonly squares: ReadonlySet<number>;
	readonly blocks: readonly CityBlock[];
	readonly city?: CitySnapshot;
}

/** A8 structural read. Paths owns reservations even when no City is mounted. */
export function flowView(scene: CityScene): FlowView | undefined {
	const paths = findNearest(scene, Paths);
	if (!paths) return;
	const { base, plan } = paths[planning];
	if (!plan.network.edges.length) return;
	const { mesh, surface, rings } = base.routes.source;
	const cities = [...sceneRoots(scene, City)];
	const city = cities.find((node) => findNearest(node, Paths) === paths)?.snapshot;
	return {
		...(city ?? plan),
		plan,
		original: base.plan,
		laneWidth: paths.laneWidth,
		mesh,
		surface,
		rings,
		city,
		blocks: city?.blocks ?? [],
		squares: city?.squares ?? new Set<number>()
	};
}
