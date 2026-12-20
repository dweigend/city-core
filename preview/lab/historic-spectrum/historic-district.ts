/**
 * Demo layout of the `city-1000` mode: 5 × 5 perimeter blocks with ten lots per frontage,
 * placing ten prototype houses 1,000 times. Preview-only; the library knows no districts.
 */

import { type EdgeRole, type EnvelopePlacement, hashSeed, type VolumeInput } from '#lib';

/** One prototype house of the district, authored around the origin with its street face to +Z. */
export interface DistrictPrototype {
	readonly name: string;
	readonly volume: VolumeInput;
	/** Position between preset and morph target in [0, 1]. */
	readonly spread: number;
}

/** Block pitch, half block size and street gap in meters. */
const BLOCK = { pitch: 132, half: 55, gap: 5 };
/** Prototype footprint in meters; placements stretch it to their lot. */
const LOT = { width: 10, depth: 11 };
const LOTS_PER_FRONTAGE = 10;
/** Corner lots keep their west side as a second street face; inner lots have two party walls. */
const CORNER: EdgeRole[] = ['street', 'party', 'party', 'street'];
const INNER: EdgeRole[] = ['street', 'party', 'court', 'party'];

/** Ten prototypes: two corner houses and eight inner houses of rising height and style. */
export const DISTRICT_PROTOTYPES: readonly DistrictPrototype[] = Array.from(
	{ length: 10 },
	(_, i) => {
		const height = 14 + ((i * 3) % 5) * 1.25;
		const x = LOT.width / 2;
		const z = LOT.depth / 2;
		const volume: VolumeInput = {
			ring: [
				[-x, z],
				[x, z],
				[x, -z],
				[-x, -z]
			],
			bottomY: 0,
			topY: height,
			edgeRoles: i < 2 ? CORNER : INNER
		};
		return { name: `house-${i}`, volume, spread: i / 9 };
	}
);

/**
 * Places 40 lots around each of 25 courtyards. Lot widths, heights and tone jitter are seeded
 * by lot index, so the layout is stable across runs.
 *
 * @param tone - Material tone of a prototype's current style in [0, 1] (historic: its warmth);
 * each house deviates by ±0.12.
 */
export function districtPlacements(
	tone: (prototype: DistrictPrototype) => number
): EnvelopePlacement[] {
	const placements: EnvelopePlacement[] = [];
	for (let block = 0; block < 25; block++) {
		const column = (block % 5) - 2;
		const row = Math.floor(block / 5) - 2;
		const center: [number, number] = [
			column * BLOCK.pitch + Math.sign(column) * BLOCK.gap,
			row * BLOCK.pitch + Math.sign(row) * BLOCK.gap
		];
		const depth = 10 + sample(block) * 2;
		for (let side = 0; side < 4; side++) {
			frontage(placements, { center, depth, side, block, tone });
		}
	}
	return placements;
}

interface Frontage {
	readonly center: readonly [number, number];
	readonly depth: number;
	readonly side: number;
	readonly block: number;
	readonly tone: (prototype: DistrictPrototype) => number;
}

/** Ten lots turning clockwise; the first spans the depth of the adjacent wing. */
function frontage(placements: EnvelopePlacement[], { center, depth, side, block, tone }: Frontage) {
	const angle = (side * Math.PI) / 2;
	const quarter = (block % 5) + Math.floor(block / 5);
	const span = 2 * BLOCK.half - 2 * depth;
	let edge = -BLOCK.half;
	for (let i = 0; i < LOTS_PER_FRONTAGE; i++) {
		const key = placements.length;
		const jitter = i > 0 && i < LOTS_PER_FRONTAGE - 1 ? 2.2 * (sample(key + 1000) - 0.5) : 0;
		const end = -BLOCK.half + depth + (span * i) / (LOTS_PER_FRONTAGE - 1) + jitter;
		const width = end - edge;
		const along = edge + width / 2;
		const out = BLOCK.half - depth / 2;
		const drift = sample(key + 3000) - 0.5;
		const inner = 2 + Math.min(7, Math.floor(quarter * 0.68 + sample(key + 2000) * 2.6));
		const prototype = DISTRICT_PROTOTYPES[i === 0 ? block % 2 : inner];
		const tint = 0.24 * (sample(key + 4000) - 0.5);
		placements.push({
			prototype: prototype.name,
			position: [
				center[0] + along * Math.cos(angle) + out * Math.sin(angle),
				0,
				center[1] - along * Math.sin(angle) + out * Math.cos(angle)
			],
			rotationY: angle,
			scale: [width / LOT.width, 1 + 0.12 * drift, depth / LOT.depth],
			tone: Math.min(1, Math.max(0, tone(prototype) + tint))
		});
		edge = end;
	}
}

function sample(key: number): number {
	return hashSeed(42, 'historic-parcel', String(key)) / 4294967296;
}
