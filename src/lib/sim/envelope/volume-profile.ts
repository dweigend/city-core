/**
 * Single source of truth for vertical `ProfileStation[]` sampling, mitred horizontal layer
 * offsets (`offsetTierProfile`), floor-chord sampling, and non-inverting 3D meridian core insets.
 */

import type { Vec2 } from '../ports.ts';
import type { TierVolume } from './envelope-volume.ts';
import { MITRE_LIMIT, offsetRing, ringMeanRadius, safeInsetRing } from './ring-mitre.ts';

/** Horizontal polygon ring at a world-Y elevation inside a tapered or curved tier. */
export interface ProfileStation {
	readonly y: number;
	readonly ring: readonly Vec2[];
}

const EPSILON = 1e-6;
const POLE_THRESHOLD = 0.05;
const MIN_COS_TILT = 0.25;
const MAX_FLOOR_SAMPLES = 512;

/** Returns the ordered vertical profile stations of `tier` (2 stations for vertical prisms). */
export function tierProfile(tier: TierVolume): readonly ProfileStation[] {
	if (tier.profile && tier.profile.length >= 2) return tier.profile;
	return Object.freeze([
		Object.freeze({ y: tier.bottomY, ring: tier.ring }),
		Object.freeze({ y: tier.topY, ring: tier.ring })
	]);
}

/** Returns the widest horizontal ring in `stations` for safe pole normals and root bounds. */
export function widestProfileRing(stations: readonly ProfileStation[]): readonly Vec2[] {
	let best = stations[0].ring;
	let bestRadius = ringMeanRadius(best);
	for (let i = 1; i < stations.length; i++) {
		const radius = ringMeanRadius(stations[i].ring);
		if (radius <= bestRadius) continue;
		bestRadius = radius;
		best = stations[i].ring;
	}
	return best;
}

/** Linearly interpolates the horizontal polygon ring of `stations` at world elevation `y`. */
export function sampleProfileRing(stations: readonly ProfileStation[], y: number): readonly Vec2[] {
	if (y <= stations[0].y) return stations[0].ring;
	const last = stations[stations.length - 1];
	if (y >= last.y) return last.ring;
	for (let i = 0; i < stations.length - 1; i++) {
		const lower = stations[i];
		const upper = stations[i + 1];
		if (y > upper.y) continue;
		return lerpRings(lower, upper, y);
	}
	return last.ring;
}

