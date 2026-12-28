/**
 * Closed organic solids on a mitred wall frame: profile sweeps, ribs, frames, round tubes and bars.
 *
 * Every solid is watertight. Its ends are capped, except where it runs through a wall joint and
 * the neighboring wall continues it with the same section.
 */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import type { MaterialRole } from '../../facade/facade-types.ts';
import {
	at,
	isClosed,
	mergeStraight,
	type Point,
	type Point2,
	type Profile,
	pathNormal,
	tubeRings
} from './eco-curve.ts';
import type { EcoContext, EcoWall } from './eco-layout.ts';
import type { RowRoles } from './eco-loft-grid.ts';
import { MitredSurface } from './eco-mitre.ts';

export type { RowRoles } from './eco-loft-grid.ts';

/** Section polygon across the wall, counterclockwise in the `(z, y)` plane, in meters. */
export type Section = readonly (readonly [z: number, y: number])[];

/** Rectangular cross-section of a rib along its path. */
export interface RibSection {
	/** Half width in the wall plane in meters, by path share. */
	readonly half: Profile;
	/** Depth of the inner and outer face in meters, by path share. */
	readonly back: Profile;
	readonly front: Profile;
}

/** Bar with its extents in meters. */
export interface WallBox {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z0: number;
	readonly z1: number;
}

/** Opaque and glass surface of one wall. */
export interface WallSurfaces {
	readonly opaque: OrganicSurface;
	readonly glass: OrganicSurface;
}

/** Tolerance for sections that start exactly on a wall end, in meters. */
const CONTACT = 1e-6;

/** Mitred wall surface with closed solids. */
export class OrganicSurface extends MitredSurface {
	/**
	 * Sweeps a varying section over the ascending wall positions `columns`. Start the section at its
	 * back foot: bottom outward, front up, top back in. One role per section segment is possible; a
	 * segment without a role stays open. A clockwise section carves a recess instead of a solid.
	 */
	sweep(
		roles: RowRoles,
		columns: readonly number[],
		profile: (x: number) => Section,
		isSmooth = false
	): void {
		const sections = columns.map(profile);
		const count = sections[0].length;
		const rows = Array.from({ length: count + 1 }, (_, r) =>
			sections.map((section, c): Point => {
				const [z, y] = section[r % count];
				return [columns[c], y, z];
			})
		);
		if (isSmooth) this.loft(roles, rows);
		else {
			for (let r = 0; r < count; r++) {
				this.loft(typeof roles === 'number' ? roles : [roles[r]], [rows[r], rows[r + 1]]);
			}
		}
		const last = columns.length - 1;
		const lid = typeof roles === 'number' ? roles : (roles.find((role) => role !== null) ?? null);
		if (lid === null) return;
		if (this.isOpen(columns[0], false)) this.cap(lid, columns[0], sections[0], false);
		if (this.isOpen(columns[last], true)) this.cap(lid, columns[last], sections[last], true);
	}

	/** Straight bar along the wall, mitred at the corners. */
	wallBox(role: MaterialRole, { x0, x1, y0, y1, z0, z1 }: WallBox): void {
		this.quad(role, x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1);
		this.quad(role, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1);
		this.quad(role, x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0);
		this.quad(role, x0, y1, z0, x1, y1, z0, x1, y0, z0, x0, y0, z0);
		if (this.isOpen(x0, false)) {
			this.quad(role, x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0);
		}
		if (this.isOpen(x1, true)) {
			this.quad(role, x1, y1, z0, x1, y1, z1, x1, y0, z1, x1, y0, z0);
		}
	}

	/** Bar that follows a path in the wall plane; a closed path makes a frame with mitred corners. */
	rib(role: MaterialRole, path: readonly Point2[], { half, back, front }: RibSection): void {
		const last = path.length - 1;
		const isLoop = isClosed(path.map(([x, y]): Point => [x, y, 0]));
		const edge = (side: number, depth: Profile) =>
			path.map(([x, y], i): Point => {
				const [nx, ny] = pathNormal(path, i, isLoop);
				const offset = side * at(half, i / last);
				return [x + nx * offset, y + ny * offset, at(depth, i / last)];
			});
		const edges = [edge(-1, back), edge(-1, front), edge(1, front), edge(1, back)];
		edges.forEach((line, i) => {
			this.loft(role, [line, edges[(i + 1) % edges.length]], isLoop);
		});
		if (isLoop) return;
		const [a, b, c, d] = edges;
		this.loft(role, [
			[d[0], a[0]],
			[c[0], b[0]]
		]);
		this.loft(role, [
			[a[last], d[last]],
			[b[last], c[last]]
		]);
	}

	/** Round tube with closed ends along a spatial path; a closed path makes a ring. */
	tube(role: MaterialRole, points: readonly Point[], radius: Profile, sides: number): void {
		const path = typeof radius === 'number' ? mergeStraight(points) : points;
		const rings = tubeRings(path, radius, sides);
		this.loft(role, rings, true);
		if (isClosed(path)) return;
		const last = path.length - 1;
		const lid = (index: number) => rings[index].map(() => path[index]);
		this.loft(role, [lid(0), rings[0]], true);
		this.loft(role, [rings[last], lid(last)], true);
	}

	/** Whether a solid needs a lid at `x`, because no neighboring wall continues it there. */
	private isOpen(x: number, isEnd: boolean): boolean {
		const { joints, width } = this.wall;
		if (isEnd) return !joints.end || Math.abs(x - width) >= CONTACT;
		return !joints.start || Math.abs(x) >= CONTACT;
	}

	/** Closes a section at wall position `x`; its winding decides which side is solid. */
	private cap(role: MaterialRole, x: number, section: Section, isEnd: boolean): void {
		if (section.length < 5 && isConvex(section)) {
			const [a, b, c, d] = isEnd ? section.toReversed() : section;
			const [z3, y3] = d ?? c;
			this.quad(role, x, a[1], a[0], x, b[1], b[0], x, c[1], c[0], x, y3, z3);
			return;
		}
		const contour = section.map(([z, y]) => new Vector2(z, y));
		const isSolid = ShapeUtils.area(contour) > 0;
		for (const corners of ShapeUtils.triangulateShape(contour, [])) {
			const [a, b, c] = corners.map((i) => contour[i]);
			const isTurned = ShapeUtils.area([a, b, c]) > 0 !== isSolid;
			const [first, last] = isTurned !== isEnd ? [c, a] : [a, c];
			this.quad(role, x, first.y, first.x, x, b.y, b.x, x, last.y, last.x);
		}
	}
}

/** Whether a section turns only one way, so that it needs no triangulation. */
function isConvex(section: Section): boolean {
	const count = section.length;
	let isLeft = false;
	let isRight = false;
	for (let i = 0; i < count; i++) {
		const a = section[i];
		const b = section[(i + 1) % count];
		const c = section[(i + 2) % count];
		const turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
		if (turn > 0) isLeft = true;
		if (turn < 0) isRight = true;
	}
	return !(isLeft && isRight);
}

/** Binds both mesh streams of a build to one wall. */
export function wallSurfaces({ opaque, glass, lod }: EcoContext, wall: EcoWall): WallSurfaces {
	return {
		opaque: new OrganicSurface(wall, opaque, lod),
		glass: new OrganicSurface(wall, glass, lod)
	};
}
