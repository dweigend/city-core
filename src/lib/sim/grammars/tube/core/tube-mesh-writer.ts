/** Indexed triangle stream for wall-local polygons with smooth normals and party-plane clamping. */

import type { Vec2, Vec3 } from '../../../ports.ts';
import { MaterialRole } from '../../facade/facade-types.ts';
import { FacadeStream } from '../../facade/mesh-writer.ts';
import type { TubePaint } from '../tube-paints.ts';
import { roleOf } from '../tube-surfaces.ts';
import type { Corner, Point, TubeSink, TubeWall } from './tube-types.ts';
import { cross, dot, minus } from './vector-math.ts';

/** Twice the smallest emitted triangle area in square meters. */
const MIN_CROSS = 1e-7;
/** Smallest cosine between both halves of a quad that share vertices. */
const MIN_FOLD = 0.95;
/** Smallest cosine between a smooth and the flat normal. */
const MIN_FACING = 0.5;
/** Rounds of projection, so that points settle behind two oblique party planes. */
const CLAMP_ROUNDS = 8;

/** Writes convex polygons of one material pass; solids stay closed when party planes flatten them. */
export class TubeMeshWriter extends FacadeStream implements TubeSink {
	/** Reserves an initial number of vertices; the buffers double on demand. */
	constructor(capacity = 8192) {
		super();
		this.grow(capacity);
	}

	/** Emits a counterclockwise triangle or quad in the frame of `wall`. */
	polygon(wall: TubeWall, paint: TubePaint, corners: readonly Corner[]): void {
		if (corners.length === 3) {
			this.facet(wall, paint, corners);
			return;
		}
		const world = corners.map(({ at }) => toWorld(wall, at));
		const first = flatNormal(world[0], world[1], world[2]);
		const second = flatNormal(world[0], world[2], world[3]);
		if (!first || !second || dot(first, second) <= MIN_FOLD) {
			const [a, b, c, d] = corners;
			this.facet(wall, paint, [a, b, c]);
			this.facet(wall, paint, [a, c, d]);
			return;
		}
		const start = this.vertexCount;
		corners.forEach((corner, i) => {
			this.vertex(wall, paint, corner, world[i], i === 3 ? second : first);
		});
		this.connect(start, start + 1, start + 2);
		this.connect(start, start + 2, start + 3);
	}

	private facet(wall: TubeWall, paint: TubePaint, corners: readonly Corner[]): void {
		const world = corners.map(({ at }) => toWorld(wall, at));
		const normal = flatNormal(world[0], world[1], world[2]);
		if (!normal) return;
		const start = this.vertexCount;
		corners.forEach((corner, i) => {
			this.vertex(wall, paint, corner, world[i], normal);
		});
		this.connect(start, start + 1, start + 2);
	}

	private vertex(
		wall: TubeWall,
		{ surface, color, shade = 1, isDistant = false }: TubePaint,
		{ at, normal, uv = [at[0], at[1]] }: Corner,
		world: Vec3,
		flat: Vec3
	): void {
		if ((this.vertexCount + 1) * 3 > this.positions.length) this.grow(this.uvs.length);
		const smooth = normal && rotate(wall, normal);
		const isSmooth = smooth && dot(smooth, flat) > MIN_FACING;
		const role = isDistant ? MaterialRole.distant : roleOf(surface);
		const index = this.vertexCount++;
		this.positions.set(world, index * 3);
		this.normals.set(isSmooth ? smooth : flat, index * 3);
		this.uvs.set(uv, index * 2);
		this.matMeta.set([role, surface, color, shade], index * 4);
	}

	private connect(a: number, b: number, c: number): void {
		this.indices.set([a, b, c], this.indexCount);
		this.indexCount += 3;
	}
}

/** Rotates a wall-local direction into world space. */
function rotate({ scope: { u, w } }: TubeWall, [x, y, z]: Point): Vec3 {
	return [u[0] * x + w[0] * z, y, u[2] * x + w[2] * z];
}

/** World point as the GPU stores it, kept above the tier floor and behind all party planes. */
function toWorld(wall: TubeWall, at: Point): Vec3 {
	const { origin } = wall.scope;
	const [dx, , dz] = rotate(wall, at);
	const y = Math.max(0, at[1]) + origin[1];
	let point: Vec2 = [dx + origin[0], dz + origin[2]];
	for (let round = 0; round < CLAMP_ROUNDS; round++) {
		const next = behindPlanes(wall, point);
		if (next === point) break;
		point = next;
	}
	return [Math.fround(point[0]), Math.fround(y), Math.fround(point[1])];
}

/** Projects a point back onto every party plane it crosses; returns the same point if none. */
function behindPlanes({ partyPlanes }: TubeWall, point: Vec2): Vec2 {
	return partyPlanes.reduce((at, plane) => {
		const beyond = plane.x * at[0] + plane.z * at[1] - plane.offset;
		return beyond > 0 ? [at[0] - plane.x * beyond, at[1] - plane.z * beyond] : at;
	}, point);
}

/** Unit normal of a triangle; `undefined` for a degenerate one. */
function flatNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 | undefined {
	const normal = cross(minus(b, a), minus(c, a));
	const length = Math.hypot(...normal);
	if (length < MIN_CROSS) return undefined;
	return [normal[0] / length, normal[1] / length, normal[2] / length];
}
