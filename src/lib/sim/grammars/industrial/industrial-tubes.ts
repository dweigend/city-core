/** Round sections for turned pipes, stacks and pipe runs with tangent-continuous elbows. */

import { Quaternion } from 'three/src/math/Quaternion.js';
import type { Vector3 } from 'three/src/math/Vector3.js';
import type { IndustrialMeshWriter, Paint, Vertex } from './industrial-mesh.ts';
import { type Line, moved, type Points, sectionAxes, UP } from './industrial-sections.ts';
import { type Range, range } from './industrial-topology.ts';

/** One end of a tube band: vertices, their smooth normals and the travelled length in meters. */
interface TubeEnd {
	readonly points: Points;
	readonly normals: Points;
	readonly travel: number;
}

/** Surface between two matching round sections. A collapsed end closes the tube. */
export type TubeBand = readonly [lower: TubeEnd, upper: TubeEnd];
/** Corners of a turned profile in meters. */
export type TurnedProfile = readonly (readonly [radius: number, rise: number])[];
/** Station of a centerline with its unit direction. */
type PathStation = Readonly<Record<'point' | 'direction', Vector3>>;

/** Elbow centerline radius as a multiple of the pipe radius. */
const BEND_RATIO = 2.2;
/** Share of a straight that one elbow may consume, leaving room for the elbow at its far end. */
const BEND_SHARE = 0.46;
/** Turns below this angle in radians are straight. */
const MIN_TURN = 1e-3;

/** Turns a profile around an axis; every profile edge stays crisp and shades smoothly around. */
export function turnedBands(line: Line, profile: TurnedProfile, sides: number): TubeBand[] {
	const axis = line[1].clone().sub(line[0]).normalize();
	const spokes = radialSpokes(axis, sides);
	// A cone tip has one normal per facet, taken at the facet's middle.
	const middles = radialSpokes(axis, sides, -0.5);
	return profile.slice(1).map((upper, i) => {
		const [run, rise] = [upper[0] - profile[i][0], upper[1] - profile[i][1]];
		const slope = (spoke: Vector3) =>
			spoke.clone().multiplyScalar(rise).addScaledVector(axis, -run).normalize();
		const end = ([radius, height]: Range, travel: number): TubeEnd => ({
			points: spokes.map((spoke) => moved(line[0], axis, height).addScaledVector(spoke, radius)),
			normals: (radius > 0 ? spokes : middles).map(slope),
			travel
		});
		return [end(profile[i], 0), end(upper, Math.hypot(run, rise))];
	});
}

/** Sweeps a circle along a polyline whose corners are rounded to tangent arcs, with flat ends. */
export function runBands(points: Points, radius: number, sides: number, arc: number): TubeBand[] {
	const path = roundedPath(points, radius * BEND_RATIO, arc);
	if (path.length < 2) return [];
	let normals = radialSpokes(path[0].direction, sides);
	let travel = 0;
	const rings = path.map(({ point, direction }, i): TubeEnd => {
		if (i > 0) {
			const twist = new Quaternion().setFromUnitVectors(path[i - 1].direction, direction);
			normals = normals.map((spoke) => spoke.clone().applyQuaternion(twist));
			travel += point.distanceTo(path[i - 1].point);
		}
		return { points: normals.map((spoke) => moved(point, spoke, radius)), normals, travel };
	});
	const last = path.length - 1;
	const foot = capBand(rings[0].points, path[0].point, path[0].direction.clone().negate());
	const tip = capBand(rings[last].points, path[last].point, path[last].direction);
	return [foot, ...rings.slice(1).map((ring, i): TubeBand => [rings[i], ring]), tip];
}

/** Writes one tube band with smooth normals around the axis. */
export function emitTube(mesh: IndustrialMeshWriter, band: TubeBand, paint: Paint): void {
	const { length } = band[0].points;
	for (const i of range(length)) {
		const next = (i + 1) % length;
		const width = Math.max(...band.map(({ points }) => points[i].distanceTo(points[next])));
		const vertex = ({ points, normals, travel }: TubeEnd, corner: number, u: number): Vertex => ({
			position: points[corner].toArray(),
			normal: normals[corner].toArray(),
			uv: [u * width, travel]
		});
		const [[a, b], [d, c]] = band.map((end) => [vertex(end, i, i), vertex(end, next, i + 1)]);
		const outward = band[0].normals[i].clone().add(band[1].normals[next]);
		mesh.quad([a, b, c, d], outward.toArray(), paint);
	}
}

/** Unit directions around an axis, optionally shifted by a share of one segment. */
function radialSpokes(axis: Vector3, sides: number, shift = 0): Points {
	const [across, cross] = sectionAxes(axis, UP);
	return range(sides).map((i) => {
		const angle = ((i + shift) * Math.PI * 2) / sides;
		return across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(cross, Math.sin(angle));
	});
}

function capBand(points: Points, center: Vector3, outward: Vector3): TubeBand {
	const normals = points.map(() => outward);
	const tip = { points: points.map(() => center), normals, travel: points[0].distanceTo(center) };
	return [{ points, normals, travel: 0 }, tip];
}

/** Replaces every corner by an arc tangent to both of its straights. */
function roundedPath(points: Points, bend: number, arcStep: number): PathStation[] {
	const corners = turningPoints(points);
	const last = corners.length - 1;
	if (last < 1) return [];
	const straights = corners.slice(1).map((point, i) => point.clone().sub(corners[i]));
	const directions = straights.map((straight) => straight.clone().normalize());
	const inner = corners.slice(1, -1).flatMap((corner, i) => {
		const room = BEND_SHARE * Math.min(straights[i].length(), straights[i + 1].length());
		return elbow(corner, [directions[i], directions[i + 1]], [bend, room], arcStep);
	});
	const tip = { point: corners[last], direction: directions[last - 1] };
	return [{ point: corners[0], direction: directions[0] }, ...inner, tip];
}

function elbow(corner: Vector3, [before, after]: Line, [bend, room]: Range, arcStep: number) {
	const angle = before.angleTo(after);
	const setback = Math.min(bend * Math.tan(angle / 2), room);
	const radius = setback / Math.tan(angle / 2);
	const inward = moved(after, before, -after.dot(before)).normalize();
	const start = moved(corner, before, -setback);
	const steps = Math.max(1, Math.ceil(angle / arcStep - 1e-6));
	return range(steps + 1).map((i): PathStation => {
		const [sin, cos] = [Math.sin((angle * i) / steps), Math.cos((angle * i) / steps)];
		const point = moved(start, before, radius * sin).addScaledVector(inward, radius * (1 - cos));
		const direction = before.clone().multiplyScalar(cos).addScaledVector(inward, sin).normalize();
		return { point, direction };
	});
}

function turningPoints(points: Points): Points {
	const distinct = points.filter((point, i) => i === 0 || point.distanceTo(points[i - 1]) > 1e-4);
	return distinct.filter((point, i) => {
		if (i === 0 || i === distinct.length - 1) return true;
		const before = point.clone().sub(distinct[i - 1]);
		return before.angleTo(distinct[i + 1].clone().sub(point)) > MIN_TURN;
	});
}
