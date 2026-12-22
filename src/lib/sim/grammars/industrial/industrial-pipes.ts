/** Routes risers up a pier axis, detours them around galleries and wraps manifold headers. */

import { claimRun, preferredLevels, type TierComponents } from './industrial-bands.ts';
import { INDUSTRIAL_DETAIL } from './industrial-detail.ts';
import { type EdgeSpan, type SurfaceBand, spansOverlap } from './industrial-occupancy.ts';
import { entranceSpan } from './industrial-opening-rules.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { emitClips, emitFlanges } from './industrial-pipe-fittings.ts';
import { type RiserStop, riserStops, STANDOFF } from './industrial-riser-route.ts';
import { runEnds, section, UP } from './industrial-sections.ts';
import { bayCount, edgeWidth } from './industrial-topology.ts';

const RUNS = { single: 1, twin: 2, triple: 3, manifold: 3 } as const;
const MAX_RADIUS = 0.18;
/** Metric pitch between parallel risers, and its largest share of a narrow wall. */
const PITCH = 0.59;
const MAX_PITCH_SHARE = 0.16;
/** Pipe radii per pitch, leaving room for flanges. */
const PITCH_RADII = 2.6;
/** Distance of the outermost riser from a wall corner, and its largest share of a narrow wall. */
const CORNER_INSET = 0.48;
const MAX_INSET_SHARE = 0.25;
/** Half-width of a riser with its flange and clearance in meters. */
const RISER_CLEARANCE = 0.3;
const HEADER_RADIUS = 0.16;
/** Preference of street fronts and of walls that already carry a shaft. */
const STREET_SHARE = 0.35;
const SHAFT_SHARE = 0.5;

/** Lateral placement of one riser group on an edge, in edge fractions. */
interface RiserLane {
	readonly edge: number;
	readonly axes: readonly number[];
	readonly span: EdgeSpan;
	readonly pitch: number;
}

/** Emits primary process pipes and, in manifold mode, a discontinuous perimeter header. */
export function emitPipes(context: TierComponents, params: IndustrialParams): void {
	const { tier, members, occupancy } = context;
	const mode = params.pipes;
	if (mode === 'off' || members.lod === 2) return;
	const ranked = tier.edgeRoles
		.map((role, edge) => {
			const shaft = occupancy
				.bandsOn(tier.volume.tierIndex, edge)
				.some(({ far }) => far === Infinity);
			const share = (role === 'street' ? STREET_SHARE : 1) * (shaft ? SHAFT_SHARE : 1);
			return { edge, score: edgeWidth(tier.reference, edge) * share };
		})
		.sort((a, b) => b.score - a.score);
	// A narrow lot between a gate and a stack still fits a reduced group.
	const counts = Array.from({ length: RUNS[mode] }, (_, i) => RUNS[mode] - i);
	const lanes = counts.flatMap((count) =>
		ranked.flatMap(({ edge }) => riserLanes(context, edge, count, params))
	);
	for (const lane of lanes) {
		const stops = riserStops(tier, lane.edge, blockedBands(context, lane));
		if (!stops || !fitsLane(context, lane, stops)) continue;
		if (!occupancy.claimBands(tier.volume.tierIndex, lane.edge, laneBands(lane, stops))) continue;
		emitRisers(context, lane, stops);
		break;
	}
	if (mode === 'manifold') emitManifold(context);
}

/** Lanes on the outermost bay piers first, then beside the corner piers, clear of the gate. */
function riserLanes(
	{ tier, occupancy }: TierComponents,
	edge: number,
	count: number,
	params: IndustrialParams
): RiserLane[] {
	if (occupancy.isParty(tier.volume.tierIndex, edge)) return [];
	const width = edgeWidth(tier.reference, edge);
	const bays = bayCount(width, params.bayWidth);
	const pitch = Math.min(MAX_PITCH_SHARE, PITCH / width);
	const half = ((count - 1) / 2) * pitch;
	const corner = Math.min(MAX_INSET_SHARE, CORNER_INSET / width) + half;
	const centers = bays > 2 ? [1 / bays, 1 - 1 / bays, corner, 1 - corner] : [corner, 1 - corner];
	const gate = entranceSpan(tier, edge, params);
	const reach = half + RISER_CLEARANCE / width;
	return centers.flatMap((center) => {
		const span = [center - reach, center + reach] as const;
		if (gate && spansOverlap(gate, span)) return [];
		const axes = Array.from({ length: count }, (_, i) => center - half + i * pitch);
		return [{ edge, axes, span, pitch }];
	});
}

