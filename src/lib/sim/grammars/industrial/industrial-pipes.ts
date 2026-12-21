/** Routes industrial risers outside occupied gallery bands and wraps free manifold sectors. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import { claimRun, preferredLevels, type TierComponents } from './industrial-bands.ts';
import type { SurfaceBand } from './industrial-occupancy.ts';
import type { IndustrialParams } from './industrial-params.ts';
import { runEnds, section, UP } from './industrial-sections.ts';

import { edgeWidth } from './industrial-topology.ts';

const STANDOFF = 0.81;
const RUNS = { single: 1, twin: 2, triple: 3, manifold: 3 } as const;

interface RiserPath {
	readonly levels: readonly number[];
	readonly offsets: readonly number[];
}

/** Emits primary process pipes and, in manifold mode, a discontinuous perimeter header. */
export function emitPipes(context: TierComponents, mode: IndustrialParams['pipes']): void {
	const { tier, members, occupancy } = context;
	if (mode === 'off' || members.lod === 2) return;
	const edges = tier.edgeRoles
		.map((role, edge) => {
			const width = edgeWidth(tier.reference, edge);
			return { edge, score: width * (role === 'street' ? 0.35 : 1) };
		})
		.sort((a, b) => b.score - a.score);
	for (const { edge } of edges) {
		const path = traceRiser(context, edge);
		if (!path || !occupancy.claimBands(tier.volume.tierIndex, edge, pathBands(path))) continue;
		emitRisers(context, edge, path, RUNS[mode]);
		break;
	}
	if (mode === 'manifold') emitManifold(context);
}

function traceRiser(
	{ tier, occupancy, members }: TierComponents,
	edge: number
): RiserPath | undefined {
	const { bottomY, topY, tierIndex, openTop } = tier.volume;
	if (occupancy.isParty(tierIndex, edge)) return;
	const groundStart = bottomY + Math.min(0.55, (topY - bottomY) * 0.15);
	const firstWide = tier.profile.find(({ ring }) => edgeWidth(ring, edge) >= 0.75)?.y;
	const start = section(tier, edge, groundStart).width >= 0.75 ? groundStart : (firstWide ?? topY);
	const shoulder = tier.profile.find(({ ring }) => ring === tier.reference)?.y ?? topY;
	const finish = Math.min(topY - 0.14, openTop ? shoulder + (topY - shoulder) * 0.22 : topY - 0.96);
	if (finish <= start + 0.35) return;
	const bands = occupancy.bandsOn(tierIndex, edge);
	if (bands.some(({ far }) => !Number.isFinite(far))) return;
	const padded = bands.map((band) => ({
		...band,
		bottom: band.bottom - 0.42,
		top: band.top + 0.42
	}));
	const events = padded.flatMap(({ bottom, top }) => [bottom, top]);
	const sections = tier.profile.map(({ y }) => y);
	const levels = [
		start,
		...new Set([...sections, ...events].filter((y) => y > start && y < finish)),
		finish
	].sort((a, b) => a - b);
	const offsets = levels.slice(1).map((top, i) => clearance(padded, (levels[i] + top) / 2));
	const wall = section(tier, edge, finish);
	if (wall.width < 0.5 || !members.fits([wall.point(0.5, Math.max(...offsets) + 0.26)])) return;
	return { levels, offsets };
}

function clearance(bands: readonly SurfaceBand[], y: number): number {
	return bands.reduce(
		(offset, band) =>
			y > band.bottom && y < band.top ? Math.max(offset, band.far + 0.34) : offset,
		STANDOFF
	);
}

function pathBands({ levels, offsets }: RiserPath): SurfaceBand[] {
	return offsets.map((offset, i) => ({
		bottom: levels[i],
		top: levels[i + 1],
		near: offset - 0.28,
		far: offset + 0.29
	}));
}

function emitRisers(context: TierComponents, edge: number, path: RiserPath, count: number): void {
	const { tier, members } = context;
	const { levels } = path;
	const walls = levels.map((y) => section(tier, edge, y));
	const width = Math.min(...walls.map((wall) => wall.width));
	const radius = Math.min(0.18, width / (count * 3.6));
	const feet: Vector3[] = [];
	for (let i = 0; i < count; i++) {
		const u = 0.5 + (i - (count - 1) / 2) * Math.min(0.24, (radius * 3.3) / width);
		const pathPoints = riserPoints(walls, path.offsets, u);
		emitPipeRun(members, pathPoints, radius);
		const tip = pathPoints[pathPoints.length - 1];
		members.pipe(tip, tip.clone().addScaledVector(UP, 0.28), radius * 1.18, 'metal', 'cone');
		feet.push(pathPoints[0]);
	}
	emitPipeRun(members, feet, radius * 1.13);
}

function riserPoints(
	walls: readonly ReturnType<typeof section>[],
	offsets: readonly number[],
	u: number
): Vector3[] {
	return walls.flatMap((wall, i) => {
		const previous = offsets[i - 1];
		const next = offsets[i];
		if (previous === undefined) return [wall.point(u, next)];
		if (next === undefined || next === previous) return [wall.point(u, previous)];
		return [wall.point(u, previous), wall.point(u, next)];
	});
}

function emitPipeRun(
	members: TierComponents['members'],
	points: readonly Vector3[],
	radius: number
): void {
	for (let i = 1; i < points.length; i++) {
		const start = points[i - 1];
		const end = points[i];
		const delta = end.clone().sub(start);
		const extension = delta
			.clone()
			.normalize()
			.multiplyScalar(radius * 0.78);
		members.pipe(start.clone().sub(extension), end.clone().add(extension), radius);
		if (i < points.length - 1) members.joint(end, radius * 1.16);
		if (members.lod === 0 && delta.length() > 0.75) {
			const midpoint = start.clone().lerp(end, 0.5);
			const half = delta.normalize().multiplyScalar(0.07);
			members.pipe(midpoint.clone().sub(half), midpoint.clone().add(half), radius * 1.24, 'metal');
		}
	}
}

function emitManifold(context: TierComponents): void {
	const { tier, members } = context;
	const elevations = preferredLevels(tier, 0.5);
	elevations.push(tier.volume.bottomY + (tier.volume.topY - tier.volume.bottomY) * 0.35);
	const run = claimRun(context, elevations, (y) => ({
		bottom: y - 0.24,
		top: y + 0.24,
		near: 0.52,
		far: 1.06
	}));
	if (!run) return;
	for (const edge of run.edges) {
		const wall = section(tier, edge, run.y);
		const connects = (neighbor: number) => run.edges.has(neighbor);
		const [start, end] = runEnds(wall, STANDOFF, 0.43, connects);
		members.pipe(start, end, 0.16);
		if (connects(wall.next)) members.joint(end, 0.2);
	}
}
