/** Places the shared stations of a step map, so that every face of its shell meets the next one. */

import { type SurfacePoint, wallPoint } from './brutalist-frame.ts';
import { mitre } from './brutalist-ring.ts';
import type { StepMap } from './step-map.ts';

/** Steps of all bays on one story, or of the uniform base or crown. */
export type StepRow = readonly number[];

/** Stories from the bottom up, enclosed by the uniform base and crown. */
export function stepCourses({ rows, foot, crown, count }: StepMap): StepRow[] {
	return [uniform(count, foot), ...rows, uniform(count, crown)];
}

/** Station `index` of a free wall at a step; both ends lie on the mitre or radius of their corner. */
export function stepPoint(
	map: StepMap,
	wall: number,
	index: number,
	step: number,
	y: number,
	ao = 0
): SurfacePoint {
	const { walls, unit, drum } = map;
	const { frame, bays, pitch } = walls[wall];
	const depth = step * unit;
	if (drum) {
		const { back } = mitre(frame.start, depth, depth);
		const point = wallPoint(frame, index ? frame.width - back : back, y, depth, ao);
		return { ...point, u: point.u + runningOffset(map, wall) };
	}
	const facing = (other: number) => (walls[other].frame.party ? 0 : depth);
	if (index === 0) {
		const start = mitre(frame.start, depth, facing((wall + walls.length - 1) % walls.length));
		return wallPoint(frame, start.back, y, start.depth, ao);
	}
	if (index === bays) {
		const end = mitre(frame.end, depth, facing((wall + 1) % walls.length));
		return wallPoint(frame, frame.width - end.back, y, end.depth, ao);
	}
	return wallPoint(frame, index * pitch, y, depth, ao);
}

/**
 * Finish coordinate at which a chord of a drum starts, so that the cast runs on around it; zero on
 * straight walls. It leaves one bay before the seam, where the distant shader fades windows out.
 */
export function runningOffset({ walls, drum }: StepMap, wall: number): number {
	return drum ? (walls[wall].first + 1) * walls[wall].pitch : 0;
}

/** Steps from one depth to another at a station, stopping wherever another face ends on that line. */
export function stepsAlong(
	{ walls, drum, count }: StepMap,
	courses: readonly StepRow[],
	wall: number,
	index: number,
	line: number,
	from: number,
	to: number
): number[] {
	const { first, bays } = walls[wall];
	if (!drum && (index === 0 || index === bays)) return [from, to];
	const right = (first + index) % count;
	const left = (right + count - 1) % count;
	const [low, high] = [courses[line], courses[line + 1]];
	const used = new Set([low[left], low[right], high[left], high[right]]);
	const inside = [...used].filter(
		(step) => step >= Math.min(from, to) && step <= Math.max(from, to)
	);
	return inside.sort((a, b) => (from < to ? a - b : b - a));
}

/**
 * Lower or upper edge of a party wall whose neighbors stand at `own`. It also carries the stations
 * at which a neighbor continues at `other` across the story line.
 */
export function partyEdge(
	map: StepMap,
	wall: number,
	own: StepRow,
	other: StepRow,
	y: number
): SurfacePoint[] {
	const { frame } = map.walls[wall];
	const [left, right] = partySpan(map, wall, own);
	const [nextLeft, nextRight] = partySpan(map, wall, other);
	const stations = [left, nextLeft, nextRight, right].filter(
		(u, i) => i % 3 === 0 || (u > left && u < right)
	);
	return stations.map((u) => wallPoint(frame, u, y));
}

/** One ring of stations at a uniform step, with the adjacent story's party stations. */
export function uniformRing(
	map: StepMap,
	own: StepRow,
	other: StepRow,
	y: number
): SurfacePoint[][] {
	return map.walls.map(({ frame, bays, first }, i) =>
		frame.party
			? partyEdge(map, i, own, other, y)
			: Array.from({ length: bays + 1 }, (_, j) => stepPoint(map, i, j, own[first], y))
	);
}

function partySpan({ walls, unit }: StepMap, wall: number, row: StepRow): [number, number] {
	const { frame, first } = walls[wall];
	const before = row[(first + row.length - 1) % row.length] * unit;
	const after = row[(first + 1) % row.length] * unit;
	const open = (other: number, step: number) => (walls[other].frame.party ? 0 : step);
	const start = mitre(frame.start, 0, open((wall + walls.length - 1) % walls.length, before));
	const end = mitre(frame.end, 0, open((wall + 1) % walls.length, after));
	return [start.back, frame.width - end.back];
}

function uniform(count: number, step: number): number[] {
	return Array<number>(count).fill(step);
}
