/** Authored box, ring and tier inputs of an `Envelope` volume. */

import type { Vec2 } from '../ports.ts';
import { isPlainRecord } from '../value-validation.ts';
import { assertAllowedKeys } from './volume-primitives.ts';

/** Spatial adjacency role of a wall edge; `party` marks a blind wall shared with a neighbor. */
export type EdgeRole = 'street' | 'court' | 'side' | 'party' | 'unknown';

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

/** One entry of `TiersInput.tiers`. The derived fields of a City `BuildingTier` are ignored. */
export interface TierInput extends RingInput {
	/** Integer position that City derives. The order of the list decides. */
	readonly tierIndex?: number;
}

/** Stepped multi-tier volume input in meters, such as `{ tiers: unit.tiers }` of a `CityUnit`. */
export interface TiersInput {
	/** Base key used to derive keys for unnamed tiers. */
	readonly key?: string;
	/** Nonempty list of authored tiers in traversal order. */
	readonly tiers: readonly TierInput[];
}

/** Rejects unknown tier keys, so only the ring fields and those of a `BuildingTier` pass. */
export function assertTier(input: TierInput, label: string): void {
	if (!isPlainRecord(input)) throw new RangeError(`Envelope ${label} must be an object`);
	assertAllowedKeys(input, TIER_KEYS, label);
	if (input.tierIndex !== undefined && !Number.isInteger(input.tierIndex))
		throw new RangeError(`Envelope ${label}.tierIndex must be an integer`);
}

/** Fields that City derives for its `BuildingTier`s. Tier entries may carry them; none is stored. */
const TIER_KEYS = new Set([
	...['key', 'ring', 'bottomY', 'topY', 'edgeRoles'],
	...['tierIndex', 'bottomFloor', 'topFloor', 'isTerraceBase', 'minX', 'maxX', 'minZ', 'maxZ']
]);
