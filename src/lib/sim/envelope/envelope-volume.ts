/**
 * Mass volume normalization for `Envelope`: accepts a box, single polygon ring, multi-tier
 * stepped massing, or built-in primitive shapes without storing duplicate truth (A3).
 * Normalizes ring winding to counterclockwise from +Y (negative XZ signed area) and remaps explicit `edgeRoles`.
 */

import type { Vec2 } from '../ports.ts';
import { isPlainRecord } from '../value-validation.ts';
import { isSelfIntersectingRing, ringSignedArea2 } from './ring-mitre.ts';
import {
	assertAllowedKeys,
	buildPrimitiveTier,
	clonePrimitiveInput,
	type PrimitiveVolumeInput,
	rectRing,
	validateEdgeRoles,
	validateFinite,
	validatePositiveMetric
} from './volume-primitives.ts';
import type { ProfileStation } from './volume-profile.ts';

export type {
	CylinderInput,
	PrimitiveVolumeInput,
	PrismInput,
	PyramidInput,
	SphereInput
} from './volume-primitives.ts';
export type { ProfileStation } from './volume-profile.ts';

/** Spatial adjacency role of a wall edge; `party` marks a blind wall shared with a neighbor. */
export type EdgeRole = 'street' | 'court' | 'side' | 'party' | 'unknown';

const MIN_AREA2 = 1e-6;
const BOX_KEYS = new Set(['key', 'width', 'height', 'depth', 'bottomY', 'edgeRoles']);
const RING_KEYS = new Set(['key', 'ring', 'bottomY', 'topY', 'edgeRoles']);
const TIERS_KEYS = new Set(['key', 'tiers']);

/** Axis-aligned rectangular box volume input in meters. */
export interface BoxInput {
	/** Stable volume key, defaulting to `unit`. */
	readonly key?: string;
	/** Positive X extent in meters, centered on the origin. */
	readonly width: number;
	/** Positive height in meters above the base. */
	readonly height: number;
	/** Positive Z extent in meters, centered on the origin. */
	readonly depth: number;
	/** Base elevation in world meters, defaulting to zero. */
	readonly bottomY?: number;
	/** Optional edge roles for `[south, east, north, west]`. */
	readonly edgeRoles?: readonly EdgeRole[];
}

/** Single polygon-ring volume input in meters. */
export interface RingInput {
	/** Stable volume key, unique among the tiers of a stepped volume. */
	readonly key?: string;
	/** Simple XZ polygon in meters with at least three vertices. */
	readonly ring: readonly Vec2[];
	/** Base elevation in world meters. */
	readonly bottomY: number;
	/** Upper elevation in world meters, strictly above the base. */
	readonly topY: number;
	/** Optional per-edge role matching `ring[i] -> ring[(i + 1) % n]`. */
	readonly edgeRoles?: readonly EdgeRole[];
}

/** Stepped multi-tier volume input in meters. */
export interface TiersInput {
	/** Base key used to derive keys for unnamed tiers. */
	readonly key?: string;
	/** Nonempty list of authored tiers in traversal order. */
	readonly tiers: readonly RingInput[];
}

/** Supported authored volume inputs for `Envelope`. */
export type VolumeInput = BoxInput | RingInput | TiersInput | PrimitiveVolumeInput;

/** One normalized tier inside an `EnvelopeVolume` (ring always CCW from +Y). */
export interface TierVolume {
	/** Stable key for this tier and its wall scopes. */
	readonly key: string;
	/** Zero-based index in the authored tier list. */
	readonly tierIndex: number;
	/** Simple XZ polygon in meters with at least three vertices. */
	readonly ring: readonly Vec2[];
	/** Base elevation in world meters. */
	readonly bottomY: number;
	/** Upper elevation in world meters, strictly above the base. */
	readonly topY: number;
	/** True for every tier before the last in a stepped volume. */
	readonly isTerrace: boolean;
	/** Roles remapped to match the normalized winding. */
	readonly edgeRoles?: readonly EdgeRole[];
	/** Optional vertical profile stations for tapered/curved volumes. */
	readonly profile?: readonly ProfileStation[];
	/** True when the top ring collapses to an apex/pole and needs no wide roof cap. */
	readonly openTop?: boolean;
}

