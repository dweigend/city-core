/** Straight and bent timber members, decks and planter boxes with few triangles. */

import { MaterialRole } from '../../facade/facade-types.ts';
import { at, type Point, type Profile, tubeRings } from './eco-curve.ts';
import { buildIntegralTrough, type TroughSpec } from './eco-organs.ts';
import type { OrganicSurface } from './eco-surface.ts';

/** Slab that grows out of the thermal wall over the full wall length, in meters. */
export interface DeckSpec {
	readonly y0: number;
	readonly y1: number;
	/** Plane of the thermal wall that covers the inner end. */
	readonly back: number;
	readonly front: number;
	readonly role?: MaterialRole;
}

/** Prismatic member along a path in meters. */
export interface MemberSpec {
	readonly path: readonly Point[];
	/** Circumradius by path share. */
	readonly radius: Profile;
	/** Three sides show a flat face to the front. */
	readonly sides: number;
	readonly role?: MaterialRole;
}

export type PlanterDetail = 'trough' | 'box' | 'bed';

/** Upright box between floor and ceiling, in meters. */
export interface PierSpec {
	readonly x: number;
	readonly half: number;
	readonly y: readonly [bottom: number, top: number];
	readonly z: readonly [back: number, front: number];
	readonly role: MaterialRole;
}

/** Height of the soil bed above a simple planter box. */
const BED = 0.14;

/** Builds a member with plane ends, which need fewer triangles than the caps of a round tube. */
export function buildMember(surface: OrganicSurface, spec: MemberSpec): void {
	const { path, radius, sides, role = MaterialRole.timber } = spec;
	const rings = tubeRings(path, radius, sides);
	surface.loft(role, rings, true);
	buildFacet(surface, role, rings[0].slice(1).reverse());
	buildFacet(surface, role, rings[rings.length - 1].slice(1));
}

/** Builds a straight pier; the wall covers its open back, the ceiling its open top. */
export function buildPier(surface: OrganicSurface, { x, half, y, z, role }: PierSpec): void {
	surface.sweep([role, role, null, role], [x - half, x + half], () => [
		[z[0], y[0]],
		[z[1], y[0]],
		[z[1], y[1]],
		[z[0], y[1]]
	]);
}

/** Builds a slab with its fascia and soffit; its inner end lies on the thermal wall. */
export function buildDeck(surface: OrganicSurface, spec: DeckSpec): void {
	const { y0, y1, back, front, role = MaterialRole.trim } = spec;
	surface.paint(0.5, 0.1, 0.92);
	surface.sweep([role, role, role, null], [0, surface.wall.width], () => [
		[back, y0],
		[front, y0],
		[front, y1],
		[back, y1]
	]);
}

/**
 * Builds a bay planter as a molded trough, as a box with a raised bed, or as the planted bed alone.
 */
export function buildPlanterBox(
	surface: OrganicSurface,
	spec: TroughSpec,
	detail: PlanterDetail
): void {
	if (detail === 'trough') {
		buildIntegralTrough(surface, spec);
		return;
	}
	const { columns, front, back, y0, y1, greenery, role = MaterialRole.accent } = spec;
	const face = at(front, columns[0]);
	const isBoxed = detail === 'box';
	if (isBoxed) {
		const extent = { x0: columns[0], x1: columns[columns.length - 1], y0, y1 };
		surface.paint(0.45, 0.2, 0.92);
		surface.wallBox(role, { ...extent, z0: back, z1: face });
	}
	const [foot, crest] = [isBoxed ? y1 - 0.01 : y0, y1 + BED + 0.25 * greenery];
	surface.paint(0.6, 0.73, 0.94);
	// A box covers the foot of the bed.
	const green = MaterialRole.accent;
	if (surface.lod > 0) {
		// Far away, a bed that slopes toward the street replaces the box.
		surface.sweep(green, columns, () => [
			[back, foot],
			[face, foot],
			[back, crest]
		]);
		return;
	}
	surface.sweep([isBoxed ? null : green, green, green, green], columns, () => [
		[back, foot],
		[face - 0.05, foot],
		[face - 0.08, crest],
		[back, crest]
	]);
}

/** Builds a plane convex face from its counterclockwise corners. */
export function buildFacet(
	surface: OrganicSurface,
	role: MaterialRole,
	corners: readonly Point[]
): void {
	const [origin] = corners;
	for (let i = 1; i + 1 < corners.length; i += 2) {
		const third = corners[i + 1];
		surface.quad(role, ...origin, ...corners[i], ...third, ...(corners[i + 2] ?? third));
	}
}
