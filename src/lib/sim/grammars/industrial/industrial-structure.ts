/** Primary wall piers, secondary grids, floor belts and braced overhang supports. */

import { edgeCornerAngleDeg, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import { bandSlab, type TierComponents } from './industrial-bands.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { section, UP_VECTOR } from './industrial-sections.ts';
import type { IndustrialTone } from './industrial-surfaces.ts';
import { bayCount, edgeWidth } from './industrial-topology.ts';

interface StructureSpec {
	readonly pier: number;
	readonly mullion: number;
	readonly depth: number;
	readonly belt: number;
	readonly tone: IndustrialTone;
}

const SPECS: Record<IndustrialParams['structure'], StructureSpec> = {
	flush: { pier: 0.18, mullion: 0, depth: 0.09, belt: 0.12, tone: 'trim' },
	pilasters: { pier: 0.55, mullion: 0.24, depth: 0.31, belt: 0.23, tone: 'trim' },
	'steel-grid': { pier: 0.37, mullion: 0.11, depth: 0.22, belt: 0.19, tone: 'metal' },
	'deep-concrete': { pier: 0.69, mullion: 0.31, depth: 0.4, belt: 0.31, tone: 'trim' },
	diagrid: { pier: 0.36, mullion: 0.13, depth: 0.2, belt: 0.2, tone: 'metal' }
};

/** Bakes relief structure into the base fabric, below the exterior attachment lanes. */
export function emitStructure(context: TierComponents, params: IndustrialParams): void {
	const { tier, members } = context;
	if (members.lod === 2) return;
	const spec = SPECS[params.structure];
	const joins = (edge: number) => tier.edgeRoles[edge] !== 'party';
	for (const [edge, role] of tier.edgeRoles.entries()) {
		if (role === 'party') continue;
		emitWallRibs(context, edge, spec, params);
		emitBelts(context, edge, spec, joins);
	}
}

/** Carries the widest overhanging shoulder on braced columns where the wall is exposed. */
export function emitHortonLegs(context: TierComponents): void {
	const { tier, members, occupancy } = context;
	const { tierIndex, bottomY } = tier.volume;
	if (members.lod === 2) return;
	const shoulder = tier.profile.find(({ ring }) => ring === tier.reference);
	if (!shoulder || shoulder.y <= bottomY + 1) return;
	const reach = ringMeanRadius(shoulder.ring) - ringMeanRadius(tier.profile[0].ring);
	if (reach < 0.08) return;
	const stride = Math.max(1, Math.round(shoulder.ring.length / 8));
	for (let edge = 0; edge < shoulder.ring.length; edge += stride) {
		const wall = section(tier, edge, shoulder.y);
		const stand = 0.18;
		if (
			!occupancy.claimBands(tierIndex, edge, [
				{
					bottom: bottomY,
					top: shoulder.y + 0.26,
					near: 0.45,
					far: reach + 0.5
				}
			])
		)
			continue;
		const heads = [wall.point(0.24, stand), wall.point(0.76, stand)];
		const feet = heads.map((head) => head.clone().setY(bottomY));
		members.box(feet[0], heads[0], wall.tangent, [0.39, 0.39]);
		members.box(feet[1], heads[1], wall.tangent, [0.39, 0.39]);
		members.box(heads[0], heads[1], UP_VECTOR, [0.4, 0.28], 'metal');
		members.box(feet[0], feet[1].clone().lerp(heads[1], 0.72), wall.tangent, [0.14, 0.14]);
		if (members.lod === 0)
			members.box(feet[1], feet[0].clone().lerp(heads[0], 0.72), wall.tangent, [0.14, 0.14]);
	}
}

function emitBelts(
	{ tier, members }: TierComponents,
	edge: number,
	spec: StructureSpec,
	joins: (edge: number) => boolean
): void {
	for (const y of tier.storeys.slice(1, -1)) {
		const wall = section(tier, edge, y - spec.belt / 2);
		if (wall.width < 0.18) continue;
		bandSlab(members, wall, [-0.08, spec.depth * 0.95], [spec.belt, 0.32], joins, spec.tone);
	}
}

function emitWallRibs(
	context: TierComponents,
	edge: number,
	spec: StructureSpec,
	params: IndustrialParams
): void {
	const { tier, members } = context;
	const { storeys, reference } = tier;
	const hard = edgeCornerAngleDeg(reference, edge) >= 32;
	const bays = bayCount(edgeWidth(reference, edge), params.bayWidth);
	const levels = ribElevations(
		tier.profile.map(({ y }) => y),
		storeys
	);
	for (let i = 1; i < levels.length; i++) {
		const lower = section(tier, edge, levels[i - 1]);
		const upper = section(tier, edge, levels[i]);
		const width = Math.min(lower.width, upper.width);
		if (width < 0.16) continue;
		const pier = Math.min(spec.pier * (hard ? 1 : 0.63), width * 0.34);
		const inset = Math.min(0.32, (pier * 0.65) / width);
		members.box(
			lower.point(inset, spec.depth * 0.29),
			upper.point(inset, spec.depth * 0.29),
			lower.tangent,
			[pier, spec.depth],
			spec.tone
		);
		if (members.lod === 0 && spec.mullion > 0) {
			secondaryRibs(members, lower, upper, bays, params.structure === 'diagrid', spec);
		}
	}
}

function ribElevations(stations: readonly number[], floors: readonly number[]): number[] {
	const levels = [...new Set([...stations, ...floors])].sort((a, b) => a - b);
	return levels.filter((y, i) => i === 0 || y - levels[i - 1] > 1e-5);
}

function secondaryRibs(
	members: TierComponents['members'],
	lower: ReturnType<typeof section>,
	upper: ReturnType<typeof section>,
	bays: number,
	diagrid: boolean,
	spec: StructureSpec
): void {
	for (let i = 0; i < bays; i++) {
		if (!diagrid && i === 0) continue;
		const start = diagrid ? (i + 0.12) / bays : i / bays;
		const end = diagrid ? (i + 0.88) / bays : start;
		const [u, v] = i % 2 === 0 ? [start, end] : [end, start];
		members.box(
			lower.point(u, spec.depth * 0.45),
			upper.point(v, spec.depth * 0.45),
			lower.tangent,
			[spec.mullion, spec.depth * 0.65],
			spec.tone
		);
	}
}
