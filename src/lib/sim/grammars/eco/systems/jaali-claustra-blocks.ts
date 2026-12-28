/** Breeze-block screen: stacked courses whose blocks turn step by step from closed to open. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point } from '../core/eco-curve.ts';
import { clamp } from '../core/eco-layout.ts';
import type { WallField } from '../core/eco-opening.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';

/** Field of turned blocks between piers and bands, in meters. */
export interface BlockField extends WallField {
	/** Deepest plane that a turned block may reach, and the front of the screen. */
	readonly z0: number;
	readonly z1: number;
	/** Turn of a block in radians by the position in the field, `u` and `v` in `[0, 1]`. */
	readonly turn: (u: number, v: number) => number;
	/** Triangles available for the screen. */
	readonly room: number;
}

/** Upright block on a bed, in meters and radians. */
interface Block {
	readonly x: number;
	readonly y0: number;
	readonly y1: number;
	readonly z: number;
	readonly half: number;
	readonly angle: number;
}

/** `matMeta.z` of terracotta masonry. */
const TERRACOTTA = 0.5;
/** Width of a block over its module, and its thickness over its width. */
const FILL = 0.94;
const SLENDERNESS = 0.3;
/** Target height of a course over the width of a module. */
const COURSE_RATIO = 0.8;
/** Thickness of the beds that carry the courses. */
const BED = 0.07;
/** Depth of a fully turned block over its width. */
const DEPTH = 1.03;
const FACES = 4;
const FACE_TRIANGLES = 2;
const BLOCK_TRIANGLES = FACES * FACE_TRIANGLES;

/** Builds courses of turned blocks between continuous beds. */
export function buildBlocks(surface: OrganicSurface, field: BlockField): void {
	const { x0, x1, y0, y1, z1, turn } = field;
	const { columns, rows } = planCourses(field);
	const [module, course] = [(x1 - x0) / columns, (y1 - y0) / rows];
	const z0 = z1 - module * FILL * DEPTH;
	for (let row = 0; row < rows; row++) {
		const floor = y0 + row * course;
		if (row > 0) buildBed(surface, { ...field, z0 }, floor);
		for (let i = 0; i < columns; i++) {
			const angle = turn((i + 0.5) / columns, (row + 0.5) / rows);
			buildBlock(surface, {
				x: x0 + (i + 0.5) * module,
				y0: row > 0 ? floor + BED / 2 : floor,
				y1: row + 1 < rows ? floor + course - BED / 2 : y1,
				z: (z0 + z1) / 2,
				half: (module * FILL) / 2,
				angle
			});
		}
	}
}

/** Grid that fills the room; blocks stay narrow enough to turn within the depth of the wall. */
function planCourses({ x0, x1, y0, y1, z0, z1, room }: BlockField): {
	readonly columns: number;
	readonly rows: number;
} {
	const [width, height] = [x1 - x0, y1 - y0];
	const count = Math.max(4, room / BLOCK_TRIANGLES);
	const fewest = Math.ceil((width * FILL * DEPTH) / (z1 - z0));
	const ideal = Math.round(Math.sqrt((count * width * COURSE_RATIO) / height));
	const columns = clamp(ideal, Math.max(3, fewest), 12);
	// A bed costs as much as a block.
	return { columns, rows: Math.max(1, Math.floor((count + 1) / (columns + 1))) };
}

/** Bed from pier to pier, which cover its ends. */
function buildBed(surface: OrganicSurface, { x0, x1, z0, z1 }: BlockField, y: number): void {
	const [low, high] = [y - BED / 2, y + BED / 2];
	const line = (py: number, z: number): Point[] => [
		[x0, py, z],
		[x1, py, z]
	];
	surface.paint(0.3, TERRACOTTA, 0.9);
	const [back, front] = [line(low, z0), line(low, z1)];
	const [crest, heel] = [line(high, z1), line(high, z0)];
	surface.loft(MaterialRole.accent, [back, front, crest, heel, back]);
}

/** Four faces of a block; the beds cover its top and bottom. */
function buildBlock(surface: OrganicSurface, { x, y0, y1, z, half, angle }: Block): void {
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const rise = half * SLENDERNESS;
	const corner = (a: number, b: number, y: number): Point => [
		x + a * cos + b * sin,
		y,
		z - a * sin + b * cos
	];
	const ring = (y: number) => [
		corner(-half, rise, y),
		corner(half, rise, y),
		corner(half, -rise, y),
		corner(-half, -rise, y),
		corner(-half, rise, y)
	];
	surface.paint(0.4 + 0.3 * Math.sin(x * 7 + y0 * 5) ** 2, TERRACOTTA, 0.95);
	surface.loft(MaterialRole.accent, [ring(y0), ring(y1)], true);
}
