/** Envelope-derived tier profiles, storey elevations and metric wall lengths. */

import type { Envelope } from '../../envelope/envelope.ts';
import { resolveEdgeRole } from '../../envelope/envelope-scope-roots.ts';
import type { EdgeRole, TierVolume } from '../../envelope/envelope-volume.ts';
import { edgeNormal, ringMeanRadius } from '../../envelope/ring-mitre.ts';
import { azimuthToOrientation, normalAzimuthDeg } from '../../envelope/scope-frame.ts';
import * as profiles from '../../envelope/volume-profile.ts';
import { distance, type Ring, turn } from '../../grid/planar-geometry.ts';
import type { Vec2 } from '../../ports.ts';
import type { FacadeLod } from '../facade/facade-types.ts';

/** Two numbers on one axis, usually the ends of an interval. */
export type Range = readonly [low: number, high: number];
export type Profile = readonly profiles.ProfileStation[];

/** Most storeys of a tier, which bounds the tessellation of submillimeter pitches. */
const MAX_STOREYS = 512;
/** Shorter remainders at a tier end join the next storey: a gate needs more room than a window. */
const MIN_STOREY = { base: 2, top: 1 } as const;
/** Largest section and side counts of a distant profile. */
const DISTANT = { sections: 20, sides: 24 } as const;

const widthsByRing = new WeakMap<Ring, Float64Array>();

/** Sections, wall roles and storeys of one normalized Envelope tier. */
export class TierLattice {
	/** Widest section of the profile, and its elevation in world meters. */
	readonly reference: Ring;
	readonly shoulder: number;
	readonly edgeRoles: readonly EdgeRole[];
	/** Elevations of all profile stations. */
	readonly levels: readonly number[];
	private readonly sections: Map<number, Ring>;
	private readonly slopes = new Map<number, readonly number[]>();

	/** `storeys` holds the world elevations of all course boundaries, including both tier ends. */
	constructor(
		readonly volume: TierVolume,
		readonly profile: Profile,
		readonly storeys: readonly number[]
	) {
		this.levels = profile.map(({ y }) => y);
		this.sections = new Map(profile.map(({ y, ring }) => [y, ring]));
		this.reference = profiles.widestProfileRing(profile);
		this.shoulder = this.levels[profile.findIndex(({ ring }) => ring === this.reference)];
		this.edgeRoles = this.reference.map((_, edge) => {
			const orientation = azimuthToOrientation(normalAzimuthDeg(...this.normal(edge)));
			return resolveEdgeRole(volume.edgeRoles, edge, orientation);
		});
	}

	/** Uppermost section. */
	get deck(): Ring {
		return this.profile[this.profile.length - 1].ring;
	}

	/** Profile stations strictly between two elevations, where every wall folds. */
	folds(bottom: number, top: number): number[] {
		return this.levels.filter((y) => y > bottom && y < top);
	}

	/** Outward direction of one wall. */
	normal(edge: number): Vec2 {
		return edgeNormal(this.reference, edge);
	}

	/** Section at `y`, shared by walls, reveals and anchors at the same elevation. */
	section(y: number): Ring {
		if (this.profile.length === 1) return this.reference;
		const known = this.sections.get(y);
		if (known) return known;
		const ring = profiles.sampleProfileRing(this.profile, y);
		this.sections.set(y, ring);
		return ring;
	}

	/** Mean distance of a wall from the world origin along its normal, at every profile station. */
	reach(edge: number): number[] {
		const [x, z] = this.normal(edge);
		return this.profile.map(({ ring }) => {
			const [a, b] = [ring[edge], ring[(edge + 1) % ring.length]];
			return ((a[0] + b[0]) * x + (a[1] + b[1]) * z) / 2;
		});
	}

	/** Distance in meters from the tier base to `y`, measured up the slope of one wall. */
	travel(edge: number, y: number): number {
		const { levels } = this;
		const last = levels.length - 1;
		if (!last) return y - this.volume.bottomY;
		const travel = remember(this.slopes, edge, () => this.slope(edge));
		if (y >= levels[last]) return travel[last] + y - levels[last];
		const [upper, share] = locate(levels, y);
		return travel[upper - 1] + (travel[upper] - travel[upper - 1]) * share;
	}

