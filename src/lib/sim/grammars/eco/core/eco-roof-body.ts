/** Closed roof bodies over a whole tier: one section per wall that meets the others at the center. */

import type { MaterialRole } from '../../facade/facade-types.ts';
import { trace } from './eco-curve.ts';
import { type EcoContext, type EcoTier, type EcoWall, fanned } from './eco-layout.ts';
import { fillRing, insetRing } from './eco-ring-cap.ts';
import { type Section, wallSurfaces } from './eco-surface.ts';

/** Roof solid described by its section across each wall. */
export interface RoofBody {
	/** Roles of the section segments; the closing segment at the center stays open. */
	readonly roles: readonly MaterialRole[];
	/**
	 * Section in `(z, y)` meters from the underside at the center outward and back to the top at the
	 * center. Both ends lie at `z = -tier.inReach` with the same heights on every wall.
	 */
	readonly section: (wall: EcoWall, x: number) => Section;
	/** Distance between sections along a wall in meters; straight roofs omit it. */
	readonly step?: number;
	readonly isSmooth?: boolean;
	/** Values for `matMeta.yz`. */
	readonly drift?: number;
	readonly phase?: number;
	/** Writes the body to the glass stream. */
	readonly isGlass?: boolean;
}

/** Depth to which roofs are sunk into the deck, in meters. */
export const SEAT = 0.04;

/** Builds one roof body including the flat faces over an open center. */
export function buildRoofBody(context: EcoContext, tier: EcoTier, body: RoofBody): void {
	const { roles, section, step = Infinity, isSmooth, isGlass, drift = 0.5, phase = 0.1 } = body;
	for (const wall of tier.walls) {
		const surfaces = wallSurfaces(context, fanned(wall));
		const surface = isGlass ? surfaces.glass : surfaces.opaque;
		const columns = trace(Math.max(1, Math.ceil(wall.width / step)), (t) => t * wall.width);
		surface.paint(drift, phase, 0.96);
		surface.sweep(roles, columns, (x) => section(wall, x), isSmooth);
	}
	const profile = section(tier.walls[0], 0);
	const ring = insetRing(tier, tier.inReach);
	const mesh = isGlass ? context.glass : context.opaque;
	const { bottomY } = tier.volume;
	const [low, high] = [bottomY + profile[0][1], bottomY + profile[profile.length - 1][1]];
	fillRing(mesh, ring, { role: roles[0], y: low, isUp: false });
	fillRing(mesh, ring, { role: roles[roles.length - 1], y: high, isUp: true });
}
