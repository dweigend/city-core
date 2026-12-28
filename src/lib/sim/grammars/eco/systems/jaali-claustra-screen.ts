/** Porous masonry screens: hit-and-miss brick bond and diagonal claustra lattice. */

import { MaterialRole } from '../../facade/facade-types.ts';
import type { Point, Point2 } from '../core/eco-curve.ts';
import { clamp } from '../core/eco-layout.ts';
import { buildMember } from '../core/eco-member.ts';
import type { WallField } from '../core/eco-opening.ts';
import type { OrganicSurface } from '../core/eco-surface.ts';
import { type Oculus, outsideOculus } from './jaali-claustra-oculus.ts';

/** Screen between piers and bands. */
export interface ScreenField extends WallField {
	/** Inner and outer face in meters. */
	readonly z0: number;
	readonly z1: number;
	/** Open share by wall position. */
	readonly porosity: (point: Point2) => number;
	/** Triangles available for the screen. */
	readonly room: number;
	/** Round opening that interrupts the lattice. */
	readonly oculus?: Oculus;
}

/** Bar of a lattice in the wall plane. */
interface Bar {
	readonly ends: readonly [Point2, Point2];
	/** `1` for the outer family of bars and `-1` for the inner one. */
	readonly side: number;
	readonly radius: number;
}

/** `matMeta.z` of terracotta masonry. */
const TERRACOTTA = 0.5;
/** Length of one brick module over its course height. */
const MODULE_RATIO = 3;
/** Largest gap share that still leaves every brick bearing on two bricks below. */
const MAX_GAP = 0.42;
/** Setback of every other course in meters. */
const COURSE_RELIEF = 0.05;
const BRICK_TRIANGLES = 12;
const BAR_TRIANGLES = 8;

/** Builds staggered courses whose bricks shorten where the screen opens. */
export function buildBond(surface: OrganicSurface, field: ScreenField): void {
	const { x0, x1, y0, y1, z0, z1, porosity, room } = field;
	const [width, height] = [x1 - x0, y1 - y0];
	const bricks = Math.max(6, room / BRICK_TRIANGLES);
	const target = Math.sqrt((width * height) / (MODULE_RATIO * bricks));
	const courses = Math.max(3, Math.round(height / target));
	const modules = clamp(Math.floor(bricks / courses - 0.25), 1, 12);
	const [course, module] = [height / courses, width / modules];
	for (let row = 0; row < courses; row++) {
		const isShifted = row % 2 === 1;
		const y = y0 + row * course;
		surface.paint(isShifted ? 0.35 : 0.62, TERRACOTTA, 0.92);
		for (let i = 0; i < modules + (isShifted ? 1 : 0); i++) {
			const center = x0 + (i + (isShifted ? 0 : 0.5)) * module;
			const gap = Math.min(MAX_GAP, porosity([center, y + course / 2]));
			const half = (module * (1 - gap)) / 2;
			surface.wallBox(MaterialRole.accent, {
				x0: Math.max(x0, center - half),
				x1: Math.min(x1, center + half),
				y0: y,
				y1: y + course,
				z0,
				z1: z1 - (isShifted ? COURSE_RELIEF : 0)
			});
		}
	}
}

/**
 * Builds two families of crossing bars; every bar runs from edge to edge of its field or ends in
 * the ring of the oculus.
 */
export function buildClaustra(surface: OrganicSurface, field: ScreenField): void {
	const { z0, z1, room, oculus } = field;
	let count = Math.max(5, Math.floor(room / BAR_TRIANGLES / 2) + 1);
	let bars = planBars(field, count);
	// The oculus splits some bars, so a few less have to pay for their second parts.
	while (oculus && count > 5 && bars.length * BAR_TRIANGLES > room) {
		count--;
		bars = planBars(field, count);
	}
	const depth = (z0 + z1) / 2;
	for (const { ends, side, radius } of bars) {
		surface.paint(side > 0 ? 0.62 : 0.4, TERRACOTTA, 0.92);
		const path = ends.map(([x, y]): Point => [x, y, depth + side * COURSE_RELIEF]);
		buildMember(surface, { path, radius, sides: 3, role: MaterialRole.accent });
	}
}

