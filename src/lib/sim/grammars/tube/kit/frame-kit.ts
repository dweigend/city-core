/** Exoskeleton steel: tapered tubular columns, floor beams, X-braces and grate decks. */

import type { TubeBrush } from '../core/tube-brush.ts';
import type { Point } from '../core/tube-types.ts';
import { PAINT, type TubePaint } from '../tube-paints.ts';
import { collar } from './duct-kit.ts';
import { pipe } from './pipe.ts';

/** Upright tubular column with one radius per level. */
export interface Column {
	readonly x: number;
	readonly z: number;
	/** Rising heights at which the radius changes. */
	readonly levels: readonly number[];
	readonly radii: readonly number[];
	readonly paint: TubePaint;
	/** Heights of pin hubs. */
	readonly hubs: readonly number[];
}

/** Rectangular field between two columns and two levels. */
export interface BraceField {
	readonly x0: number;
	readonly x1: number;
	readonly y0: number;
	readonly y1: number;
	readonly z: number;
	readonly radius: number;
	readonly paint: TubePaint;
}

/** Walkway in front of a part of a wall. */
export interface Deck {
	readonly x0: number;
	readonly x1: number;
	/** Upper face of the deck. */
	readonly y: number;
	/** Outer edge in front of the wall. */
	readonly z1: number;
	readonly paint: TubePaint;
}

/** Braces use fewer sides than ducts because they are thin and numerous. */
export const BRACE_SIDES = Object.freeze([5, 4, 3] as const);
export const HUB_SIDES = Object.freeze([8, 6, 3] as const);
const RAILING = 1.05;
/** Distance between railing posts in meters. */
const RAILING_POSTS = 2.6;

/** Column with a base plate and pin hubs; far away, it keeps only its foot and head radius. */
export function tubularColumn(brush: TubeBrush, column: Column): void {
	const { x, z, paint, hubs } = column;
	const last = column.levels.length - 1;
	const isKept = (_: number, i: number) => brush.lod === 0 || i === 0 || i === last;
	const levels = column.levels.filter(isKept);
	const radii = column.radii.filter(isKept);
	const path = levels.map((y): Point => [x, y, z]);
	pipe(brush, path, { paint, radius: radii, hasCaps: brush.lod < 2 });
	if (!brush.hasJoints) return;
	const [y0, foot] = [levels[0], radii[0] * 1.8];
	const plate = { x0: x - foot, x1: x + foot, y0, y1: y0 + 0.06, z0: z - foot, z1: z + foot };
	brush.box(PAINT.hardware, plate);
	for (const y of hubs) collar(brush, [x, y, z], [0, 1, 0], radii[0] * 1.15, paint);
}

/** Horizontal tubular beam at height `y`. */
export function floorBeam(
	brush: TubeBrush,
	{ x0, x1, y, z, radius, paint }: Omit<BraceField, 'y0' | 'y1'> & { readonly y: number }
): void {
	const path: Point[] = [
		[x0, y, z],
		[x1, y, z]
	];
	pipe(brush, path, { paint, radius, sides: BRACE_SIDES[brush.lod] });
}

/** Grate deck with a railing at its outer edge. */
export function deck(brush: TubeBrush, { x0, x1, y, z1, paint }: Deck): void {
	brush.box(PAINT.grate, { x0, x1, y0: y - 0.08, y1: y, z0: 0, z1 });
	if (brush.lod === 2) return;
	const z = z1 - 0.04;
	brush.bar(paint, [x0, y + RAILING, z], [x1, y + RAILING, z], 0.05, 0.05);
	if (brush.lod > 0) return;
	brush.bar(paint, [x0, y + RAILING / 2, z], [x1, y + RAILING / 2, z], 0.03, 0.03);
	const count = Math.max(1, Math.round((x1 - x0) / RAILING_POSTS));
	for (let i = 0; i <= count; i++) {
		const x = x0 + ((x1 - x0 - 0.04) * i) / count;
		brush.box(paint, { x0: x, x1: x + 0.04, y0: y, y1: y + RAILING, z0: z - 0.02, z1: z + 0.02 });
	}
}

/** Two crossing tubes in one field, joined by a pin hub. */
export function bayBrace(brush: TubeBrush, field: BraceField): void {
	const { x0, x1, y0, y1, z, radius, paint } = field;
	const style = { paint, radius, sides: BRACE_SIDES[brush.lod], hasCaps: false };
	const diagonal = (from: number, to: number): Point[] => [
		[from, y0, z],
		[to, y1, z]
	];
	pipe(brush, diagonal(x0, x1), style);
	pipe(brush, diagonal(x1, x0), style);
	if (!brush.hasJoints) return;
	const center: Point = [(x0 + x1) / 2, brush.crossingOf(field, z), z];
	pinHub(brush, center, radius, paint);
}

/** Round gusset plate parallel to the wall around the crossing of two braces. */
function pinHub(brush: TubeBrush, [x, y, z]: Point, braceRadius: number, paint: TubePaint): void {
	const half = braceRadius * 1.2;
	const rise = brush.leanAt([x, y, z]) * half;
	const path: Point[] = [
		[x, y - rise, z - half],
		[x, y + rise, z + half]
	];
	pipe(brush, path, { paint, radius: braceRadius * 2.2, sides: HUB_SIDES[brush.lod] });
}
