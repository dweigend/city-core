/** Primary wall piers, bay mullions and the floor belts that cap them. */

import { edgeNormal } from '../../envelope/ring-mitre.ts';
import type { Vec2 } from '../../ports.ts';
import { bandCorners, runJoint, type TierComponents } from './industrial-bands.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import { emitDiagrid } from './industrial-diagrid.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { section } from './industrial-sections.ts';
import { RIB_BACK, STRUCTURE_SPECS, type StructureSpec } from './industrial-structure-spec.ts';
import { edgeSection, type MemberSection, vertexSection } from './industrial-sweeps.ts';
import { bayCount, edgeWidth } from './industrial-topology.ts';

/** Shares of the relief depth. Belts pass in front of every pier face, even on faceted walls. */
const PIER_DEPTH = 0.8;
const MULLION_DEPTH = 0.6;
const BELT_DEPTH = 1.15;
/** Anchorage of a belt behind the wall face, and its rise above the deck at the eaves. */
const BELT_BACK = -0.08;
const EAVES_LIP = 0.02;
/** Setback of a belt before an oblique party corner. */
const BELT_MARGIN = 0.32;
const MIN_BELT_WALL = 0.18;
const MIN_MULLION_BAY = 0.7;

/** Bakes relief structure into the base fabric, below the exterior attachment lanes. */
export function emitStructure(context: TierComponents, params: IndustrialParams): void {
	const { tier, members } = context;
	if (members.lod === 2) return;
	const spec = STRUCTURE_SPECS[params.structure];
	// An extruded pier has the same section at every floor. Tapered piers need the
	// intermediate widths and cutoff heights where their edges disappear.
	const levels =
		tier.profile.length === 1 && members.lod === 1
			? [tier.volume.bottomY, tier.volume.topY]
			: ribElevations(
					tier.profile.map(({ y }) => y),
					tier.storeys
				);
	// The diagrid is the primary structure of its design, so every detail level keeps it.
	const diagrid = params.structure === 'diagrid';
	const emitSecondary = diagrid ? emitDiagrid : emitMullions;
	const secondary = diagrid ? members.lod === 0 : members.detail >= INDUSTRIAL_DETAIL.subdivision;
	for (const [edge, role] of tier.edgeRoles.entries()) {
		emitCornerRib(context, edge, levels, spec);
		if (role === 'party') continue;
		if (secondary) emitSecondary(context, edge, levels, spec, params.bayWidth);
		emitBelts(context, edge, spec);
	}
}

/** Belts on every storey line and under the deck, swept through folds parallel to the wall. */
function emitBelts(context: TierComponents, edge: number, spec: StructureSpec): void {
	const { tier, members } = context;
	const { topY, openTop } = tier.volume;
	const front = spec.depth * BELT_DEPTH;
	const connects = (neighbor: number) => tier.edgeRoles[neighbor] !== 'party';
	for (const line of tier.storeys.slice(1, openTop ? -1 : undefined)) {
		if (section(tier, edge, line).width < MIN_BELT_WALL) continue;
		const top = line === topY ? line + EAVES_LIP : line + spec.belt / 2;
		const bottom = line === topY ? line - spec.belt : line - spec.belt / 2;
		const folds = tier.profile.map(({ y }) => y).filter((y) => y > bottom && y < top);
		const rings = [bottom, ...folds, top].map((y) => {
			const wall = section(tier, edge, y);
			const joint = runJoint(context, wall, connects, [BELT_MARGIN, front]);
			return bandCorners(wall, [BELT_BACK, front], joint);
		});
		members.sweep(rings, spec.tone);
	}
}

/** One continuous pier swept up a shared corner mitre, split only where an edge vanishes. */
function emitCornerRib(
	context: TierComponents,
	vertex: number,
	levels: readonly number[],
	spec: StructureSpec
): void {
	const { tier, members } = context;
	const { reference, edgeRoles } = tier;
	const previous = (vertex + reference.length - 1) % reference.length;
	const party = [edgeRoles[previous] === 'party', edgeRoles[vertex] === 'party'];
	if (party[0] && party[1]) return;
	const hard = cornerTurnDeg(reference, vertex) >= 32;
	const share = hard ? 1 : 0.63;
	const front = spec.depth * PIER_DEPTH;
	const sections = levels.flatMap((y) => {
		const { ring } = section(tier, vertex, y);
		const width = Math.min(edgeWidth(ring, vertex), edgeWidth(ring, previous));
		const pier = Math.min(spec.pier * share, width * 0.34);
		if (pier < 0.05) return [];
		if (party[0]) return [halfPier(context, vertex, 0, y, [pier, front])];
		if (party[1]) return [halfPier(context, previous, 1, y, [pier, front])];
		return [vertexSection(tier, vertex, y, [pier, RIB_BACK, front])];
	});
	// The kite section of a free hard corner has no side facing the wall.
	if (hard && !party[0] && !party[1]) members.sweep(sections, spec.tone);
	else members.anchored(sections, spec.tone);
}

/**
 * Half of a pier flush with a party line. The neighboring lot supplies its other half. At an acute
 * party corner the anchorage would cross the lot line, so the pier starts on the wall face there.
 */
function halfPier(
	{ tier, members }: TierComponents,
	edge: number,
	end: 0 | 1,
	y: number,
	[pier, front]: readonly [number, number]
): MemberSection {
	const wall = section(tier, edge, y);
	const inner = Math.abs(end - pier / 2 / wall.width);
	const [from, to] = end ? [inner, 1] : [0, inner];
	const back = members.fits([wall.point(end, RIB_BACK)]) ? RIB_BACK : 0;
	return [
		wall.point(from, back),
		wall.point(to, back),
		wall.point(to, front),
		wall.point(from, front)
	];
}

/** Mullions on the bay axes, up to the storey line where a tapered wall crowds them. */
function emitMullions(
	{ tier, members }: TierComponents,
	edge: number,
	levels: readonly number[],
	spec: StructureSpec,
	bayWidth: number
): void {
	if (!spec.mullion) return;
	const bays = bayCount(edgeWidth(tier.reference, edge), bayWidth);
	const size = [spec.mullion, RIB_BACK, spec.depth * MULLION_DEPTH] as const;
	const open = levels.filter((y) => section(tier, edge, y).width / bays >= MIN_MULLION_BAY);
	for (let i = 1; i < bays; i++) {
		members.anchored(
			open.map((y) => edgeSection(tier, edge, i / bays, y, size)),
			spec.tone
		);
	}
}

function cornerTurnDeg(ring: readonly Vec2[], vertex: number): number {
	const count = ring.length;
	const [ax, az] = edgeNormal(ring, (vertex + count - 1) % count);
	const [bx, bz] = edgeNormal(ring, vertex);
	return (Math.acos(Math.max(-1, Math.min(1, ax * bx + az * bz))) * 180) / Math.PI;
}

function ribElevations(stations: readonly number[], floors: readonly number[]): number[] {
	const levels = [...new Set([...stations, ...floors])].sort((a, b) => a - b);
	return levels.filter((y, i) => i === 0 || y - levels[i - 1] > 1e-5);
}