/** Lays out about `count` bars per family. */
function planBars(field: ScreenField, count: number): Bar[] {
	const { x0, x1, y0, y1, porosity, oculus } = field;
	const [width, height] = [x1 - x0, y1 - y0];
	const rows = clamp(Math.round((count * height) / (width + height)), 2, 14);
	const columns = Math.max(2, count - rows);
	const [stepX, stepY] = [width / columns, height / rows];
	const spacing = (stepX * stepY) / Math.hypot(stepX, stepY);
	const lines = Array.from({ length: columns + rows - 1 }, (_, i) => i + 1);
	return [1, -1].flatMap((side) =>
		lines.flatMap((i): Bar[] => {
			const ends = crossField(field, [stepX, stepY], i, side);
			const [[xa, ya], [xb, yb]] = ends;
			const open = porosity([(xa + xb) / 2, (ya + yb) / 2]);
			// Two bar families of this width leave exactly the open share between them.
			const radius = (spacing * (1 - Math.sqrt(open))) / Math.sqrt(3);
			const parts = oculus ? outsideOculus(ends, oculus, radius) : [ends];
			return parts.map((part) => ({ ends: part, side, radius }));
		})
	);
}

/** Builds a closed panel with dark staggered fields for the openings, the coarse form at LOD 1. */
export function buildFlatScreen(
	surface: OrganicSurface,
	field: ScreenField,
	isBond: boolean
): void {
	const { x0, x1, y0, y1, z1, porosity, room } = field;
	const [width, height] = [x1 - x0, y1 - y0];
	surface.paint(0.5, TERRACOTTA, 0.9);
	surface.panel(MaterialRole.accent, x0, x1, y0, y1, z1);
	const count = clamp(Math.floor(room / 2) - 1, 5, 40);
	const rows = clamp(Math.round(Math.sqrt((count * height * (isBond ? 1.6 : 1)) / width)), 2, 8);
	const columns = Math.max(1, Math.round(count / rows));
	const [stepX, stepY] = [width / (columns + 0.5), height / rows];
	surface.paint(0.5, 0.1, 0.35);
	for (let row = 0; row < rows; row++) {
		for (let i = 0; i < columns; i++) {
			const x = x0 + (i + (row % 2 === 0 ? 0.5 : 1)) * stepX;
			const y = y0 + (row + 0.5) * stepY;
			const open = Math.sqrt(porosity([x, y]));
			const [half, rise] = [(stepX * open) / 2, (stepY * (isBond ? 0.8 : open)) / 2];
			buildDarkField(
				surface,
				[x, y, z1 + 0.01],
				isBond ? [half, rise] : [half * 1.3, rise * 1.3],
				isBond
			);
		}
	}
}

/** Dark rectangle or rhombus just in front of a panel. */
function buildDarkField(
	surface: OrganicSurface,
	[x, y, z]: Point,
	[half, rise]: Point2,
	isBond: boolean
): void {
	const role = MaterialRole.spandrel;
	if (isBond) surface.panel(role, x - half, x + half, y - rise, y + rise, z);
	else surface.quad(role, x, y - rise, z, x + half, y, z, x, y + rise, z, x - half, y, z);
}

/** Ends of diagonal `i` where it meets the edges of its field. */
function crossField(
	{ x0, x1, y0, y1 }: WallField,
	[stepX, stepY]: Point2,
	i: number,
	side: number
): readonly [Point2, Point2] {
	const rise = stepY / stepX;
	// The falling diagonal starts at the lower edge or, beyond the last column, at the right edge.
	const start = i * stepX;
	const [width, height] = [x1 - x0, y1 - y0];
	const from: Point2 = start <= width ? [start, 0] : [width, (start - width) * rise];
	const to: Point2 = start * rise <= height ? [0, start * rise] : [start - height / rise, height];
	const place = ([x, y]: Point2): Point2 => [side > 0 ? x0 + x : x1 - x, y0 + y];
	return [place(from), place(to)];
}
