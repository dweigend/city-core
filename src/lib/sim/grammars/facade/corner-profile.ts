/** Corner-mitred 2D profile sweeps: courses meet neighboring walls on the shared corner bisector. */

import type { Scope } from '../../envelope/envelope-scope.ts';
import { mitreOffset } from '../../envelope/ring-mitre.ts';
import type { Vec2, Vec3 } from '../../ports.ts';
import type { MaterialRole } from './facade-types.ts';
import type { Surface } from './surface-frame.ts';

/** Wall length and the local `(x, z)` shift per meter of profile depth at either corner. */
export interface CornerCuts {
	/** Wall length along x in meters. */
	readonly width: number;
	/** Start-corner shift per meter of depth, or `null` for a free end. */
	readonly start: Vec2 | null;
	/** End-corner shift per meter of depth, or `null` for a free end. */
	readonly end: Vec2 | null;
}

/**
 * Returns the local `(x, z)` shift per meter of outward offset at one corner of `scope`, taken
 * from the world-space bisector so both walls meeting there cut identically.
 *
 * @param scope - Root wall scope.
 * @param roots - Sibling root walls sharing the profile.
 * @param side - `0` for the start corner, `1` for the end corner.
 * @returns The shift, or `null` when no neighbor wall continues the corner.
 */
export function cornerCut(scope: Scope, roots: readonly Scope[], side: 0 | 1): Vec2 | null {
	const ring = scope.profile[0].ring;
	const corner = (scope.context.edgeIndex + side) % ring.length;
	const neighbor = (corner + side - 1 + ring.length) % ring.length;
	const joined = roots.some(
		(root) => root.profile === scope.profile && root.context.edgeIndex === neighbor
	);
	if (!joined) return null;
	const [x, z] = mitreOffset(ring, corner, 1);
	const project = (axis: Vec3) => (x - ring[corner][0]) * axis[0] + (z - ring[corner][1]) * axis[2];
	return [project(scope.u), project(scope.w)];
}

/**
 * Sweeps one profile segment along the full wall, from depth `z0` at height `y0` to depth `z1`
 * at height `y1`, clipped at both corner bisectors.
 */
export function sweepProfile(
	surface: Surface,
	cuts: CornerCuts,
	role: MaterialRole,
	section: readonly [z0: number, y0: number, z1: number, y1: number]
): void {
	const [z0, y0, z1, y1] = section;
	const start = cuts.start?.[0] ?? 0;
	const end = cuts.end?.[0] ?? 0;
	const width = cuts.width;
	surface.quad(
		role,
		start * z0,
		y0,
		z0,
		width + end * z0,
		y0,
		z0,
		width + end * z1,
		y1,
		z1,
		start * z1,
		y1,
		z1
	);
}
