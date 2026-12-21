/** Slender columns that carry an overhanging shoulder on its rib axes, below the equator belt. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { mitreOffset, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import type { TierComponents } from './industrial-bands.ts';
import type { SurfaceBand } from './industrial-occupancy.ts';
import { atHeight, UP } from './industrial-sections.ts';
import { edgeWidth, sampleTierRing, type TierLattice } from './industrial-topology.ts';

const COLUMN = 0.18;
/** Column axis in front of the shoulder's wall face, overlapping its corner rib. */
const COLUMN_OFFSET = 0.16;
/** Side and height of a base plate. */
const PLATE = [0.38, 0.08] as const;
/** Smallest overhang that needs support. */
const MIN_OVERHANG = 0.08;
/** Largest distance between the shoulder and the belt that hides the column heads. */
const BELT_REACH = 1;
/** Overlap of a column head with the lower half of the slimmest belt. */
const HEAD_DROP = 0.05;
/** Struts back to the wall, in meters. */
const STRUT = 0.1;
const STRUT_RANGE = [0.45, 2.4] as const;
/** Half the lane of one column, and the wall distance below which it counts as base fabric. */
const LANE = 0.16;
const FABRIC = 0.45;

/** Supports the widest section of an overhanging tier where the wall below is free. */
export function emitHortonLegs(context: TierComponents): void {
	const { tier, members } = context;
	const shoulder = tier.profile.find(({ ring }) => ring === tier.reference);
	if (members.lod === 2 || !shoulder || shoulder.y <= tier.volume.bottomY + 1) return;
	const overhang = ringMeanRadius(shoulder.ring) - ringMeanRadius(tier.profile[0].ring);
	if (overhang < MIN_OVERHANG) return;
	const head = columnHead(tier.storeys, shoulder.y);
	for (const vertex of columnVertices(shoulder.ring.length)) emitColumn(context, vertex, head);
}

/** Rib axes on both sides of every stride-th edge, so the legs mirror about an edge's middle. */
function columnVertices(count: number): ReadonlySet<number> {
	let stride = Math.max(1, Math.round(count / 8));
	while (count % stride) stride--;
	const edges = Array.from({ length: count / stride }, (_, i) => i * stride);
	return new Set(edges.flatMap((edge) => [edge, (edge + 1) % count]));
}

/** Underside of the belt nearest to the shoulder, or the shoulder itself. */
function columnHead(storeys: readonly number[], shoulder: number): number {
	const inner = storeys.slice(1, -1);
	const nearest = inner.sort((a, b) => Math.abs(a - shoulder) - Math.abs(b - shoulder))[0];
	const belted = nearest !== undefined && Math.abs(nearest - shoulder) <= BELT_REACH;
	return belted ? nearest - HEAD_DROP : shoulder;
}

function emitColumn({ tier, members, occupancy }: TierComponents, vertex: number, head: number) {
	const { bottomY, tierIndex } = tier.volume;
	const count = tier.reference.length;
	const previous = (vertex + count - 1) % count;
	const axis = mitreOffset(tier.reference, vertex, COLUMN_OFFSET);
	const foot = atHeight(axis, bottomY);
	const wallAt = (y: number) => atHeight(sampleTierRing(tier, y)[vertex], y);
	const lane = LANE / edgeWidth(tier.reference, vertex);
	const bands = columnBands(tier, head, (y) => foot.clone().setY(y).distanceTo(wallAt(y)));
	const claims = [
		[vertex, bands.map((band) => ({ ...band, span: [0, lane] as const }))],
		[previous, bands.map((band) => ({ ...band, span: [1 - lane, 1] as const }))]
	] as const;
	const free = claims.every(([edge, claim]) =>
		claim.every((band) => occupancy.isFree(tierIndex, edge, band))
	);
	if (!free) return;
	for (const [edge, claim] of claims) occupancy.claimBands(tierIndex, edge, claim);
	const radial = foot.clone().sub(atHeight(tier.reference[vertex], bottomY)).normalize();
	members.box(foot, foot.clone().setY(head), radial, [COLUMN, COLUMN]);
	if (members.lod !== 0) return;
	const [side, height] = PLATE;
	members.box(foot, foot.clone().setY(bottomY + height), radial, [side, side], 'metal', 'slab');
	for (const y of tier.storeys.slice(1).filter((level) => level < head)) {
		emitStrut(members, foot.clone().setY(y), wallAt(y));
	}
}

function emitStrut(members: TierComponents['members'], column: Vector3, wall: Vector3): void {
	const reach = column.distanceTo(wall);
	if (reach > STRUT_RANGE[0] && reach < STRUT_RANGE[1]) {
		members.box(wall, column, UP, [STRUT, STRUT]);
	}
}

/** Reservations per profile segment, from the ground to where the column joins the wall relief. */
function columnBands(
	{ profile, volume }: TierLattice,
	head: number,
	reach: (y: number) => number
): SurfaceBand[] {
	const inner = profile.map(({ y }) => y).filter((y) => y > volume.bottomY && y < head);
	const levels = [volume.bottomY, ...inner, head];
	return levels.slice(1).flatMap((top, i) => {
		const [outer, near] = [reach(levels[i]), reach(top)];
		if (outer <= FABRIC) return [];
		return [{ bottom: levels[i], top, near: near - COLUMN, far: outer + COLUMN }];
	});
}
