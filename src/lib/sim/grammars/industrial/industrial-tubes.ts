/** Round sections for turned pipes, stacks and pipe runs with tangent-continuous elbows. */

import { Quaternion } from 'three/src/math/Quaternion.js';
import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMeshWriter, IndustrialMeta, IndustrialVertex } from './industrial-mesh.ts';
import { sectionAxes, UP, xyz } from './industrial-sections.ts';

type Ring = readonly Vector3[];

/** One end of a tube band: vertices, their smooth normals and the travelled length in meters. */
interface TubeEnd {
	readonly points: Ring;
	readonly normals: Ring;
	readonly travel: number;
}

/** Surface between two matching round sections. A collapsed end closes the tube. */
export type TubeBand = readonly [lower: TubeEnd, upper: TubeEnd];

/** Corner of a turned profile: radius and rise along the axis in meters. */
export type TurnedCorner = readonly [radius: number, rise: number];

/** Station of a centerline with its unit direction. */
interface PathStation {
	readonly point: Vector3;
	readonly direction: Vector3;
}

/** Elbow centerline radius as a multiple of the pipe radius. */
const BEND_RATIO = 2.2;
/** Share of a straight that one elbow may consume, leaving room for the elbow at its far end. */
const BEND_SHARE = 0.46;
/** Turns below this angle in radians are straight. */
const MIN_TURN = 1e-3;

/** Turns a profile around an axis; every profile edge stays crisp and shades smoothly around. */
export function turnedBands(
	base: Vector3,
	axis: Vector3,
	profile: readonly TurnedCorner[],
	segments: number
): TubeBand[] {
	const spokes = radialSpokes(axis, segments);
	// A cone tip has one normal per facet, taken at the facet's middle.
	const middles = radialSpokes(axis, segments, -0.5);
	return profile.slice(1).map((upper, i) => {
		const lower = profile[i];
		const [run, rise] = [upper[0] - lower[0], upper[1] - lower[1]];
		const end = ([radius, height]: TurnedCorner, travel: number): TubeEnd => ({
			points: spokes.map((spoke) =>
				base.clone().addScaledVector(axis, height).addScaledVector(spoke, radius)
			),
			normals: (radius > 0 ? spokes : middles).map((spoke) =>
				spoke.clone().multiplyScalar(rise).addScaledVector(axis, -run).normalize()
			),
			travel
		});
		return [end(lower, 0), end(upper, Math.hypot(run, rise))];
	});
}

/** Sweeps a circle along a polyline whose corners are rounded to tangent arcs, with flat ends. */
export function runBands(
	points: Ring,
	radius: number,
	segments: number,
	arcStep: number
): TubeBand[] {
	const path = roundedPath(points, radius * BEND_RATIO, arcStep);
	if (path.length < 2) return [];
	let spokes = radialSpokes(path[0].direction, segments);
	let travel = 0;
	const sections = path.map(({ point, direction }, i): TubeEnd => {
		if (i > 0) {
			const twist = new Quaternion().setFromUnitVectors(path[i - 1].direction, direction);
			spokes = spokes.map((spoke) => spoke.clone().applyQuaternion(twist));
			travel += point.distanceTo(path[i - 1].point);
		}
		const ring = spokes.map((spoke) => point.clone().addScaledVector(spoke, radius));
		return { points: ring, normals: spokes, travel };
	});
	const last = path.length - 1;
	return [
		capBand(sections[0], path[0].point, path[0].direction.clone().negate()),
		...sections.slice(1).map((section, i): TubeBand => [sections[i], section]),
		capBand(sections[last], path[last].point, path[last].direction)
	];
}

/** Writes tube bands with smooth normals around the axis. */
export function emitTube(
	mesh: IndustrialMeshWriter,
	bands: readonly TubeBand[],
	meta: IndustrialMeta
): void {
	for (const [lower, upper] of bands) {
		const count = lower.points.length;
		for (let i = 0; i < count; i++) {
			const next = (i + 1) % count;
			const width = Math.max(
				lower.points[i].distanceTo(lower.points[next]),
				upper.points[i].distanceTo(upper.points[next])
			);
			const vertex = (end: TubeEnd, corner: number, u: number): IndustrialVertex => ({
				position: xyz(end.points[corner]),
				normal: xyz(end.normals[corner]),
				uv: [u * width, end.travel]
			});
			const outward = lower.normals[i].clone().add(upper.normals[next]);
			mesh.quad(
				[
					vertex(lower, i, i),
					vertex(lower, next, i + 1),
					vertex(upper, next, i + 1),
					vertex(upper, i, i)
				],
				xyz(outward),
				meta
			);
		}
	}
}

/** Unit directions around an axis, optionally shifted by a share of one segment. */
function radialSpokes(axis: Vector3, segments: number, shift = 0): Ring {
	const [across, cross] = sectionAxes(axis, UP);
	return Array.from({ length: segments }, (_, i) => {
		const angle = ((i + shift) * Math.PI * 2) / segments;
		return across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(cross, Math.sin(angle));
	});
}

function capBand({ points }: TubeEnd, center: Vector3, outward: Vector3): TubeBand {
	const normals = points.map(() => outward);
	return [
		{ points, normals, travel: 0 },
		{ points: points.map(() => center), normals, travel: points[0].distanceTo(center) }
	];
}

/** Replaces every corner by an arc tangent to both of its straights. */
function roundedPath(points: Ring, bend: number, arcStep: number): PathStation[] {
	const corners = turningPoints(points);
	if (corners.length < 2) return [];
	const directions = corners.slice(1).map((point, i) => point.clone().sub(corners[i]).normalize());
	const inner = corners.slice(1, -1).flatMap((corner, i) => {
		const room =
			BEND_SHARE * Math.min(corner.distanceTo(corners[i]), corner.distanceTo(corners[i + 2]));
		return elbow(corner, [directions[i], directions[i + 1]], [bend, room], arcStep);
	});
	const last = corners.length - 1;
	return [
		{ point: corners[0], direction: directions[0] },
		...inner,
		{ point: corners[last], direction: directions[last - 1] }
	];
}

function elbow(
	corner: Vector3,
	[before, after]: readonly [Vector3, Vector3],
	[bend, room]: readonly [number, number],
	arcStep: number
): PathStation[] {
	const angle = before.angleTo(after);
	const setback = Math.min(bend * Math.tan(angle / 2), room);
	const radius = setback / Math.tan(angle / 2);
	const inward = after.clone().addScaledVector(before, -after.dot(before)).normalize();
	const start = corner.clone().addScaledVector(before, -setback);
	const steps = Math.max(1, Math.ceil(angle / arcStep - 1e-6));
	return Array.from({ length: steps + 1 }, (_, i) => {
		const [sin, cos] = [Math.sin((angle * i) / steps), Math.cos((angle * i) / steps)];
		return {
			point: start
				.clone()
				.addScaledVector(before, radius * sin)
				.addScaledVector(inward, radius * (1 - cos)),
			direction: before.clone().multiplyScalar(cos).addScaledVector(inward, sin).normalize()
		};
	});
}

/** Drops repeated points and points on a straight. */
function turningPoints(points: Ring): Vector3[] {
	const distinct = points.filter((point, i) => i === 0 || point.distanceTo(points[i - 1]) > 1e-4);
	return distinct.filter((point, i) => {
		if (i === 0 || i === distinct.length - 1) return true;
		const before = point.clone().sub(distinct[i - 1]);
		return before.angleTo(distinct[i + 1].clone().sub(point)) > MIN_TURN;
	});
}
