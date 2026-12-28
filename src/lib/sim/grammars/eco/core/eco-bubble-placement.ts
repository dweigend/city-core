/** Places the bubbles of a colony as whole spheres around a drum, each hosted by one facet. */

import type { BubbleNode } from './eco-bubble-growth.ts';
import type { EcoTier, EcoWall } from './eco-layout.ts';
import { localPartyPlanes } from './eco-wall.ts';

/** Room beyond both wall ends in meters; longer than any neck, so nothing is cut there. */
const CHART_MARGIN = 12;
/** Room of a bubble at a party plane in radii; covers the enlarged spheres of LOD 1. */
const PARTY_ROOM = 1.15;

/** Whether the center of a bubble lies on this wall; a straight wall hosts its whole colony. */
export function isHostedBy(wall: EcoWall, node: BubbleNode): boolean {
	return facetSteps(wall, node) === 0;
}

/**
 * Moves a bubble from the unrolled colony into the chart of `bubbleChart(wall)`. Its center follows
 * the mitre of its host facet, so distances stay continuous across the joints, while the sphere
 * itself stays round.
 */
export function placeBubble(tier: EcoTier, wall: EcoWall, node: BubbleNode): BubbleNode {
	const [x, y, z] = node.center;
	const { facets, width, edgeIndex } = wall;
	if (facets === 1) return { ...node, center: [x + CHART_MARGIN, y, z] };
	const steps = facetSteps(wall, node);
	const { scope, cuts } = tier.walls[(edgeIndex + steps + facets) % facets];
	const along = x - steps * width;
	const share = along / width;
	const shift = (cuts.start?.[0] ?? 0) * (1 - share) + (cuts.end?.[0] ?? 0) * share;
	const [centerX, centerZ] = [0, 2].map(
		(axis) =>
			scope.origin[axis] -
			wall.scope.origin[axis] +
			scope.u[axis] * (along + z * shift) +
			scope.w[axis] * z
	);
	const { u, w } = wall.scope;
	const localX = centerX * u[0] + centerZ * u[2];
	return { ...node, center: [localX + CHART_MARGIN, y, centerX * w[0] + centerZ * w[2]] };
}

/** Whether each placed bubble of `bubbleChart(wall)` stays whole behind all party planes. */
export function clearOfParties(chart: EcoWall, bubbles: readonly BubbleNode[]): boolean[] {
	const planes = localPartyPlanes(chart);
	return bubbles.map(({ center, radius }) =>
		planes.every(
			({ x, z, offset }) => center[0] * x + center[2] * z + radius * PARTY_ROOM <= offset
		)
	);
}

/** Flat chart of a wall that starts `CHART_MARGIN` before it and neither cuts nor mitres. */
export function bubbleChart(wall: EcoWall): EcoWall {
	const { scope } = wall;
	const [x, y, z] = scope.origin;
	const { u } = scope;
	const width = wall.width + 2 * CHART_MARGIN;
	return {
		...wall,
		scope: {
			...scope,
			origin: [x - u[0] * CHART_MARGIN, y - u[1] * CHART_MARGIN, z - u[2] * CHART_MARGIN]
		},
		width,
		cuts: { width, start: null, end: null },
		joints: { start: true, end: true },
		mitreZone: 0
	};
}

/** Facets between this wall and the one below the center of a bubble. */
function facetSteps({ facets, width }: EcoWall, { center }: BubbleNode): number {
	return facets === 1 ? 0 : Math.floor(center[0] / width);
}