/** Normalized, frozen mass volume used by CPU scope extraction and GPU mass rendering. */
export interface EnvelopeVolume {
	/** Authored volume key or the default `unit`. */
	readonly key: string;
	/** Normalized tiers in authored order. */
	readonly tiers: readonly TierVolume[];
	/** Base elevation in world meters. */
	readonly bottomY: number;
	/** Upper elevation in world meters, strictly above the base. */
	readonly topY: number;
}

/** Validates and normalizes any `VolumeInput` into a frozen `EnvelopeVolume`. */
export function resolveVolume(input: VolumeInput): EnvelopeVolume {
	assertVolumeObject(input);
	const key = input.key ?? 'unit';
	if ('tiers' in input) {
		assertAllowedKeys(input, TIERS_KEYS, 'tiers volume');
		return resolveTiers(key, input.tiers);
	}
	const tier = resolveSingleTier(key, input);
	return Object.freeze({
		key,
		tiers: Object.freeze([tier]),
		bottomY: tier.bottomY,
		topY: tier.topY
	});
}

/** Deep-freezes an authored `VolumeInput` for inputs-only `toJSON()` retention (A3). */
export function cloneVolumeInput(input: VolumeInput): VolumeInput {
	assertVolumeObject(input);
	if ('shape' in input) return clonePrimitiveInput(input);
	if ('tiers' in input) return cloneTiers(input);
	if ('ring' in input) return cloneRing(input);
	assertAllowedKeys(input, BOX_KEYS, 'box volume');
	return Object.freeze({ ...input, ...cloneOptionalRoles(input.edgeRoles) });
}

function resolveSingleTier(
	key: string,
	input: BoxInput | RingInput | PrimitiveVolumeInput
): TierVolume {
	if ('shape' in input) return buildPrimitiveTier(key, input);
	if ('ring' in input) return validateRing(key, 0, input, false);
	return buildBoxTier(key, input);
}

function buildBoxTier(key: string, input: BoxInput): TierVolume {
	assertAllowedKeys(input, BOX_KEYS, 'box volume');
	const width = validatePositiveMetric('width', input.width);
	const depth = validatePositiveMetric('depth', input.depth);
	const bottomY = validateFinite('bottomY', input.bottomY ?? 0);
	const topY = bottomY + validatePositiveMetric('height', input.height);
	const roles = validateEdgeRoles(key, input.edgeRoles, 4);
	const extra = roles ? { edgeRoles: roles } : undefined;
	const ring = rectRing(width, depth);
	return Object.freeze({ key, tierIndex: 0, ring, bottomY, topY, isTerrace: false, ...extra });
}

function resolveTiers(key: string, rawTiers: readonly RingInput[]): EnvelopeVolume {
	if (!Array.isArray(rawTiers) || rawTiers.length === 0) {
		throw new RangeError('Envelope volume tiers must be a non-empty array');
	}
	const tiers: TierVolume[] = [];
	const seenKeys = new Set<string>();
	let minY = Number.POSITIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (let i = 0; i < rawTiers.length; i++) {
		const raw = rawTiers[i];
		assertVolumeObject(raw, `tiers[${i}]`);
		const tierKey = raw.key ?? (rawTiers.length > 1 ? `${key}/t${i}` : key);
		if (seenKeys.has(tierKey)) {
			throw new RangeError(`Envelope volume tiers contain duplicate key '${tierKey}'`);
		}
		seenKeys.add(tierKey);
		const tier = validateRing(tierKey, i, raw, i < rawTiers.length - 1);
		minY = Math.min(minY, tier.bottomY);
		maxY = Math.max(maxY, tier.topY);
		tiers.push(tier);
	}
	return Object.freeze({ key, tiers: Object.freeze(tiers), bottomY: minY, topY: maxY });
}

