/** Validates an orthogonal Brutalist volume and defines the metric charts of its cyclic wall ring. */

import type { Vector2 } from 'three/src/math/Vector2.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import type { Envelope } from '../../envelope/envelope.ts';
import type { Scope } from '../../envelope/envelope-scope.ts';
import type { BrutalistParams } from './brutalist-params.ts';
import type { SurfacePoint } from './brutalist-writer.ts';

/** Rectangular wall chart bounds in meters. */
export interface ChartRect {
	readonly left: number;
	readonly right: number;
	readonly low: number;
	readonly high: number;
}

/** Local chart from one clockwise step of the XZ outline, with inward depth. */
export interface WallFrame {
	readonly key: string;
	readonly origin: Vector3;
	readonly along: Vector3;
	readonly normal: Vector3;
	/** Wall length and conservative interior clearance in meters. */
	readonly width: number;
	readonly clearance: number;
	readonly party: boolean;
	/** Signed right-angle mitres; positive turns bound an outside corner. */
	readonly startTurn: number;
	readonly endTurn: number;
	/** Center at the foundation and radius in meters of a periodic wall chart. */
	readonly circle?: { readonly center: Vector3; readonly radius: number };
}

const ORTHOGONAL_EPSILON = 1e-8;

/** Reads one orthogonal, unprofiled, vertical wall ring or throws RangeError before meshing. */
export function wallFrames(envelope: Envelope): WallFrame[] {
	const { tiers } = envelope.volume;
	const tier = tiers[0];
	if (tiers.length !== 1 || tier.profile || tier.openTop) {
		throw new RangeError('Brutalist volume must have one vertical, unprofiled tier');
	}
	const walls = envelope.roots.filter(({ label }) => label === 'Wall');
	if (walls.length !== tier.ring.length || walls.length < 4) {
		throw new RangeError('Brutalist volume requires a closed orthogonal wall ring');
	}
	return walls.map((wall, i) =>
		frame(wall, walls[(i + walls.length - 1) % walls.length], walls[(i + 1) % walls.length], walls)
	);
}

/** Places a chart point; depth runs into the building. */
export function wallPoint(frame: WallFrame, u: number, y: number, depth = 0, ao = 0): SurfacePoint {
	return { point: chartPoint(frame, u, y, depth, new Vector3()), u, ao };
}

/** Places a point into reusable storage with the supplied or chart-derived normal. */
export function chartPoint(
	frame: WallFrame,
	u: number,
	y: number,
	depth: number,
	point: Vector3,
	normal?: Vector3
): Vector3 {
	if (frame.circle) {
		point
			.copy(normal ?? radialNormal(frame, u, point))
			.multiplyScalar(frame.circle.radius - depth)
			.add(frame.circle.center);
	} else
		point.copy(frame.origin).addScaledVector(frame.along, u).addScaledVector(frame.normal, -depth);
	point.y += y;
	return point;
}

/** Rotates the seam normal to a metric station of a periodic chart. */
export function radialNormal(frame: WallFrame, u: number, into = new Vector3()): Vector3 {
	if (!frame.circle) return into.copy(frame.normal);
	const angle = u === frame.width ? 0 : u / frame.circle.radius;
	return into
		.copy(frame.normal)
		.multiplyScalar(Math.cos(angle))
		.addScaledVector(frame.along, Math.sin(angle));
}

/** Selects party planes that Float32 rounding can move outward. */
export function roundedPartyPlanes(frames: readonly WallFrame[]): WallFrame[] {
	return frames.filter(({ party, normal, origin }) => {
		if (!party) return false;
		if (normal.x !== 0 && normal.z !== 0) return true;
		const coordinate = normal.x === 0 ? origin.z : origin.x;
		return coordinate !== Math.fround(coordinate);
	});
}

