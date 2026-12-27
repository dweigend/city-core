/** Closes the terraces, soffits and cheeks between the unequal steps of neighboring bays. */

import type { Vector3 } from 'three/src/math/Vector3.js';
import type { SurfacePoint } from './brutalist-frame.ts';
import { DOWN, patch, ROOF, UP, WALL } from './brutalist-patch.ts';
import { stepPoint, stepsAlong } from './step-chart.ts';
import type { StepSite } from './step-fronts.ts';
import type { StepMap } from './step-map.ts';

/** Cavity occlusion below an overhang and beside a recessed bay. */
const SOFFIT_AO = 0.24;
const CHEEK_AO = 0.1;

/** Closes every storey line where two rows differ: terraces face up, soffits down. */
export function stepLedges(build: StepSite, index: number): void {
	const { bays } = build.map.walls[index];
	for (const line of build.map.levels.keys()) {
		for (let bay = 0; bay < bays; bay++) ledge(build, index, bay, line);
	}
}

function ledge({ map, site, courses }: StepSite, index: number, bay: number, line: number): void {
	const ring = map.walls[index].first + bay;
	const low = courses[line][ring];
	const high = courses[line + 1][ring];
	if (low === high) return;
	const terrace = high > low;
	const ao = terrace ? 0 : SOFFIT_AO;
	const side = (station: number, from: number, to: number) =>
		stepsAlong(map, courses, index, station, line, from, to).map((step) =>
			stepPoint(map, index, station, step, map.levels[line], ao)
		);
	const outer = [...side(bay, high, low), ...side(bay + 1, low, high)];
	patch(site.streams.opaque, outer, [], terrace ? UP : DOWN, terrace ? ROOF : WALL);
}

/** Closes both sides of every recessed bay. */
export function stepCheeks(build: StepSite, index: number): void {
	const { map } = build;
	const { bays } = map.walls[index];
	const last = map.drum ? bays : bays - 1;
	for (const row of map.rows.keys()) {
		for (let station = 1; station <= last; station++) cheek(build, index, station, row);
	}
}

function cheek(
	{ map, site, courses }: StepSite,
	index: number,
	station: number,
	row: number
): void {
	const { first } = map.walls[index];
	const left = map.rows[row][first + station - 1];
	const right = map.rows[row][(first + station) % map.count];
	if (left === right) return;
	const edge = (line: number, from: number, to: number): SurfacePoint[] =>
		stepsAlong(map, courses, index, station, line, from, to).map((step) => {
			const point = stepPoint(map, index, station, step, map.levels[line], CHEEK_AO);
			// Depth runs along a cheek, so the finish keeps its metric scale.
			return { ...point, u: point.u + step * map.unit };
		});
	const normal = alongStation(map, index).multiplyScalar(Math.sign(right - left));
	const outer = [...edge(row, left, right), ...edge(row + 1, right, left)];
	patch(site.streams.opaque, outer, [], normal, WALL);
}

/** Direction across the cheeks of a wall: along a straight one, and tangent at the end of a chord. */
function alongStation({ walls, drum }: StepMap, index: number): Vector3 {
	const along = walls[index].frame.along.clone();
	return drum ? along.add(walls[(index + 1) % walls.length].frame.along).normalize() : along;
}
