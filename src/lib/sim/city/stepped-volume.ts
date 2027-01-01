/** Stepped building tiers from one convex footprint: shared by City units and standalone houses. */

import { resolveVolume, type TiersInput } from '../envelope/envelope-volume.ts';
import {
	area,
	bounds,
	edges,
	normal,
	type Point,
	type Ring,
	turn
} from '../grid/planar-geometry.ts';
import { isPlainRecord, validateNumber } from '../value-validation.ts';
import { halfPlane } from './block-inset.ts';

/** One convex horizontal slice of a stepped CPU building volume. */
export interface BuildingTier {
	readonly tierIndex: number;
	readonly ring: Ring;
	readonly minX: number;
	readonly maxX: number;
	readonly minZ: number;
	readonly maxZ: number;
	readonly bottomY: number;
	readonly topY: number;
	readonly bottomFloor: number;
	readonly topFloor: number;
	readonly isTerraceBase: boolean;
}

/** Inputs to `steppedVolume`. */
export interface SteppedVolumeOptions {
	/** Simple XZ polygon in meters, in either winding. It must be convex while `setbacks` is on. */
	readonly footprint: readonly Point[];
	/** Story count, integer in [1, 40]. Setbacks start at 6 stories, a third tier at 10. */
	readonly floors: number;
	/** Story height in meters, in [2.5, 8]. Defaults to 3.2, like `Envelope.floorHeight`. */
	readonly floorHeight?: number;
	/** Base elevation in meters. Defaults to 0. Give the Envelope the same `datum`. */
	readonly bottomY?: number;
	/** Step upper tiers inward to create terraces. Defaults to true. */
	readonly setbacks?: boolean;
}

/** Floor range and elevations shared by the tiers of one building. */
interface TierRules {
	/** Base elevation of the first tier. Every other elevation is a multiple of `floorHeight`. */
	readonly groundY: number;
	readonly groundFloor: number;
	readonly topFloor: number;
	readonly floorHeight: number;
	readonly setbacks: boolean;
}

const defaults = { floorHeight: 3.2, bottomY: 0, setbacks: true } as const;
const optionKeys = new Set(['footprint', 'floors', 'floorHeight', 'bottomY', 'setbacks']);

/** Smallest footprint and upper tier in square meters. */
export const minArea = 28;

/**
 * Derives the volume of a stepped house for `new Envelope({ volume })`, with the setbacks of City
 * units. Needs no scene. Footprints too small for another tier rise straight.
 *
 * @throws RangeError for unknown keys, invalid numbers or an invalid footprint.
 */
export function steppedVolume(options: SteppedVolumeOptions): TiersInput {
	assertOptions(options);
	const {
		floorHeight: storeyHeight = defaults.floorHeight,
		bottomY = defaults.bottomY,
		setbacks = defaults.setbacks
	} = options;
	if (typeof setbacks !== 'boolean') throw new RangeError('setbacks must be a boolean');
	const floors = validateNumber('floors', options.floors, {
		type: 'number',
		min: 1,
		max: 40,
		integer: true
	});
	const floorHeight = validateNumber('floorHeight', storeyHeight, {
		type: 'number',
		min: 2.5,
		max: 8
	});
	validateNumber('bottomY', bottomY, { type: 'number' });
	const ring = readFootprint(options.footprint, setbacks);
	const rules = { groundY: 0, groundFloor: 0, topFloor: floors, floorHeight, setbacks };
	const tiers = buildTiers(ring, rules).map((tier) =>
		Object.freeze({ ring: tier.ring, bottomY: bottomY + tier.bottomY, topY: bottomY + tier.topY })
	);
	return Object.freeze({ tiers: Object.freeze(tiers) });
}

/** Stacks tiers from the ground up, each inset from the one below. `base` has positive area. */
export function buildTiers(base: Ring, rules: TierRules): readonly BuildingTier[] {
	const { groundY, groundFloor, topFloor, floorHeight, setbacks } = rules;
	const splits = tierSplits(topFloor - groundFloor, setbacks);
	const tiers: BuildingTier[] = [];
	let ring = base;
	let floor = groundFloor;
	for (let i = 0; i < splits.length; i++) {
		const next = Math.min(topFloor, floor + splits[i]);
		if (next <= floor) break;
		const isLast = i === splits.length - 1 || next >= topFloor;
		const upper = isLast ? [] : insetTier(ring, i);
		const hasUpper = !isLast && upper.length >= 3;
		const endFloor = hasUpper ? next : topFloor;
		const { min, max } = bounds(ring);
		tiers.push(
			Object.freeze({
				tierIndex: tiers.length,
				ring,
				minX: min[0],
				maxX: max[0],
				minZ: min[1],
				maxZ: max[1],
				bottomY: tiers.length === 0 ? groundY : floor * floorHeight,
				topY: endFloor * floorHeight,
				bottomFloor: floor,
				topFloor: endFloor,
				isTerraceBase: hasUpper
			})
		);
		if (!hasUpper) break;
		ring = upper;
		floor = endFloor;
	}
	return Object.freeze(tiers);
}

function tierSplits(floors: number, setbacks: boolean): number[] {
	if (!setbacks || floors < 6) return [floors];
	if (floors >= 10) {
		const first = Math.max(3, Math.floor(floors * 0.38));
		const second = Math.max(3, Math.floor(floors * 0.34));
		return [first, second, floors - first - second];
	}
	const first = Math.max(3, Math.floor(floors * 0.48));
	return [first, floors - first];
}

function insetTier(ring: Ring, step: number): Ring {
	const span = Math.sqrt(Math.abs(area(ring)));
	const depth = Math.max(1.8, Math.min(4.2, span * (step === 0 ? 0.14 : 0.12)));
	const shrunk = edges(ring).reduce<Ring>(
		(piece, [from, to]) => halfPlane(piece, from, normal(from, to), depth),
		ring
	);
	return shrunk.length >= 3 && Math.abs(area(shrunk)) >= minArea ? Object.freeze(shrunk) : [];
}

function assertOptions(options: unknown): void {
	if (!isPlainRecord(options)) throw new RangeError('steppedVolume options must be a plain object');
	for (const key of Object.keys(options)) {
		if (!optionKeys.has(key)) throw new RangeError(`Unknown steppedVolume option '${key}'`);
	}
}

/** Checks the polygon like any Envelope ring and turns its interior to the left of each edge. */
function readFootprint(footprint: readonly Point[], setbacks: boolean): Ring {
	const [{ ring }] = resolveVolume({
		key: 'footprint',
		ring: footprint,
		bottomY: 0,
		topY: 1
	}).tiers;
	const left = area(ring) < 0 ? Object.freeze([...ring].reverse()) : ring;
	const isConvex = left.every(
		(point, i) => turn(point, left[(i + 1) % left.length], left[(i + 2) % left.length]) > -1e-6
	);
	if (setbacks && !isConvex) throw new RangeError('footprint must be convex to build setbacks');
	return left;
}
