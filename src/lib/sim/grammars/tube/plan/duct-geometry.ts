/** Center lines of parallel duct tubes with inlets, reducers and roof or ground ends. */

import type { Vec2, Vec3 } from '../../../ports.ts';
import { mix } from '../core/vector-math.ts';
import { toTier } from '../core/wall-frame.ts';
import { type RunSection, sectionWidth, TUBE_PITCH } from './duct-sizes.ts';
import type { ServiceGrid } from './service-grid.ts';
import type { ServiceRun } from './service-runs.ts';
import type { Capsule } from './solid-clearance.ts';
import { liftPath, liftPoint, locate } from './wall-charts.ts';

/** Center line of one tube in tier space with a radius at every point. */
export interface DuctTube {
	readonly path: readonly Vec3[];
	readonly radii: readonly number[];
}

/** Way out of the grid behind the last node of a trunk. */
export interface DuctEnd {
	readonly kind: 'ground' | 'shaft' | 'plant' | 'roof' | 'hairpin' | 'collector';
	/** Height at which the trunk leaves its lane in tier-local meters. */
	readonly y: number;
	/** Further points `(y, z)` in the frame of the last wall. */
	readonly tail: readonly (readonly [y: number, z: number])[];
	/** Group of the plant room or ring collector that the duct enters. */
	readonly joins?: string;
}

/** Chart point with the radius of the duct there. */
interface DuctStation {
	readonly at: Vec2;
	readonly radius: number;
}

/** Length of a reducer between two radii in meters. */
const REDUCER = 0.3;

/** Builds all parallel tubes of a run; `end` is missing on branches. */
export function ductTubes(
	grid: ServiceGrid,
	run: ServiceRun,
	section: RunSection,
	end: DuctEnd | undefined
): DuctTube[] {
	const { count, radii } = section;
	const pitch = TUBE_PITCH * radii[radii.length - 1];
	const stations = stationsOf(run, section, end);
	return Array.from({ length: count }, (_, i) => {
		const offset = (i - (count - 1) / 2) * pitch;
		return ductTube(grid, stations, offset, end);
	});
}

/** Capsules around a tube. */
export function tubeCapsules({ path, radii }: DuctTube): Capsule[] {
	return path.slice(1).map((to, i) => {
		return { from: path[i], to, radius: Math.max(radii[i], radii[i + 1]) };
	});
}

function ductTube(
	{ chart, z }: ServiceGrid,
	stations: readonly DuctStation[],
	offset: number,
	end: DuctEnd | undefined
): DuctTube {
	const axis = stations.map(({ at }) => at);
	const points = offsetLine(axis, offset);
	const last = points[points.length - 1];
	const path: Vec3[] = [liftPoint(chart, points[0], 0)];
	const radii = [stations[0].radius];
	points.forEach((point, i) => {
		const next = points[i + 1];
		const lifted = next ? liftPath(chart, [point, next], z).slice(0, -1) : [];
		for (const at of next ? lifted : [liftPoint(chart, last, z)]) {
			path.push(at);
			radii.push(stations[i].radius);
		}
	});
	const { wall, x } = locate(chart, last[0]);
	for (const [y, depth] of end?.tail ?? []) {
		path.push(toTier(wall, [x, y, depth]));
		radii.push(radii[radii.length - 1]);
	}
	return { path, radii };
}

/** Corners and radius changes of a run in chart space. */
function stationsOf(run: ServiceRun, section: RunSection, end?: DuctEnd): DuctStation[] {
	const { radii } = section;
	const half = sectionWidth(section) / 2;
	const [lastX] = run.points[run.points.length - 1];
	const points: readonly Vec2[] = end ? [...run.points, [lastX, end.y]] : run.points;
	const inner = points.slice(1, -1).flatMap((at, k): DuctStation[] => {
		const [before, after] = [points[k], points[k + 2]];
		const previous = radii[Math.min(k, radii.length - 1)];
		const next = radii[Math.min(k + 1, radii.length - 1)];
		const isStraight = isCollinear(before, at, after);
		if (next === previous) return isStraight ? [] : [{ at, radius: previous }];
		const length = Math.hypot(after[0] - at[0], after[1] - at[1]);
		const t = reducerSpot(length, isStraight ? 0 : half, next);
		if (t === undefined) return [{ at, radius: next }];
		const reducer: Vec2 = [mix(at[0], after[0], t), mix(at[1], after[1], t)];
		return [
			{ at, radius: previous },
			{ at: reducer, radius: next }
		];
	});
	const last = radii[Math.min(points.length - 1, radii.length) - 1];
	return [
		{ at: points[0], radius: radii[0] },
		...inner,
		{ at: points[points.length - 1], radius: last }
	];
}

/**
 * Position of a reducer on a leg, clear of the mitre of the outermost tube behind a corner. It is
 * `undefined` where the inner tubes would turn back, so that the corner itself has to widen.
 */
function reducerSpot(length: number, half: number, radius: number): number | undefined {
	const wanted = (REDUCER + (half > 0 ? half + radius * 1.5 : 0)) / length;
	if (length * 0.5 >= half) return Math.min(0.5, wanted);
	return wanted > 0.95 ? undefined : wanted;
}

/** Parallel line at a signed distance to the right of the walking direction. */
function offsetLine(points: readonly Vec2[], offset: number): readonly Vec2[] {
	if (offset === 0) return points;
	const normals = points.slice(1).map(([x, y], i): Vec2 => {
		const [dx, dy] = [x - points[i][0], y - points[i][1]];
		const length = Math.hypot(dx, dy);
		return [dy / length, -dx / length];
	});
	return points.map(([x, y], i): Vec2 => {
		const [a, b] = [normals[i - 1] ?? normals[i], normals[i] ?? normals[i - 1]];
		const scale = offset / (1 + a[0] * b[0] + a[1] * b[1]);
		return [x + (a[0] + b[0]) * scale, y + (a[1] + b[1]) * scale];
	});
}

function isCollinear(a: Vec2, b: Vec2, c: Vec2): boolean {
	return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-9;
}
