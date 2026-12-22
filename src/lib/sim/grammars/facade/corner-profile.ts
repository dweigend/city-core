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
	/** Start-corner shift, or `null` for a free end. */
	readonly start: Vec2 | null;
	/** End-corner shift, or `null` for a free end. */
	readonly end: Vec2 | null;
}

/**
 * Local `(x, z)` shift per meter of outward offset at the start (`0`) or end (`1`) corner of
 * `scope`, or `null` when none of the sibling `roots` continues the corner. It comes from the
 * world-space bisector, so both walls meeting there cut identically.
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

/** Sweeps one profile segment along the full wall, clipped at both corner bisectors. */
export function sweepProfile(
	surface: Surface,
	{ width, start, end }: CornerCuts,
	role: MaterialRole,
	[z0, y0, z1, y1]: readonly [z0: number, y0: number, z1: number, y1: number]
): void {
	const left = start?.[0] ?? 0;
	const right = end?.[0] ?? 0;
	const x0 = width + right * z0;
	const x1 = width + right * z1;
	surface.quad(role, left * z0, y0, z0, x0, y0, z0, x1, y1, z1, left * z1, y1, z1);
}
