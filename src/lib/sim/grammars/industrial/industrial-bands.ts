/** Plans exterior ring runs on mutually available wall bands. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMembers } from './industrial-members.ts';
import type { SurfaceBand, SurfaceOccupancy } from './industrial-occupancy.ts';
import { type RunJoint, runEnds, section, type WallEdge } from './industrial-sections.ts';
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

/**
 * Claims one perimeter band, leaving open ends at blocked edges. The first level that reaches at
 * least half as many edges as the freest one wins, so obstacles never cut a run into stubs.
 */
export function claimRun(
	{ tier, occupancy }: TierComponents,
	levels: readonly number[],
	bounds: (y: number) => SurfaceBand,
	minWidth = 0.6
): { readonly y: number; readonly edges: ReadonlySet<number> } | undefined {
	const { tierIndex } = tier.volume;
	const runs = levels.map((y) => {
		const band = bounds(y);
		const edges = tier.edgeRoles.flatMap((_, edge) => {
			const wide = section(tier, edge, y).width >= minWidth;
			return wide && occupancy.isFree(tierIndex, edge, band) ? [edge] : [];
		});
		return { y, band, edges: new Set(edges) };
	});
	const most = Math.max(0, ...runs.map(({ edges }) => edges.size));
	const run = runs.find(({ edges }) => edges.size > 0 && edges.size >= most / 2);
	if (!run) return;
	for (const edge of run.edges) occupancy.claimBands(tierIndex, edge, [run.band]);
	return run;
}

/**
 * Joint of a run that mitres into `connects` neighbors, ends flush on a party line so that a street
 * row reads as one frontage, and stops `margin` meters before any other corner.
 */
export function runJoint(
	{ tier, members }: TierComponents,
	wall: WallEdge,
	connects: (edge: number) => boolean,
	[margin, front]: readonly [margin: number, front: number]
): RunJoint {
	return (neighbor) => {
		if (connects(neighbor)) return 'mitre';
		if (tier.edgeRoles[neighbor] !== 'party') return margin;
		const corner = neighbor === wall.next ? 1 : 0;
		return members.fits([wall.point(corner, front)]) ? 0 : margin;
	};
}

/** Four corners of a horizontal band section between two wall offsets. */
export function bandCorners(
	wall: WallEdge,
	[back, front]: readonly [number, number],
	joint: RunJoint
): readonly [Vector3, Vector3, Vector3, Vector3] {
	const inner = runEnds(wall, back, joint);
	const outer = runEnds(wall, front, joint);
	return [inner[0], inner[1], outer[1], outer[0]];
}

/** Emits a flat-sided strip with mitred joints where neighboring segments meet. */
export function bandSlab(
	members: IndustrialMembers,
	wall: WallEdge,
	depth: readonly [back: number, front: number],
	height: number,
	joint: RunJoint,
	tone: IndustrialTone
): void {
	const lower = bandCorners(wall, depth, joint);
	const upper = lower.map((point) => point.clone().setY(point.y + height));
	members.prism(lower, upper, tone);
}
