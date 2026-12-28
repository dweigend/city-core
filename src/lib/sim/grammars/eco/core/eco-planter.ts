/** Planted organs that follow the contour of a wall: troughs, bay planters, nests and mounds. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { at, type Point, type Profile, trace } from './eco-curve.ts';
import type { OrganicSurface, Section } from './eco-surface.ts';

/** Continuous U-shaped planter with its soil, in meters. */
export interface TroughSpec {
	/** Ascending wall positions of the cross-sections. */
	readonly columns: readonly number[];
	/** Outer face by wall position. */
	readonly front: Profile;
	readonly back: number;
	/** Lower edge and lip. */
	readonly y0: number;
	readonly y1: number;
	/** Height of the planting, `[0, 1]`. */
	readonly greenery: number;
	readonly role?: MaterialRole;
}

/** Planter of one bay that swells out of the wall and returns into it, in meters. */
export interface HabitatPlanterSpec extends Omit<TroughSpec, 'columns' | 'front'> {
	/** Center and half length along the wall. */
	readonly x: number;
	readonly half: number;
	/** Largest projection at the center. */
	readonly front: number;
	/** Adds a nesting box with an entrance hole below the lip. */
	readonly hasNest?: boolean;
}

const LIP = 0.07;
const SOIL_DROP = 0.08;
/** Rows of planted mounds at LOD 0, 1 and 2. */
const MOUND_ROWS = [5, 3, 2] as const;
/** Cross-sections of a bay planter at LOD 0, 1 and 2. */
const PLANTER_COLUMNS = [8, 4, 2] as const;

/** Builds a planter trough along the contour `front`. */
export function buildIntegralTrough(surface: OrganicSurface, spec: TroughSpec): void {
	const { columns, front, back, y0, y1, greenery, role = MaterialRole.accent } = spec;
	const soil = y1 - Math.min(SOIL_DROP, (y1 - y0) / 2);
	const inner = (x: number) => Math.max(back + 0.01, at(front, x) - LIP);
	const shell = (x: number): Section => {
		const [edge, inside] = [at(front, x), inner(x)];
		const chamfer = Math.min(0.12, (edge - back) * 0.3, (y1 - y0) * 0.3);
		return [
			[back, y0],
			[edge - chamfer, y0],
			[edge, y0 + chamfer],
			[edge, y1],
			[inside, y1],
			[inside, soil],
			[back, soil]
		];
	};
	surface.paint(0.45, 0.2, 0.92);
	surface.sweep(role, columns, shell);
	const rise = (x: number) => (0.08 + greenery * 0.4) * Math.min(1, (inner(x) - back) / 0.4);
	buildMound(surface, columns, (x) => moundSection(surface, [back, inner(x)], soil, rise(x)));
}

/** Builds a planter that tapers into the wall at both ends, optionally with a nesting box. */
export function buildHabitatPlanter(surface: OrganicSurface, spec: HabitatPlanterSpec): void {
	const { x, half, front, back, hasNest = false } = spec;
	// Samples crowd at both ends, where the planter curves back into the wall.
	const columns = trace(PLANTER_COLUMNS[surface.lod], (t) => x - half * Math.cos(Math.PI * t));
	const reach = Math.max(0.05, front - back);
	const contour = (position: number) => {
		const side = Math.min(1, Math.abs((position - x) / half));
		return back + 0.05 + (reach - 0.05) * (1 - side ** 4);
	};
	buildIntegralTrough(surface, { ...spec, columns, front: contour });
	if (hasNest && surface.lod === 0) buildNest(surface, spec);
}

/** Closed bed of soil and moss between two depths; its foot is sunk into the ground below. */
export function moundSection(
	{ lod }: OrganicSurface,
	[back, front]: readonly [number, number],
	y: number,
	rise: number
): Section {
	const [center, half] = [(back + front) / 2, (front - back) / 2];
	return trace(MOUND_ROWS[lod], (t): readonly [number, number] => {
		const angle = Math.PI * t;
		return [center + half * Math.cos(angle), y - 0.02 + rise * Math.sin(angle)];
	});
}

/** Sweeps planted ground, marked as soil for the shader. */
export function buildMound(
	surface: OrganicSurface,
	columns: readonly number[],
	profile: (x: number) => Section
): void {
	surface.paint(0.6, 0.73, 0.94);
	surface.sweep(MaterialRole.accent, columns, profile, true);
}

/** Nesting box under the lip of a planter: a hood anchored in the wall around a dark cavity. */
function buildNest(surface: OrganicSurface, { x, y0, back, front }: HabitatPlanterSpec): void {
	const [half, height] = [0.16, 0.34];
	const outline = (scale: number, z: number) =>
		[
			[-1, -1],
			[1, -1],
			[1, 1],
			[-1, 1],
			[-1, -1]
		].map(([dx, dy]): Point => {
			return [x + dx * half * scale, y0 + 0.05 - height / 2 + (dy * height * scale) / 2, z];
		});
	const face = back + (front - back) * 0.7;
	const point = (z: number) => outline(0, z);
	const stages = [point(back), outline(1, back), outline(1, face), outline(0.5, face)];
	surface.paint(0.35, 0.5, 0.85);
	surface.loft(MaterialRole.timber, stages.slice(0, 2), true);
	surface.loft(MaterialRole.timber, stages.slice(1, 3), true);
	surface.loft(MaterialRole.timber, stages.slice(2, 4), true);
	const cavity = [outline(0.5, face), outline(0.5, back + 0.03), point(back + 0.03)];
	surface.paint(0.2, 0.5, 0.35);
	surface.loft(MaterialRole.door, cavity.slice(0, 2), true);
	surface.loft(MaterialRole.door, cavity.slice(1, 3), true);
}
