/** Plans exterior ring runs on mutually available wall bands. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMembers } from './industrial-members.ts';
import type { SurfaceBand, SurfaceOccupancy } from './industrial-occupancy.ts';
import { runEnds, section, type WallEdge } from './industrial-sections.ts';
import type { IndustrialTone } from './industrial-surfaces.ts';
import type { TierLattice } from './industrial-topology.ts';

/** Party-aware exterior builder for one tier. */
export interface TierComponents {
	readonly tier: TierLattice;
	readonly members: IndustrialMembers;
	readonly occupancy: SurfaceOccupancy;
}

/** Sorts internal storey boundaries by distance from the requested band. */
export function preferredLevels(tier: TierLattice, fraction: number): number[] {
	const levels = tier.storeys.slice(1, -1);
	const target = fraction * Math.max(0, levels.length - 1);
	return levels
		.map((y, i) => ({ y, distance: Math.abs(i - target) }))
		.sort((a, b) => a.distance - b.distance)
		.map(({ y }) => y);
}

/** Claims the first available perimeter band, leaving open ends at blocked edges. */
export function claimRun(
	{ tier, occupancy }: TierComponents,
	levels: readonly number[],
	bounds: (y: number) => SurfaceBand,
	minWidth = 0.6
): { readonly y: number; readonly edges: ReadonlySet<number> } | undefined {
	const { tierIndex } = tier.volume;
	for (const y of levels) {
		const band = bounds(y);
		const edges = tier.edgeRoles.flatMap((_, edge) => {
			if (section(tier, edge, y).width < minWidth) return [];
			return occupancy.claimBands(tierIndex, edge, [band]) ? [edge] : [];
		});
		if (edges.length) return { y, edges: new Set(edges) };
	}
}

/** Four corners of a mitred band, cut back at open ends. */
export function bandCorners(
	wall: WallEdge,
	[back, front]: readonly [number, number],
	margin: number,
	connects: (edge: number) => boolean
): readonly [Vector3, Vector3, Vector3, Vector3] {
	const inner = runEnds(wall, back, margin, connects);
	const outer = runEnds(wall, front, margin, connects);
	return [inner[0], inner[1], outer[1], outer[0]];
}

/** Emits a flat-sided strip with mitred joints where neighboring segments meet. */
export function bandSlab(
	members: IndustrialMembers,
	wall: WallEdge,
	depth: readonly [back: number, front: number],
	[height, margin]: readonly [number, number],
	connects: (edge: number) => boolean,
	tone: IndustrialTone
): void {
	const lower = bandCorners(wall, depth, margin, connects);
	const upper = lower.map((point) => point.clone().setY(point.y + height));
	members.prism(lower, upper, tone);
}
