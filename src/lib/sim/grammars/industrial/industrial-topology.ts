/** Envelope-derived tier profiles, storey elevations and wall sectors. */

import type { Envelope } from '../../envelope/envelope.ts';
import { resolveEdgeRole } from '../../envelope/envelope-scope-roots.ts';
import type { EdgeRole, TierVolume } from '../../envelope/envelope-volume.ts';
import { edgeNormal } from '../../envelope/ring-mitre.ts';
import { azimuthToOrientation, normalAzimuthDeg } from '../../envelope/scope-frame.ts';
import {
	type ProfileStation,
	sampleProfileRing,
	tierProfile,
	widestProfileRing
} from '../../envelope/volume-profile.ts';
import type { Vec2 } from '../../ports.ts';
import type { FacadeLod } from '../facade/facade-types.ts';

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
const widthsByRing = new WeakMap<readonly Vec2[], Float64Array>();
const sampledSections = new WeakMap<TierLattice, Map<number, readonly Vec2[]>>();

/** Derives the lattice from the original Envelope without materializing another volume. */
export function buildLattice(envelope: Envelope, lod: FacadeLod): BuildingLattice {
	return { tiers: envelope.volume.tiers.map((tier) => buildTier(tier, envelope.floorHeight, lod)) };
}

/**
 * Shares a sampled XZ section across walls, reveals and anchors at the same elevation.
 * The derived tier owns the cache lifetime, so a new profile cannot reuse stale rings.
 */
export function sampleTierRing(tier: TierLattice, y: number): readonly Vec2[] {
	const { profile } = tier;
	if (profile.length === 1) return tier.reference;
	let sections = sampledSections.get(tier);
	if (!sections) {
		sections = new Map(profile.map((station) => [station.y, station.ring]));
		sampledSections.set(tier, sections);
	}
	const known = sections.get(y);
	if (known) return known;
	const ring = sampleProfileRing(profile, y);
	sections.set(y, ring);
	return ring;
}

/** Shares metric edge lengths across openings, inset corners and ribs on an immutable section. */
export function edgeWidth(ring: readonly Vec2[], edge: number): number {
	let widths = widthsByRing.get(ring);
	if (!widths) {
		widths = new Float64Array(ring.length);
		widthsByRing.set(ring, widths);
	}
	if (widths[edge]) return widths[edge];
	const start = ring[edge];
	const end = ring[(edge + 1) % ring.length];
	const width = Math.hypot(end[0] - start[0], end[1] - start[1]);
	widths[edge] = width;
	return width;
}

/** Fits at least one bay to the wall's width in meters. */
export function bayCount(width: number, bayWidth: number): number {
	return Math.max(1, Math.round(width / bayWidth));
}

/** Signed turn through three XZ points. Positive turns are reflex in normalized rings. */
export function turn(a: Vec2, b: Vec2, c: Vec2): number {
	return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** Derives one tier directly, including tiers constructed for a crown. */
export function buildTier(volume: TierVolume, floorHeight: number, lod: FacadeLod): TierLattice {
	// An extrusion has one constant section. Re-interpolating identical endpoints
	// at every corner would allocate an entire ring for a single wall vertex.
	const original = volume.profile
		? tierProfile(volume)
		: [{ y: volume.bottomY, ring: volume.ring }];
	const profile = lod === 2 && original.length > 2 ? distantProfile(original) : original;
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

function distantProfile(profile: readonly ProfileStation[]): readonly ProfileStation[] {
	if (profile.length <= 21 && profile[0].ring.length <= 24) return profile;
	const sections = Math.min(20, profile.length - 1);
	const sides = Math.min(24, profile[0].ring.length);
	return Array.from({ length: sections + 1 }, (_, step) => {
		const { y, ring } = profile[Math.round((step * (profile.length - 1)) / sections)];
		return {
			y,
			ring: Array.from(
				{ length: sides },
				(_, side) => ring[Math.floor((side * ring.length) / sides)]
			)
		};
	});
}
