/**
 * Bio-bubbles: a colony of geodesic algae spheres that grows over a wall and leaves its windows free.
 *
 * Every bubble and neck is a closed solid on the `glass` stream with `MaterialRole.accent`,
 * `matMeta.z = 0.88 + 0.12 * fillLevel`, `uv.x` around the body in meters and `uv.y` as the height
 * within the sphere from bottom (`0`) to top (`1`). Culture fills everything below `fillLevel`.
 * One wall builds each body whole, so colonies cross drum joints without cuts. Bodies that would
 * reach past a party plane are left out.
 */

import type { Extent } from '../../facade/facade-site.ts';
import { MaterialRole } from '../../facade/facade-types.ts';
import { type BubbleGraph, type BubbleVoid, growBubbles, MAX_NECKS } from './eco-bubble-growth.ts';
import { bubbleChart, clearOfParties, isHostedBy, placeBubble } from './eco-bubble-placement.ts';
import { gradedAt } from './eco-frame.ts';
import {
	buildGeodesicNeck,
	buildGeodesicSphere,
	NECK_TRIANGLES,
	SPHERE_TRIANGLES
} from './eco-geodesic.ts';
import {
	type BaySpan,
	type EcoContext,
	type EcoTier,
	type EcoWall,
	rollOf,
	type StoreyBand
} from './eco-layout.ts';
import { wallSurfaces } from './eco-surface.ts';

/** Wall region that carries one colony, in wall-local meters. */
export interface BubbleRegion {
	/** Stable name within the tier; on a drum all facets that share a region pass the same one. */
	readonly key: string;
	/** Extent along the wall. On a drum it may reach over the neighboring facets. */
	readonly x: Extent;
	readonly y: Extent;
	/** Front plane of the net, frame or wall that carries the colony; every bubble touches it. */
	readonly z: number;
	/** Circles that stay free of bubbles and necks; see `windowVoids()`. */
	readonly voids?: readonly BubbleVoid[];
	/** Smallest and largest radius; defaults to `[0.5, 1.2]`. */
	readonly radius?: Extent;
	/** Share of the bubble budget in `[0, 1]`; defaults to `params.activity`. */
	readonly density?: number;
	/**
	 * Share of the facade area covered by all regions of the building, `(0, 1]`; defaults to `1`.
	 * Colonies in a few bays pass their share and get denser within the same total budget.
	 */
	readonly coverage?: number;
}

/** Triangles of all colonies of a building at LOD 0. */
const MAX_TRIANGLES = 11000;
const RADIUS: Extent = [0.5, 1.2];
/** Distance to the ends of a straight wall, beyond which the larger bubbles of LOD 1 would be cut. */
const MARGIN = 0.25;
/** Shift of the budget from shaded to sunlit walls; it cancels out around a closed footprint. */
const SUN_BIAS = 0.75;
/** Share of the budget that a colony with `density` 0 keeps. */
const MIN_DENSITY = 0.35;

/** Grows and builds one colony. LOD 1 keeps the bubbles of LOD 0; LOD 2 leaves them out. */
export function buildBioBubbles(
	context: EcoContext,
	tier: EcoTier,
	wall: EcoWall,
	region: BubbleRegion
): void {
	if (context.lod === 2) return;
	const { nodes, links } = planBioBubbles(context, tier, wall, region);
	const chart = bubbleChart(wall);
	const { glass } = wallSurfaces(context, chart);
	const bubbles = nodes.map((node) => placeBubble(tier, wall, node));
	const isClear = clearOfParties(chart, bubbles);
	const role = MaterialRole.accent;
	const paint = (key: string, fill: number) =>
		glass.paint(rollOf(tier, 'bubble-tint', `${region.key}/${key}`), 0.88 + 0.12 * fill, 0.96);
	for (const [i, node] of nodes.entries()) {
		if (!isClear[i] || !isHostedBy(wall, node)) continue;
		paint(`${i}`, node.fill);
		buildGeodesicSphere(glass, role, bubbles[i]);
	}
	for (const [a, b] of links) {
		if (!isClear[a] || !isClear[b] || !isHostedBy(wall, nodes[a])) continue;
		paint(`${a}-${b}`, (nodes[a].fill + nodes[b].fill) / 2);
		buildGeodesicNeck(glass, role, bubbles[a], bubbles[b]);
	}
}

/** Grows the colony of a region; all facets that share the region get the same one. */
function planBioBubbles(
	context: EcoContext,
	tier: EcoTier,
	wall: EcoWall,
	region: BubbleRegion
): BubbleGraph {
	const { key, z, voids = [], radius = RADIUS } = region;
	const { activity } = context.params;
	return growBubbles({
		x: clearOfCorners(wall, region.x, z + radius[1] * 2),
		y: region.y,
		z,
		voids,
		radius,
		count: countFor(tier, wall, region, region.density ?? activity),
		fill: 0.25 + 0.5 * activity,
		roll: (name) => rollOf(tier, 'bubble', `${key}/${name}`),
		vigor: (x, y) => gradedAt({ context, tier, wall }, 0.5, [x, y])
	});
}

/** Region of a colony over a whole wall, or around the whole drum. */
export function wallRegion({ perimeter }: EcoTier, wall: EcoWall): Pick<BubbleRegion, 'key' | 'x'> {
	const { facets, edgeIndex, width, arc } = wall;
	if (facets === 1) return { key: `wall-${edgeIndex}`, x: [0, width] };
	return { key: 'ring', x: [-arc, perimeter - arc] };
}

/** One void in front of every window center; `share` scales them between nothing and the storey. */
export function windowVoids(
	bays: readonly BaySpan[],
	storeys: readonly StoreyBand[],
	share = 0.5
): BubbleVoid[] {
	return storeys
		.filter(({ isGlazed }) => isGlazed)
		.flatMap(({ y0, height }) =>
			bays.map(({ x, width }) => {
				return { x, y: y0 + height * 0.55, radius: (Math.min(width, height) * share) / 2 };
			})
		);
}

/** Bubbles of a region by its area, so that all regions together stay within the budget. */
function countFor(
	{ perimeter, site, facadeY0 }: EcoTier,
	{ sunDot, facets }: EcoWall,
	{ x, y, coverage = 1 }: BubbleRegion,
	density: number
): number {
	const most = MAX_TRIANGLES / (SPHERE_TRIANGLES[0] + MAX_NECKS * NECK_TRIANGLES[0]);
	const facade = perimeter * (site.topY - site.bottomY - facadeY0) * coverage;
	const share = Math.min(1, ((x[1] - x[0]) * (y[1] - y[0])) / facade);
	// Facets that share a region must agree on it, so a drum has no sunny side here.
	const sun = facets === 1 ? 1 + SUN_BIAS * sunDot : 1;
	return Math.floor(most * share * sun * (MIN_DENSITY + (1 - MIN_DENSITY) * density));
}

/** Keeps whole bubbles on a straight wall, and off the relief of its neighbor at an inner corner. */
function clearOfCorners({ cuts, facets, width }: EcoWall, [x0, x1]: Extent, reach: number): Extent {
	if (facets > 1) return [x0, x1];
	const start = Math.max(0, cuts.start?.[0] ?? 0) * reach;
	const end = Math.max(0, -(cuts.end?.[0] ?? 0)) * reach;
	return [Math.max(x0, start + MARGIN), Math.min(x1, width - end - MARGIN)];
}
