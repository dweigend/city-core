/** Primary wall piers, secondary grids, floor belts and braced overhang supports. */

import { edgeNormal, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import type { Vec2 } from '../../ports.ts';
import { bandSlab, type TierComponents } from './industrial-bands.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { section } from './industrial-sections.ts';
import type { IndustrialTone } from './industrial-surfaces.ts';
import {
	edgeSection,
	type FrameSpec,
	flushFrame,
	type MemberSection,
	vertexSection
} from './industrial-sweeps.ts';
import { bayCount, edgeWidth, type TierLattice } from './industrial-topology.ts';

interface StructureSpec {
	readonly pier: number;
	readonly mullion: number;
	readonly depth: number;
	readonly belt: number;
	readonly tone: IndustrialTone;
}

const LEG: FrameSpec = { chord: 0.32, post: 0.39, depth: 0.39 };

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
	const levels = ribElevations(
		tier.profile.map(({ y }) => y),
		tier.storeys
	);
	for (const [edge, role] of tier.edgeRoles.entries()) {
		if (role === 'party') continue;
		emitCornerRib(context, edge, levels, spec);
		if (!joins(edge + 1 === tier.edgeRoles.length ? 0 : edge + 1)) {
			emitCornerRib(context, (edge + 1) % tier.edgeRoles.length, levels, spec);
		}
		if (spec.mullion > 0 && members.lod === 0) emitSecondary(context, edge, levels, spec, params);
		emitBelts(context, edge, spec, joins);
	}
}

/** Carries the widest overhanging shoulder on braced portal frames where the wall is exposed. */
export function emitHortonLegs(context: TierComponents): void {
	const { tier, members, occupancy } = context;
	const { tierIndex, bottomY } = tier.volume;
	if (members.lod === 2) return;
	const shoulder = tier.profile.find(({ ring }) => ring === tier.reference);
	if (!shoulder || shoulder.y <= bottomY + 1) return;
	const reach = ringMeanRadius(shoulder.ring) - ringMeanRadius(tier.profile[0].ring);
	if (reach < 0.08) return;
	const count = shoulder.ring.length;
	let stride = Math.max(1, Math.round(count / 8));
	while (count % stride) stride--;
	for (let edge = 0; edge < count; edge += stride) {
		const band = { bottom: bottomY, top: shoulder.y + 0.26, near: 0.45, far: reach + 0.5 };
		if (!occupancy.claimBands(tierIndex, edge, [band])) continue;
		const wall = section(tier, edge, shoulder.y);
		const heads = [wall.point(0.24, 0.18), wall.point(0.76, 0.18)] as const;
		const feet = heads.map((head) => head.clone().setY(bottomY + LEG.chord / 2));
		flushFrame(members, [feet[0], feet[1]], heads, LEG, [1, 'metal']);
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

/** One continuous pier swept up the shared corner mitre, split only where an edge vanishes. */
function emitCornerRib(
	{ tier, members }: TierComponents,
	vertex: number,
	levels: readonly number[],
	spec: StructureSpec
): void {
	const count = tier.reference.length;
	const hard = cornerTurnDeg(tier.reference, vertex) >= 32;
	const sections = levels.flatMap((y) => {
		const { ring } = section(tier, vertex, y);
		const width = Math.min(edgeWidth(ring, vertex), edgeWidth(ring, (vertex + count - 1) % count));
		const pier = Math.min(spec.pier * (hard ? 1 : 0.63), width * 0.34);
		return pier < 0.05 ? [] : [vertexSection(tier, vertex, y, [pier, 0, spec.depth * 0.8])];
	});
	members.sweep(sections, spec.tone);
}

/** Full-height bay mullions, or diagrid members swept per storey through every profile fold. */
function emitSecondary(
	{ tier, members }: TierComponents,
	edge: number,
	levels: readonly number[],
	spec: StructureSpec,
	params: IndustrialParams
): void {
	const bays = bayCount(edgeWidth(tier.reference, edge), params.bayWidth);
	const size = [spec.mullion, 0, spec.depth * 0.6] as const;
	if (params.structure !== 'diagrid') {
		for (let i = 1; i < bays; i++) {
			members.sweep(
				levels.map((y) => edgeSection(tier, edge, i / bays, y, size)),
				spec.tone
			);
		}
		return;
	}
	for (let storey = 1; storey < tier.storeys.length; storey++) {
		const span = [tier.storeys[storey - 1], tier.storeys[storey]] as const;
		const stations = levels.filter((y) => y >= span[0] && y <= span[1]);
		for (const line of diagridLines(bays, storey % 2 === 0)) {
			members.sweep(diagridSections(tier, edge, line, span, stations, size), spec.tone);
		}
	}
}

/** Mirror-symmetric Λ bays, inverted to V on alternate storeys so members share nodes. */
function diagridLines(bays: number, inverted: boolean): [number, number][] {
	return Array.from({ length: bays }, (_, i): [number, number][] => {
		const legs: [number, number][] = [
			[i / bays, (i + 0.5) / bays],
			[(i + 1) / bays, (i + 0.5) / bays]
		];
		return inverted ? legs.map(([a, b]) => [b, a]) : legs;
	}).flat();
}

/** Sections of one diagrid leg; each end shifts toward the other so legs meet side by side. */
function diagridSections(
	tier: TierLattice,
	edge: number,
	[from, to]: readonly [number, number],
	[bottom, top]: readonly [number, number],
	stations: readonly number[],
	[width, back, front]: readonly [number, number, number]
): MemberSection[] {
	const run = Math.abs(to - from) * edgeWidth(tier.reference, edge);
	const across = width * Math.hypot(1, run / (top - bottom));
	const span = Math.abs(to - from);
	return stations.flatMap((y) => {
		const wall = section(tier, edge, y);
		if (wall.width < 0.16) return [];
		const t = (y - bottom) / (top - bottom);
		const shift = Math.min(span * 0.45, (across * 0.5) / wall.width);
		const offset = Math.sign(to - from) * shift * (1 - 2 * t);
		return [edgeSection(tier, edge, from + (to - from) * t + offset, y, [across, back, front])];
	});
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