	/** Elevation above the shoulder where the tier narrows to a share of its widest radius. */
	narrowed(share: number): number {
		const target = ringMeanRadius(this.reference) * share;
		let [low, high] = [this.shoulder, this.volume.topY];
		for (let i = 0; i < 16; i++) {
			const y = (low + high) / 2;
			if (ringMeanRadius(profiles.sampleProfileRing(this.profile, y)) >= target) low = y;
			else high = y;
		}
		return low;
	}

	private slope(edge: number): number[] {
		const { levels } = this;
		const reach = this.reach(edge);
		let travel = 0;
		return levels.map((y, i) => {
			if (i > 0) travel += Math.hypot(y - levels[i - 1], reach[i] - reach[i - 1]);
			return travel;
		});
	}
}

/** Derives the tiers of an Envelope without materializing another volume. */
export function buildLattice(envelope: Envelope, lod: FacadeLod): TierLattice[] {
	const floors = [envelope.datum, envelope.floorHeight] as const;
	return envelope.volume.tiers.map((tier) => buildTier(tier, floors, lod));
}

/** Derives one tier with storeys on the `[datum, pitch]` floor grid, including crown tiers. */
export function buildTier(volume: TierVolume, floors: Range, lod: FacadeLod): TierLattice {
	const { bottomY, topY, ring } = volume;
	// An extrusion has one constant section, so no vertex has to interpolate a ring.
	const original = volume.profile ? profiles.tierProfile(volume) : [{ y: bottomY, ring }];
	const profile = lod === 2 && original.length > 2 ? distantProfile(original) : original;
	return new TierLattice(volume, profile, storeyElevations(bottomY, topY, floors));
}

/** Returns the cached value of `key`, creating it on first use. */
export function remember<Key, Value>(
	cache: { get(key: Key): Value | undefined; set(key: Key, value: Value): unknown },
	key: Key,
	create: () => Value
): Value {
	const known = cache.get(key);
	if (known !== undefined) return known;
	const value = create();
	cache.set(key, value);
	return value;
}

/** Integers from zero up to but excluding `count`. */
export function range(count: number): number[] {
	return Array.from({ length: count }, (_, i) => i);
}

/** Indices around a corner or edge of a closed ring. */
export function neighbors({ length }: Ring, i: number): [previous: number, next: number] {
	return [(i + length - 1) % length, (i + 1) % length];
}

/** Length of one edge of an immutable section in meters, measured on first use. */
export function edgeWidth(ring: Ring, edge: number): number {
	let widths = widthsByRing.get(ring);
	if (!widths) {
		widths = new Float64Array(ring.length);
		widthsByRing.set(ring, widths);
	}
	widths[edge] ||= distance(ring[(edge + 1) % ring.length], ring[edge]);
	return widths[edge];
}

/** Whether the ring turns inward at a corner. */
export function isReflex(ring: Ring, corner: number): boolean {
	const [previous, next] = neighbors(ring, corner);
	return turn(ring[previous], ring[corner], ring[next]) > 0;
}

/** Upper index of the segment of ascending stations around `y`, and the share of `y` in it. */
export function locate(stations: readonly number[], y: number): [upper: number, share: number] {
	let upper = 1;
	while (upper < stations.length - 1 && stations[upper] < y) upper++;
	const from = stations[upper - 1];
	const to = stations[upper];
	return [upper, to > from ? Math.min(1, Math.max(0, (y - from) / (to - from))) : 0];
}

/** Datum floors inside the tier, without slivers at its ends. Floors start at the datum. */
function storeyElevations(bottom: number, top: number, [datum, pitch]: Range): number[] {
	const step = Math.max(pitch, (top - bottom) / MAX_STOREYS);
	const lowest = bottom + Math.min(MIN_STOREY.base, step / 2);
	const highest = top - Math.min(MIN_STOREY.top, step / 2);
	// Beyond the last exact integer, whole steps shift the grid so that every floor advances.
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

/** Thins the stations and sides of a dense profile that is only seen from afar. */
function distantProfile(profile: Profile): Profile {
	const count = profile[0].ring.length;
	if (profile.length <= DISTANT.sections + 1 && count <= DISTANT.sides) return profile;
	const sections = Math.min(DISTANT.sections, profile.length - 1);
	const sides = range(Math.min(DISTANT.sides, count));
	return range(sections + 1).map((step) => {
		const { y, ring } = profile[Math.round((step * (profile.length - 1)) / sections)];
		return { y, ring: sides.map((side) => ring[Math.floor((side * count) / sides.length)]) };
	});
}
