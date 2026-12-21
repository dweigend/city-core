/** Envelope-derived tier profiles, storey elevations and wall sectors. */

import type { Envelope } from '../../envelope/envelope.ts';
import { resolveEdgeRole } from '../../envelope/envelope-scope-roots.ts';
import type { EdgeRole, TierVolume } from '../../envelope/envelope-volume.ts';
import { edgeNormal } from '../../envelope/ring-mitre.ts';
import { azimuthToOrientation, normalAzimuthDeg } from '../../envelope/scope-frame.ts';
import {
	type ProfileStation,
	tierProfile,
	widestProfileRing
} from '../../envelope/volume-profile.ts';
import type { Vec2 } from '../../ports.ts';

/** Derived geometry and wall roles for one normalized Envelope tier. */
export interface TierLattice {
	readonly volume: TierVolume;
	readonly profile: readonly ProfileStation[];
	readonly reference: readonly Vec2[];
	readonly edgeRoles: readonly EdgeRole[];
	/** World-Y course boundaries in meters, including both tier ends. */
	readonly storeys: readonly number[];
}

/** Ordered tiers of one industrial envelope. */
export interface BuildingLattice {
	readonly tiers: readonly TierLattice[];
}

// Bound tessellation for submillimeter story pitches while keeping normal pitches exact.
const MAX_STOREYS = 512;

/** Derives the lattice from the original Envelope without materializing another volume. */
export function buildLattice(envelope: Envelope): BuildingLattice {
	return { tiers: envelope.volume.tiers.map((tier) => buildTier(tier, envelope.floorHeight)) };
}

/** Length in meters of the indexed edge of an XZ ring. */
export function edgeWidth(ring: readonly Vec2[], edge: number): number {
	const start = ring[edge];
	const end = ring[(edge + 1) % ring.length];
	return Math.hypot(end[0] - start[0], end[1] - start[1]);
}

function buildTier(volume: TierVolume, floorHeight: number): TierLattice {
	const profile = tierProfile(volume);
	const reference = widestProfileRing(profile);
	const edgeRoles = reference.map((_, edge) => {
		const [x, z] = edgeNormal(reference, edge);
		const orientation = azimuthToOrientation(normalAzimuthDeg(x, z));
		return resolveEdgeRole(volume.edgeRoles, edge, orientation);
	});
	return {
		volume,
		profile,
		reference,
		edgeRoles,
		storeys: storeyElevations(volume.bottomY, volume.topY, floorHeight)
	};
}

function storeyElevations(bottom: number, top: number, floorHeight: number): readonly number[] {
	const height = top - bottom;
	const step = Math.max(floorHeight, height / MAX_STOREYS);
	const count = Math.ceil(height / step);
	const elevations = [bottom];
	for (let i = 1; i < count; i++) {
		const y = bottom + i * step;
		if (y > elevations[elevations.length - 1] && y < top) elevations.push(y);
	}
	elevations.push(top);
	return elevations;
}