/** Samples sub-edge `[a, b]` along `edgeIndex` at elevation `y` using fraction `uFrac`. */
export function sampleProfileSubEdge(
	stations: readonly ProfileStation[],
	edgeIndex: number,
	y: number,
	uFrac: readonly [number, number]
): readonly [Vec2, Vec2] {
	const ring = sampleProfileRing(stations, y);
	const a = ring[edgeIndex];
	const b = ring[(edgeIndex + 1) % ring.length];
	const lerpPt = (t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
	return [lerpPt(uFrac[0]), lerpPt(uFrac[1])];
}

/**
 * Offsets every station ring horizontally along its XZ mitres by `offset` meters (positive = outward).
 * Keeps exact station elevations so `panel`, `box`, `opening`, and `band` share identical 3D corners.
 */
export function offsetTierProfile(
	stations: readonly ProfileStation[],
	offset: number
): readonly ProfileStation[] {
	if (Math.abs(offset) <= 1e-9) return stations;
	const widest = widestProfileRing(stations);
	return Object.freeze(
		stations.map((station): ProfileStation => {
			const ring =
				offset > 0
					? offsetRing(station.ring, offset, widest)
					: safeInsetRing(station.ring, -offset, widest);
			return Object.freeze({ y: station.y, ring: Object.freeze(ring) });
		})
	);
}

/**
 * Resamples curved profiles (`stations.length > 2`) at exact datum floor elevations plus tier ends
 * so the leaf-mode core follows the same vertical chords as facade floor panels.
 */
export function floorSampledProfile(
	tier: TierVolume,
	datum: number,
	floorHeight: number
): readonly ProfileStation[] {
	const stations = tierProfile(tier);
	if (stations.length <= 2 || !Number.isFinite(floorHeight) || floorHeight <= EPSILON) {
		return stations;
	}
	const elevations = collectFloorElevations(tier, datum, floorHeight);
	return Object.freeze(
		elevations.map(
			(y): ProfileStation =>
				Object.freeze({ y, ring: Object.freeze(sampleProfileRing(stations, y)) })
		)
	);
}

/** Builds the non-inverting 3D meridian-inset core profile of `tier`. */
export function insetTierProfile(
	tier: TierVolume,
	inset: number,
	datum = 0,
	floorHeight = 0
): readonly ProfileStation[] {
	const base = inset > 1e-5 ? floorSampledProfile(tier, datum, floorHeight) : tierProfile(tier);
	if (inset <= 1e-5) return base;
	const widest = widestProfileRing(base);
	const radii = base.map((station) => ringMeanRadius(station.ring));
	const segNormals = computeMeridianNormals(base, radii);
	const out: ProfileStation[] = [];
	for (let i = 0; i < base.length; i++) {
		const [shiftR, shiftY] = stationInsetDelta(i, base, radii, segNormals, tier, inset);
		const y = Math.min(tier.topY, Math.max(tier.bottomY, base[i].y + shiftY));
		out.push({ y, ring: safeInsetRing(base[i].ring, Math.max(0, -shiftR), widest) });
	}
	enforceMonotonicY(out, tier.bottomY, tier.topY);
	return out;
}

function lerpRings(lower: ProfileStation, upper: ProfileStation, y: number): readonly Vec2[] {
	const span = upper.y - lower.y;
	const t = span > 1e-9 ? (y - lower.y) / span : 0;
	return lower.ring.map(
		(pt, idx): Vec2 => [
			pt[0] + (upper.ring[idx][0] - pt[0]) * t,
			pt[1] + (upper.ring[idx][1] - pt[1]) * t
		]
	);
}

function firstFloorElevation(bottomY: number, datum: number, floorHeight: number): number {
	if (datum >= bottomY) return datum;
	const delta = (bottomY % floorHeight) - (datum % floorHeight);
	const rem = ((delta % floorHeight) + floorHeight) % floorHeight;
	return rem <= EPSILON ? bottomY : bottomY + (floorHeight - rem);
}

function collectFloorElevations(tier: TierVolume, datum: number, floorHeight: number): number[] {
	const elevations: number[] = [tier.bottomY];
	const firstY = firstFloorElevation(tier.bottomY, datum, floorHeight);
	const maxSteps = Math.min(MAX_FLOOR_SAMPLES, Math.ceil((tier.topY - firstY) / floorHeight) + 1);
	for (let step = 0; step <= maxSteps; step++) {
		const y = firstY + step * floorHeight;
		if (y >= tier.topY - 1e-4) break;
		if (y > tier.bottomY + 1e-4) elevations.push(y);
	}
	elevations.push(tier.topY);
	return elevations;
}

function computeMeridianNormals(
	stations: readonly ProfileStation[],
	radii: readonly number[]
): readonly (readonly [number, number])[] {
	const normals: (readonly [number, number])[] = [];
	for (let i = 0; i < stations.length - 1; i++) {
		const dr = radii[i + 1] - radii[i];
		const dy = stations[i + 1].y - stations[i].y;
		const len = Math.hypot(dr, dy) || 1;
		normals.push([dy / len, -dr / len]);
	}
	return normals;
}

function stationInsetDelta(
	i: number,
	stations: readonly ProfileStation[],
	radii: readonly number[],
	normals: readonly (readonly [number, number])[],
	tier: TierVolume,
	inset: number
): readonly [number, number] {
	if (i === 0) {
		const [nr, ny] = normals[0];
		return tier.openTop && radii[0] < POLE_THRESHOLD
			? [-inset, -inset * ny]
			: [-inset / Math.max(MIN_COS_TILT, nr), 0];
	}
	if (i === stations.length - 1) {
		const [nr, ny] = normals[normals.length - 1];
		return [-inset / Math.max(MIN_COS_TILT, nr), tier.openTop ? -inset * ny : 0];
	}
	const a = normals[i - 1];
	const b = normals[i];
	const sumR = a[0] + b[0];
	const sumY = a[1] + b[1];
	const scale = 1 + a[0] * b[0] + a[1] * b[1];
	if (scale * MITRE_LIMIT * MITRE_LIMIT >= 2) {
		return [-(sumR / scale) * inset, -(sumY / scale) * inset];
	}
	const len = Math.hypot(sumR, sumY) || 1;
	const reach = inset * MITRE_LIMIT;
	return [-(sumR / len) * reach, -(sumY / len) * reach];
}

function enforceMonotonicY(stations: ProfileStation[], minY: number, maxY: number): void {
	let prev = minY;
	for (let i = 0; i < stations.length; i++) {
		const y = Math.min(maxY, Math.max(prev, stations[i].y));
		stations[i] = { y, ring: stations[i].ring };
		prev = y;
	}
}