/** Writes a party-boundary position on or just inside its authored plane in Float32. */
export function pinPartyPoint(point: Vector3, party: readonly WallFrame[]): Vector3 {
	const x = Math.fround(point.x);
	const z = Math.fround(point.z);
	const scale = Math.max(1, Math.abs(point.x), Math.abs(point.z));
	const tolerance = scale * Number.EPSILON * 32;
	let normalX = 0;
	let normalZ = 0;
	let outside = false;
	for (const { origin, normal, along, width } of party) {
		const dx = point.x - origin.x;
		const dz = point.z - origin.z;
		if (Math.abs(dx * normal.x + dz * normal.z) > tolerance) continue;
		const station = dx * along.x + dz * along.z;
		if (station < -tolerance || station > width + tolerance) continue;
		outside ||= (x - origin.x) * normal.x + (z - origin.z) * normal.z > 0;
		normalX += normal.x;
		normalZ += normal.z;
	}
	if (!outside) return point;
	// One Float32 relative step leaves room for both components to round.
	const inset = scale * 2 ** -23;
	return new Vector3(point.x - normalX * inset, point.y, point.z - normalZ * inset);
}

/** Local facade elevations and the world-space storey grid translated to the foundation. */
export interface FoldBounds {
	readonly height: number;
	readonly head: number;
	readonly base: number;
	readonly floor: number;
	readonly datum: number;
}

/** Fits the transfer and crown start to the authored building and floor grid. */
export function foldBounds(envelope: Envelope, design: BrutalistParams): FoldBounds {
	const { bottomY, topY } = envelope.volume;
	const height = topY - bottomY;
	const floor = envelope.floorHeight;
	const datum = envelope.datum - bottomY;
	const head = Math.max(height * 0.55, height - design.crown);
	const boundary = datum + floor * (1 + Math.floor(-datum / floor));
	const base = Math.min(boundary < floor * 0.35 ? floor : boundary, head * 0.58);
	return { height, head, base, floor, datum };
}

/** Splits a reveal seam at the same floor and mullion stations as its glass. */
export function chartEdgeCuts(
	from: Vector2,
	to: Vector2,
	rows: readonly { at: number }[],
	columns: readonly { at: number }[]
): Vector2[] {
	const edge = [from, ...gridCrossings(from, to, 'y', rows), to];
	return edge.slice(1).flatMap((end, i) => {
		const crossings = gridCrossings(edge[i], end, 'x', columns);
		return i === edge.length - 2 ? crossings : [...crossings, end];
	});
}

function gridCrossings(
	from: Vector2,
	to: Vector2,
	axis: 'x' | 'y',
	lines: readonly { at: number }[]
): Vector2[] {
	const delta = to[axis] - from[axis];
	const result = lines.flatMap(({ at }) => {
		const t = (at - from[axis]) / delta;
		if (!(t > 0 && t < 1)) return [];
		const point = from.clone().lerp(to, t);
		point[axis] = at;
		return [point];
	});
	return delta < 0 ? result.reverse() : result;
}

function frame(wall: Scope, previous: Scope, next: Scope, walls: readonly Scope[]): WallFrame {
	const origin = new Vector3(...wall.origin);
	const along = new Vector3(...wall.u);
	const normal = new Vector3(...wall.w);
	const before = along.dot(new Vector3(...previous.w));
	const after = along.dot(new Vector3(...next.w));
	const nextAlong = along.x * next.u[0] + along.z * next.u[2];
	if (Math.abs(normal.y) > ORTHOGONAL_EPSILON || Math.abs(nextAlong) > ORTHOGONAL_EPSILON) {
		throw new RangeError('Brutalist volume requires vertical walls and right-angle corners');
	}
	const clearance = walls.reduce((nearest, { origin: [x, , z] }) => {
		const depth = (origin.x - x) * normal.x + (origin.z - z) * normal.z;
		return depth > ORTHOGONAL_EPSILON ? Math.min(nearest, depth) : nearest;
	}, Infinity);
	return {
		key: wall.context.wallKey,
		origin,
		along,
		normal,
		width: wall.size[0],
		clearance,
		party: wall.context.edgeRole === 'party',
		startTurn: -Math.sign(before),
		endTurn: Math.sign(after)
	};
}
