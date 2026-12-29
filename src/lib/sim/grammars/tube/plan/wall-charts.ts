/** Unrolled facades: one chart per straight wall and one periodic chart around a drum. */

import type { Vec2, Vec3 } from '../../../ports.ts';
import { clamp, divideBays } from '../../facade/storey-bays.ts';
import type { TubeTier, TubeWall } from '../core/tube-types.ts';
import { mix } from '../core/vector-math.ts';
import { mitredEnd, toTier } from '../core/wall-frame.ts';

/** Upright service lane; every bay has two of them. */
export interface Lane {
	readonly index: number;
	readonly wall: TubeWall;
	/** Position along the wall and along the chart in meters. */
	readonly x: number;
	readonly s: number;
	/** Bay that the lane belongs to. */
	readonly bay: string;
}

/** Facade that services may cross without a break. */
export interface WallChart {
	readonly key: string;
	readonly walls: readonly TubeWall[];
	/** Chart position of the start of every wall. */
	readonly starts: readonly number[];
	readonly length: number;
	/** Closes around a drum. */
	readonly isPeriodic: boolean;
	readonly lanes: readonly Lane[];
	/** Smallest distance between neighboring lanes in meters. */
	readonly pitch: number;
	/** Number of bays. */
	readonly bays: number;
}

/** Narrowest lane in meters. */
const MIN_LANE = 1.2;
/** Distance that lanes keep from a convex corner or a party wall in meters. */
const EDGE_CLEARANCE = 0.55;

/** Charts of all dressed walls; drums with a party wall fall back to one chart per facet. */
export function chartWalls(tier: TubeTier, bay: number): WallChart[] {
	const { dressed, walls } = tier;
	const isDrum = dressed.length === walls.length && dressed.every(({ facets }) => facets > 1);
	const groups = isDrum ? [dressed] : dressed.map((wall) => [wall]);
	return groups.map((group) => chartOf(tier, group, bay, isDrum));
}

/** Lifts chart points at depth `z` into tier space and bends the line around drum corners. */
export function liftPath(chart: WallChart, points: readonly Vec2[], z: number): Vec3[] {
	return points.flatMap((point, i) => {
		const here = liftPoint(chart, point, z);
		const next = points[i + 1];
		return next && chart.isPeriodic ? [here, ...cornersBetween(chart, point, next, z)] : [here];
	});
}

/** Places one chart point at depth `z`. */
export function liftPoint(chart: WallChart, [s, y]: Vec2, z: number): Vec3 {
	const { wall, x } = locate(chart, s);
	return toTier(wall, [x, y, z]);
}

/** Wall and local position of a chart position; drums wrap around. */
export function locate(
	{ walls, starts, length, isPeriodic }: WallChart,
	s: number
): { readonly wall: TubeWall; readonly x: number } {
	if (!isPeriodic) return { wall: walls[0], x: s - starts[0] };
	const at = ((s % length) + length) % length;
	const index = Math.min(walls.length - 1, Math.floor(at / walls[0].width));
	return { wall: walls[index], x: at - starts[index] };
}

/** Mitred corner points between two chart points, in walking order. */
function cornersBetween(chart: WallChart, from: Vec2, to: Vec2, z: number): Vec3[] {
	const { width } = chart.walls[0];
	const count = chart.walls.length;
	const [low, high] = [Math.min(from[0], to[0]), Math.max(from[0], to[0])];
	const corners: Vec3[] = [];
	for (let k = Math.ceil(low / width + 1e-6); k * width < high - 1e-6; k++) {
		const wall = chart.walls[((k % count) + count) % count];
		const t = (k * width - from[0]) / (to[0] - from[0]);
		corners.push(toTier(wall, [mitredEnd(wall, 'start', z), mix(from[1], to[1], t), z]));
	}
	return from[0] < to[0] ? corners : corners.toReversed();
}

function chartOf(
	tier: TubeTier,
	walls: readonly TubeWall[],
	bay: number,
	isPeriodic: boolean
): WallChart {
	let length = 0;
	const starts = walls.map(({ width }) => {
		length += width;
		return length - width;
	});
	const spots = walls.flatMap((wall, i) =>
		laneSpots(tier, wall, bay).map((spot) => ({ ...spot, wall, s: starts[i] + spot.x }))
	);
	const lanes = spots.map((spot, index) => ({ ...spot, index }));
	const gaps = lanes.slice(1).map(({ s }, i) => s - lanes[i].s);
	return {
		key: `${walls[0].edgeIndex}`,
		walls,
		starts,
		length,
		isPeriodic,
		lanes,
		pitch: Math.min(...gaps, walls[0].width),
		bays: walls.flatMap((wall) => divideBays(wall, bay)).filter(({ isOwned }) => isOwned).length
	};
}

/** Quarter points of all bays, which stay clear of columns; narrow bays have one lane. */
function laneSpots(tier: TubeTier, wall: TubeWall, bay: number) {
	const [start, end] = keepOut(tier, wall);
	return divideBays(wall, bay).flatMap(({ key, x0, x1 }) => {
		const [from, to] = [clamp(x0, 0, wall.width), clamp(x1, 0, wall.width)];
		const spots = to - from < MIN_LANE * 2 ? [0.5] : [0.25, 0.75];
		return spots
			.map((t) => ({ x: mix(from, to, t), bay: key }))
			.filter(({ x }) => x > start && x < wall.width - end);
	});
}

/** Width at both ends of a wall that lanes must leave free. */
function keepOut({ exo }: TubeTier, { cuts, joints }: TubeWall): readonly [number, number] {
	const [start, end] = [cuts.start?.[0] ?? 0, cuts.end?.[0] ?? 0];
	// Relief at an inner corner would run into the neighboring wall.
	const atStart = joints.start && start > 0 ? exo * (1 + start) : EDGE_CLEARANCE;
	const atEnd = joints.end && end < 0 ? exo * (1 - end) : EDGE_CLEARANCE;
	return [atStart, atEnd];
}