function validateRing(
	key: string,
	tierIndex: number,
	raw: RingInput,
	isTerrace: boolean
): TierVolume {
	assertAllowedKeys(raw, RING_KEYS, 'ring volume');
	const { ring, bottomY, topY } = raw;
	if (!Array.isArray(ring) || ring.length < 3) {
		throw new RangeError(`Envelope volume '${key}' ring needs at least 3 vertices`);
	}
	if (!Number.isFinite(bottomY) || !Number.isFinite(topY) || topY <= bottomY) {
		throw new RangeError(`Envelope volume '${key}' requires finite topY > bottomY`);
	}
	const points = parseRingPoints(key, ring);
	const area2 = ringSignedArea2(points);
	if (Math.abs(area2) <= MIN_AREA2) {
		throw new RangeError(`Envelope volume '${key}' ring must have non-zero area`);
	}
	if (isSelfIntersectingRing(points)) {
		throw new RangeError(`Envelope volume '${key}' ring must not self-intersect`);
	}
	const rawRoles = validateEdgeRoles(key, raw.edgeRoles, points.length);
	const flipped = area2 > 0;
	const normRing = Object.freeze(flipped ? [points[0], ...points.slice(1).reverse()] : points);
	const normRoles = rawRoles && Object.freeze(flipped ? [...rawRoles].reverse() : rawRoles);
	const extra = normRoles ? { edgeRoles: normRoles } : undefined;
	return Object.freeze({ key, tierIndex, ring: normRing, bottomY, topY, isTerrace, ...extra });
}

function parseRingPoints(key: string, ring: readonly Vec2[]): readonly Vec2[] {
	return Array.from(ring, (point, index): Vec2 => {
		const ok =
			Array.isArray(point) &&
			point.length === 2 &&
			Number.isFinite(point[0]) &&
			Number.isFinite(point[1]);
		if (!ok)
			throw new RangeError(`Envelope volume '${key}' ring[${index}] must be a finite [x, z] pair`);
		return Object.freeze([point[0], point[1]] as const);
	});
}

function assertVolumeObject(input: unknown, label = 'volume'): void {
	if (!isPlainRecord(input)) {
		throw new RangeError(`Envelope ${label} must be an object`);
	}
}

function cloneTiers(input: TiersInput): TiersInput {
	assertAllowedKeys(input, TIERS_KEYS, 'tiers volume');
	if (!Array.isArray(input.tiers) || input.tiers.length === 0) {
		throw new RangeError('Envelope volume tiers must be a non-empty array');
	}
	const keyPart = input.key !== undefined ? { key: input.key } : undefined;
	return Object.freeze({ ...keyPart, tiers: Object.freeze(input.tiers.map(cloneRing)) });
}

function cloneRing(input: RingInput): RingInput {
	assertVolumeObject(input, 'ring volume');
	assertAllowedKeys(input, RING_KEYS, 'ring volume');
	if (!Array.isArray(input.ring)) throw new RangeError('Envelope volume ring must be an array');
	const ring = Object.freeze(parseRingPoints(input.key ?? 'unit', input.ring));
	const keyPart = input.key !== undefined ? { key: input.key } : undefined;
	const { bottomY, topY } = input;
	return Object.freeze({ ...keyPart, ring, bottomY, topY, ...cloneOptionalRoles(input.edgeRoles) });
}

function cloneOptionalRoles(roles?: readonly EdgeRole[]): {
	readonly edgeRoles?: readonly EdgeRole[];
} {
	if (roles === undefined) return {};
	if (!Array.isArray(roles)) throw new RangeError('Envelope volume edgeRoles must be an array');
	return { edgeRoles: Object.freeze([...roles]) };
}