function blockedBands({ tier, occupancy }: TierComponents, lane: RiserLane): SurfaceBand[] {
	const bands = occupancy.bandsOn(tier.volume.tierIndex, lane.edge);
	return bands.filter(({ span }) => spansOverlap(span, lane.span));
}

function fitsLane(
	{ tier, members }: TierComponents,
	{ edge, axes }: RiserLane,
	stops: readonly RiserStop[]
): boolean {
	return stops.every(({ y, offset }) => {
		const wall = section(tier, edge, y);
		return members.fits(axes.map((u) => wall.point(u, offset + RISER_CLEARANCE)));
	});
}

function laneBands({ span }: RiserLane, stops: readonly RiserStop[]): SurfaceBand[] {
	return stops.slice(1).flatMap(({ y, offset }, i) => {
		const bottom = stops[i].y;
		return y > bottom ? [{ bottom, top: y, near: offset - 0.28, far: offset + 0.29, span }] : [];
	});
}

/** Outer risers share one U-bend at the foot, which a middle riser drops into. */
function emitRisers(
	{ tier, members }: TierComponents,
	{ edge, axes, pitch }: RiserLane,
	stops: readonly RiserStop[]
): void {
	const walls = stops.map(({ y }) => section(tier, edge, y));
	const width = Math.min(...walls.map((wall) => wall.width));
	const radius = Math.min(MAX_RADIUS, (width * pitch) / PITCH_RADII);
	const risers = axes.map((u) => walls.map((wall, i) => wall.point(u, stops[i].offset)));
	const [first, ...others] = risers;
	const last = others.pop() ?? [first[0].clone().setY(tier.volume.bottomY)];
	members.pipeRun([...[...first].reverse(), ...last], radius);
	for (const middle of others) members.pipeRun(middle, radius);
	const flanged = members.detail >= INDUSTRIAL_DETAIL.fittings;
	for (const points of risers) {
		const tip = points[points.length - 1];
		members.pipe(tip, tip.clone().addScaledVector(UP, 0.28), radius * 1.18, 'metal', 'cone');
		if (flanged) emitFlanges(members, points, radius);
	}
	if (members.lod === 0) emitClips({ tier, members }, edge, axes, stops, radius);
}

function emitManifold(context: TierComponents): void {
	const { tier, members, occupancy } = context;
	const { bottomY, topY, tierIndex } = tier.volume;
	const elevations = [...preferredLevels(tier, 0.5), bottomY + (topY - bottomY) * 0.35];
	const band = (y: number) => ({ bottom: y - 0.24, top: y + 0.24, near: 0.52, far: 1.06 });
	// The least interrupted level wins, so supports never cut the header into stubs.
	const free = (y: number) =>
		tier.edgeRoles.filter((_, edge) => occupancy.isFree(tierIndex, edge, band(y))).length;
	const ranked = elevations
		.map((y) => ({ y, edges: free(y) }))
		.sort((a, b) => b.edges - a.edges)
		.map(({ y }) => y);
	const run = claimRun(context, ranked, band);
	if (!run) return;
	const connects = (edge: number) => run.edges.has(edge);
	const closed = run.edges.size === tier.edgeRoles.length;
	for (const chain of headerChains(run.edges, tier.edgeRoles.length)) {
		const walls = chain.map((edge) => section(tier, edge, run.y));
		const ends = walls.map((wall) =>
			runEnds(wall, STANDOFF, (edge) => (connects(edge) ? 'mitre' : 0.43))
		);
		// A closed header starts and ends flush on one straight, so every corner gets an elbow.
		const seam = walls[0].point(0.5, STANDOFF);
		const corners = ends.map(([, end]) => end);
		members.pipeRun(closed ? [seam, ...corners, seam] : [ends[0][0], ...corners], HEADER_RADIUS);
	}
}

/** Groups claimed edges into runs of consecutive neighbors around the ring. */
function headerChains(edges: ReadonlySet<number>, count: number): number[][] {
	const starts = [...edges].filter((edge) => !edges.has((edge + count - 1) % count));
	return (starts.length ? starts : [0]).map((start) => {
		const chain = [start];
		for (let edge = (start + 1) % count; edges.has(edge) && edge !== start; ) {
			chain.push(edge);
			edge = (edge + 1) % count;
		}
		return chain;
	});
}
