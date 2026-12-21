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
/**
 * Shorter remainders below the first or above the last datum floor join the adjacent storey. The
 * lowest storey needs room for a gate; at the top only slivers without room for a window merge.
 */
const MIN_BASE_STOREY = 2;
const MIN_TOP_STOREY = 1;
const widthsByRing = new WeakMap<readonly Vec2[], Float64Array>();
const sampledSections = new WeakMap<TierLattice, Map<number, readonly Vec2[]>>();
const slantsByProfile = new WeakMap<readonly ProfileStation[], Map<number, readonly number[]>>();

/** Derives the lattice from the original Envelope without materializing another volume. */
export function buildLattice(envelope: Envelope, lod: FacadeLod): BuildingLattice {
	const { floorHeight, datum, volume } = envelope;
	return { tiers: volume.tiers.map((tier) => buildTier(tier, [datum, floorHeight], lod)) };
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

/** Merges bays evenly until each group is at least `minBay` meters wide on a tapered wall. */
export function groupedBays(bays: number, width: number, minBay: number): number {
	for (let groups = bays; groups > 1; groups--) {
		if (bays % groups === 0 && width / groups >= minBay) return groups;
	}
	return 1;
}

/** Distance in meters from the tier base to `y`, measured up the slope of one wall. */
export function slantTravel(tier: TierLattice, edge: number, y: number): number {
	const { profile, volume } = tier;
	if (profile.length === 1) return y - volume.bottomY;
	const travel = slantStations(tier, edge);
	const last = profile.length - 1;
	if (y >= profile[last].y) return travel[last] + y - profile[last].y;
	const upper = Math.max(
		1,
		profile.findIndex((station) => station.y > y)
	);
	const [from, to] = [profile[upper - 1].y, profile[upper].y];
	const share = to > from ? (y - from) / (to - from) : 0;
	return travel[upper - 1] + (travel[upper] - travel[upper - 1]) * share;
}

/** Signed turn through three XZ points. Positive turns are reflex in normalized rings. */
export function turn(a: Vec2, b: Vec2, c: Vec2): number {
	return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** Derives one tier with storeys on the `[datum, pitch]` floor grid, including crown tiers. */
export function buildTier(
	volume: TierVolume,
	floors: readonly [datum: number, pitch: number],
	lod: FacadeLod
): TierLattice {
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
		storeys: storeyElevations(volume.bottomY, volume.topY, floors)
	};
}

/** Datum floors inside the tier, without slivers at its ends. Floors start at the datum. */
function storeyElevations(
	bottom: number,
	top: number,
	[datum, pitch]: readonly [number, number]
): readonly number[] {
	const step = Math.max(pitch, (top - bottom) / MAX_STOREYS);
	const lowest = bottom + Math.min(MIN_BASE_STOREY, step / 2);
	const highest = top - Math.min(MIN_TOP_STOREY, step / 2);
	// A distant datum can put the first floor beyond the last exact integer. Shift
	// the grid by whole steps before counting locally, so every iteration advances.
	const distant = (lowest - datum) / step > Number.MAX_SAFE_INTEGER - MAX_STOREYS;
	const origin = distant ? bottom - (bottom % step) + (datum % step) - 2 * step : datum;
	const first = Math.max(0, Math.ceil((lowest - origin) / step - 1e-9));
	const elevations = [bottom];
	for (let i = 0; i < MAX_STOREYS - 1; i++) {
		const y = origin + (first + i) * step;
		if (y > highest + 1e-9 || y >= top) break;
		if (y > elevations[elevations.length - 1]) elevations.push(y);
	}
	elevations.push(top);
	return elevations;
}

/** Slope length from the base to every profile station, measured square to the wall's edge. */
function slantStations({ profile, reference }: TierLattice, edge: number): readonly number[] {
	let edges = slantsByProfile.get(profile);
	if (!edges) {
		edges = new Map();
		slantsByProfile.set(profile, edges);
	}
	const known = edges.get(edge);
	if (known) return known;
	const [x, z] = edgeNormal(reference, edge);
	const next = (edge + 1) % reference.length;
	const reach = ({ ring }: ProfileStation) =>
		((ring[edge][0] + ring[next][0]) * x + (ring[edge][1] + ring[next][1]) * z) / 2;
	let travel = 0;
	const stations = profile.map((station, i) => {
		const below = profile[i - 1] ?? station;
		travel += Math.hypot(station.y - below.y, reach(station) - reach(below));
		return travel;
	});
	edges.set(edge, stations);
	return stations;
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
