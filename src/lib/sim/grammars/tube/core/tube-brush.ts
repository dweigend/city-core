/** Emits closed solids and panels in the metric frame of one wall (A9). */

import type { FacadeLod } from '../../facade/facade-types.ts';
import type { TubePaint } from '../tube-paints.ts';
import { isGlassSurface } from '../tube-surfaces.ts';
import { loftLine, type PipeLine } from './loft-line.ts';
import { bendsBetween, loftNormal, loftPoint, loftStretch } from './loft-map.ts';
import { cutAtHeights } from './profile-cuts.ts';
import type { BoxSpec, Corner, DrawContext, Point, TubeWall } from './tube-types.ts';
import { mitredEnd, toPlan } from './wall-frame.ts';

/** Smallest emitted box edge in meters. */
const MIN_EDGE = 1e-3;

/** Binds one wall to both streams; the surface of each paint selects the stream. */
export class TubeBrush {
	readonly lod: FacadeLod;
	/** Whether collars, brackets and hubs are drawn at all. */
	readonly hasJoints: boolean;

	/**
	 * Binds a wall to the streams of the current part.
	 *
	 * @param isTrueSize - Keeps pipe radii in true meters instead of narrowing them with the profile.
	 */
	constructor(
		readonly context: DrawContext,
		readonly wall: TubeWall,
		private readonly isTrueSize = false
	) {
		this.lod = context.detail.lod;
		this.hasJoints = context.detail.hasJoints;
	}

	/** The same brush in the rigid frame of its wall, without the loft of the profile. */
	get rigid(): TubeBrush {
		const { loft, ...wall } = this.wall;
		return loft ? new TubeBrush(this.context, wall) : this;
	}

	/** Rigid brush that is shifted so that a planned point meets its lofted place. */
	anchored(at: Point): TubeBrush {
		const { loft, scope, ...wall } = this.wall;
		if (!loft) return this;
		const to = loftPoint(this.wall, at);
		const [x, z] = toPlan(this.wall, [to[0] - at[0], to[2] - at[2]]);
		const origin = [x, scope.origin[1], z] as const;
		return new TubeBrush(this.context, { ...wall, scope: { ...scope, origin } });
	}

	/** Rise per planned meter of depth along the normal of the profile; `0` on upright walls. */
	leanAt(at: Point): number {
		return this.wall.loft ? loftNormal(this.wall, at, [0, 0, 1])[1] : 0;
	}

	/** Planned depth in front of the wall that spans `depth` true meters at a height. */
	depthAt(y: number, depth: number): number {
		return depth / loftStretch(this.wall, y);
	}

	/** Height at which the diagonals of a planned field cross on the lofted surface. */
	crossingOf({ x0, x1, y0, y1 }: Omit<BoxSpec, 'z0' | 'z1'>, z: number): number {
		const { wall } = this;
		if (!wall.loft || bendsBetween(wall, y0, y1).length > 0) return (y0 + y1) / 2;
		const widthAt = (y: number) => loftPoint(wall, [x1, y, z])[0] - loftPoint(wall, [x0, y, z])[0];
		const low = widthAt(y0);
		return y0 + ((y1 - y0) * low) / (low + widthAt(y1));
	}

	/** Bends a planned center line with the profile into the frame of `rigid`. */
	loftLine(line: PipeLine): PipeLine {
		const { wall, isTrueSize } = this;
		return loftLine({ wall, isTrueSize, walls: this.context.walls ?? [wall] }, line);
	}

	/** Convex counterclockwise triangle or quad with optional normals and UVs. */
	polygon(paint: TubePaint, corners: readonly Corner[]): void {
		const { opaque, glass } = this.context;
		const { wall } = this;
		const sink = !paint.isDistant && isGlassSurface(paint.surface) ? glass : opaque;
		if (!wall.loft) {
			sink.polygon(wall, paint, corners);
			return;
		}
		for (const part of loftPolygon(wall, corners)) sink.polygon(wall, paint, part);
	}

	/** Flat polygon through 3 or 4 counterclockwise points. */
	face(paint: TubePaint, ...points: readonly Point[]): void {
		this.polygon(
			paint,
			points.map((at) => ({ at }))
		);
	}

	/** Outward rectangle at depth `z`. */
	panel(paint: TubePaint, x0: number, x1: number, y0: number, y1: number, z: number): void {
		if (x1 - x0 < MIN_EDGE || y1 - y0 < MIN_EDGE) return;
		this.face(paint, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
	}

	/** Closed axis-aligned box. */
	box(paint: TubePaint, { x0, x1, y0, y1, z0, z1 }: BoxSpec): void {
		if (Math.min(x1 - x0, y1 - y0, z1 - z0) < MIN_EDGE) return;
		const ring = (z: number): Point[] => [
			[x0, y0, z],
			[x1, y0, z],
			[x1, y1, z],
			[x0, y1, z]
		];
		this.hull(paint, ring(z0), ring(z1));
	}

	/** Closed box beam between two points; `width` is horizontal and `height` stays upright. */
	bar(paint: TubePaint, from: Point, to: Point, width: number, height: number): void {
		const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
		const run = Math.hypot(dx, dz);
		if (run < MIN_EDGE) return;
		const [sx, sz] = [(dz / run) * (width / 2), (-dx / run) * (width / 2)];
		const ring = ([x, y, z]: Point): Point[] => [
			[x + sx, y - height / 2, z + sz],
			[x + sx, y + height / 2, z + sz],
			[x - sx, y + height / 2, z - sz],
			[x - sx, y - height / 2, z - sz]
		];
		this.hull(paint, ring(from), ring(to));
	}

	/** Closed profile along the whole wall, mitred with the neighbors at both corners. */
	rail(paint: TubePaint, { y0, y1, z0, z1 }: Omit<BoxSpec, 'x0' | 'x1'>): void {
		const ring = (side: 'start' | 'end'): Point[] => {
			const [back, front] = [mitredEnd(this.wall, side, z0), mitredEnd(this.wall, side, z1)];
			return [
				[back, y0, z0],
				[back, y1, z0],
				[front, y1, z1],
				[front, y0, z1]
			];
		};
		this.hull(paint, ring('start'), ring('end'));
	}

	/** Closed solid between two rings that run counterclockwise around the direction `from → to`. */
	private hull(paint: TubePaint, from: readonly Point[], to: readonly Point[]): void {
		this.face(paint, ...from.toReversed());
		this.face(paint, ...to);
		from.forEach((point, i) => {
			const next = (i + 1) % from.length;
			this.face(paint, point, from[next], to[next], to[i]);
		});
	}
}

/** Cuts a polygon at the bends of the profile and lofts its parts as triangles and quads. */
function loftPolygon(wall: TubeWall, corners: readonly Corner[]): (readonly Corner[])[] {
	const heights = corners.map(({ at }) => at[1]);
	const bends = bendsBetween(wall, Math.min(...heights), Math.max(...heights));
	return cutAtHeights(corners, bends).flatMap((part) => {
		const [first, ...rest] = part.map(
			({ at, normal, uv = [at[0], at[1]] }): Corner => ({
				at: loftPoint(wall, at),
				normal: normal && loftNormal(wall, at, normal),
				uv
			})
		);
		const pieces: Corner[][] = [];
		for (let i = 0; i + 1 < rest.length; i += 2) pieces.push([first, ...rest.slice(i, i + 3)]);
		return pieces;
	});
}
